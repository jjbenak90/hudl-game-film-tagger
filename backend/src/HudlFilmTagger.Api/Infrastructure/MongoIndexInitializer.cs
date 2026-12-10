using HudlFilmTagger.Api.Domain;
using MongoDB.Driver;

namespace HudlFilmTagger.Api.Infrastructure;

public sealed class MongoIndexInitializer(
    IMongoCollection<GameBreakdown> games,
    IMongoCollection<Team>? teams = null,
    ILogger<MongoIndexInitializer>? logger = null) : IHostedService
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromSeconds(5);

    public async Task StartAsync(CancellationToken ct)
    {
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            if (logger is not null)
            {
                timeoutCts.CancelAfter(StartupTimeout);
            }

            var token = timeoutCts.Token;
            var compoundIndex = new CreateIndexModel<GameBreakdown>(
                Builders<GameBreakdown>.IndexKeys
                    .Ascending(g => g.TeamId)
                    .Descending(g => g.GameDate)
                    .Ascending("events.playType"),
                new CreateIndexOptions { Name = "ix_team_date_playtype" }
            );

            await games.Indexes.CreateOneAsync(compoundIndex, cancellationToken: token);

            if (teams is not null)
            {
                var uniqueTeamIdIndex = new CreateIndexModel<Team>(
                    Builders<Team>.IndexKeys.Ascending(t => t.TeamId),
                    new CreateIndexOptions { Name = "ux_teams_teamId", Unique = true }
                );

                await teams.Indexes.CreateOneAsync(uniqueTeamIdIndex, cancellationToken: token);
            }
        }
        catch (Exception ex) when (logger is not null && !ct.IsCancellationRequested)
        {
            logger.LogWarning(
                ex,
                "Deferred MongoDB index initialization because MongoDB was unavailable at startup.");
        }
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}