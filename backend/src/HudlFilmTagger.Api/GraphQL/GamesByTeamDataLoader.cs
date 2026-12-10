using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;

namespace HudlFilmTagger.Api.GraphQL;

public sealed class GamesByTeamDataLoader(
    GameBreakdownRepository repository,
    IBatchScheduler batchScheduler,
    DataLoaderOptions options)
    : BatchDataLoader<string, IReadOnlyList<GameBreakdown>>(batchScheduler, options)
{
    protected override async Task<IReadOnlyDictionary<string, IReadOnlyList<GameBreakdown>>> LoadBatchAsync(
        IReadOnlyList<string> keys,
        CancellationToken cancellationToken) =>
        await repository.GetGamesByTeamIdsAsync(keys, cancellationToken);
}
