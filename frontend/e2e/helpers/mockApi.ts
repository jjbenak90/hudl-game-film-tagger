import type { Page } from "@playwright/test";

export interface MockPlayEvent {
  eventId: string;
  timestampMs: number;
  quarter: number;
  down: number;
  distance: number;
  formation: string;
  playType: string;
  yardsGained: number;
  isExplosive: boolean;
  customTags?: Record<string, string>;
}

export interface MockGame {
  id: string;
  teamId: string;
  opponent: string;
  gameDate: string;
  sport: string;
  filmUrl?: string | null;
  events: MockPlayEvent[];
}

export interface MockTeam {
  id?: string | null;
  teamId: string;
  name: string;
  createdAt?: string;
}

export interface MockApiOptions {
  initialGames?: MockGame[];
  initialTeams?: MockTeam[];
  failGetGames?: boolean;
  failNextCreateGame?: number;
  failNextDeleteGame?: number;
  failNextCreateTeam?: number;
  failNextDeleteTeam?: number;
  failNextUpdateFilm?: number;
  failNextPostEvent?: number;
  failNextDeleteEvent?: number;
  deleteReturns404Once?: boolean;
  failTendencies?: boolean;
  postEventDelayMs?: number;
}

function normalizeYouTubeUrl(input?: string | null): string | null | undefined {
  if (!input || !input.trim()) return null;
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return `https://www.youtube.com/watch?v=${trimmed}`;
  }
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host === "youtu.be" || host === "www.youtu.be") {
      const id = url.pathname.replace(/^\/+|\/+$/g, "");
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return `https://www.youtube.com/watch?v=${id}`;
    }
    if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      const v = url.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return `https://www.youtube.com/watch?v=${v}`;
      const parts = url.pathname.split("/").filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === "embed" || p === "shorts");
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return `https://www.youtube.com/watch?v=${parts[embedIdx + 1]}`;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function createDefaultSeededGames(): MockGame[] {
  return [
    {
      id: "67101f40a1b2c3d4e5f60001",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Omaha Westside",
      gameDate: "2026-10-16T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=Ns6cdTzH2Rg",
      events: [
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
          customTags: { hashMark: "LEFT", personnelPackage: "21" },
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
          customTags: { hashMark: "RIGHT", personnelPackage: "11", coverageShell: "Cover 3" },
        },
        {
          eventId: "seed-3",
          timestampMs: 92000,
          quarter: 2,
          down: 3,
          distance: 6,
          formation: "Trips Right",
          playType: "PASS",
          yardsGained: 16,
          isExplosive: true,
          customTags: { hashMark: "MIDDLE", personnelPackage: "11", coverageShell: "Cover 2" },
        },
        {
          eventId: "seed-4",
          timestampMs: 145000,
          quarter: 2,
          down: 1,
          distance: 10,
          formation: "Spread Doubles",
          playType: "PLAY_ACTION",
          yardsGained: 11,
          isExplosive: false,
          customTags: { hashMark: "LEFT", personnelPackage: "11" },
        },
      ],
    },
  ];
}

function formatDownOrdinal(down: number): string {
  switch (down) {
    case 1:
      return "1st";
    case 2:
      return "2nd";
    case 3:
      return "3rd";
    case 4:
      return "4th";
    default:
      return `${down}th`;
  }
}

function getDistanceBucket(down: number, distance: number): string {
  if (down === 1 && distance === 10) return "10";
  if (distance <= 3) return "Short (1-3)";
  if (distance <= 6) return "Medium (4-6)";
  return "Long (7+)";
}

function computeTendencies(games: MockGame[], teamId: string, down?: number) {
  const events = games
    .filter((g) => g.teamId === teamId)
    .flatMap((g) => g.events)
    .filter((ev) => (down === undefined ? true : ev.down === down));

  const grouped = new Map<
    string,
    {
      formation: string;
      playType: string;
      down: number;
      distanceBucket: string;
      count: number;
      totalYards: number;
      explosive: number;
    }
  >();

  for (const ev of events) {
    const distanceBucket = getDistanceBucket(ev.down, ev.distance);
    const key = `${ev.formation}::${ev.playType}::${ev.down}::${distanceBucket}`;
    const bucket = grouped.get(key) ?? {
      formation: ev.formation,
      playType: ev.playType,
      down: ev.down,
      distanceBucket,
      count: 0,
      totalYards: 0,
      explosive: 0,
    };
    bucket.count += 1;
    bucket.totalYards += ev.yardsGained;
    bucket.explosive += ev.isExplosive ? 1 : 0;
    grouped.set(key, bucket);
  }

  return Array.from(grouped.values())
    .map((b) => ({
      formation: b.formation,
      playType: b.playType,
      down: b.down,
      distanceBucket: b.distanceBucket,
      downAndDistance: `${formatDownOrdinal(b.down)} & ${b.distanceBucket}`,
      playCount: b.count,
      avgYardsPerPlay: Number((b.totalYards / b.count).toFixed(2)),
      explosivePlays: b.explosive,
    }))
    .sort(
      (a, b) =>
        b.playCount - a.playCount ||
        a.down - b.down ||
        a.formation.localeCompare(b.formation) ||
        a.distanceBucket.localeCompare(b.distanceBucket)
    );
}

export async function setupStatefulMockApi(page: Page, options: MockApiOptions = {}) {
  const state: {
    games: MockGame[];
    teams: MockTeam[];
    failGetGames: boolean;
    failNextCreateGame: number;
    failNextDeleteGame: number;
    failNextCreateTeam: number;
    failNextDeleteTeam: number;
    failNextUpdateFilm: number;
    failNextPostEvent: number;
    failNextDeleteEvent: number;
    deleteReturns404Once: boolean;
    failTendencies: boolean;
    postEventDelayMs: number;
    nextGameSeq: number;
    nextTeamSeq: number;
    nextEventSeq: number;
  } = {
    games: structuredClone(options.initialGames ?? createDefaultSeededGames()),
    teams: structuredClone(options.initialTeams ?? []),
    failGetGames: options.failGetGames ?? false,
    failNextCreateGame: options.failNextCreateGame ?? 0,
    failNextDeleteGame: options.failNextDeleteGame ?? 0,
    failNextCreateTeam: options.failNextCreateTeam ?? 0,
    failNextDeleteTeam: options.failNextDeleteTeam ?? 0,
    failNextUpdateFilm: options.failNextUpdateFilm ?? 0,
    failNextPostEvent: options.failNextPostEvent ?? 0,
    failNextDeleteEvent: options.failNextDeleteEvent ?? 0,
    deleteReturns404Once: options.deleteReturns404Once ?? false,
    failTendencies: options.failTendencies ?? false,
    postEventDelayMs: options.postEventDelayMs ?? 0,
    nextGameSeq: 10,
    nextTeamSeq: 50,
    nextEventSeq: 100,
  };

  function mergedTeams(): MockTeam[] {
    const byId = new Map<string, MockTeam>();
    for (const t of state.teams) {
      byId.set(t.teamId.toLowerCase(), t);
    }
    for (const g of state.games) {
      const key = g.teamId.toLowerCase();
      if (!byId.has(key)) {
        byId.set(key, { teamId: g.teamId, name: g.teamId });
      }
    }
    return Array.from(byId.values()).sort((a, b) => a.teamId.localeCompare(b.teamId));
  }

  await page.route("**/api/teams", async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({ json: mergedTeams() });
      return;
    }

    if (method === "POST") {
      if (state.failNextCreateTeam > 0) {
        state.failNextCreateTeam -= 1;
        await route.fulfill({ status: 500, body: "Failed to persist team" });
        return;
      }

      const body = route.request().postDataJSON() as { teamId?: string; name?: string };
      const trimmedId = body.teamId?.trim() ?? "";
      if (!trimmedId) {
        await route.fulfill({ status: 400, json: { error: "Team ID is required." } });
        return;
      }

      if (mergedTeams().some((t) => t.teamId.toLowerCase() === trimmedId.toLowerCase())) {
        await route.fulfill({
          status: 409,
          json: { error: `Team '${trimmedId}' already exists.` },
        });
        return;
      }

      state.nextTeamSeq += 1;
      const created: MockTeam = {
        id: `67101f40a1b2c3d4e5f600${state.nextTeamSeq}`,
        teamId: trimmedId,
        name: body.name?.trim() || trimmedId,
        createdAt: new Date().toISOString(),
      };
      state.teams.push(created);
      await route.fulfill({ status: 201, json: created });
      return;
    }

    await route.continue();
  });

  await page.route("**/api/teams/*", async (route) => {
    if (route.request().method() !== "DELETE") {
      await route.continue();
      return;
    }

    if (state.failNextDeleteTeam > 0) {
      state.failNextDeleteTeam -= 1;
      await route.fulfill({ status: 500, body: "Delete team failed" });
      return;
    }

    const match = route.request().url().match(/\/api\/teams\/([^/?]+)$/);
    const teamId = match ? decodeURIComponent(match[1]) : "";
    const lower = teamId.toLowerCase();
    const teamsBefore = state.teams.length;
    const gamesBefore = state.games.length;
    state.teams = state.teams.filter((t) => t.teamId.toLowerCase() !== lower);
    state.games = state.games.filter((g) => g.teamId.toLowerCase() !== lower);

    const deleted = state.teams.length < teamsBefore || state.games.length < gamesBefore;
    await route.fulfill({ status: deleted ? 204 : 404, body: "" });
  });

  await page.route("**/api/games", async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      if (state.failGetGames) {
        await route.fulfill({ status: 503, body: "MongoDB temporarily unreachable" });
        return;
      }
      await route.fulfill({ json: state.games });
      return;
    }

    if (method === "POST") {
      if (state.failNextCreateGame > 0) {
        state.failNextCreateGame -= 1;
        await route.fulfill({ status: 500, body: "Failed to persist game" });
        return;
      }
      const body = route.request().postDataJSON() as Partial<MockGame>;
      const normalizedFilmUrl = normalizeYouTubeUrl(body.filmUrl);
      if (normalizedFilmUrl === undefined) {
        await route.fulfill({
          status: 400,
          json: { error: "Enter a valid YouTube URL or 11-character video ID." },
        });
        return;
      }
      state.nextGameSeq += 1;
      const created: MockGame = {
        id: `67101f40a1b2c3d4e5f600${state.nextGameSeq}`,
        teamId: body.teamId ?? "UNKNOWN",
        opponent: body.opponent ?? "Unknown",
        gameDate: body.gameDate ?? new Date().toISOString(),
        sport: body.sport ?? "Football",
        filmUrl: normalizedFilmUrl,
        events: [],
      };
      state.games = [created, ...state.games];
      await route.fulfill({ status: 201, json: created });
      return;
    }

    await route.continue();
  });

  await page.route(/\/api\/games\/[^/?]+$/, async (route) => {
    if (route.request().method() !== "DELETE") {
      await route.continue();
      return;
    }

    if (state.failNextDeleteGame > 0) {
      state.failNextDeleteGame -= 1;
      await route.fulfill({ status: 500, body: "Delete game failed" });
      return;
    }

    const match = route.request().url().match(/\/api\/games\/([^/?]+)$/);
    const gameId = match ? decodeURIComponent(match[1]) : "";
    const before = state.games.length;
    state.games = state.games.filter((g) => g.id !== gameId);
    await route.fulfill({ status: state.games.length < before ? 204 : 404, body: "" });
  });

  await page.route("**/api/games/*/film", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }

    if (state.failNextUpdateFilm > 0) {
      state.failNextUpdateFilm -= 1;
      await route.fulfill({ status: 500, body: "Failed to save film URL" });
      return;
    }

    const match = route.request().url().match(/\/api\/games\/([^/]+)\/film$/);
    const gameId = match ? decodeURIComponent(match[1]) : "";
    const game = state.games.find((g) => g.id === gameId);
    if (!game) {
      await route.fulfill({ status: 404, body: "Game not found" });
      return;
    }

    const body = route.request().postDataJSON() as { filmUrl?: string | null };
    const normalizedFilmUrl = normalizeYouTubeUrl(body.filmUrl);
    if (normalizedFilmUrl === undefined) {
      await route.fulfill({
        status: 400,
        json: { error: "Enter a valid YouTube URL or 11-character video ID." },
      });
      return;
    }

    game.filmUrl = normalizedFilmUrl;
    await route.fulfill({ status: 200, json: { gameId: game.id, filmUrl: normalizedFilmUrl } });
  });

  await page.route("**/api/games/*/events", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }

    if (state.postEventDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, state.postEventDelayMs));
    }

    if (state.failNextPostEvent > 0) {
      state.failNextPostEvent -= 1;
      await route.fulfill({ status: 500, body: "Write failed" });
      return;
    }

    const match = route.request().url().match(/\/api\/games\/([^/]+)\/events$/);
    const gameId = match ? decodeURIComponent(match[1]) : "";
    const game = state.games.find((g) => g.id === gameId);
    if (!game) {
      await route.fulfill({ status: 404, body: "Game not found" });
      return;
    }

    const body = route.request().postDataJSON() as Omit<MockPlayEvent, "eventId">;
    state.nextEventSeq += 1;
    const created: MockPlayEvent = {
      ...body,
      eventId: `ev-e2e-${state.nextEventSeq}`,
      isExplosive: Boolean(body.isExplosive) || body.yardsGained >= 15,
    };
    game.events.push(created);
    await route.fulfill({ status: 201, json: created });
  });

  await page.route("**/api/games/*/events/*", async (route) => {
    if (route.request().method() !== "DELETE") {
      await route.continue();
      return;
    }

    if (state.failNextDeleteEvent > 0) {
      state.failNextDeleteEvent -= 1;
      await route.fulfill({ status: 500, body: "Delete failed" });
      return;
    }

    if (state.deleteReturns404Once) {
      state.deleteReturns404Once = false;
      await route.fulfill({ status: 404, body: "Already deleted" });
      return;
    }

    const match = route.request().url().match(/\/api\/games\/([^/]+)\/events\/([^/]+)$/);
    const gameId = match ? decodeURIComponent(match[1]) : "";
    const eventId = match ? decodeURIComponent(match[2]) : "";
    const game = state.games.find((g) => g.id === gameId);
    if (!game) {
      await route.fulfill({ status: 404, body: "Game not found" });
      return;
    }

    const before = game.events.length;
    game.events = game.events.filter((ev) => ev.eventId !== eventId);
    await route.fulfill({ status: game.events.length < before ? 204 : 404, body: "" });
  });

  await page.route("**/api/teams/*/tendencies*", async (route) => {
    if (state.failTendencies) {
      await route.fulfill({ status: 500, body: "Aggregation pipeline error" });
      return;
    }

    const url = new URL(route.request().url());
    const match = url.pathname.match(/\/api\/teams\/([^/]+)\/tendencies$/);
    const teamId = match ? decodeURIComponent(match[1]) : "";
    const downParam = url.searchParams.get("down");
    const down = downParam ? Number(downParam) : undefined;

    await route.fulfill({ json: computeTendencies(state.games, teamId, down) });
  });

  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html><body></body></html>" })
  );

  return state;
}
