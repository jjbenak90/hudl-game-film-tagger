using System.Diagnostics;
using System.Text.RegularExpressions;

namespace HudlFilmTagger.Api.Infrastructure.Observability;

public sealed partial class CorrelationIdMiddleware(
    RequestDelegate next,
    ILogger<CorrelationIdMiddleware> logger)
{
    public const string HeaderName = "X-Correlation-Id";
    public const string HttpContextItemKey = "CorrelationId";

    [GeneratedRegex("^[a-zA-Z0-9._:-]{1,128}$", RegexOptions.CultureInvariant)]
    private static partial Regex SafeCorrelationIdPattern();

    public async Task InvokeAsync(HttpContext context)
    {
        var correlationId = ResolveCorrelationId(context);
        context.TraceIdentifier = correlationId;
        context.Items[HttpContextItemKey] = correlationId;

        var activity = Activity.Current;
        activity?.SetTag("correlation.id", correlationId);
        activity?.SetBaggage("correlation.id", correlationId);

        context.Response.OnStarting(() =>
        {
            context.Response.Headers[HeaderName] = correlationId;
            return Task.CompletedTask;
        });

        var traceId = activity?.TraceId.ToString() ?? string.Empty;
        var spanId = activity?.SpanId.ToString() ?? string.Empty;

        using var scope = logger.BeginScope(new Dictionary<string, object>
        {
            ["CorrelationId"] = correlationId,
            ["TraceId"] = traceId,
            ["SpanId"] = spanId
        });

        var startedAt = Stopwatch.GetTimestamp();
        await next(context);
        var elapsedMs = Math.Round(Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds, 2);

        var path = context.Request.Path.Value ?? "/";
        var statusCode = context.Response.StatusCode;
        var isHealthProbe = path.StartsWith("/health", StringComparison.OrdinalIgnoreCase);

        if (statusCode >= StatusCodes.Status500InternalServerError)
        {
            logger.LogWarning(
                "HTTP {Method} {Path} responded {StatusCode} in {ElapsedMs} ms",
                context.Request.Method,
                path,
                statusCode,
                elapsedMs);
        }
        else if (isHealthProbe)
        {
            logger.LogDebug(
                "HTTP {Method} {Path} responded {StatusCode} in {ElapsedMs} ms",
                context.Request.Method,
                path,
                statusCode,
                elapsedMs);
        }
        else
        {
            logger.LogInformation(
                "HTTP {Method} {Path} responded {StatusCode} in {ElapsedMs} ms",
                context.Request.Method,
                path,
                statusCode,
                elapsedMs);
        }
    }

    internal static string ResolveCorrelationId(HttpContext context)
    {
        if (context.Request.Headers.TryGetValue(HeaderName, out var headerValues))
        {
            var candidate = headerValues.ToString().Trim();
            if (SafeCorrelationIdPattern().IsMatch(candidate))
            {
                return candidate;
            }
        }

        if (Activity.Current is { TraceId: var traceId } && traceId != default)
        {
            return traceId.ToString();
        }

        return Guid.NewGuid().ToString("N");
    }
}
