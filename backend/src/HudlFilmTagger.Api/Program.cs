using HudlFilmTagger.Api.Domain;
using HudlFilmTagger.Api.GraphQL;
using HudlFilmTagger.Api.Infrastructure;
using MongoDB.Bson;
using MongoDB.Driver;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration["MongoDb:ConnectionString"] ?? "mongodb://localhost:27017";
var databaseName = builder.Configuration["MongoDb:DatabaseName"] ?? "film_tagger";
var collectionName = builder.Configuration["MongoDb:CollectionName"] ?? "games";
var teamsCollectionName = builder.Configuration["MongoDb:TeamsCollectionName"] ?? "teams";

builder.Services.AddSingleton<IMongoClient>(_ => new MongoClient(connectionString));
builder.Services.AddSingleton<IMongoDatabase>(sp =>
    sp.GetRequiredService<IMongoClient>().GetDatabase(databaseName));
builder.Services.AddSingleton<IMongoCollection<GameBreakdown>>(sp =>
    sp.GetRequiredService<IMongoDatabase>().GetCollection<GameBreakdown>(collectionName));
builder.Services.AddSingleton<IMongoCollection<Team>>(sp =>
    sp.GetRequiredService<IMongoDatabase>().GetCollection<Team>(teamsCollectionName));
builder.Services.AddSingleton<GameBreakdownRepository>();
builder.Services.AddSingleton<TeamRepository>();
builder.Services.AddHostedService<MongoIndexInitializer>();

builder.Services
    .AddGraphQLServer()
    .AddQueryType<Query>()
    .AddMutationType<Mutation>()
    .AddTypeExtension<TeamTypeExtensions>()
    .AddDataLoader<GamesByTeamDataLoader>();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy
            .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseCors();

app.MapGet("/health", async (IMongoDatabase db, CancellationToken ct) =>
{
    try
    {
        using var pingCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        pingCts.CancelAfter(TimeSpan.FromSeconds(3));
        await db.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: pingCts.Token);
        return Results.Ok(new { status = "healthy" });
    }
    catch (Exception ex)
    {
        return Results.Json(
            new { status = "unhealthy", error = ex.Message },
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});

app.MapGet("/api/games", async (string? teamId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var games = await repo.GetGamesAsync(teamId, ct);
    return Results.Ok(games);
});

app.MapGet("/api/games/{gameId}", async (string gameId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var game = await repo.GetGameByIdAsync(gameId, ct);
    return game is null ? Results.NotFound() : Results.Ok(game);
});

app.MapDelete("/api/games/{gameId}", async (string gameId, GameBreakdownRepository repo, CancellationToken ct) =>
{
    var deleted = await repo.DeleteGameAsync(gameId, ct);
    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapPost("/api/games", async (GameBreakdown game, GameBreakdownRepository repo, CancellationToken ct) =>
{
    if (!YouTubeUrlValidator.TryNormalize(game.FilmUrl, out var normalizedFilmUrl))
    {
        return Results.BadRequest(new { error = "Enter a valid YouTube URL or 11-character video ID." });
    }

    game.FilmUrl = normalizedFilmUrl;
    await repo.CreateGameAsync(game, ct);
    return Results.Created($"/api/games/{game.Id}", game);
});

app.MapPatch("/api/games/{gameId}/film", async (
    string gameId,
    UpdateFilmUrlRequest request,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    if (!YouTubeUrlValidator.TryNormalize(request.FilmUrl, out var normalizedFilmUrl))
    {
        return Results.BadRequest(new { error = "Enter a valid YouTube URL or 11-character video ID." });
    }

    var updated = await repo.UpdateFilmUrlAsync(gameId, normalizedFilmUrl, ct);
    return updated ? Results.Ok(new { gameId, filmUrl = normalizedFilmUrl }) : Results.NotFound();
});

app.MapPost("/api/games/{gameId}/events", async (
    string gameId,
    PlayEvent playEvent,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(playEvent.EventId))
    {
        playEvent.EventId = Guid.NewGuid().ToString("N");
    }

    playEvent.IsExplosive = playEvent.IsExplosive || playEvent.YardsGained >= 15;

    var updated = await repo.AppendPlayEventAsync(gameId, playEvent, ct);
    return updated ? Results.Created($"/api/games/{gameId}/events/{playEvent.EventId}", playEvent) : Results.NotFound();
});

app.MapDelete("/api/games/{gameId}/events/{eventId}", async (
    string gameId,
    string eventId,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    var deleted = await repo.DeletePlayEventAsync(gameId, eventId, ct);
    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapGet("/api/teams", async (TeamRepository repo, CancellationToken ct) =>
{
    var teams = await repo.GetTeamsAsync(ct);
    return Results.Ok(teams);
});

app.MapPost("/api/teams", async (CreateTeamRequest request, TeamRepository repo, CancellationToken ct) =>
{
    var trimmedTeamId = request.TeamId?.Trim() ?? string.Empty;
    if (string.IsNullOrWhiteSpace(trimmedTeamId))
    {
        return Results.BadRequest(new { error = "Team ID is required." });
    }

    var trimmedName = string.IsNullOrWhiteSpace(request.Name) ? trimmedTeamId : request.Name.Trim();
    var team = new Team
    {
        TeamId = trimmedTeamId,
        Name = trimmedName,
        CreatedAt = DateTime.UtcNow
    };

    var created = await repo.CreateTeamAsync(team, ct);
    if (!created)
    {
        return Results.Conflict(new { error = $"Team '{trimmedTeamId}' already exists." });
    }

    return Results.Created($"/api/teams/{Uri.EscapeDataString(team.TeamId)}", team);
});

app.MapDelete("/api/teams/{teamId}", async (
    string teamId,
    TeamRepository repo,
    CancellationToken ct) =>
{
    var (deleted, _) = await repo.DeleteTeamAsync(teamId, ct);
    return deleted ? Results.NoContent() : Results.NotFound();
});

app.MapGet("/api/teams/{teamId}/tendencies", async (
    string teamId,
    int? down,
    GameBreakdownRepository repo,
    CancellationToken ct) =>
{
    var tendencies = await repo.GetFormationTendenciesAsync(teamId, down, ct);
    return Results.Ok(tendencies);
});

app.MapGraphQL("/graphql");

app.Run();
