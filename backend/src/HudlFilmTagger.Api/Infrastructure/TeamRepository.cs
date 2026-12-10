using System.Text.RegularExpressions;
using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure.Observability;
using MongoDB.Bson;
using MongoDB.Driver;

namespace HudlFilmTagger.Api.Infrastructure;

public sealed class TeamRepository(
    IMongoCollection<Team> teams,
    IMongoCollection<GameBreakdown> games)
{
    public async Task<List<Team>> GetTeamsAsync(CancellationToken ct = default)
    {
        var storedTeams = await teams.Find(Builders<Team>.Filter.Empty)
            .ToListAsync(ct);

        var knownIds = new HashSet<string>(
            storedTeams.Select(t => t.TeamId),
            StringComparer.OrdinalIgnoreCase);

        var gameTeamIds = await games.Distinct(g => g.TeamId, Builders<GameBreakdown>.Filter.Empty)
            .ToListAsync(ct);

        foreach (var teamId in gameTeamIds)
        {
            if (!string.IsNullOrWhiteSpace(teamId) && knownIds.Add(teamId))
            {
                storedTeams.Add(new Team
                {
                    TeamId = teamId,
                    Name = teamId
                });
            }
        }

        return storedTeams
            .OrderBy(t => t.TeamId, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<bool> CreateTeamAsync(Team team, CancellationToken ct = default)
    {
        var existingTeams = await GetTeamsAsync(ct);
        if (existingTeams.Any(t => string.Equals(t.TeamId, team.TeamId, StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }

        try
        {
            await teams.InsertOneAsync(team, cancellationToken: ct);
            return true;
        }
        catch (MongoWriteException ex) when (ex.WriteError?.Category == ServerErrorCategory.DuplicateKey)
        {
            return false;
        }
    }

    public Task<(bool Deleted, long DeletedGamesCount)> DeleteTeamAsync(
        string teamId,
        CancellationToken ct = default) =>
        DeleteTeamAsync(teamId, afterGamesDeletedHook: null, ct);

    internal async Task<(bool Deleted, long DeletedGamesCount)> DeleteTeamAsync(
        string teamId,
        Func<IClientSessionHandle, CancellationToken, Task>? afterGamesDeletedHook,
        CancellationToken ct = default)
    {
        var trimmed = teamId.Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
        {
            return (false, 0);
        }

        var pattern = new BsonRegularExpression($"^{Regex.Escape(trimmed)}$", "i");
        var teamFilter = Builders<Team>.Filter.Regex(t => t.TeamId, pattern);
        var gameFilter = Builders<GameBreakdown>.Filter.Regex(g => g.TeamId, pattern);

        using var activity = FilmTaggerTelemetry.ActivitySource.StartActivity("mongodb.delete_team_transaction");
        activity?.SetTag("team.id", trimmed);

        using var session = await teams.Database.Client.StartSessionAsync(cancellationToken: ct);
        var outcome = await session.WithTransactionAsync(async (s, token) =>
        {
            var gamesResult = await games.DeleteManyAsync(s, gameFilter, cancellationToken: token);

            if (afterGamesDeletedHook is not null)
            {
                await afterGamesDeletedHook(s, token);
            }

            var teamResult = await teams.DeleteManyAsync(s, teamFilter, cancellationToken: token);
            return (teamResult.DeletedCount > 0 || gamesResult.DeletedCount > 0, gamesResult.DeletedCount);
        }, cancellationToken: ct);

        activity?.SetTag("team.deleted", outcome.Item1);
        activity?.SetTag("deleted.games.count", outcome.Item2);
        return outcome;
    }
}
