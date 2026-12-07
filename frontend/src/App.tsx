import { useEffect, useMemo, useState } from "react";
import {
  FilmTimelineTagger,
  type FormationTendency,
  type LoggedPlay,
} from "./components/FilmTimelineTagger";

const STORAGE_KEY = "hudl_film_tagger_plays_v1";

const INITIAL_PLAYS: LoggedPlay[] = [
  {
    eventId: "seed-1",
    timestampMs: 14000,
    quarter: 1,
    down: 1,
    distance: 10,
    formation: "I-Form Right",
    playType: "RUN",
    yardsGained: 6,
    isExplosive: false,
  },
  {
    eventId: "seed-2",
    timestampMs: 49000,
    quarter: 1,
    down: 2,
    distance: 4,
    formation: "Trips Right",
    playType: "PASS",
    yardsGained: 22,
    isExplosive: true,
  },
];

export function App() {
  const [plays, setPlays] = useState<LoggedPlay[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as LoggedPlay[]) : INITIAL_PLAYS;
  });

  const [downFilter, setDownFilter] = useState<number | "ALL">("ALL");

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plays));
  }, [plays]);

  const handleTagPlay = async (newPlay: Omit<LoggedPlay, "eventId">) => {
    const created: LoggedPlay = {
      ...newPlay,
      eventId: crypto.randomUUID(),
    };
    setPlays((prev) => [created, ...prev]);
  };

  const handleDeletePlay = (eventId: string) => {
    setPlays((prev) => prev.filter((p) => p.eventId !== eventId));
  };

  const tendencies = useMemo<FormationTendency[]>(() => {
    const filtered =
      downFilter === "ALL" ? plays : plays.filter((p) => p.down === downFilter);

    const grouped = new Map<
      string,
      {
        formation: string;
        playType: string;
        count: number;
        totalYards: number;
        explosiveCount: number;
      }
    >();

    for (const play of filtered) {
      const key = `${play.formation}::${play.playType}`;
      const existing = grouped.get(key) ?? {
        formation: play.formation,
        playType: play.playType,
        count: 0,
        totalYards: 0,
        explosiveCount: 0,
      };
      existing.count += 1;
      existing.totalYards += play.yardsGained;
      existing.explosiveCount += play.isExplosive ? 1 : 0;
      grouped.set(key, existing);
    }

    return Array.from(grouped.values())
      .map((g) => ({
        formation: g.formation,
        playType: g.playType,
        playCount: g.count,
        avgYardsPerPlay: Number((g.totalYards / g.count).toFixed(2)),
        explosivePlays: g.explosiveCount,
      }))
      .sort((a, b) => b.playCount - a.playCount);
  }, [plays, downFilter]);

  return (
    <main style={{ maxWidth: "960px", margin: "0 auto", padding: "1.5rem", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ margin: 0 }}>Hudl Game Film Tagger</h1>
          <p style={{ margin: "0.25rem 0 0", color: "#555" }}>
            Lincoln North Varsity vs. Omaha Westside (Frontend Standalone Mode)
          </p>
        </div>

        <div>
          <label htmlFor="down-filter" style={{ marginRight: "0.5rem", fontWeight: 600 }}>
            Filter Tendencies:
          </label>
          <select
            id="down-filter"
            value={downFilter}
            onChange={(e) =>
              setDownFilter(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
            }
          >
            <option value="ALL">All Downs</option>
            <option value={1}>1st Down</option>
            <option value={2}>2nd Down</option>
            <option value={3}>3rd Down</option>
            <option value={4}>4th Down</option>
          </select>
        </div>
      </header>

      <FilmTimelineTagger
        gameId="local-demo-game"
        tendencies={tendencies}
        recentPlays={plays}
        onTagPlay={handleTagPlay}
        onDeletePlay={handleDeletePlay}
      />
    </main>
  );
}

export default App;