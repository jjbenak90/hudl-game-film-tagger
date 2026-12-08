import type { FormationTendency, LoggedPlay } from "../components/FilmTimelineTagger";

export interface GameBreakdown {
  id: string;
  teamId: string;
  opponent: string;
  gameDate: string;
  sport: string;
  filmUrl?: string | null;
  events: LoggedPlay[];
}

export interface CreateGameRequest {
  teamId: string;
  opponent: string;
  gameDate: string;
  sport?: string;
  filmUrl?: string | null;
}

export interface UpdateFilmUrlResponse {
  gameId: string;
  filmUrl: string | null;
}

export interface Team {
  id?: string | null;
  teamId: string;
  name: string;
  createdAt?: string;
}

export interface CreateTeamRequest {
  teamId: string;
  name?: string;
}

export type CreatePlayEventRequest = Omit<LoggedPlay, "eventId">;

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8080"
).replace(/\/+$/, "");

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`
    );
  }

  return (await response.json()) as T;
}

export function listGames(teamId?: string, signal?: AbortSignal): Promise<GameBreakdown[]> {
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return requestJson<GameBreakdown[]>(`/api/games${query}`, { signal });
}

export function createGame(payload: CreateGameRequest): Promise<GameBreakdown> {
  return requestJson<GameBreakdown>("/api/games", {
    method: "POST",
    body: JSON.stringify({
      sport: "Football",
      ...payload,
    }),
  });
}

export async function deleteGame(gameId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/games/${encodeURIComponent(gameId)}`,
    { method: "DELETE" }
  );

  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`
    );
  }
}

export function updateGameFilmUrl(
  gameId: string,
  filmUrl: string | null
): Promise<UpdateFilmUrlResponse> {
  return requestJson<UpdateFilmUrlResponse>(`/api/games/${encodeURIComponent(gameId)}/film`, {
    method: "PATCH",
    body: JSON.stringify({ filmUrl }),
  });
}

export function appendPlayEvent(
  gameId: string,
  payload: CreatePlayEventRequest
): Promise<LoggedPlay> {
  return requestJson<LoggedPlay>(`/api/games/${encodeURIComponent(gameId)}/events`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deletePlayEvent(gameId: string, eventId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/games/${encodeURIComponent(gameId)}/events/${encodeURIComponent(eventId)}`,
    { method: "DELETE" }
  );

  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`
    );
  }
}

export function listTeams(signal?: AbortSignal): Promise<Team[]> {
  return requestJson<Team[]>("/api/teams", { signal });
}

export function createTeam(payload: CreateTeamRequest): Promise<Team> {
  return requestJson<Team>("/api/teams", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteTeam(teamId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/teams/${encodeURIComponent(teamId)}`,
    { method: "DELETE" }
  );

  if (!response.ok && response.status !== 404) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`
    );
  }
}

export function getTeamTendencies(
  teamId: string,
  down?: number,
  signal?: AbortSignal
): Promise<FormationTendency[]> {
  const query = down !== undefined ? `?down=${encodeURIComponent(String(down))}` : "";
  return requestJson<FormationTendency[]>(
    `/api/teams/${encodeURIComponent(teamId)}/tendencies${query}`,
    { signal }
  );
}
