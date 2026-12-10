const fs = require("fs");

const dbName = process.env.MONGO_INITDB_DATABASE || "film_tagger";
const seedGamesPath =
  process.env.SEED_GAMES_PATH ||
  (fs.existsSync("/seed/seed-games.json")
    ? "/seed/seed-games.json"
    : "/docker-entrypoint-initdb.d/seed-games.json");
const targetDb = db.getSiblingDB(dbName);
const gamesCollection = targetDb.getCollection("games");
const teamsCollection = targetDb.getCollection("teams");

const raw = fs.readFileSync(seedGamesPath, "utf8");
const docs = EJSON.parse(raw);

if (gamesCollection.countDocuments({}) === 0) {
  if (Array.isArray(docs) && docs.length > 0) {
    const result = gamesCollection.insertMany(docs);
    print(`Seeded ${Object.keys(result.insertedIds).length} game(s) into ${dbName}.games`);
  }
} else {
  print(`${dbName}.games already contains documents; skipping game seed.`);
}

if (teamsCollection.countDocuments({}) === 0 && Array.isArray(docs) && docs.length > 0) {
  const seen = new Set();
  const teamDocs = [];
  for (const game of docs) {
    if (game.teamId && !seen.has(game.teamId)) {
      seen.add(game.teamId);
      const displayName = game.teamId
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(" ");
      teamDocs.push({
        teamId: game.teamId,
        name: displayName,
        createdAt: new Date("2026-10-01T12:00:00Z"),
      });
    }
  }
  if (teamDocs.length > 0) {
    const result = teamsCollection.insertMany(teamDocs);
    print(`Seeded ${Object.keys(result.insertedIds).length} team(s) into ${dbName}.teams`);
  }
} else {
  print(`${dbName}.teams already contains documents; skipping team seed.`);
}
