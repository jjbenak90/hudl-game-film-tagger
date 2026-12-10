using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace HudlFilmTagger.Api.Infrastructure.Observability;

public static class FilmTaggerTelemetry
{
    public const string ServiceName = "HudlFilmTagger.Api";
    public const string ActivitySourceName = "HudlFilmTagger.Api";
    public const string MeterName = "HudlFilmTagger.Api";
    public const string MongoDiagnosticsSourceName = "MongoDB.Driver.Core.Extensions.DiagnosticSources";

    public static readonly ActivitySource ActivitySource = new(ActivitySourceName, "1.0.0");
    public static readonly Meter Meter = new(MeterName, "1.0.0");

    private static readonly Counter<long> PlaysTaggedCounter = Meter.CreateCounter<long>(
        name: "film_tagger.plays.tagged",
        unit: "{play}",
        description: "Total number of play events tagged across REST and GraphQL.");

    private static readonly Counter<long> PlaysDeletedCounter = Meter.CreateCounter<long>(
        name: "film_tagger.plays.deleted",
        unit: "{play}",
        description: "Total number of play events deleted across REST and GraphQL.");

    private static readonly Counter<long> TeamsDeletedCounter = Meter.CreateCounter<long>(
        name: "film_tagger.teams.deleted",
        unit: "{team}",
        description: "Total number of teams cascade-deleted via MongoDB transactions.");

    private static readonly Histogram<double> TendenciesQueryDurationMs = Meter.CreateHistogram<double>(
        name: "film_tagger.tendencies.query.duration",
        unit: "ms",
        description: "MongoDB formation-tendency aggregation pipeline duration in milliseconds.");

    private static readonly Histogram<int> DataLoaderBatchSize = Meter.CreateHistogram<int>(
        name: "film_tagger.dataloader.batch.size",
        unit: "{team}",
        description: "Number of team IDs batched into a single MongoDB $in query by GamesByTeamDataLoader.");

    public static void RecordPlayTagged(string playType, bool isExplosive, string transport) =>
        PlaysTaggedCounter.Add(
            1,
            new KeyValuePair<string, object?>("play.type", playType),
            new KeyValuePair<string, object?>("is.explosive", isExplosive),
            new KeyValuePair<string, object?>("transport", transport));

    public static void RecordPlayDeleted(string transport) =>
        PlaysDeletedCounter.Add(
            1,
            new KeyValuePair<string, object?>("transport", transport));

    public static void RecordTeamDeleted(long deletedGamesCount, string transport) =>
        TeamsDeletedCounter.Add(
            1,
            new KeyValuePair<string, object?>("deleted.games.count", deletedGamesCount),
            new KeyValuePair<string, object?>("transport", transport));

    public static void RecordTendenciesQueryDuration(double elapsedMs, bool hasDownFilter) =>
        TendenciesQueryDurationMs.Record(
            elapsedMs,
            new KeyValuePair<string, object?>("has.down_filter", hasDownFilter));

    public static void RecordDataLoaderBatchSize(int batchSize) =>
        DataLoaderBatchSize.Record(batchSize);
}
