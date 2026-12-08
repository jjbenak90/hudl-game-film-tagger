import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_BASE_URL,
  appendPlayEvent,
  createGame,
  createTeam,
  deleteGame,
  deletePlayEvent,
  deleteTeam,
  getTeamTendencies,
  listGames,
  listTeams,
  updateGameFilmUrl,
} from "./filmTaggerApi";

function mockJsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

describe("filmTaggerApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("listGames requests all games or filters by encoded teamId", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse([]))
      .mockResolvedValueOnce(mockJsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    await listGames(undefined, controller.signal);
    await listGames("TEAM A/1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API_BASE_URL}/api/games`,
      expect.objectContaining({ signal: controller.signal })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${API_BASE_URL}/api/games?teamId=TEAM%20A%2F1`,
      expect.any(Object)
    );
  });

  it("createGame posts payload with default Football sport", async () => {
    const created = {
      id: "67101f40a1b2c3d4e5f60002",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
      sport: "Football",
      events: [],
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse(created, { status: 201 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createGame({
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
    });

    expect(result).toEqual(created);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/api/games`);
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toEqual({
      sport: "Football",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
    });
  });

  it("deleteGame accepts 204 and 404 and throws on server error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response("delete game failed", { status: 500, statusText: "Internal Server Error" })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteGame("game/1")).resolves.toBeUndefined();
    await expect(deleteGame("game/1")).resolves.toBeUndefined();
    await expect(deleteGame("game/1")).rejects.toThrow(
      "API 500 Internal Server Error: delete game failed"
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API_BASE_URL}/api/games/game%2F1`,
      { method: "DELETE" }
    );
  });

  it("appendPlayEvent posts to the game events endpoint", async () => {
    const play = {
      timestampMs: 45000,
      quarter: 2,
      down: 3,
      distance: 7,
      formation: "Trips Right",
      playType: "PASS",
      yardsGained: 18,
      isExplosive: true,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse({ ...play, eventId: "ev-123" }, { status: 201 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await appendPlayEvent("game/1", play);

    expect(result.eventId).toBe("ev-123");
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/games/game%2F1/events`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(play),
      })
    );
  });

  it("deletePlayEvent accepts 204 and 404 and throws on server error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response("db down", { status: 500, statusText: "Internal Server Error" })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(deletePlayEvent("g1", "e1")).resolves.toBeUndefined();
    await expect(deletePlayEvent("g1", "e1")).resolves.toBeUndefined();
    await expect(deletePlayEvent("g1", "e1")).rejects.toThrow(
      "API 500 Internal Server Error: db down"
    );
  });

  it("getTeamTendencies encodes teamId and appends optional down query", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse([]))
      .mockResolvedValueOnce(mockJsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await getTeamTendencies("LINCOLN NORTH STAR");
    await getTeamTendencies("LINCOLN NORTH STAR", 3);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API_BASE_URL}/api/teams/LINCOLN%20NORTH%20STAR/tendencies`,
      expect.any(Object)
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${API_BASE_URL}/api/teams/LINCOLN%20NORTH%20STAR/tendencies?down=3`,
      expect.any(Object)
    );
  });

  it("updateGameFilmUrl sends PATCH to the game film endpoint", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      mockJsonResponse({
        gameId: "game/1",
        filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await updateGameFilmUrl("game/1", "XQidK23zSPU");

    expect(result).toEqual({
      gameId: "game/1",
      filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/games/game%2F1/film`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ filmUrl: "XQidK23zSPU" }),
      })
    );
  });

  it("listTeams and createTeam interact with /api/teams", async () => {
    const team = {
      id: "67101f40a1b2c3d4e5f60099",
      teamId: "MILLARD-SOUTH-VARSITY",
      name: "Millard South Varsity",
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse([team]))
      .mockResolvedValueOnce(mockJsonResponse(team, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const listed = await listTeams(controller.signal);
    expect(listed).toEqual([team]);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API_BASE_URL}/api/teams`,
      expect.objectContaining({ signal: controller.signal })
    );

    const created = await createTeam({
      teamId: "MILLARD-SOUTH-VARSITY",
      name: "Millard South Varsity",
    });
    expect(created).toEqual(team);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${API_BASE_URL}/api/teams`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          teamId: "MILLARD-SOUTH-VARSITY",
          name: "Millard South Varsity",
        }),
      })
    );
  });

  it("deleteTeam accepts 204 and 404 and throws on server error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response("delete blocked", { status: 500, statusText: "Internal Server Error" })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(deleteTeam("TEAM A/1")).resolves.toBeUndefined();
    await expect(deleteTeam("TEAM A/1")).resolves.toBeUndefined();
    await expect(deleteTeam("TEAM A/1")).rejects.toThrow(
      "API 500 Internal Server Error: delete blocked"
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API_BASE_URL}/api/teams/TEAM%20A%2F1`,
      { method: "DELETE" }
    );
  });

  it("throws a descriptive error when a JSON request returns non-OK", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("Service Unavailable", {
        status: 503,
        statusText: "Service Unavailable",
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listGames()).rejects.toThrow(
      "API 503 Service Unavailable: Service Unavailable"
    );
  });
});
