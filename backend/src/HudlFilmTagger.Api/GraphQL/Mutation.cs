using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure;
using HudlFilmTagger.Api.Infrastructure.Observability;

namespace HudlFilmTagger.Api.GraphQL;

public sealed class Mutation
{
    public async Task<Team> CreateTeamAsync(
        CreateTeamInput input,
        [Service] TeamRepository teamRepo,
        CancellationToken ct)
    {
        var trimmedTeamId = input.TeamId?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmedTeamId))
        {
            throw CreateError("Team ID is required.", "BAD_USER_INPUT");
        }

        var trimmedName = string.IsNullOrWhiteSpace(input.Name) ? trimmedTeamId : input.Name.Trim();
        var team = new Team
        {
            TeamId = trimmedTeamId,
            Name = trimmedName,
            CreatedAt = DateTime.UtcNow
        };

        var created = await teamRepo.CreateTeamAsync(team, ct);
        if (!created)
        {
            throw CreateError($"Team '{trimmedTeamId}' already exists.", "CONFLICT");
        }

        return team;
    }

    public async Task<DeleteTeamPayload> DeleteTeamAsync(
        string teamId,
        [Service] TeamRepository teamRepo,
        CancellationToken ct)
    {
        var (deleted, deletedGamesCount) = await teamRepo.DeleteTeamAsync(teamId, ct);
        if (deleted)
        {
            FilmTaggerTelemetry.RecordTeamDeleted(deletedGamesCount, "graphql");
        }
        return new DeleteTeamPayload(deleted, deletedGamesCount);
    }

    public async Task<GameBreakdown> CreateGameAsync(
        CreateGameInput input,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(input.TeamId) || string.IsNullOrWhiteSpace(input.Opponent))
        {
            throw CreateError("Team ID and Opponent are required.", "BAD_USER_INPUT");
        }

        if (!YouTubeUrlValidator.TryNormalize(input.FilmUrl, out var normalizedFilmUrl))
        {
            throw CreateError("Enter a valid YouTube URL or 11-character video ID.", "BAD_USER_INPUT");
        }

        var game = new GameBreakdown
        {
            TeamId = input.TeamId.Trim(),
            Opponent = input.Opponent.Trim(),
            GameDate = input.GameDate,
            Sport = string.IsNullOrWhiteSpace(input.Sport) ? "Football" : input.Sport.Trim(),
            FilmUrl = normalizedFilmUrl,
            Events = []
        };

        await gameRepo.CreateGameAsync(game, ct);
        return game;
    }

    public Task<bool> DeleteGameAsync(
        string gameId,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct) =>
        gameRepo.DeleteGameAsync(gameId, ct);

    public async Task<UpdateFilmUrlPayload> UpdateGameFilmUrlAsync(
        string gameId,
        string? filmUrl,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct)
    {
        if (!YouTubeUrlValidator.TryNormalize(filmUrl, out var normalizedFilmUrl))
        {
            throw CreateError("Enter a valid YouTube URL or 11-character video ID.", "BAD_USER_INPUT");
        }

        var updated = await gameRepo.UpdateFilmUrlAsync(gameId, normalizedFilmUrl, ct);
        if (!updated)
        {
            throw CreateError($"Game '{gameId}' was not found.", "NOT_FOUND");
        }

        return new UpdateFilmUrlPayload(gameId, normalizedFilmUrl);
    }

    public async Task<TagPlayPayload> TagPlayAsync(
        string gameId,
        PlayEventInput input,
        int? downFilter,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct)
    {
        var game = await gameRepo.GetGameByIdAsync(gameId, ct)
            ?? throw CreateError($"Game '{gameId}' was not found.", "NOT_FOUND");

        var customTags = new Dictionary<string, string>();
        if (input.CustomTags is not null)
        {
            foreach (var tag in input.CustomTags)
            {
                var key = tag.Key?.Trim();
                var value = tag.Value?.Trim();
                if (!string.IsNullOrWhiteSpace(key) && !string.IsNullOrWhiteSpace(value))
                {
                    customTags[key] = value;
                }
            }
        }

        var playEvent = new PlayEvent
        {
            EventId = string.IsNullOrWhiteSpace(input.EventId)
                ? Guid.NewGuid().ToString("N")
                : input.EventId.Trim(),
            TimestampMs = input.TimestampMs,
            Quarter = input.Quarter,
            Down = input.Down,
            Distance = input.Distance,
            Formation = string.IsNullOrWhiteSpace(input.Formation) ? "Unknown" : input.Formation.Trim(),
            PlayType = input.PlayType,
            YardsGained = input.YardsGained,
            IsExplosive = input.IsExplosive || input.YardsGained >= 15,
            CustomTags = customTags
        };

        var appended = await gameRepo.AppendPlayEventAsync(gameId, playEvent, ct);
        if (!appended)
        {
            throw CreateError($"Game '{gameId}' was not found.", "NOT_FOUND");
        }

        FilmTaggerTelemetry.RecordPlayTagged(playEvent.PlayType, playEvent.IsExplosive, "graphql");
        var tendencies = await gameRepo.GetFormationTendenciesAsync(game.TeamId, downFilter, ct);
        return new TagPlayPayload(playEvent, tendencies);
    }

    public async Task<DeletePlayPayload> DeletePlayAsync(
        string gameId,
        string eventId,
        int? downFilter,
        [Service] GameBreakdownRepository gameRepo,
        CancellationToken ct)
    {
        var game = await gameRepo.GetGameByIdAsync(gameId, ct);
        if (game is null)
        {
            return new DeletePlayPayload(false, []);
        }

        var deleted = await gameRepo.DeletePlayEventAsync(gameId, eventId, ct);
        if (deleted)
        {
            FilmTaggerTelemetry.RecordPlayDeleted("graphql");
        }
        var tendencies = await gameRepo.GetFormationTendenciesAsync(game.TeamId, downFilter, ct);
        return new DeletePlayPayload(deleted, tendencies);
    }

    private static GraphQLException CreateError(string message, string code) =>
        new(ErrorBuilder.New().SetMessage(message).SetCode(code).Build());
}
