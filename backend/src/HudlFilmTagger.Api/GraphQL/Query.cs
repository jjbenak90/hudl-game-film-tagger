using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;

namespace HudlFilmTagger.Api.GraphQL;

public sealed class Query
{
    public Task<List<Team>> GetTeamsAsync(
        [Service] TeamRepository teamRepo,
        CancellationToken ct) =>
        teamRepo.GetTeamsAsync(ct);

    public Task<List<GameBreakdown>> GetGamesAsync(
        string? teamId,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct) =>
        gameRepo.GetGamesAsync(teamId, ct);

    public Task<GameBreakdown?> GetGameAsync(
        string id,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct) =>
        gameRepo.GetGameByIdAsync(id, ct);

    public Task<List<FormationTendencyDto>> GetTeamTendenciesAsync(
        string teamId,
        int? down,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct) =>
        gameRepo.GetFormationTendenciesAsync(teamId, down, ct);
}
