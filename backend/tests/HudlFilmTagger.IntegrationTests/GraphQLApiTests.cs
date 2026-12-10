using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HudlFilmTagger.Api.Domain;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using MongoDB.Bson;
using MongoDB.Driver;
using MongoDB.Driver.Core.Events;
using Testcontainers.MongoDb;

namespace HudlFilmTagger.IntegrationTests;

public sealed class GraphQLApiTests : IAsyncLifetime
{
    private const string TestDatabaseName = "film_tagger_graphql_test";
    private const string TestCollectionName = "games";

    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0")
        .WithReplicaSet()
        .Build();
    private readonly ConcurrentQueue<BsonDocument> _recordedCommands = new();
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
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IMongoClient>();
                services.AddSingleton<IMongoClient>(_ =>
                {
                    var settings = MongoClientSettings.FromConnectionString(connectionString);
                    settings.ClusterConfigurator = cb =>
                    {
                        cb.Subscribe<CommandStartedEvent>(e =>
                        {
                            if (e.CommandName == "find")
                            {
                                _recordedCommands.Enqueue((BsonDocument)e.Command.DeepClone());
                            }
                        });
                    };
                    return new MongoClient(settings);
                });
            });
        });

        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        await _factory.DisposeAsync();
        await _mongo.DisposeAsync();
    }

    private async Task<JsonDocument> PostGraphQLAsync(string query, object? variables = null)
    {
        var response = await _client.PostAsJsonAsync("/graphql", new { query, variables });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadAsStringAsync();
        return JsonDocument.Parse(json);
    }

    [Fact]
    public async Task GraphQL_QueriesAndMutationsLifecycle_WorksEndToEndWithCustomTagsAndTransactions()
    {
        // 1. Blank TeamId -> BAD_USER_INPUT
        using (var blankTeam = await PostGraphQLAsync(
            """
            mutation {
              createTeam(input: { teamId: "   " }) { teamId }
            }
            """))
        {
            var code = blankTeam.RootElement
                .GetProperty("errors")[0]
                .GetProperty("extensions")
                .GetProperty("code")
                .GetString();
            Assert.Equal("BAD_USER_INPUT", code);
        }

        // 2. Create team
        using (var createdTeam = await PostGraphQLAsync(
            """
            mutation {
              createTeam(input: { teamId: "GQL-VARSITY", name: "GraphQL Varsity" }) {
                id
                teamId
                name
              }
            }
            """))
        {
            Assert.False(createdTeam.RootElement.TryGetProperty("errors", out _));
            var team = createdTeam.RootElement.GetProperty("data").GetProperty("createTeam");
            Assert.Equal("GQL-VARSITY", team.GetProperty("teamId").GetString());
            Assert.Equal("GraphQL Varsity", team.GetProperty("name").GetString());
        }

        // 3. Duplicate team (case-insensitive) -> CONFLICT
        using (var dupTeam = await PostGraphQLAsync(
            """
            mutation {
              createTeam(input: { teamId: "gql-varsity" }) { teamId }
            }
            """))
        {
            var code = dupTeam.RootElement
                .GetProperty("errors")[0]
                .GetProperty("extensions")
                .GetProperty("code")
                .GetString();
            Assert.Equal("CONFLICT", code);
        }

        // 4. Invalid filmUrl on createGame -> BAD_USER_INPUT
        using (var badGame = await PostGraphQLAsync(
            """
            mutation {
              createGame(input: {
                teamId: "GQL-VARSITY"
                opponent: "Bad Film High"
                gameDate: "2026-10-16T19:00:00Z"
                filmUrl: "https://evil.example/watch?v=Ns6cdTzH2Rg"
              }) { id }
            }
            """))
        {
            var code = badGame.RootElement
                .GetProperty("errors")[0]
                .GetProperty("extensions")
                .GetProperty("code")
                .GetString();
            Assert.Equal("BAD_USER_INPUT", code);
        }

        // 5. Create game with youtu.be URL -> normalized to watch?v=
        string gameId;
        using (var createdGame = await PostGraphQLAsync(
            """
            mutation {
              createGame(input: {
                teamId: "GQL-VARSITY"
                opponent: "Omaha Westside"
                gameDate: "2026-10-16T19:00:00Z"
                filmUrl: "https://youtu.be/XQidK23zSPU"
              }) {
                id
                teamId
                opponent
                filmUrl
              }
            }
            """))
        {
            Assert.False(createdGame.RootElement.TryGetProperty("errors", out _));
            var game = createdGame.RootElement.GetProperty("data").GetProperty("createGame");
            gameId = game.GetProperty("id").GetString()!;
            Assert.False(string.IsNullOrWhiteSpace(gameId));
            Assert.Equal("https://www.youtube.com/watch?v=XQidK23zSPU", game.GetProperty("filmUrl").GetString());
        }

        // 6. Update filmUrl -> normalized + missing game returns NOT_FOUND
        using (var updatedFilm = await PostGraphQLAsync(
            """
            mutation($gameId: String!, $filmUrl: String) {
              updateGameFilmUrl(gameId: $gameId, filmUrl: $filmUrl) {
                gameId
                filmUrl
              }
            }
            """,
            new { gameId, filmUrl = "Ns6cdTzH2Rg" }))
        {
            Assert.False(updatedFilm.RootElement.TryGetProperty("errors", out _));
            var payload = updatedFilm.RootElement.GetProperty("data").GetProperty("updateGameFilmUrl");
            Assert.Equal("https://www.youtube.com/watch?v=Ns6cdTzH2Rg", payload.GetProperty("filmUrl").GetString());
        }

        using (var missingFilm = await PostGraphQLAsync(
            """
            mutation {
              updateGameFilmUrl(gameId: "not-an-object-id", filmUrl: "Ns6cdTzH2Rg") { gameId }
            }
            """))
        {
            var code = missingFilm.RootElement
                .GetProperty("errors")[0]
                .GetProperty("extensions")
                .GetProperty("code")
                .GetString();
            Assert.Equal("NOT_FOUND", code);
        }

        // 7. Tag explosive play with polymorphic customTags and get inline tendencies in 1 round trip
        string eventId;
        using (var tagged = await PostGraphQLAsync(
            """
            mutation($gameId: String!) {
              tagPlay(
                gameId: $gameId
                input: {
                  timestampMs: 49000
                  quarter: 2
                  down: 3
                  distance: 8
                  formation: "Trips Right"
                  playType: "PASS"
                  yardsGained: 21
                  customTags: [
                    { key: "coverageShell", value: "Cover 3" }
                    { key: "hashMark", value: "RIGHT" }
                  ]
                }
              ) {
                play {
                  eventId
                  isExplosive
                  yardsGained
                  customTags { key value }
                }
                tendencies {
                  formation
                  playType
                  downAndDistance
                  playCount
                  avgYardsPerPlay
                  explosivePlays
                }
              }
            }
            """,
            new { gameId }))
        {
            Assert.False(tagged.RootElement.TryGetProperty("errors", out _));
            var payload = tagged.RootElement.GetProperty("data").GetProperty("tagPlay");
            var play = payload.GetProperty("play");
            eventId = play.GetProperty("eventId").GetString()!;
            Assert.False(string.IsNullOrWhiteSpace(eventId));
            Assert.True(play.GetProperty("isExplosive").GetBoolean());

            var tags = play.GetProperty("customTags")
                .EnumerateArray()
                .ToDictionary(el => el.GetProperty("key").GetString()!, el => el.GetProperty("value").GetString()!);
            Assert.Equal("Cover 3", tags["coverageShell"]);
            Assert.Equal("RIGHT", tags["hashMark"]);

            var tendency = Assert.Single(payload.GetProperty("tendencies").EnumerateArray());
            Assert.Equal("Trips Right", tendency.GetProperty("formation").GetString());
            Assert.Equal("3rd & Long (7+)", tendency.GetProperty("downAndDistance").GetString());
            Assert.Equal(21, tendency.GetProperty("avgYardsPerPlay").GetDouble());
            Assert.Equal(1, tendency.GetProperty("explosivePlays").GetInt32());
        }

        // 8. Query single game & filtered tendencies
        using (var queried = await PostGraphQLAsync(
            """
            query($gameId: String!) {
              game(id: $gameId) {
                id
                opponent
                events { eventId formation }
              }
              teamTendencies(teamId: "GQL-VARSITY", down: 3) {
                downAndDistance
                playCount
              }
            }
            """,
            new { gameId }))
        {
            Assert.False(queried.RootElement.TryGetProperty("errors", out _));
            var data = queried.RootElement.GetProperty("data");
            Assert.Equal("Omaha Westside", data.GetProperty("game").GetProperty("opponent").GetString());
            Assert.Single(data.GetProperty("game").GetProperty("events").EnumerateArray());
            var t = Assert.Single(data.GetProperty("teamTendencies").EnumerateArray());
            Assert.Equal("3rd & Long (7+)", t.GetProperty("downAndDistance").GetString());
        }

        // 9. Delete play -> returns updated empty tendencies inline
        using (var deletedPlay = await PostGraphQLAsync(
            """
            mutation($gameId: String!, $eventId: String!) {
              deletePlay(gameId: $gameId, eventId: $eventId) {
                deleted
                tendencies { formation }
              }
            }
            """,
            new { gameId, eventId }))
        {
            Assert.False(deletedPlay.RootElement.TryGetProperty("errors", out _));
            var payload = deletedPlay.RootElement.GetProperty("data").GetProperty("deletePlay");
            Assert.True(payload.GetProperty("deleted").GetBoolean());
            Assert.Empty(payload.GetProperty("tendencies").EnumerateArray());
        }

        // 10. Cascade-delete team via GraphQL (runs rs0 ACID transaction)
        using (var deletedTeam = await PostGraphQLAsync(
            """
            mutation {
              deleteTeam(teamId: "GQL-VARSITY") {
                deleted
                deletedGamesCount
              }
            }
            """))
        {
            Assert.False(deletedTeam.RootElement.TryGetProperty("errors", out _));
            var payload = deletedTeam.RootElement.GetProperty("data").GetProperty("deleteTeam");
            Assert.True(payload.GetProperty("deleted").GetBoolean());
            Assert.Equal(1, payload.GetProperty("deletedGamesCount").GetInt64());
        }

        // Verify game is gone via GraphQL deleteGame -> false
        using var deleteMissingGame = await PostGraphQLAsync(
            """
            mutation($gameId: String!) {
              deleteGame(gameId: $gameId)
            }
            """,
            new { gameId });
        Assert.False(deleteMissingGame.RootElement.GetProperty("data").GetProperty("deleteGame").GetBoolean());
    }

    [Fact]
    public async Task GraphQL_NestedTeamGames_BatchesIntoSingleMongoInQueryViaDataLoader()
    {
        // Seed 3 teams and 4 games across them (GAMMA intentionally has 0 games)
        foreach (var (teamId, name) in new[]
        {
            ("DL-ALPHA", "Alpha Varsity"),
            ("DL-BETA", "Beta Varsity"),
            ("DL-GAMMA", "Gamma Varsity")
        })
        {
            using var res = await PostGraphQLAsync(
                """
                mutation($teamId: String!, $name: String!) {
                  createTeam(input: { teamId: $teamId, name: $name }) { teamId }
                }
                """,
                new { teamId, name });
            Assert.False(res.RootElement.TryGetProperty("errors", out _));
        }

        foreach (var (teamId, opponent, date) in new[]
        {
            ("DL-ALPHA", "Opponent A1", "2026-10-02T19:00:00Z"),
            ("DL-ALPHA", "Opponent A2", "2026-10-09T19:00:00Z"),
            ("DL-BETA", "Opponent B1", "2026-10-16T19:00:00Z"),
            ("DL-BETA", "Opponent B2", "2026-10-23T19:00:00Z")
        })
        {
            using var res = await PostGraphQLAsync(
                """
                mutation($teamId: String!, $opponent: String!, $gameDate: DateTime!) {
                  createGame(input: { teamId: $teamId, opponent: $opponent, gameDate: $gameDate }) { id }
                }
                """,
                new { teamId, opponent, gameDate = date });
            Assert.False(res.RootElement.TryGetProperty("errors", out _));
        }

        // Clear recorded commands so we only measure the single nested GraphQL query
        while (_recordedCommands.TryDequeue(out _)) { }

        using var nested = await PostGraphQLAsync(
            """
            query {
              teams {
                teamId
                name
                games {
                  id
                  opponent
                }
              }
            }
            """);

        Assert.False(nested.RootElement.TryGetProperty("errors", out _));
        var teamsById = nested.RootElement
            .GetProperty("data")
            .GetProperty("teams")
            .EnumerateArray()
            .ToDictionary(t => t.GetProperty("teamId").GetString()!, t => t);

        Assert.Equal(2, teamsById["DL-ALPHA"].GetProperty("games").GetArrayLength());
        Assert.Equal(2, teamsById["DL-BETA"].GetProperty("games").GetArrayLength());
        Assert.Equal(0, teamsById["DL-GAMMA"].GetProperty("games").GetArrayLength());

        // Verify GamesByTeamDataLoader executed EXACTLY ONE batched $in find against `games` (not 3 per-team queries!)
        var batchedGameFinds = _recordedCommands
            .Where(cmd =>
                cmd.TryGetValue("find", out var coll) &&
                coll == TestCollectionName &&
                cmd.TryGetValue("filter", out var filterVal) &&
                filterVal.AsBsonDocument.TryGetValue("teamId", out var teamIdFilter) &&
                teamIdFilter.IsBsonDocument &&
                teamIdFilter.AsBsonDocument.Contains("$in"))
            .ToList();

        var singleBatch = Assert.Single(batchedGameFinds);
        var inArray = singleBatch["filter"]["teamId"]["$in"].AsBsonArray.Select(v => v.AsString).ToHashSet();
        Assert.Contains("DL-ALPHA", inArray);
        Assert.Contains("DL-BETA", inArray);
        Assert.Contains("DL-GAMMA", inArray);

        // Also assert zero single-team equality queries (`filter: { teamId: "..." }`) were issued
        var perTeamEqualityFinds = _recordedCommands
            .Where(cmd =>
                cmd.TryGetValue("find", out var coll) &&
                coll == TestCollectionName &&
                cmd.TryGetValue("filter", out var filterVal) &&
                filterVal.AsBsonDocument.TryGetValue("teamId", out var teamIdFilter) &&
                teamIdFilter.IsString)
            .ToList();
        Assert.Empty(perTeamEqualityFinds);
    }

    [Fact]
    public async Task GraphQL_AndRestEndpoints_CoexistOverSharedMongoDbState()
    {
        // Create a game via REST
        var restCreate = await _client.PostAsJsonAsync("/api/games", new GameBreakdown
        {
            TeamId = "COEXIST-VARSITY",
            Opponent = "Lincoln East",
            GameDate = new DateTime(2026, 10, 23, 19, 0, 0, DateTimeKind.Utc),
            FilmUrl = "https://youtu.be/XQidK23zSPU"
        });
        Assert.Equal(HttpStatusCode.Created, restCreate.StatusCode);
        var created = await restCreate.Content.ReadFromJsonAsync<GameBreakdown>();
        Assert.NotNull(created?.Id);

        // Tag a play via GraphQL against the REST-created game
        using var gqlTag = await PostGraphQLAsync(
            """
            mutation($gameId: String!) {
              tagPlay(
                gameId: $gameId
                input: {
                  timestampMs: 75000
                  quarter: 1
                  down: 1
                  distance: 10
                  formation: "Spread Doubles"
                  playType: "PLAY_ACTION"
                  yardsGained: 18
                }
              ) {
                play { eventId isExplosive }
              }
            }
            """,
            new { gameId = created.Id });
        Assert.False(gqlTag.RootElement.TryGetProperty("errors", out _));
        Assert.True(gqlTag.RootElement.GetProperty("data").GetProperty("tagPlay").GetProperty("play").GetProperty("isExplosive").GetBoolean());

        // Read tendencies via REST -> reflects the GraphQL play immediately
        var restTendencies = await _client.GetFromJsonAsync<List<FormationTendencyDto>>(
            "/api/teams/COEXIST-VARSITY/tendencies");
        Assert.NotNull(restTendencies);
        var only = Assert.Single(restTendencies);
        Assert.Equal("Spread Doubles", only.Formation);
        Assert.Equal("1st & 10", only.DownAndDistance);
        Assert.Equal(18, only.AvgYardsPerPlay);

        // Cascade-delete via GraphQL -> REST confirms game is gone
        using var gqlDelete = await PostGraphQLAsync(
            """
            mutation {
              deleteTeam(teamId: "COEXIST-VARSITY") { deleted deletedGamesCount }
            }
            """);
        Assert.True(gqlDelete.RootElement.GetProperty("data").GetProperty("deleteTeam").GetProperty("deleted").GetBoolean());

        var restAfter = await _client.GetFromJsonAsync<List<GameBreakdown>>("/api/games?teamId=COEXIST-VARSITY");
        Assert.NotNull(restAfter);
        Assert.Empty(restAfter);
    }
}
