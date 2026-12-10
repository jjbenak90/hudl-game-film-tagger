using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;
using MongoDB.Driver;
using Testcontainers.MongoDb;

namespace HudlFilmTagger.IntegrationTests;

public sealed class SeedMongoScriptTests : IAsyncLifetime
{
    private const string SeedDatabaseName = "film_tagger_seed_test";

    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0")
        .WithReplicaSet()
        .Build();
    private GameBreakdownRepository _gameRepo = null!;
    private TeamRepository _teamRepo = null!;

    public async Task InitializeAsync()
    {
        await _mongo.StartAsync();

        var dataDir = Path.Combine(AppContext.BaseDirectory, "Data");
        await _mongo.CopyAsync(await File.ReadAllBytesAsync(Path.Combine(dataDir, "seed-games.json")), "/seed/seed-games.json");
        await _mongo.CopyAsync(await File.ReadAllBytesAsync(Path.Combine(dataDir, "seed-mongo.js")), "/seed/seed-mongo.js");

        var client = new MongoClient(_mongo.GetConnectionString());
        var db = client.GetDatabase(SeedDatabaseName);
        var games = db.GetCollection<GameBreakdown>("games");
        var teams = db.GetCollection<Team>("teams");
        _gameRepo = new GameBreakdownRepository(games);
        _teamRepo = new TeamRepository(teams, games);
    }

    public Task DisposeAsync() => _mongo.DisposeAsync().AsTask();

    [Fact]
    public async Task SeedMongoScript_SeedsReplicaSetGamesAndTeamsIdempotently()
    {
        var firstRun = await RunSeedScriptAsync();
        Assert.True(firstRun.ExitCode == 0, $"First seed run failed (exit {firstRun.ExitCode}): {firstRun.Stderr}\n{firstRun.Stdout}");
        Assert.Contains($"Seeded 5 game(s) into {SeedDatabaseName}.games", firstRun.Stdout);
        Assert.Contains($"Seeded 3 team(s) into {SeedDatabaseName}.teams", firstRun.Stdout);

        var games = await _gameRepo.GetGamesAsync();
        var teams = await _teamRepo.GetTeamsAsync();

        Assert.Equal(5, games.Count);
        Assert.Equal(34, games.Sum(g => g.Events.Count));
        Assert.Contains(games, g => g.TeamId == "LINCOLN-NORTH-STAR-VARSITY" && g.Opponent == "Omaha Westside");
        Assert.All(games, g =>
        {
            Assert.False(string.IsNullOrWhiteSpace(g.Id));
            Assert.NotEqual(default, g.GameDate);
            Assert.Equal("Football", g.Sport);
        });

        Assert.Equal(3, teams.Count);
        Assert.Equal(
            ["CREIGHTON-PREP-VARSITY", "LINCOLN-NORTH-STAR-VARSITY", "OMAHA-WESTSIDE-VARSITY"],
            teams.Select(t => t.TeamId).ToArray());
        Assert.Contains(teams, t => t.TeamId == "OMAHA-WESTSIDE-VARSITY" && t.Name == "Omaha Westside Varsity");

        // Re-running seed-mongo.js must be idempotent and skip both collections.
        var secondRun = await RunSeedScriptAsync();
        Assert.True(secondRun.ExitCode == 0, $"Second seed run failed (exit {secondRun.ExitCode}): {secondRun.Stderr}\n{secondRun.Stdout}");
        Assert.Contains($"{SeedDatabaseName}.games already contains documents; skipping game seed.", secondRun.Stdout);
        Assert.Contains($"{SeedDatabaseName}.teams already contains documents; skipping team seed.", secondRun.Stdout);

        Assert.Equal(5, (await _gameRepo.GetGamesAsync()).Count);
        Assert.Equal(3, (await _teamRepo.GetTeamsAsync()).Count);
    }

    private Task<DotNet.Testcontainers.Containers.ExecResult> RunSeedScriptAsync()
    {
        var command =
            $"MONGO_INITDB_DATABASE={SeedDatabaseName} " +
            "SEED_GAMES_PATH=/seed/seed-games.json " +
            $"mongosh 'mongodb://{MongoDbBuilder.DefaultUsername}:{MongoDbBuilder.DefaultPassword}@127.0.0.1:27017/{SeedDatabaseName}?authSource=admin' " +
            "--quiet --file /seed/seed-mongo.js";

        return _mongo.ExecAsync(["/bin/sh", "-c", command]);
    }
}
