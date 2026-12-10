using System.Diagnostics;
using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.Infrastructure.Observability;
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

    public async Task<Dictionary<string, IReadOnlyList<GameBreakdown>>> GetGamesByTeamIdsAsync(
        IReadOnlyCollection<string> teamIds,
        CancellationToken ct = default)
    {
        if (teamIds.Count == 0)
        {
            return new Dictionary<string, IReadOnlyList<GameBreakdown>>(StringComparer.OrdinalIgnoreCase);
        }

        using var activity = FilmTaggerTelemetry.ActivitySource.StartActivity("mongodb.batch_games_by_teams");
        activity?.SetTag("batch.size", teamIds.Count);
        FilmTaggerTelemetry.RecordDataLoaderBatchSize(teamIds.Count);

        var filter = Builders<GameBreakdown>.Filter.In(g => g.TeamId, teamIds);
        var matchingGames = await games.Find(filter)
            .SortByDescending(g => g.GameDate)
            .ToListAsync(ct);

        activity?.SetTag("games.count", matchingGames.Count);

        var grouped = matchingGames
            .GroupBy(g => g.TeamId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyList<GameBreakdown>)group.ToList(),
                StringComparer.OrdinalIgnoreCase);

        var result = new Dictionary<string, IReadOnlyList<GameBreakdown>>(StringComparer.OrdinalIgnoreCase);
        foreach (var teamId in teamIds)
        {
            result[teamId] = grouped.TryGetValue(teamId, out var list)
                ? list
                : [];
        }

        return result;
    }

    public async Task<GameBreakdown?> GetGameByIdAsync(string gameId, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return null;
        }

        return await games.Find(g => g.Id == gameId).FirstOrDefaultAsync(ct);
    }

    public async Task<bool> DeleteGameAsync(string gameId, CancellationToken ct = default)
    {
        if (!ObjectId.TryParse(gameId, out _))
        {
            return false;
        }

        var result = await games.DeleteOneAsync(g => g.Id == gameId, ct);
        return result.DeletedCount == 1;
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
        using var activity = FilmTaggerTelemetry.ActivitySource.StartActivity("mongodb.aggregate_formation_tendencies");
        activity?.SetTag("team.id", teamId);
        if (downFilter.HasValue)
        {
            activity?.SetTag("down.filter", downFilter.Value);
        }

        var startedAt = Stopwatch.GetTimestamp();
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

        var distanceBucketStage = new BsonDocument("$addFields", new BsonDocument
        {
            {
                "distanceBucket",
                new BsonDocument("$switch", new BsonDocument
                {
                    {
                        "branches",
                        new BsonArray
                        {
                            new BsonDocument
                            {
                                {
                                    "case",
                                    new BsonDocument("$and", new BsonArray
                                    {
                                        new BsonDocument("$eq", new BsonArray { "$events.down", 1 }),
                                        new BsonDocument("$eq", new BsonArray { "$events.distance", 10 })
                                    })
                                },
                                { "then", "10" }
                            },
                            new BsonDocument
                            {
                                { "case", new BsonDocument("$lte", new BsonArray { "$events.distance", 3 }) },
                                { "then", "Short (1-3)" }
                            },
                            new BsonDocument
                            {
                                { "case", new BsonDocument("$lte", new BsonArray { "$events.distance", 6 }) },
                                { "then", "Medium (4-6)" }
                            }
                        }
                    },
                    { "default", "Long (7+)" }
                })
            }
        });

        var results = await pipeline
            .AppendStage<BsonDocument>(distanceBucketStage)
            .Group(new BsonDocument
            {
                { "_id", new BsonDocument
                    {
                        { "formation", "$events.formation" },
                        { "playType", "$events.playType" },
                        { "down", "$events.down" },
                        { "distanceBucket", "$distanceBucket" }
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
                { "Down", "$_id.down" },
                { "DistanceBucket", "$_id.distanceBucket" },
                { "PlayCount", 1 },
                { "AvgYardsPerPlay", 1 },
                { "ExplosivePlays", 1 }
            })
            .Sort(new BsonDocument
            {
                { "PlayCount", -1 },
                { "Down", 1 },
                { "Formation", 1 },
                { "DistanceBucket", 1 }
            })
            .ToListAsync(ct);

        var elapsedMs = Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;
        FilmTaggerTelemetry.RecordTendenciesQueryDuration(elapsedMs, downFilter.HasValue);
        activity?.SetTag("tendencies.count", results.Count);

        return results.Select(doc =>
        {
            var down = doc["Down"].ToInt32();
            var distanceBucket = doc["DistanceBucket"].AsString;
            return new FormationTendencyDto(
                doc["Formation"].AsString,
                doc["PlayType"].AsString,
                down,
                distanceBucket,
                $"{FormatDownOrdinal(down)} & {distanceBucket}",
                doc["PlayCount"].ToInt32(),
                Math.Round(doc["AvgYardsPerPlay"].ToDouble(), 2),
                doc["ExplosivePlays"].ToInt32()
            );
        }).ToList();
    }

    private static string FormatDownOrdinal(int down) => down switch
    {
        1 => "1st",
        2 => "2nd",
        3 => "3rd",
        4 => "4th",
        _ => $"{down}th"
    };
}