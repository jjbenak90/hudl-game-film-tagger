using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace HudlFilmTagger.Api.Domain;

public sealed class Team
{
    [BsonId]
    [BsonRepresentation(BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("teamId")]
    public string TeamId { get; set; } = string.Empty;

    [BsonElement("name")]
    public string Name { get; set; } = string.Empty;

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed record CreateTeamRequest(string TeamId, string? Name = null);
