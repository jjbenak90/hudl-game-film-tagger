using HudlFilmTagger.Api.Domain;
using MongoDB.Driver;
using Microsoft.Extensions.Hosting;

namespace HudlFilmTagger.Api.Infrastructure;

public sealed class MongoIndexInitializer(IMongoCollection<GameBreakdown> games) : IHostedService
{
    public async Task StartAsync(CancellationToken ct)
    {
        var compoundIndex = new CreateIndexModel<GameBreakdown>(
            Builders<GameBreakdown>.IndexKeys
                .Ascending(g => g.TeamId)
                .Descending(g => g.GameDate)
                .Ascending("events.playType"),
            new CreateIndexOptions { Name = "ix_team_date_playtype" }
        );

        await games.Indexes.CreateOneAsync(compoundIndex, cancellationToken: ct);
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}