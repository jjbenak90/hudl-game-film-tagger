using HudlFilmTagger.Api.Domain;

namespace HudlFilmTagger.Api.GraphQL;

[ExtendObjectType(typeof(Team))]
public sealed class TeamTypeExtensions
{
    public async Task<IReadOnlyList<GameBreakdown>> GetGamesAsync(
        [Parent] Team team,
        GamesByTeamDataLoader dataLoader,
        CancellationToken ct) =>
        await dataLoader.LoadAsync(team.TeamId, ct) ?? [];
}
