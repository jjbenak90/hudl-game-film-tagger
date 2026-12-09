using System.Net;
using System.Net.Http.Json;
using HudlFilmTagger.Api.Domain;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using MongoDB.Driver;
using Testcontainers.MongoDb;

namespace HudlFilmTagger.IntegrationTests;

public sealed class GameBreakdownApiEndpointTests : IAsyncLifetime
{
    private const string TestDatabaseName = "film_tagger_api_test";
    private const string TestCollectionName = "games";

    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0")
        .WithReplicaSet()
        .Build();
    private WebApplicationFactory<Program> _factory = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        await _mongo.StartAsync();

        var connectionString = _mongo.GetConnectionString();
        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("MongoDb:ConnectionString", connectionString);
            builder.UseSetting("MongoDb:DatabaseName", TestDatabaseName);
            builder.UseSetting("MongoDb:CollectionName", TestCollectionName);
        });

        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        await _factory.DisposeAsync();
        await _mongo.DisposeAsync();
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsHealthy()
    {
        var response = await _client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<HealthResponse>();
        Assert.NotNull(payload);
        Assert.Equal("healthy", payload.Status);
    }

    [Fact]
    public async Task GamesAndEventsLifecycle_WorksEndToEndOverHttp()
    {
        var createRequest = new GameBreakdown
        {
            TeamId = "HTTP-TEST-TEAM",
            Opponent = "Omaha North",
            GameDate = new DateTime(2026, 11, 6, 19, 0, 0, DateTimeKind.Utc),
            Sport = "Football"
        };

        var createResponse = await _client.PostAsJsonAsync("/api/games", createRequest);
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);

        var createdGame = await createResponse.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(createdGame);
        Assert.False(string.IsNullOrWhiteSpace(createdGame.Id));
        Assert.Equal($"/api/games/{createdGame.Id}", createResponse.Headers.Location?.OriginalString);

        // Verify the API persisted directly to the ephemeral Testcontainer (not localhost)
        var testCollection = new MongoClient(_mongo.GetConnectionString())
            .GetDatabase(TestDatabaseName)
            .GetCollection<GameBreakdown>(TestCollectionName);
        Assert.Equal(1, await testCollection.CountDocumentsAsync(g => g.Id == createdGame.Id));

        var listResponse = await _client.GetFromJsonAsync<List<GameBreakdown>>("/api/games?teamId=HTTP-TEST-TEAM");
        Assert.NotNull(listResponse);
        Assert.Single(listResponse);

        var getResponse = await _client.GetAsync($"/api/games/{createdGame.Id}");
        Assert.Equal(HttpStatusCode.OK, getResponse.StatusCode);

        var invalidGetResponse = await _client.GetAsync("/api/games/not-an-object-id");
        Assert.Equal(HttpStatusCode.NotFound, invalidGetResponse.StatusCode);

        // Append an event with blank EventId and IsExplosive=false but YardsGained=20 (>= 15)
        var newPlay = new PlayEvent
        {
            EventId = "",
            TimestampMs = 62_000,
            Quarter = 2,
            Down = 3,
            Distance = 6,
            Formation = "Trips Right",
            PlayType = "PASS",
            YardsGained = 20,
            IsExplosive = false,
            CustomTags = new Dictionary<string, string>
            {
                ["hashMark"] = "LEFT",
                ["coverageShell"] = "Cover 3"
            }
        };

        var appendResponse = await _client.PostAsJsonAsync($"/api/games/{createdGame.Id}/events", newPlay);
        Assert.Equal(HttpStatusCode.Created, appendResponse.StatusCode);

        var createdPlay = await appendResponse.Content.ReadFromJsonAsync<PlayEvent>();
        Assert.NotNull(createdPlay);
        Assert.False(string.IsNullOrWhiteSpace(createdPlay.EventId));
        Assert.True(createdPlay.IsExplosive);
        Assert.Equal("Cover 3", createdPlay.CustomTags["coverageShell"]);

        var invalidAppendResponse = await _client.PostAsJsonAsync("/api/games/not-an-object-id/events", newPlay);
        Assert.Equal(HttpStatusCode.NotFound, invalidAppendResponse.StatusCode);

        var thirdDownTendencies = await _client.GetFromJsonAsync<List<FormationTendencyDto>>(
            "/api/teams/HTTP-TEST-TEAM/tendencies?down=3");
        Assert.NotNull(thirdDownTendencies);
        var tendency = Assert.Single(thirdDownTendencies);
        Assert.Equal("Trips Right", tendency.Formation);
        Assert.Equal("PASS", tendency.PlayType);
        Assert.Equal(3, tendency.Down);
        Assert.Equal("Medium (4-6)", tendency.DistanceBucket);
        Assert.Equal("3rd & Medium (4-6)", tendency.DownAndDistance);
        Assert.Equal(1, tendency.PlayCount);
        Assert.Equal(20.0, tendency.AvgYardsPerPlay);
        Assert.Equal(1, tendency.ExplosivePlays);

        var fourthDownTendencies = await _client.GetFromJsonAsync<List<FormationTendencyDto>>(
            "/api/teams/HTTP-TEST-TEAM/tendencies?down=4");
        Assert.NotNull(fourthDownTendencies);
        Assert.Empty(fourthDownTendencies);

        var deleteResponse = await _client.DeleteAsync($"/api/games/{createdGame.Id}/events/{createdPlay.EventId}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var secondDeleteResponse = await _client.DeleteAsync($"/api/games/{createdGame.Id}/events/{createdPlay.EventId}");
        Assert.Equal(HttpStatusCode.NotFound, secondDeleteResponse.StatusCode);

        var reloadedGame = await _client.GetFromJsonAsync<GameBreakdown>($"/api/games/{createdGame.Id}");
        Assert.NotNull(reloadedGame);
        Assert.Empty(reloadedGame.Events);
    }

    [Fact]
    public async Task CorsPolicy_AllowsFrontendLocalhostOrigin()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/games");
        request.Headers.Add("Origin", "http://localhost:5173");

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.TryGetValues("Access-Control-Allow-Origin", out var values));
        Assert.Contains("http://localhost:5173", values);
    }

    [Fact]
    public async Task FilmUrl_CanBeCreatedUpdatedSharedAcrossGamesAndValidated()
    {
        var firstCreate = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "FILM-TEAM-A",
            Opponent = "Opponent One",
            GameDate = new DateTime(2026, 10, 10, 19, 0, 0, DateTimeKind.Utc),
            FilmUrl = "https://youtu.be/dQw4w9WgXcQ"
        });
        Assert.Equal(HttpStatusCode.Created, firstCreate.StatusCode);
        var firstGame = await firstCreate.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(firstGame);
        Assert.Equal("https://www.youtube.com/watch?v=dQw4w9WgXcQ", firstGame.FilmUrl);

        // Multiple games may freely reuse the exact same filmUrl
        var secondCreate = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "FILM-TEAM-B",
            Opponent = "Opponent Two",
            GameDate = new DateTime(2026, 10, 17, 19, 0, 0, DateTimeKind.Utc),
            FilmUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        });
        Assert.Equal(HttpStatusCode.Created, secondCreate.StatusCode);
        var secondGame = await secondCreate.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(secondGame);
        Assert.Equal(firstGame.FilmUrl, secondGame.FilmUrl);

        // Invalid filmUrl rejected on create
        var invalidCreate = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "FILM-TEAM-C",
            Opponent = "Bad Film",
            GameDate = new DateTime(2026, 10, 24, 19, 0, 0, DateTimeKind.Utc),
            FilmUrl = "not-a-valid-youtube-url"
        });
        Assert.Equal(HttpStatusCode.BadRequest, invalidCreate.StatusCode);

        // PATCH updates and normalizes a raw 11-char video ID
        var patchResponse = await _client.PatchAsJsonAsync(
            $"/api/games/{firstGame.Id}/film",
            new UpdateFilmUrlRequest("XQidK23zSPU"));
        Assert.Equal(HttpStatusCode.OK, patchResponse.StatusCode);
        var patchPayload = await patchResponse.Content.ReadFromJsonAsync<UpdateFilmUrlResponse>();
        Assert.NotNull(patchPayload);
        Assert.Equal(firstGame.Id, patchPayload.GameId);
        Assert.Equal("https://www.youtube.com/watch?v=XQidK23zSPU", patchPayload.FilmUrl);

        // Saving the exact same URL again remains idempotent (200 OK, not 404)
        var repeatPatch = await _client.PatchAsJsonAsync(
            $"/api/games/{firstGame.Id}/film",
            new UpdateFilmUrlRequest("https://www.youtube.com/watch?v=XQidK23zSPU"));
        Assert.Equal(HttpStatusCode.OK, repeatPatch.StatusCode);

        // Verify persistence via GET
        var reloaded = await _client.GetFromJsonAsync<GameBreakdown>($"/api/games/{firstGame.Id}");
        Assert.NotNull(reloaded);
        Assert.Equal("https://www.youtube.com/watch?v=XQidK23zSPU", reloaded.FilmUrl);

        // Clearing filmUrl with null succeeds
        var clearPatch = await _client.PatchAsJsonAsync(
            $"/api/games/{firstGame.Id}/film",
            new UpdateFilmUrlRequest(null));
        Assert.Equal(HttpStatusCode.OK, clearPatch.StatusCode);
        var cleared = await _client.GetFromJsonAsync<GameBreakdown>($"/api/games/{firstGame.Id}");
        Assert.NotNull(cleared);
        Assert.Null(cleared.FilmUrl);

        // Invalid filmUrl or invalid gameId handled cleanly
        var invalidPatch = await _client.PatchAsJsonAsync(
            $"/api/games/{firstGame.Id}/film",
            new UpdateFilmUrlRequest("https://evil.example/watch?v=dQw4w9WgXcQ"));
        Assert.Equal(HttpStatusCode.BadRequest, invalidPatch.StatusCode);

        var missingGamePatch = await _client.PatchAsJsonAsync(
            "/api/games/not-an-object-id/film",
            new UpdateFilmUrlRequest("Ns6cdTzH2Rg"));
        Assert.Equal(HttpStatusCode.NotFound, missingGamePatch.StatusCode);
    }

    [Fact]
    public async Task TeamsEndpoints_CreateListDeduplicateAndMergeGameTeams()
    {
        var blankCreate = await _client.PostAsJsonAsync("/api/teams", new CreateTeamRequest("   ", "Blank"));
        Assert.Equal(HttpStatusCode.BadRequest, blankCreate.StatusCode);

        var createResponse = await _client.PostAsJsonAsync(
            "/api/teams",
            new CreateTeamRequest("MILLARD-SOUTH-VARSITY", "Millard South Varsity"));
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var createdTeam = await createResponse.Content.ReadFromJsonAsync<Team>();
        Assert.NotNull(createdTeam);
        Assert.Equal("MILLARD-SOUTH-VARSITY", createdTeam.TeamId);
        Assert.Equal("Millard South Varsity", createdTeam.Name);

        // Duplicate (case-insensitive) returns 409 Conflict
        var duplicateResponse = await _client.PostAsJsonAsync(
            "/api/teams",
            new CreateTeamRequest("millard-south-varsity", "Duplicate"));
        Assert.Equal(HttpStatusCode.Conflict, duplicateResponse.StatusCode);

        // A team present only on a game document is automatically included in GET /api/teams
        var gameCreate = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "BELLEVUE-WEST-VARSITY",
            Opponent = "Papillion-La Vista",
            GameDate = new DateTime(2026, 10, 16, 19, 0, 0, DateTimeKind.Utc)
        });
        Assert.Equal(HttpStatusCode.Created, gameCreate.StatusCode);

        var teams = await _client.GetFromJsonAsync<List<Team>>("/api/teams");
        Assert.NotNull(teams);
        Assert.Equal(["BELLEVUE-WEST-VARSITY", "MILLARD-SOUTH-VARSITY"], teams.Select(t => t.TeamId).ToList());
        Assert.Equal("Millard South Varsity", teams.Single(t => t.TeamId == "MILLARD-SOUTH-VARSITY").Name);
    }

    [Fact]
    public async Task DeleteTeamEndpoint_CascadeDeletesTeamAndGames_AndReturns404WhenMissing()
    {
        var createTeam = await _client.PostAsJsonAsync(
            "/api/teams",
            new CreateTeamRequest("DELETE-ME-VARSITY", "Delete Me Varsity"));
        Assert.Equal(HttpStatusCode.Created, createTeam.StatusCode);

        var game1 = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "DELETE-ME-VARSITY",
            Opponent = "Opponent A",
            GameDate = new DateTime(2026, 10, 10, 19, 0, 0, DateTimeKind.Utc)
        });
        Assert.Equal(HttpStatusCode.Created, game1.StatusCode);

        var game2 = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "DELETE-ME-VARSITY",
            Opponent = "Opponent B",
            GameDate = new DateTime(2026, 10, 17, 19, 0, 0, DateTimeKind.Utc)
        });
        Assert.Equal(HttpStatusCode.Created, game2.StatusCode);

        var keptGame = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "KEEP-ME-VARSITY",
            Opponent = "Opponent C",
            GameDate = new DateTime(2026, 10, 24, 19, 0, 0, DateTimeKind.Utc)
        });
        Assert.Equal(HttpStatusCode.Created, keptGame.StatusCode);

        // Cascade delete removes both the team record and all its games
        var deleteResponse = await _client.DeleteAsync("/api/teams/DELETE-ME-VARSITY");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var deletedTeamGames = await _client.GetFromJsonAsync<List<GameBreakdown>>(
            "/api/games?teamId=DELETE-ME-VARSITY");
        Assert.NotNull(deletedTeamGames);
        Assert.Empty(deletedTeamGames);

        var remainingTeams = await _client.GetFromJsonAsync<List<Team>>("/api/teams");
        Assert.NotNull(remainingTeams);
        var keptTeam = Assert.Single(remainingTeams);
        Assert.Equal("KEEP-ME-VARSITY", keptTeam.TeamId);

        // Deleting a team that only exists via game documents also cascade-deletes cleanly
        var deleteGameOnlyTeam = await _client.DeleteAsync("/api/teams/keep-me-varsity");
        Assert.Equal(HttpStatusCode.NoContent, deleteGameOnlyTeam.StatusCode);

        var allGamesAfter = await _client.GetFromJsonAsync<List<GameBreakdown>>("/api/games");
        Assert.NotNull(allGamesAfter);
        Assert.Empty(allGamesAfter);

        // Deleting a missing team returns 404 Not Found
        var missingDelete = await _client.DeleteAsync("/api/teams/DOES-NOT-EXIST");
        Assert.Equal(HttpStatusCode.NotFound, missingDelete.StatusCode);
    }

    [Fact]
    public async Task DeleteGameEndpoint_DeletesSingleGameRecalculatesTendenciesAndHandlesInvalidIds()
    {
        var game1Create = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "SINGLE-DELETE-TEAM",
            Opponent = "Opponent One",
            GameDate = new DateTime(2026, 10, 10, 19, 0, 0, DateTimeKind.Utc),
            Events =
            [
                new PlayEvent
                {
                    EventId = "sd-1",
                    TimestampMs = 15_000,
                    Quarter = 1,
                    Down = 1,
                    Distance = 10,
                    Formation = "Trips Right",
                    PlayType = "PASS",
                    YardsGained = 20,
                    IsExplosive = true
                }
            ]
        });
        Assert.Equal(HttpStatusCode.Created, game1Create.StatusCode);
        var game1 = await game1Create.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(game1);

        var game2Create = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "SINGLE-DELETE-TEAM",
            Opponent = "Opponent Two",
            GameDate = new DateTime(2026, 10, 17, 19, 0, 0, DateTimeKind.Utc),
            Events =
            [
                new PlayEvent
                {
                    EventId = "sd-2",
                    TimestampMs = 30_000,
                    Quarter = 2,
                    Down = 1,
                    Distance = 10,
                    Formation = "I-Form Right",
                    PlayType = "RUN",
                    YardsGained = 6,
                    IsExplosive = false
                }
            ]
        });
        Assert.Equal(HttpStatusCode.Created, game2Create.StatusCode);
        var game2 = await game2Create.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(game2);

        // Delete only game1 -> 204 No Content
        var deleteResponse = await _client.DeleteAsync($"/api/games/{game1.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        // Repeating delete or using an invalid ObjectId returns 404 Not Found
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"/api/games/{game1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync("/api/games/not-an-object-id")).StatusCode);

        // game1 is gone while game2 remains intact
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"/api/games/{game1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync($"/api/games/{game2.Id}")).StatusCode);

        // Tendencies now only reflect game2's play
        var tendencies = await _client.GetFromJsonAsync<List<FormationTendencyDto>>(
            "/api/teams/SINGLE-DELETE-TEAM/tendencies");
        Assert.NotNull(tendencies);
        var only = Assert.Single(tendencies);
        Assert.Equal("I-Form Right", only.Formation);
        Assert.Equal("RUN", only.PlayType);
    }

    private sealed record HealthResponse(string Status);
    private sealed record UpdateFilmUrlResponse(string GameId, string? FilmUrl);
}
