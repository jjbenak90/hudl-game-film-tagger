using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure.Observability;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Logging;
using Testcontainers.MongoDb;

namespace HudlFilmTagger.IntegrationTests;

public sealed class ObservabilityMongoFixture : IAsyncLifetime
{
    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0")
        .WithReplicaSet()
        .Build();

    public string ConnectionString => _mongo.GetConnectionString();
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public HttpClient Client { get; private set; } = null!;

    public const string TestDatabaseName = "film_tagger_obs_test";
    public const string TestCollectionName = "games";

    public async Task InitializeAsync()
    {
        await _mongo.StartAsync();

        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("MongoDb:ConnectionString", _mongo.GetConnectionString());
            builder.UseSetting("MongoDb:DatabaseName", TestDatabaseName);
            builder.UseSetting("MongoDb:CollectionName", TestCollectionName);
        });

        Client = Factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        Client.Dispose();
        await Factory.DisposeAsync();
        await _mongo.DisposeAsync();
    }
}

public sealed class ObservabilityAndProbesTests(ObservabilityMongoFixture fixture)
    : IClassFixture<ObservabilityMongoFixture>
{
    private HttpClient _client => fixture.Client;

    [Fact]
    public async Task HealthProbes_LiveAndReadyAndLegacyHealth_ReportExpectedReplicaSetMetadata()
    {
        using var liveResponse = await _client.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, liveResponse.StatusCode);
        using var liveDoc = JsonDocument.Parse(await liveResponse.Content.ReadAsStringAsync());
        Assert.Equal("healthy", liveDoc.RootElement.GetProperty("status").GetString());
        Assert.Equal("live", liveDoc.RootElement.GetProperty("probe").GetString());
        Assert.Empty(liveDoc.RootElement.GetProperty("checks").EnumerateObject());

        using var readyResponse = await _client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, readyResponse.StatusCode);
        using var readyDoc = JsonDocument.Parse(await readyResponse.Content.ReadAsStringAsync());
        Assert.Equal("healthy", readyDoc.RootElement.GetProperty("status").GetString());
        Assert.Equal("ready", readyDoc.RootElement.GetProperty("probe").GetString());

        var mongoCheck = readyDoc.RootElement.GetProperty("checks").GetProperty("mongodb");
        Assert.Equal("healthy", mongoCheck.GetProperty("status").GetString());
        var mongoData = mongoCheck.GetProperty("data");
        Assert.True(mongoData.GetProperty("isWritablePrimary").GetBoolean());
        Assert.Equal("replicaSet", mongoData.GetProperty("mode").GetString());
        Assert.False(string.IsNullOrWhiteSpace(mongoData.GetProperty("replicaSet").GetString()));

        using var legacyResponse = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, legacyResponse.StatusCode);
        using var legacyDoc = JsonDocument.Parse(await legacyResponse.Content.ReadAsStringAsync());
        Assert.Equal("healthy", legacyDoc.RootElement.GetProperty("status").GetString());
        Assert.Equal("healthy", legacyDoc.RootElement.GetProperty("checks").GetProperty("mongodb").GetProperty("status").GetString());
    }

    [Fact]
    public async Task HealthProbes_WhenMongoDbIsUnreachable_LiveStillReturns200WhileReadyReturns503()
    {
        await using var degradedFactory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting(
                "MongoDb:ConnectionString",
                "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500&connectTimeoutMS=500&directConnection=true");
            builder.UseSetting("MongoDb:DatabaseName", "unreachable_db");
            builder.UseSetting("MongoDb:CollectionName", "games");
        });

        using var degradedClient = degradedFactory.CreateClient();

        // Liveness probe must stay 200 OK even when MongoDB is unreachable so orchestrators do not crash-loop the pod.
        using var liveResponse = await degradedClient.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, liveResponse.StatusCode);
        using var liveDoc = JsonDocument.Parse(await liveResponse.Content.ReadAsStringAsync());
        Assert.Equal("healthy", liveDoc.RootElement.GetProperty("status").GetString());
        Assert.Equal("live", liveDoc.RootElement.GetProperty("probe").GetString());

        // Readiness probe must return 503 Unhealthy and still propagate X-Correlation-Id.
        using var readyRequest = new HttpRequestMessage(HttpMethod.Get, "/health/ready");
        readyRequest.Headers.Add(CorrelationIdMiddleware.HeaderName, "probe-degraded-503");
        using var readyResponse = await degradedClient.SendAsync(readyRequest);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, readyResponse.StatusCode);
        Assert.Equal("probe-degraded-503", readyResponse.Headers.GetValues(CorrelationIdMiddleware.HeaderName).Single());

        using var readyDoc = JsonDocument.Parse(await readyResponse.Content.ReadAsStringAsync());
        Assert.Equal("unhealthy", readyDoc.RootElement.GetProperty("status").GetString());
        Assert.Equal("ready", readyDoc.RootElement.GetProperty("probe").GetString());
        Assert.False(string.IsNullOrWhiteSpace(readyDoc.RootElement.GetProperty("error").GetString()));
        var mongoCheck = readyDoc.RootElement.GetProperty("checks").GetProperty("mongodb");
        Assert.Equal("unhealthy", mongoCheck.GetProperty("status").GetString());
        Assert.False(mongoCheck.GetProperty("data").GetProperty("isWritablePrimary").GetBoolean());

        using var legacyResponse = await degradedClient.GetAsync("/health");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, legacyResponse.StatusCode);
    }

    [Fact]
    public async Task CorrelationId_GeneratesEchoesSanitizesAndExposesViaCors()
    {
        // 1. Generates a non-empty correlation ID when omitted
        using var generatedResponse = await _client.GetAsync("/api/teams");
        Assert.Equal(HttpStatusCode.OK, generatedResponse.StatusCode);
        var generatedId = Assert.Single(generatedResponse.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.False(string.IsNullOrWhiteSpace(generatedId));

        // 2. Echoes a valid caller-supplied correlation ID across REST, GraphQL, and probes
        const string callerId = "coach-session-2026:req_01.a";
        foreach (var (method, path, body) in new (HttpMethod, string, object?)[]
        {
            (HttpMethod.Get, "/api/teams", null),
            (HttpMethod.Get, "/health/live", null),
            (HttpMethod.Post, "/graphql", new { query = "{ teams { teamId } }" })
        })
        {
            using var req = new HttpRequestMessage(method, path);
            req.Headers.Add(CorrelationIdMiddleware.HeaderName, callerId);
            if (body is not null)
            {
                req.Content = JsonContent.Create(body);
            }

            using var resp = await _client.SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            Assert.Equal(callerId, Assert.Single(resp.Headers.GetValues(CorrelationIdMiddleware.HeaderName)));
        }

        // 3. Rejects unsafe/overlong correlation IDs and replaces them with a safe generated value
        var unsafeHeader = new string('x', 160);
        using var unsafeReq = new HttpRequestMessage(HttpMethod.Get, "/api/teams");
        unsafeReq.Headers.Add(CorrelationIdMiddleware.HeaderName, unsafeHeader);
        using var unsafeResp = await _client.SendAsync(unsafeReq);
        var sanitizedId = Assert.Single(unsafeResp.Headers.GetValues(CorrelationIdMiddleware.HeaderName));
        Assert.NotEqual(unsafeHeader, sanitizedId);
        Assert.InRange(sanitizedId.Length, 1, 128);

        // 4. Exposes X-Correlation-Id to browser origins via CORS Access-Control-Expose-Headers
        using var corsReq = new HttpRequestMessage(HttpMethod.Get, "/api/teams");
        corsReq.Headers.Add("Origin", "http://localhost:5173");
        using var corsResp = await _client.SendAsync(corsReq);
        Assert.Equal(HttpStatusCode.OK, corsResp.StatusCode);
        var exposedHeaders = corsResp.Headers.GetValues("Access-Control-Expose-Headers").ToList();
        Assert.Contains(exposedHeaders, h => h.Contains(CorrelationIdMiddleware.HeaderName, StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task OpenTelemetry_TracingAndMetrics_CaptureRestGraphQlMongoAndDomainSignals()
    {
        var recordedActivities = new ConcurrentBag<Activity>();
        var recordedMetrics = new ConcurrentBag<(string Name, double Value, Dictionary<string, object?> Tags)>();

        using var activityListener = new ActivityListener
        {
            ShouldListenTo = source =>
                source.Name == FilmTaggerTelemetry.ActivitySourceName ||
                source.Name == FilmTaggerTelemetry.MongoDiagnosticsSourceName ||
                source.Name == "Microsoft.AspNetCore" ||
                source.Name == "HotChocolate.Diagnostics",
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = activity => recordedActivities.Add(activity)
        };
        ActivitySource.AddActivityListener(activityListener);

        using var meterListener = new MeterListener();
        meterListener.InstrumentPublished = (instrument, listener) =>
        {
            if (instrument.Meter.Name == FilmTaggerTelemetry.MeterName)
            {
                listener.EnableMeasurementEvents(instrument);
            }
        };
        void RecordMeasurement<T>(Instrument instrument, T measurement, ReadOnlySpan<KeyValuePair<string, object?>> tags, object? _)
            where T : struct
        {
            var tagMap = new Dictionary<string, object?>(StringComparer.Ordinal);
            foreach (var tag in tags)
            {
                tagMap[tag.Key] = tag.Value;
            }

            recordedMetrics.Add((instrument.Name, Convert.ToDouble(measurement), tagMap));
        }

        meterListener.SetMeasurementEventCallback<long>(RecordMeasurement);
        meterListener.SetMeasurementEventCallback<int>(RecordMeasurement);
        meterListener.SetMeasurementEventCallback<double>(RecordMeasurement);
        meterListener.Start();

        const string teamId = "OTEL-VARSITY";
        const string correlationId = "otel-trace-verify-42";

        using var createTeamReq = new HttpRequestMessage(HttpMethod.Post, "/api/teams")
        {
            Content = JsonContent.Create(new CreateTeamRequest(teamId, "OTel Varsity"))
        };
        createTeamReq.Headers.Add(CorrelationIdMiddleware.HeaderName, correlationId);
        using var createTeamResp = await _client.SendAsync(createTeamReq);
        Assert.Equal(HttpStatusCode.Created, createTeamResp.StatusCode);

        using var createGameResp = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Trace Tech",
            GameDate = new DateTime(2026, 11, 1, 19, 0, 0, DateTimeKind.Utc),
            FilmUrl = "https://youtu.be/Ns6cdTzH2Rg"
        });
        Assert.Equal(HttpStatusCode.Created, createGameResp.StatusCode);
        var createdGame = await createGameResp.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(createdGame?.Id);

        // REST tag play -> increments film_tagger.plays.tagged (transport=rest)
        using var tagResp = await _client.PostAsJsonAsync($"/api/games/{createdGame.Id}/events", new PlayEvent
        {
            TimestampMs = 15_000,
            Quarter = 1,
            Down = 3,
            Distance = 7,
            Formation = "Trips Right",
            PlayType = "PASS",
            YardsGained = 22
        });
        Assert.Equal(HttpStatusCode.Created, tagResp.StatusCode);
        var taggedPlay = await tagResp.Content.ReadFromJsonAsync<PlayEvent>();
        Assert.NotNull(taggedPlay);

        // REST tendencies -> emits mongodb.aggregate_formation_tendencies span + duration histogram
        using var tendResp = await _client.GetAsync($"/api/teams/{teamId}/tendencies?down=3");
        Assert.Equal(HttpStatusCode.OK, tendResp.StatusCode);

        // REST delete play -> increments film_tagger.plays.deleted (transport=rest)
        using var delPlayResp = await _client.DeleteAsync($"/api/games/{createdGame.Id}/events/{taggedPlay.EventId}");
        Assert.Equal(HttpStatusCode.NoContent, delPlayResp.StatusCode);

        // GraphQL batched query -> emits HotChocolate span + mongodb.batch_games_by_teams span + DataLoader batch size metric
        using var gqlQueryResp = await _client.PostAsJsonAsync("/graphql", new
        {
            query = "{ teams { teamId games { id opponent } } }"
        });
        Assert.Equal(HttpStatusCode.OK, gqlQueryResp.StatusCode);

        // GraphQL tagPlay -> increments film_tagger.plays.tagged (transport=graphql)
        using var gqlTagResp = await _client.PostAsJsonAsync("/graphql", new
        {
            query = """
                    mutation($gameId: String!) {
                      tagPlay(
                        gameId: $gameId
                        input: {
                          timestampMs: 32000
                          quarter: 2
                          down: 1
                          distance: 10
                          formation: "Spread"
                          playType: "RUN"
                          yardsGained: 18
                        }
                      ) {
                        play { eventId isExplosive }
                      }
                    }
                    """,
            variables = new { gameId = createdGame.Id }
        });
        Assert.Equal(HttpStatusCode.OK, gqlTagResp.StatusCode);

        // GraphQL deleteTeam -> emits mongodb.delete_team_transaction span + film_tagger.teams.deleted (transport=graphql)
        using var gqlDeleteTeamResp = await _client.PostAsJsonAsync("/graphql", new
        {
            query = """
                    mutation($teamId: String!) {
                      deleteTeam(teamId: $teamId) { deleted deletedGamesCount }
                    }
                    """,
            variables = new { teamId }
        });
        Assert.Equal(HttpStatusCode.OK, gqlDeleteTeamResp.StatusCode);

        meterListener.RecordObservableInstruments();

        var activities = recordedActivities.ToList();
        Assert.Contains(activities, a => a.Tags.Any(t => t.Key == "correlation.id" && t.Value == correlationId));
        Assert.Contains(activities, a =>
            a.OperationName == "mongodb.aggregate_formation_tendencies" &&
            a.TagObjects.Any(t => t.Key == "team.id" && Equals(t.Value, teamId)) &&
            a.TagObjects.Any(t => t.Key == "down.filter" && Equals(t.Value, 3)));
        Assert.Contains(activities, a =>
            a.OperationName == "mongodb.batch_games_by_teams" &&
            a.TagObjects.Any(t => t.Key == "batch.size" && Convert.ToInt32(t.Value) >= 1));
        Assert.Contains(activities, a =>
            a.OperationName == "mongodb.delete_team_transaction" &&
            a.TagObjects.Any(t => t.Key == "team.id" && Equals(t.Value, teamId)) &&
            a.TagObjects.Any(t => t.Key == "deleted.games.count" && Convert.ToInt64(t.Value) == 1));
        Assert.Contains(activities, a => a.Source.Name == FilmTaggerTelemetry.MongoDiagnosticsSourceName);
        Assert.Contains(activities, a => a.Source.Name == "HotChocolate.Diagnostics");

        var metrics = recordedMetrics.ToList();
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.plays.tagged" &&
            Equals(m.Tags["transport"], "rest") &&
            Equals(m.Tags["play.type"], "PASS") &&
            Equals(m.Tags["is.explosive"], true));
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.plays.tagged" &&
            Equals(m.Tags["transport"], "graphql") &&
            Equals(m.Tags["play.type"], "RUN") &&
            Equals(m.Tags["is.explosive"], true));
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.plays.deleted" &&
            Equals(m.Tags["transport"], "rest"));
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.teams.deleted" &&
            Equals(m.Tags["transport"], "graphql"));
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.tendencies.query.duration" &&
            m.Value >= 0 &&
            Equals(m.Tags["has.down_filter"], true));
        Assert.Contains(metrics, m =>
            m.Name == "film_tagger.dataloader.batch.size" &&
            m.Value >= 1);
    }

    [Fact]
    public async Task StructuredLogging_ScopesCorrelationIdAndLogsRequestCompletion()
    {
        var capturedLogs = new ConcurrentQueue<CapturedLogEntry>();
        using var provider = new CapturingLoggerProvider(capturedLogs);

        await using var loggingFactory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("MongoDb:ConnectionString", fixture.ConnectionString);
            builder.UseSetting("MongoDb:DatabaseName", ObservabilityMongoFixture.TestDatabaseName);
            builder.UseSetting("MongoDb:CollectionName", ObservabilityMongoFixture.TestCollectionName);
            builder.ConfigureLogging(logging => logging.AddProvider(provider));
        });

        using var client = loggingFactory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/teams");
        request.Headers.Add(CorrelationIdMiddleware.HeaderName, "log-scope-check-99");

        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var completionLog = Assert.Single(
            capturedLogs,
            entry =>
                entry.Category == typeof(CorrelationIdMiddleware).FullName &&
                entry.Message.Contains("GET /api/teams responded 200", StringComparison.Ordinal));

        Assert.Equal(LogLevel.Information, completionLog.Level);
        Assert.Equal("log-scope-check-99", completionLog.Scopes["CorrelationId"]);
        Assert.True(completionLog.Scopes.ContainsKey("TraceId"));
        Assert.True(completionLog.Scopes.ContainsKey("SpanId"));
    }

    private sealed record CapturedLogEntry(
        string Category,
        LogLevel Level,
        string Message,
        IReadOnlyDictionary<string, object> Scopes);

    private sealed class CapturingLoggerProvider(ConcurrentQueue<CapturedLogEntry> entries)
        : ILoggerProvider, ISupportExternalScope
    {
        private IExternalScopeProvider? _scopeProvider;

        public ILogger CreateLogger(string categoryName) =>
            new CapturingLogger(categoryName, entries, () => _scopeProvider);

        public void SetScopeProvider(IExternalScopeProvider scopeProvider) =>
            _scopeProvider = scopeProvider;

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(
            string category,
            ConcurrentQueue<CapturedLogEntry> entries,
            Func<IExternalScopeProvider?> getScopeProvider) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull =>
                getScopeProvider()?.Push(state);

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(
                LogLevel logLevel,
                EventId eventId,
                TState state,
                Exception? exception,
                Func<TState, Exception?, string> formatter)
            {
                var scopes = new Dictionary<string, object>(StringComparer.Ordinal);
                getScopeProvider()?.ForEachScope((scope, acc) =>
                {
                    if (scope is IEnumerable<KeyValuePair<string, object>> pairs)
                    {
                        foreach (var pair in pairs)
                        {
                            acc[pair.Key] = pair.Value;
                        }
                    }
                }, scopes);

                entries.Enqueue(new CapturedLogEntry(category, logLevel, formatter(state, exception), scopes));
            }
        }
    }
}
