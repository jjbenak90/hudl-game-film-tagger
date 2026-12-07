using HudlFilmTagger.Api.Domain;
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
}
