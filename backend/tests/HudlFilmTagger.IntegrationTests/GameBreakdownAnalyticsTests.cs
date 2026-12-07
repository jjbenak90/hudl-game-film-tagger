using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;
using MongoDB.Driver;
using Testcontainers.MongoDb;
using Xunit;

namespace HudlFilmTagger.IntegrationTests;

public sealed class GameBreakdownAnalyticsTests : IAsyncLifetime
{
    private readonly MongoDbContainer _mongo = new MongoDbBuilder("mongo:7.0").Build();
    private IMongoCollection<GameBreakdown> _collection = null!;
    private GameBreakdownRepository _repo = null!;

    public async Task InitializeAsync()
    {
        await _mongo.StartAsync();
        var client = new MongoClient(_mongo.GetConnectionString());
        var db = client.GetDatabase("film_tagger_test");
        _collection = db.GetCollection<GameBreakdown>("games");
        _repo = new GameBreakdownRepository(_collection);

        var indexer = new MongoIndexInitializer(_collection);
        await indexer.StartAsync(CancellationToken.None);
    }

    public Task DisposeAsync() => _mongo.DisposeAsync().AsTask();

    [Fact]
    public async Task AggregatesFormationTendenciesByDownAccurately()
    {
        var game = new GameBreakdown
        {
            TeamId = "LINCOLN-NORTH-VARSITY",
            Opponent = "Omaha Westside",
            GameDate = new DateTime(2026, 10, 16, 19, 0, 0, DateTimeKind.Utc)
        };
        await _repo.CreateGameAsync(game);

        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 12_400, Quarter = 1, Down = 3, Distance = 7,
            Formation = "Trips Right", PlayType = "PASS", YardsGained = 18, IsExplosive = true
        });
        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 48_900, Quarter = 2, Down = 3, Distance = 5,
            Formation = "Trips Right", PlayType = "PASS", YardsGained = 6, IsExplosive = false
        });
        await _repo.AppendPlayEventAsync(game.Id!, new PlayEvent
        {
            TimestampMs = 95_000, Quarter = 2, Down = 1, Distance = 10,
            Formation = "I-Form", PlayType = "RUN", YardsGained = 4, IsExplosive = false
        });

        var thirdDownTendencies = await _repo.GetFormationTendenciesAsync("LINCOLN-NORTH-VARSITY", downFilter: 3);

        var top = Assert.Single(thirdDownTendencies);
        Assert.Equal("Trips Right", top.Formation);
        Assert.Equal("PASS", top.PlayType);
        Assert.Equal(2, top.PlayCount);
        Assert.Equal(12.0, top.AvgYardsPerPlay);
        Assert.Equal(1, top.ExplosivePlays);
    }
}