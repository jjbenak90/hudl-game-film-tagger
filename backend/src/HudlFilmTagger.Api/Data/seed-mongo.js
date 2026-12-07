const fs = require("fs");

const dbName = process.env.MONGO_INITDB_DATABASE || "film_tagger";
const targetDb = db.getSiblingDB(dbName);
const gamesCollection = targetDb.getCollection("games");

if (gamesCollection.countDocuments({}) === 0) {
  const raw = fs.readFileSync("/docker-entrypoint-initdb.d/seed-games.json", "utf8");
  const docs = EJSON.parse(raw);
  if (Array.isArray(docs) && docs.length > 0) {
    const result = gamesCollection.insertMany(docs);
    print(`Seeded ${Object.keys(result.insertedIds).length} game(s) into ${dbName}.games`);
  }
} else {
  print(`${dbName}.games already contains documents; skipping seed.`);
}
