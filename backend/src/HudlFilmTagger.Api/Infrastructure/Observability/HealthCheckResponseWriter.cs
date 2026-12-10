using System.Text.Json;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace HudlFilmTagger.Api.Infrastructure.Observability;

public static class HealthCheckResponseWriter
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public static Task WriteResponseAsync(HttpContext context, HealthReport report, string probeName)
    {
        context.Response.ContentType = "application/json; charset=utf-8";

        var overallStatus = report.Status switch
        {
            HealthStatus.Healthy => "healthy",
            HealthStatus.Degraded => "degraded",
            _ => "unhealthy"
        };

        var checks = new Dictionary<string, object?>(StringComparer.Ordinal);
        string? firstError = null;

        foreach (var (name, entry) in report.Entries)
        {
            var entryStatus = entry.Status switch
            {
                HealthStatus.Healthy => "healthy",
                HealthStatus.Degraded => "degraded",
                _ => "unhealthy"
            };

            var entryError = entry.Exception?.Message
                ?? (entry.Status == HealthStatus.Unhealthy ? entry.Description : null);

            firstError ??= entryError;

            checks[name] = new
            {
                status = entryStatus,
                durationMs = Math.Round(entry.Duration.TotalMilliseconds, 2),
                description = entry.Description,
                error = entryError,
                data = entry.Data.Count > 0 ? entry.Data : null
            };
        }

        var payload = new
        {
            status = overallStatus,
            probe = probeName,
            timestampUtc = DateTimeOffset.UtcNow,
            totalDurationMs = Math.Round(report.TotalDuration.TotalMilliseconds, 2),
            error = firstError,
            checks
        };

        return context.Response.WriteAsync(JsonSerializer.Serialize(payload, SerializerOptions));
    }
}
