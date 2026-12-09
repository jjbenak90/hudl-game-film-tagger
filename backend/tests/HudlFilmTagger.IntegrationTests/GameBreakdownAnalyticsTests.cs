using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;
using MongoDB.Bson;
using MongoDB.Bson.Serialization;
using MongoDB.Driver;
using Testcontainers.MongoDb;

namespace HudlFilmTagger.IntegrationTests;

public sealed class GameBreakdownAnalyticsTests : IAsyncLifetime
{
    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0")
        .WithReplicaSet()
        .Build();
    private IMongoCollection<GameBreakdown> _collection = null!;
    private IMongoCollection<Team> _teamsCollection = null!;
    private GameBreakdownRepository _repo = null!;
    private TeamRepository _teamRepo = null!;

    public async Task InitializeAsync()
    {
        await _mongo.StartAsync();
        var client = new MongoClient(_mongo.GetConnectionString());
        var db = client.GetDatabase("film_tagger_test");
        _collection = db.GetCollection<GameBreakdown>("games");
        _teamsCollection = db.GetCollection<Team>("teams");
        _repo = new GameBreakdownRepository(_collection);
        _teamRepo = new TeamRepository(_teamsCollection, _collection);

        var indexer = new MongoIndexInitializer(_collection, _teamsCollection);
        await indexer.StartAsync(CancellationToken.None);
    }

    public Task DisposeAsync() => _mongo.DisposeAsync().AsTask();

    [Fact]
    public async Task MongoIndexInitializer_CreatesCompoundTeamDatePlayTypeIndex()
    {
        using var cursor = await _collection.Indexes.ListAsync();
        var indexes = await cursor.ToListAsync();

        Assert.Contains(indexes, idx => idx["name"].AsString == "ix_team_date_playtype");

        using var teamCursor = await _teamsCollection.Indexes.ListAsync();
        var teamIndexes = await teamCursor.ToListAsync();

        var uniqueTeamIndex = Assert.Single(teamIndexes, idx => idx["name"].AsString == "ux_teams_teamId");
        Assert.True(uniqueTeamIndex["unique"].AsBoolean);
    }

    [Fact]
    public async Task AggregatesFormationTendenciesByDownAccurately()
    {
        var game = new GameBreakdown
        {
            TeamId = "LINCOLN-NORTH-STAR-VARSITY",
            Opponent = "Omaha Westside",
            GameDate = new DateTime(2026, 10, 16, 19, 0, 0, DateTimeKind.Utc)
        };
        await _repo.CreateGameAsync(game);

        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 12_400,
            Quarter = 1,
            Down = 3,
            Distance = 7,
            Formation = "Trips Right",
            PlayType = "PASS",
            YardsGained = 18,
            IsExplosive = true
        });
        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 48_900,
            Quarter = 2,
            Down = 3,
            Distance = 9,
            Formation = "Trips Right",
            PlayType = "PASS",
            YardsGained = 6,
            IsExplosive = false
        });
        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 72_000,
            Quarter = 2,
            Down = 3,
            Distance = 5,
            Formation = "Trips Right",
            PlayType = "PASS",
            YardsGained = 10,
            IsExplosive = false
        });
        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 95_000,
            Quarter = 2,
            Down = 1,
            Distance = 10,
            Formation = "I-Form",
            PlayType = "RUN",
            YardsGained = 4,
            IsExplosive = false
        });

        var thirdDownTendencies = await _repo.GetFormationTendenciesAsync("LINCOLN-NORTH-STAR-VARSITY", downFilter: 3);

        Assert.Equal(2, thirdDownTendencies.Count);

        var thirdAndLong = thirdDownTendencies[0];
        Assert.Equal("Trips Right", thirdAndLong.Formation);
        Assert.Equal("PASS", thirdAndLong.PlayType);
        Assert.Equal(3, thirdAndLong.Down);
        Assert.Equal("Long (7+)", thirdAndLong.DistanceBucket);
        Assert.Equal("3rd & Long (7+)", thirdAndLong.DownAndDistance);
        Assert.Equal(2, thirdAndLong.PlayCount);
        Assert.Equal(12.0, thirdAndLong.AvgYardsPerPlay);
        Assert.Equal(1, thirdAndLong.ExplosivePlays);

        var thirdAndMedium = thirdDownTendencies[1];
        Assert.Equal("Trips Right", thirdAndMedium.Formation);
        Assert.Equal("PASS", thirdAndMedium.PlayType);
        Assert.Equal(3, thirdAndMedium.Down);
        Assert.Equal("Medium (4-6)", thirdAndMedium.DistanceBucket);
        Assert.Equal("3rd & Medium (4-6)", thirdAndMedium.DownAndDistance);
        Assert.Equal(1, thirdAndMedium.PlayCount);
        Assert.Equal(10.0, thirdAndMedium.AvgYardsPerPlay);
        Assert.Equal(0, thirdAndMedium.ExplosivePlays);
    }

    [Fact]
    public async Task GetFormationTendencies_WithoutDownFilter_GroupsAndSortsByPlayCountDescending()
    {
        var teamId = "TEAM-TENDENCIES-ALL";
        var game = new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Lincoln East",
            GameDate = new DateTime(2026, 10, 23, 19, 0, 0, DateTimeKind.Utc),
            Events =
            [
                new PlayEvent { Quarter = 1, Down = 1, Distance = 10, Formation = "I-Form", PlayType = "RUN", YardsGained = 4, IsExplosive = false },
                new PlayEvent { Quarter = 1, Down = 2, Distance = 2, Formation = "I-Form", PlayType = "RUN", YardsGained = 5, IsExplosive = false },
                new PlayEvent { Quarter = 2, Down = 3, Distance = 8, Formation = "Trips Right", PlayType = "PASS", YardsGained = 20, IsExplosive = true },
                new PlayEvent { Quarter = 3, Down = 3, Distance = 11, Formation = "Trips Right", PlayType = "PASS", YardsGained = 10, IsExplosive = false },
                new PlayEvent { Quarter = 4, Down = 3, Distance = 7, Formation = "Trips Right", PlayType = "PASS", YardsGained = 17, IsExplosive = true }
            ]
        };
        await _repo.CreateGameAsync(game);

        var tendencies = await _repo.GetFormationTendenciesAsync(teamId);

        Assert.Equal(3, tendencies.Count);
        Assert.Equal("Trips Right", tendencies[0].Formation);
        Assert.Equal("PASS", tendencies[0].PlayType);
        Assert.Equal("3rd & Long (7+)", tendencies[0].DownAndDistance);
        Assert.Equal(3, tendencies[0].PlayCount);
        Assert.Equal(15.67, tendencies[0].AvgYardsPerPlay);
        Assert.Equal(2, tendencies[0].ExplosivePlays);

        Assert.Contains(tendencies, t =>
            t.Formation == "I-Form" && t.PlayType == "RUN" && t.DownAndDistance == "1st & 10" && t.PlayCount == 1 && t.AvgYardsPerPlay == 4.0);
        Assert.Contains(tendencies, t =>
            t.Formation == "I-Form" && t.PlayType == "RUN" && t.DownAndDistance == "2nd & Short (1-3)" && t.PlayCount == 1 && t.AvgYardsPerPlay == 5.0);

        var fourthDown = await _repo.GetFormationTendenciesAsync(teamId, downFilter: 4);
        Assert.Empty(fourthDown);
    }

    [Fact]
    public async Task GetGamesAndGetById_FiltersByTeam_OrdersByDateDescending_AndHandlesInvalidIds()
    {
        var teamId = "TEAM-QUERY-TEST";
        var older = new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Millard South",
            GameDate = new DateTime(2026, 9, 11, 19, 0, 0, DateTimeKind.Utc)
        };
        var newer = new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Bellevue West",
            GameDate = new DateTime(2026, 10, 2, 19, 0, 0, DateTimeKind.Utc)
        };
        var otherTeam = new GameBreakdown
        {
            TeamId = "OTHER-TEAM",
            Opponent = "Kearney",
            GameDate = new DateTime(2026, 10, 9, 19, 0, 0, DateTimeKind.Utc)
        };

        await _repo.CreateGameAsync(older);
        await _repo.CreateGameAsync(newer);
        await _repo.CreateGameAsync(otherTeam);

        var filtered = await _repo.GetGamesAsync(teamId);
        Assert.Equal(2, filtered.Count);
        Assert.Equal("Bellevue West", filtered[0].Opponent);
        Assert.Equal("Millard South", filtered[1].Opponent);

        var fetched = await _repo.GetGameByIdAsync(newer.Id!);
        Assert.NotNull(fetched);
        Assert.Equal("Bellevue West", fetched.Opponent);

        Assert.Null(await _repo.GetGameByIdAsync("not-a-valid-object-id"));
        Assert.Null(await _repo.GetGameByIdAsync(ObjectId.GenerateNewId().ToString()));
    }

    [Fact]
    public async Task AppendAndDeletePlayEvent_UpdatesEmbeddedEvents_AndRejectsInvalidIds()
    {
        var game = new GameBreakdown
        {
            TeamId = "TEAM-EVENTS-TEST",
            Opponent = "Grand Island",
            GameDate = new DateTime(2026, 10, 30, 19, 0, 0, DateTimeKind.Utc)
        };
        await _repo.CreateGameAsync(game);

        var first = new PlayEvent
        {
            EventId = "ev-1",
            TimestampMs = 10_000,
            Quarter = 1,
            Down = 1,
            Distance = 10,
            Formation = "Spread",
            PlayType = "RUN",
            YardsGained = 5
        };
        var second = new PlayEvent
        {
            EventId = "ev-2",
            TimestampMs = 25_000,
            Quarter = 1,
            Down = 2,
            Distance = 5,
            Formation = "Spread",
            PlayType = "PASS",
            YardsGained = 19,
            IsExplosive = true,
            CustomTags = new Dictionary<string, string> { ["hashMark"] = "RIGHT" }
        };

        Assert.True(await _repo.AppendPlayEventAsync(game.Id!, first));
        Assert.True(await _repo.AppendPlayEventAsync(game.Id!, second));
        Assert.False(await _repo.AppendPlayEventAsync("invalid-id", first));
        Assert.False(await _repo.AppendPlayEventAsync(ObjectId.GenerateNewId().ToString(), first));

        Assert.True(await _repo.DeletePlayEventAsync(game.Id!, "ev-1"));
        Assert.False(await _repo.DeletePlayEventAsync(game.Id!, "ev-1"));
        Assert.False(await _repo.DeletePlayEventAsync("invalid-id", "ev-2"));

        var reloaded = await _repo.GetGameByIdAsync(game.Id!);
        Assert.NotNull(reloaded);
        var remaining = Assert.Single(reloaded.Events);
        Assert.Equal("ev-2", remaining.EventId);
        Assert.Equal("RIGHT", remaining.CustomTags["hashMark"]);
    }

    [Fact]
    public async Task SeedGamesJson_DeserializesAndAggregatesAcrossMultipleTeamsAndDowns()
    {
        var seedPath = Path.Combine(AppContext.BaseDirectory, "Data", "seed-games.json");
        Assert.True(File.Exists(seedPath), $"Expected seed file at {seedPath}");

        var rawJson = await File.ReadAllTextAsync(seedPath);
        var bsonArray = BsonSerializer.Deserialize<BsonArray>(rawJson);
        var rawDocuments = bsonArray.Select(value => value.AsBsonDocument).ToList();

        var rawCollection = _collection.Database.GetCollection<BsonDocument>(_collection.CollectionNamespace.CollectionName);
        await rawCollection.InsertManyAsync(rawDocuments);

        var games = await _repo.GetGamesAsync();
        Assert.Equal(5, games.Count);
        Assert.All(games, g =>
        {
            Assert.False(string.IsNullOrWhiteSpace(g.FilmUrl));
            Assert.NotNull(YouTubeUrlValidator.ExtractVideoId(g.FilmUrl!));
        });
        Assert.Equal(games.Count, games.Select(g => g.FilmUrl).Distinct().Count());

        var teams = games.Select(g => g.TeamId).Distinct().OrderBy(t => t).ToList();
        Assert.Equal(
            ["CREIGHTON-PREP-VARSITY", "LINCOLN-NORTH-STAR-VARSITY", "OMAHA-WESTSIDE-VARSITY"],
            teams);

        var allEvents = games.SelectMany(g => g.Events).ToList();
        Assert.Equal(34, allEvents.Count);
        Assert.Equal(allEvents.Count, allEvents.Select(e => e.EventId).Distinct().Count());
        Assert.All(games, g => Assert.Equal(DateTimeKind.Utc, g.GameDate.Kind));
        Assert.All(allEvents, e => Assert.Equal(e.YardsGained >= 15, e.IsExplosive));

        // Verify situational variety: overtime (Q5), negative yardage, zero-yard incompletion, and polymorphic tags
        Assert.Contains(allEvents, e => e.Quarter == 5);
        Assert.Contains(allEvents, e => e.YardsGained < 0);
        Assert.Contains(allEvents, e => e.YardsGained == 0);
        Assert.Contains(allEvents, e => e.CustomTags.ContainsKey("motion"));
        Assert.Contains(allEvents, e => e.CustomTags.ContainsKey("redZone"));

        // Verify cross-game situational tendency aggregation for LINCOLN-NORTH-STAR-VARSITY (2 games, 15 plays)
        var lincolnNorthTendencies = await _repo.GetFormationTendenciesAsync("LINCOLN-NORTH-STAR-VARSITY");
        var tripsRightThirdLong = Assert.Single(
            lincolnNorthTendencies,
            t => t.Formation == "Trips Right" && t.PlayType == "PASS" && t.DownAndDistance == "3rd & Long (7+)");
        Assert.Equal(3, tripsRightThirdLong.Down);
        Assert.Equal("Long (7+)", tripsRightThirdLong.DistanceBucket);
        Assert.Equal(2, tripsRightThirdLong.PlayCount);
        Assert.Equal(23.5, tripsRightThirdLong.AvgYardsPerPlay);
        Assert.Equal(2, tripsRightThirdLong.ExplosivePlays);

        var iFormFourthShort = Assert.Single(
            lincolnNorthTendencies,
            t => t.Formation == "I-Form Right" && t.PlayType == "RUN" && t.DownAndDistance == "4th & Short (1-3)");
        Assert.Equal(4, iFormFourthShort.Down);
        Assert.Equal("Short (1-3)", iFormFourthShort.DistanceBucket);
        Assert.Equal(2, iFormFourthShort.PlayCount);
        Assert.Equal(3.5, iFormFourthShort.AvgYardsPerPlay);
        Assert.Equal(0, iFormFourthShort.ExplosivePlays);

        // Verify every seeded team has plays across all 4 downs
        foreach (var team in teams)
        {
            for (var down = 1; down <= 4; down++)
            {
                var downTendencies = await _repo.GetFormationTendenciesAsync(team, downFilter: down);
                Assert.NotEmpty(downTendencies);
            }
        }
    }

    [Fact]
    public async Task DeleteTeamAsync_RollsBackGameDeletionsOnMidTransactionFailureAndCommitsAtomically()
    {
        const string teamId = "TX-ROLLBACK-VARSITY";
        const string unrelatedTeamId = "TX-KEEP-VARSITY";

        Assert.True(await _teamRepo.CreateTeamAsync(new Team { TeamId = teamId, Name = "Rollback Varsity" }));
        Assert.True(await _teamRepo.CreateTeamAsync(new Team { TeamId = unrelatedTeamId, Name = "Keep Varsity" }));

        await _repo.CreateGameAsync(new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Opponent A",
            GameDate = new DateTime(2026, 10, 10, 19, 0, 0, DateTimeKind.Utc)
        });
        await _repo.CreateGameAsync(new GameBreakdown
        {
            TeamId = teamId,
            Opponent = "Opponent B",
            GameDate = new DateTime(2026, 10, 17, 19, 0, 0, DateTimeKind.Utc)
        });
        await _repo.CreateGameAsync(new GameBreakdown
        {
            TeamId = unrelatedTeamId,
            Opponent = "Opponent C",
            GameDate = new DateTime(2026, 10, 24, 19, 0, 0, DateTimeKind.Utc)
        });

        // Simulate a failure right after games are deleted inside the transaction (before team deletion)
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            _teamRepo.DeleteTeamAsync(
                teamId,
                afterGamesDeletedHook: async (session, ct) =>
                {
                    // Inside the uncommitted transaction session, the team's games are already deleted...
                    var inTxRemaining = await _collection.CountDocumentsAsync(session, g => g.TeamId == teamId, cancellationToken: ct);
                    Assert.Equal(0, inTxRemaining);

                    // ...while outside the transaction, concurrent readers still see the intact games (MVCC isolation)
                    var outsideTxCount = await _collection.CountDocumentsAsync(g => g.TeamId == teamId, cancellationToken: ct);
                    Assert.Equal(2, outsideTxCount);

                    throw new InvalidOperationException("Simulated mid-transaction failure");
                }));

        Assert.Equal("Simulated mid-transaction failure", ex.Message);

        // After abort/rollback, BOTH games and the team record remain completely intact
        Assert.Equal(2, await _collection.CountDocumentsAsync(g => g.TeamId == teamId));
        Assert.Equal(1, await _teamsCollection.CountDocumentsAsync(t => t.TeamId == teamId));

        // Now run the normal transactional cascade delete -> commits atomically across both collections
        var (deleted, deletedGamesCount) = await _teamRepo.DeleteTeamAsync(teamId);
        Assert.True(deleted);
        Assert.Equal(2, deletedGamesCount);

        Assert.Equal(0, await _collection.CountDocumentsAsync(g => g.TeamId == teamId));
        Assert.Equal(0, await _teamsCollection.CountDocumentsAsync(t => t.TeamId == teamId));

        // Unrelated team and its game are untouched
        Assert.Equal(1, await _collection.CountDocumentsAsync(g => g.TeamId == unrelatedTeamId));
        Assert.Equal(1, await _teamsCollection.CountDocumentsAsync(t => t.TeamId == unrelatedTeamId));
    }
}
