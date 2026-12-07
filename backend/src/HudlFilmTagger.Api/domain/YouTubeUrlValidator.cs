using System.Text.RegularExpressions;
using System.Web;

namespace HudlFilmTagger.Api.Domain;

public static partial class YouTubeUrlValidator
{
    [GeneratedRegex("^[a-zA-Z0-9_-]{11}$", RegexOptions.CultureInvariant)]
    private static partial Regex VideoIdRegex();

    public static bool TryNormalize(string? input, out string? normalizedUrl)
    {
        if (string.IsNullOrWhiteSpace(input))
        {
            normalizedUrl = null;
            return true;
        }

        var videoId = ExtractVideoId(input.Trim());
        if (videoId is null)
        {
            normalizedUrl = null;
            return false;
        }

        normalizedUrl = $"https://www.youtube.com/watch?v={videoId}";
        return true;
    }

    public static string? ExtractVideoId(string input)
    {
        if (VideoIdRegex().IsMatch(input))
        {
            return input;
        }

        if (!Uri.TryCreate(input, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return null;
        }

        var host = uri.Host.ToLowerInvariant();
        if (host is "youtu.be" or "www.youtu.be")
        {
            var id = uri.AbsolutePath.Trim('/');
            return VideoIdRegex().IsMatch(id) ? id : null;
        }

        if (host is "youtube.com" or "www.youtube.com" or "m.youtube.com" or "youtube-nocookie.com" or "www.youtube-nocookie.com")
        {
            var query = HttpUtility.ParseQueryString(uri.Query);
            var watchId = query["v"];
            if (!string.IsNullOrEmpty(watchId) && VideoIdRegex().IsMatch(watchId))
            {
                return watchId;
            }

            var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
            for (var i = 0; i < segments.Length - 1; i++)
            {
                if ((segments[i].Equals("embed", StringComparison.OrdinalIgnoreCase) ||
                     segments[i].Equals("shorts", StringComparison.OrdinalIgnoreCase)) &&
                    VideoIdRegex().IsMatch(segments[i + 1]))
                {
                    return segments[i + 1];
                }
            }
        }

        return null;
    }
}
