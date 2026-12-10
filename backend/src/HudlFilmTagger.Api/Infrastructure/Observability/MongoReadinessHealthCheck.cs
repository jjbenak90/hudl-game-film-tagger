using Microsoft.Extensions.Diagnostics.HealthChecks;
using MongoDB.Bson;
using MongoDB.Driver;

namespace HudlFilmTagger.Api.Infrastructure.Observability;

public sealed class MongoReadinessHealthCheck(IMongoDatabase database) : IHealthCheck
{
    private static readonly TimeSpan ProbeTimeout = TimeSpan.FromSeconds(3);

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            using var probeCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            probeCts.CancelAfter(ProbeTimeout);

            var hello = await database.RunCommandAsync<BsonDocument>(
                new BsonDocument("hello", 1),
                cancellationToken: probeCts.Token);

            var isWritablePrimary =
                (hello.TryGetValue("isWritablePrimary", out var primaryVal) && primaryVal.IsBoolean && primaryVal.AsBoolean) ||
                (hello.TryGetValue("ismaster", out var legacyVal) && legacyVal.IsBoolean && legacyVal.AsBoolean);

            var replicaSet = hello.TryGetValue("setName", out var setNameVal) && setNameVal.IsString
                ? setNameVal.AsString
                : null;

            var data = new Dictionary<string, object>
            {
                ["isWritablePrimary"] = isWritablePrimary,
                ["mode"] = replicaSet is not null ? "replicaSet" : "standalone"
            };

            if (replicaSet is not null)
            {
                data["replicaSet"] = replicaSet;
            }

            if (hello.TryGetValue("maxWireVersion", out var wireVersion) && wireVersion.IsInt32)
            {
                data["maxWireVersion"] = wireVersion.AsInt32;
            }

            if (!isWritablePrimary)
            {
                var description = replicaSet is not null
                    ? $"MongoDB replica set '{replicaSet}' node is not a writable primary."
                    : "MongoDB node is not writable.";

                return HealthCheckResult.Unhealthy(description, data: data);
            }

            var healthyDescription = replicaSet is not null
                ? $"MongoDB replica set '{replicaSet}' primary is writable."
                : "MongoDB standalone node is writable.";

            return HealthCheckResult.Healthy(healthyDescription, data);
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy(
                "MongoDB readiness check failed.",
                ex,
                new Dictionary<string, object>
                {
                    ["isWritablePrimary"] = false
                });
        }
    }
}
