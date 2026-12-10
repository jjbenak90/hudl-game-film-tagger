using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.GraphQL;
using HudlFilmTagger.Api.Infrastructure;
using HudlFilmTagger.Api.Infrastructure.Observability;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using MongoDB.Driver;
using MongoDB.Driver.Core.Extensions.DiagnosticSources;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(options =>
{
    options.IncludeScopes = true;
    options.TimestampFormat = "yyyy-MM-ddTHH:mm:ss.fffZ";
    options.UseUtcTimestamp = true;
});

var connectionString = builder.Configuration["MongoDb:ConnectionString"] ?? "mongodb://localhost:27017";
var databaseName = builder.Configuration["MongoDb:DatabaseName"] ?? "film_tagger";
var collectionName = builder.Configuration["MongoDb:CollectionName"] ?? "games";
var teamsCollectionName = builder.Configuration["MongoDb:TeamsCollectionName"] ?? "teams";
var serviceName = builder.Configuration["OTEL_SERVICE_NAME"] ?? FilmTaggerTelemetry.ServiceName;
var otlpEndpoint = builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]
    ?? builder.Configuration["Observability:OtlpEndpoint"];

builder.Services.AddSingleton<IMongoClient>(_ =>
{
    var settings = MongoClientSettings.FromConnectionString(connectionString);
    settings.ClusterConfigurator = cb => cb.Subscribe(new DiagnosticsActivityEventSubscriber());
    return new MongoClient(settings);
});
builder.Services.AddSingleton<IMongoDatabase>(sp =>
    sp.GetRequiredService<IMongoClient>().GetDatabase(databaseName));
builder.Services.AddSingleton<IMongoCollection<GameBreakdown>>(sp =>
    sp.GetRequiredService<IMongoDatabase>().GetCollection<GameBreakdown>(collectionName));
builder.Services.AddSingleton<IMongoCollection<Team>>(sp =>
    sp.GetRequiredService<IMongoDatabase>().GetCollection<Team>(teamsCollectionName));
builder.Services.AddSingleton<GameBreakdownRepository>();
builder.Services.AddSingleton<TeamRepository>();
builder.Services.AddHostedService<MongoIndexInitializer>();

builder.Services
    .AddHealthChecks()
    .AddCheck<MongoReadinessHealthCheck>("mongodb", tags: ["ready"]);

builder.Services
    .AddOpenTelemetry()
    .ConfigureResource(resource => resource.AddService(
        serviceName: serviceName,
        serviceVersion: typeof(Program).Assembly.GetName().Version?.ToString() ?? "1.0.0"))
    .WithTracing(tracing =>
    {
        tracing
            .AddSource(FilmTaggerTelemetry.ActivitySourceName)
            .AddSource(FilmTaggerTelemetry.MongoDiagnosticsSourceName)
            .AddAspNetCoreInstrumentation(options =>
            {
                options.RecordException = true;
                options.Filter = httpContext =>
                    !httpContext.Request.Path.StartsWithSegments("/health/live", StringComparison.OrdinalIgnoreCase);
            })
            .AddHttpClientInstrumentation()
            .AddHotChocolateInstrumentation();

        if (!string.IsNullOrWhiteSpace(otlpEndpoint))
        {
            tracing.AddOtlpExporter();
        }
    })
    .WithMetrics(metrics =>
    {
        metrics
            .AddMeter(FilmTaggerTelemetry.MeterName)
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation();

        if (!string.IsNullOrWhiteSpace(otlpEndpoint))
        {
            metrics.AddOtlpExporter();
        }
    });

builder.Services
    .AddGraphQLServer()
    .AddInstrumentation()
    .AddQueryType<Query>()
    .AddMutationType<Mutation>()
    .AddTypeExtension<TeamTypeExtensions>()
    .AddDataLoader<GamesByTeamDataLoader>();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy
            .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .WithExposedHeaders(CorrelationIdMiddleware.HeaderName);
    });
});

var app = builder.Build();

app.UseMiddleware<CorrelationIdMiddleware>();
app.UseCors();

app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = _ => false,
    ResponseWriter = (ctx, report) => HealthCheckResponseWriter.WriteResponseAsync(ctx, report, "live")
});

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("ready"),
    ResponseWriter = (ctx, report) => HealthCheckResponseWriter.WriteResponseAsync(ctx, report, "ready")
});

app.MapHealthChecks("/health", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("ready"),
    ResponseWriter = (ctx, report) => HealthCheckResponseWriter.WriteResponseAsync(ctx, report, "ready")
});

app.MapGet("/api/games", async (string? teamId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var games = await repo.GetGamesAsync(teamId, ct);
    return Results.Ok(games);
});

app.MapGet("/api/games/{gameId}", async (string gameId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var game = await repo.GetGameByIdAsync(gameId, ct);
    return game is null ? Results.NotFound() : Results.Ok(game);
});

app.MapDelete("/api/games/{gameId}", async (string gameId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var deleted = await repo.DeleteGameAsync(gameId, ct);
    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapPost("/api/games", async (GameBreakdown game, GameBreakdownRepository repo, CancellationToken ct) =>
{
    if (!YouTubeUrlValidator.TryNormalize(game.FilmUrl, out var normalizedFilmUrl))
    {
        return Results.BadRequest(new { error = "Enter a valid YouTube URL or 11-character video ID." });
    }

    game.FilmUrl = normalizedFilmUrl;
    await repo.CreateGameAsync(game, ct);
    return Results.Created($"/api/games/{game.Id}", game);
});

app.MapPatch("/api/games/{gameId}/film", async (
    string gameId,
    UpdateFilmUrlRequest request,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    if (!YouTubeUrlValidator.TryNormalize(request.FilmUrl, out var normalizedFilmUrl))
    {
        return Results.BadRequest(new { error = "Enter a valid YouTube URL or 11-character video ID." });
    }

    var updated = await repo.UpdateFilmUrlAsync(gameId, normalizedFilmUrl, ct);
    return updated ? Results.Ok(new { gameId, filmUrl = normalizedFilmUrl }) : Results.NotFound();
});

app.MapPost("/api/games/{gameId}/events", async (
    string gameId,
    PlayEvent playEvent,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(playEvent.EventId))
    {
        playEvent.EventId = Guid.NewGuid().ToString("N");
    }

    playEvent.IsExplosive = playEvent.IsExplosive || playEvent.YardsGained >= 15;

    var updated = await repo.AppendPlayEventAsync(gameId, playEvent, ct);
    if (updated)
    {
        FilmTaggerTelemetry.RecordPlayTagged(playEvent.PlayType, playEvent.IsExplosive, "rest");
    }

    return updated ? Results.Created($"/api/games/{gameId}/events/{playEvent.EventId}", playEvent) : Results.NotFound();
});

app.MapDelete("/api/games/{gameId}/events/{eventId}", async (
    string gameId,
    string eventId,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    var deleted = await repo.DeletePlayEventAsync(gameId, eventId, ct);
    if (deleted)
    {
        FilmTaggerTelemetry.RecordPlayDeleted("rest");
    }

    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapGet("/api/teams", async (TeamRepository repo, CancellationToken ct) =>
{
    var teams = await repo.GetTeamsAsync(ct);
    return Results.Ok(teams);
});

app.MapPost("/api/teams", async (CreateTeamRequest request, TeamRepository repo, CancellationToken ct) =>
{
    var trimmedTeamId = request.TeamId?.Trim() ?? string.Empty;
    if (string.IsNullOrWhiteSpace(trimmedTeamId))
    {
        return Results.BadRequest(new { error = "Team ID is required." });
    }

    var trimmedName = string.IsNullOrWhiteSpace(request.Name) ? trimmedTeamId : request.Name.Trim();
    var team = new Team
    {
        TeamId = trimmedTeamId,
        Name = trimmedName,
        CreatedAt = DateTime.UtcNow
    };

    var created = await repo.CreateTeamAsync(team, ct);
    if (!created)
    {
        return Results.Conflict(new { error = $"Team '{trimmedTeamId}' already exists." });
    }

    return Results.Created($"/api/teams/{Uri.EscapeDataString(team.TeamId)}", team);
});

app.MapDelete("/api/teams/{teamId}", async (
    string teamId,
    TeamRepository repo,
    CancellationToken ct) =>
{
    var (deleted, deletedGamesCount) = await repo.DeleteTeamAsync(teamId, ct);
    if (deleted)
    {
        FilmTaggerTelemetry.RecordTeamDeleted(deletedGamesCount, "rest");
    }

    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapGet("/api/teams/{teamId}/tendencies", async (
    string teamId,
    int? down,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    var tendencies = await repo.GetFormationTendenciesAsync(teamId, down, ct);
    return Results.Ok(tendencies);
});

app.MapGraphQL("/graphql");

app.Run();
