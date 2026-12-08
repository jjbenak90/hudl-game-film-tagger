using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace HudlFilmTagger.Api.Domain;

public sealed class GameBreakdown
{
    [BsonId]
    [BsonRepresentation(BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("teamId")]
    public string TeamId { get; set; } = string.Empty;

    [BsonElement("opponent")]
    public string Opponent { get; set; } = string.Empty;

    [BsonElement("gameDate")]
    public DateTime GameDate { get; set; }

    [BsonElement("sport")]
    public string Sport { get; set; } = "Football";

    [BsonElement("filmUrl")]
    public string? FilmUrl { get; set; }

    [BsonElement("events")]
    public List<PlayEvent> Events { get; set; } = [];
}

public sealed class PlayEvent
{
    [BsonElement("eventId")]
    public string EventId { get; set; } = Guid.NewGuid().ToString("N");

    [BsonElement("timestampMs")]
    public long TimestampMs { get; set; }

    [BsonElement("quarter")]
    public int Quarter { get; set; }

    [BsonElement("down")]
    public int Down { get; set; }

    [BsonElement("distance")]
    public int Distance { get; set; }

    [BsonElement("formation")]
    public string Formation { get; set; } = string.Empty;

    [BsonElement("playType")]
    public string PlayType { get; set; } = string.Empty; // e.g. "RUN", "PASS", "PLAY_ACTION"

    [BsonElement("yardsGained")]
    public int YardsGained { get; set; }

    [BsonElement("isExplosive")]
    public bool IsExplosive { get; set; }

    // Polymorphic sport/coach tags (e.g., hashMark, personnelPackage, coverageShell)
    [BsonElement("customTags")]
    public Dictionary<string, string> CustomTags { get; set; } = [];
}

public sealed record FormationTendencyDto(
    string Formation,
    string PlayType,
    int Down,
    string DistanceBucket,
    string DownAndDistance,
    int PlayCount,
    double AvgYardsPerPlay,
    int ExplosivePlays
);

public sealed record UpdateFilmUrlRequest(string? FilmUrl);