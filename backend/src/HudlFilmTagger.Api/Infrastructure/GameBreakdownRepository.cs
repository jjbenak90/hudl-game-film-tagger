using HudlFilmTagger.Api.Domain;
using MongoDB.Bson;
using MongoDB.Driver;

namespace HudlFilmTagger.Api.Infrastructure;

public sealed class GameBreakdownRepository(IMongoCollection<GameBreakdown> games)
{
    public Task CreateGameAsync(GameBreakdown game, CancellationToken ct = default) =>
        games.InsertOneAsync(game, cancellationToken: ct);

    public Task<List<GameBreakdown>> GetGamesAsync(string? teamId = null, CancellationToken ct = default)
    {
        var filter = string.IsNullOrWhiteSpace(teamId)
            ? Builders<GameBreakdown>.Filter.Empty
            : Builders<GameBreakdown>.Filter.Eq(g => g.TeamId, teamId);

        return games.Find(filter)
            .SortByDescending(g => g.GameDate)
            .ToListAsync(ct);
    }

    public async Task<GameBreakdown?> GetGameByIdAsync(string gameId, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return null;
        }

        return await games.Find(g => g.Id == gameId).FirstOrDefaultAsync(ct);
    }

    public async Task<bool> UpdateFilmUrlAsync(string gameId, string? filmUrl, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return false;
        }

        var filter = Builders<GameBreakdown>.Filter.Eq(g => g.Id, gameId);
        var update = Builders<GameBreakdown>.Update.Set(g => g.FilmUrl, filmUrl);

        var result = await games.UpdateOneAsync(filter, update, cancellationToken: ct);
        return result.MatchedCount == 1;
    }

    public async Task<bool> AppendPlayEventAsync(string gameId, PlayEvent playEvent, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return false;
        }

        var filter = Builders<GameBreakdown>.Filter.Eq(g => g.Id, gameId);
        var update = Builders<GameBreakdown>.Update.Push(g => g.Events, playEvent);

        var result = await games.UpdateOneAsync(filter, update, cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public async Task<bool> DeletePlayEventAsync(string gameId, string eventId, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return false;
        }

        var filter = Builders<GameBreakdown>.Filter.Eq(g => g.Id, gameId);
        var update = Builders<GameBreakdown>.Update.PullFilter(g => g.Events, e => e.EventId == eventId);

        var result = await games.UpdateOneAsync(filter, update, cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public async Task<List<FormationTendencyDto>> GetFormationTendenciesAsync(
        string teamId,
        int? downFilter = null,
        CancellationToken ct = default)
    {
        var matchConditions = new BsonDocument { { "teamId", teamId } };
        var unwindMatch = new BsonDocument();
        if (downFilter.HasValue)
        {
            unwindMatch.Add("events.down", downFilter.Value);
        }

        var pipeline = games.Aggregate()
            .Match(matchConditions)
            .Unwind<GameBreakdown, BsonDocument>(g => g.Events);

        if (unwindMatch.ElementCount > 0)
        {
            pipeline = pipeline.Match(unwindMatch);
        }

        var results = await pipeline
            .Group(new BsonDocument
            {
                { "_id", new BsonDocument
                    {
                        { "formation", "$events.formation" },
                        { "playType", "$events.playType" }
                    }
                },
                { "PlayCount", new BsonDocument("$sum", 1) },
                { "AvgYardsPerPlay", new BsonDocument("$avg", "$events.yardsGained") },
                { "ExplosivePlays", new BsonDocument("$sum", new BsonDocument("$cond", new BsonArray
                    {
                        "$events.isExplosive", 1, 0
                    }))
                }
            })
            .Project(new BsonDocument
            {
                { "_id", 0 },
                { "Formation", "$_id.formation" },
                { "PlayType", "$_id.playType" },
                { "PlayCount", 1 },
                { "AvgYardsPerPlay", 1 },
                { "ExplosivePlays", 1 }
            })
            .Sort(new BsonDocument("PlayCount", -1))
            .ToListAsync(ct);

        return results.Select(doc => new FormationTendencyDto(
            doc["Formation"].AsString,
            doc["PlayType"].AsString,
            doc["PlayCount"].ToInt32(),
            Math.Round(doc["AvgYardsPerPlay"].ToDouble(), 2),
            doc["ExplosivePlays"].ToInt32()
        )).ToList();
    }
}