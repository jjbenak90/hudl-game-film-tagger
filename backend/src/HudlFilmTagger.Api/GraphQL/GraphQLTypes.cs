using HudlFilmTagger.Api.Domain;

namespace HudlFilmTagger.Api.GraphQL;

public sealed record CreateTeamInput(string TeamId, string? Name = null);

public sealed record CreateGameInput(
    string TeamId,
    string Opponent,
    DateTime GameDate,
    string Sport = "Football",
    string? FilmUrl = null);

public sealed record CustomTagInput(string Key, string Value);

public sealed record PlayEventInput(
    long TimestampMs,
    int Quarter,
    int Down,
    int Distance,
    string Formation,
    string PlayType,
    int YardsGained,
    bool IsExplosive = false,
    List<CustomTagInput>? CustomTags = null,
    string? EventId = null);

public sealed record DeleteTeamPayload(bool Deleted, long DeletedGamesCount);

public sealed record UpdateFilmUrlPayload(string GameId, string? FilmUrl);

public sealed record TagPlayPayload(PlayEvent Play, List<FormationTendencyDto> Tendencies);

public sealed record DeletePlayPayload(bool Deleted, List<FormationTendencyDto> Tendencies);
