import { useCallback, useEffect, useMemo, useState } from "react";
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
  type GameBreakdown,
  type Team,
} from "./api/filmTaggerApi";
import {
  FilmTimelineTagger,
  type FormationTendency,
  type LoggedPlay,
} from "./components/FilmTimelineTagger";
import { extractYouTubeId } from "./utils/youtube";

function formatGameDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const focusRingClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400";
const inputClass = `w-full rounded-lg border border-slate-500 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${focusRingClass}`;
const selectClass = `min-h-9 rounded-lg border border-slate-500 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-orange-400 ${focusRingClass}`;

export function App() {
  const [games, setGames] = useState<GameBreakdown[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("ALL");
  const [selectedGameId, setSelectedGameId] = useState<string>("");
  const [tendencies, setTendencies] = useState<FormationTendency[]>([]);
  const [downFilter, setDownFilter] = useState<number | "ALL">("ALL");

  const [isLoadingGames, setIsLoadingGames] = useState(true);
  const [isLoadingTendencies, setIsLoadingTendencies] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [showNewTeamForm, setShowNewTeamForm] = useState(false);
  const [addTeamId, setAddTeamId] = useState("");
  const [addTeamName, setAddTeamName] = useState("");
  const [addTeamError, setAddTeamError] = useState<string | null>(null);
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);

  const [showDeleteTeamConfirm, setShowDeleteTeamConfirm] = useState(false);
  const [isDeletingTeam, setIsDeletingTeam] = useState(false);

  const [showDeleteGameConfirm, setShowDeleteGameConfirm] = useState(false);
  const [isDeletingGame, setIsDeletingGame] = useState(false);

  const [showNewGameForm, setShowNewGameForm] = useState(false);
  const [newTeamId, setNewTeamId] = useState("LINCOLN-NORTH-STAR-VARSITY");
  const [newOpponent, setNewOpponent] = useState("");
  const [newGameDate, setNewGameDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newFilmUrl, setNewFilmUrl] = useState("");
  const [newFilmUrlError, setNewFilmUrlError] = useState<string | null>(null);
  const [isCreatingGame, setIsCreatingGame] = useState(false);

  const availableTeams = useMemo(() => {
    const byId = new Map<string, Team>();
    for (const team of teams) {
      if (team.teamId.trim()) {
        byId.set(team.teamId.toLowerCase(), team);
      }
    }
    for (const game of games) {
      const key = game.teamId.toLowerCase();
      if (game.teamId.trim() && !byId.has(key)) {
        byId.set(key, { teamId: game.teamId, name: game.teamId });
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.teamId.localeCompare(b.teamId, undefined, { sensitivity: "base" })
    );
  }, [teams, games]);

  const visibleGames = useMemo(
    () =>
      selectedTeamId === "ALL"
        ? games
        : games.filter((g) => g.teamId === selectedTeamId),
    [games, selectedTeamId]
  );

  const selectedGame = useMemo(
    () => visibleGames.find((g) => g.id === selectedGameId) ?? visibleGames[0] ?? null,
    [visibleGames, selectedGameId]
  );

  const refreshTendencies = useCallback(
    async (teamId: string, down: number | "ALL") => {
      setIsLoadingTendencies(true);
      try {
        const data = await getTeamTendencies(teamId, down === "ALL" ? undefined : down);
        setTendencies(data);
        setErrorMessage(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load tendencies";
        setErrorMessage(`Could not load tendencies: ${msg}`);
      } finally {
        setIsLoadingTendencies(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      listGames(undefined, controller.signal),
      listTeams(controller.signal).catch(() => [] as Team[]),
    ])
      .then(([gameData, teamData]) => {
        setGames(gameData);
        setTeams(teamData);
        setSelectedGameId((prev) =>
          prev && gameData.some((g) => g.id === prev) ? prev : (gameData[0]?.id ?? "")
        );
        setErrorMessage(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Failed to load games";
        setErrorMessage(`Could not reach backend API (${API_BASE_URL}): ${msg}`);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingGames(false);
        }
      });

    return () => controller.abort();
  }, [reloadToken]);

  const activeTeamId = selectedGame?.teamId ?? "";

  useEffect(() => {
    if (!activeTeamId) return;
    const controller = new AbortController();

    getTeamTendencies(
      activeTeamId,
      downFilter === "ALL" ? undefined : downFilter,
      controller.signal
    )
      .then((data) => {
        setTendencies(data);
        setErrorMessage(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Failed to load tendencies";
        setErrorMessage(`Could not load tendencies: ${msg}`);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingTendencies(false);
        }
      });

    return () => controller.abort();
  }, [activeTeamId, downFilter]);

  const handleRetry = () => {
    setIsLoadingGames(true);
    setErrorMessage(null);
    setReloadToken((n) => n + 1);
  };

  const handleTeamChange = (nextTeamId: string) => {
    setSelectedTeamId(nextTeamId);
    setShowDeleteTeamConfirm(false);
    setShowDeleteGameConfirm(false);
    if (nextTeamId === "ALL") {
      setSelectedGameId((prev) =>
        prev && games.some((g) => g.id === prev) ? prev : (games[0]?.id ?? "")
      );
    } else {
      setNewTeamId(nextTeamId);
      const firstTeamGame = games.find((g) => g.teamId === nextTeamId);
      setSelectedGameId(firstTeamGame?.id ?? "");
    }
  };

  const handleDeleteTeam = async () => {
    if (selectedTeamId === "ALL") return;

    const targetTeamId = selectedTeamId;
    setIsDeletingTeam(true);
    setErrorMessage(null);
    try {
      await deleteTeam(targetTeamId);
      const remainingGames = games.filter(
        (g) => g.teamId.toLowerCase() !== targetTeamId.toLowerCase()
      );
      setGames(remainingGames);
      setTeams((prev) =>
        prev.filter((t) => t.teamId.toLowerCase() !== targetTeamId.toLowerCase())
      );
      setSelectedTeamId("ALL");
      setSelectedGameId(remainingGames[0]?.id ?? "");
      if (remainingGames.length === 0) {
        setTendencies([]);
      }
      setShowDeleteTeamConfirm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete team";
      setErrorMessage(`Could not delete team: ${msg}`);
    } finally {
      setIsDeletingTeam(false);
    }
  };

  const handleDeleteGame = async () => {
    if (!selectedGame) return;

    const targetGame = selectedGame;
    setIsDeletingGame(true);
    setErrorMessage(null);
    try {
      await deleteGame(targetGame.id);
      const remainingGames = games.filter((g) => g.id !== targetGame.id);
      setGames(remainingGames);
      const nextVisible =
        selectedTeamId === "ALL"
          ? remainingGames
          : remainingGames.filter((g) => g.teamId === selectedTeamId);
      const nextGame = nextVisible[0] ?? null;
      setSelectedGameId(nextGame?.id ?? "");
      setShowDeleteGameConfirm(false);

      if (!nextGame) {
        setTendencies([]);
      } else if (nextGame.teamId === targetGame.teamId) {
        await refreshTendencies(nextGame.teamId, downFilter);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete game";
      setErrorMessage(`Could not delete game: ${msg}`);
    } finally {
      setIsDeletingGame(false);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = addTeamId.trim();
    if (!trimmedId) {
      setAddTeamError("Team ID is required.");
      return;
    }

    if (availableTeams.some((t) => t.teamId.toLowerCase() === trimmedId.toLowerCase())) {
      setAddTeamError(`Team '${trimmedId}' already exists.`);
      return;
    }

    setAddTeamError(null);
    setIsCreatingTeam(true);
    setErrorMessage(null);
    try {
      const trimmedName = addTeamName.trim();
      const created = await createTeam({
        teamId: trimmedId,
        ...(trimmedName ? { name: trimmedName } : {}),
      });
      setTeams((prev) => [...prev, created]);
      setSelectedTeamId(created.teamId);
      setNewTeamId(created.teamId);
      const firstTeamGame = games.find((g) => g.teamId === created.teamId);
      setSelectedGameId(firstTeamGame?.id ?? "");
      setAddTeamId("");
      setAddTeamName("");
      setShowNewTeamForm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create team";
      setAddTeamError(`Could not create team: ${msg}`);
    } finally {
      setIsCreatingTeam(false);
    }
  };

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamId.trim() || !newOpponent.trim()) return;

    const trimmedFilmUrl = newFilmUrl.trim();
    if (trimmedFilmUrl && !extractYouTubeId(trimmedFilmUrl)) {
      setNewFilmUrlError("Enter a valid YouTube URL or 11-character video ID.");
      return;
    }

    setNewFilmUrlError(null);
    setIsCreatingGame(true);
    setErrorMessage(null);
    try {
      const created = await createGame({
        teamId: newTeamId.trim(),
        opponent: newOpponent.trim(),
        gameDate: `${newGameDate}T19:00:00Z`,
        sport: "Football",
        ...(trimmedFilmUrl ? { filmUrl: trimmedFilmUrl } : {}),
      });
      setGames((prev) => [created, ...prev]);
      setTeams((prev) =>
        prev.some((t) => t.teamId.toLowerCase() === created.teamId.toLowerCase())
          ? prev
          : [...prev, { teamId: created.teamId, name: created.teamId }]
      );
      if (selectedTeamId !== "ALL" && selectedTeamId !== created.teamId) {
        setSelectedTeamId(created.teamId);
      }
      setSelectedGameId(created.id);
      setNewOpponent("");
      setNewFilmUrl("");
      setNewFilmUrlError(null);
      setShowNewGameForm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create game";
      setErrorMessage(`Could not create game: ${msg}`);
    } finally {
      setIsCreatingGame(false);
    }
  };

  const handleSaveFilmUrl = async (filmUrl: string) => {
    if (!selectedGame) return;

    const updated = await updateGameFilmUrl(selectedGame.id, filmUrl);
    setGames((prev) =>
      prev.map((game) =>
        game.id === selectedGame.id ? { ...game, filmUrl: updated.filmUrl } : game
      )
    );
  };

  const handleTagPlay = async (newPlay: Omit<LoggedPlay, "eventId">) => {
    if (!selectedGame) return;

    const created = await appendPlayEvent(selectedGame.id, newPlay);
    setGames((prev) =>
      prev.map((game) =>
        game.id === selectedGame.id
          ? { ...game, events: [...game.events, created] }
          : game
      )
    );
    await refreshTendencies(selectedGame.teamId, downFilter);
  };

  const handleDeletePlay = async (eventId: string) => {
    if (!selectedGame) return;

    try {
      await deletePlayEvent(selectedGame.id, eventId);
      setGames((prev) =>
        prev.map((game) =>
          game.id === selectedGame.id
            ? { ...game, events: game.events.filter((ev) => ev.eventId !== eventId) }
            : game
        )
      );
      await refreshTendencies(selectedGame.teamId, downFilter);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete play";
      setErrorMessage(`Could not delete play: ${msg}`);
    }
  };

  const recentPlays = useMemo(() => {
    if (!selectedGame) return [];
    const filtered =
      downFilter === "ALL"
        ? selectedGame.events
        : selectedGame.events.filter((ev) => ev.down === downFilter);
    return [...filtered].reverse();
  }, [selectedGame, downFilter]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-orange-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950 focus:outline-2 focus:outline-offset-2 focus:outline-orange-400"
      >
        Skip to main content
      </a>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-block h-6 w-1.5 shrink-0 rounded-full bg-orange-500"
            />
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Hudl Game Film Tagger
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-400">
            {selectedGame
              ? `${selectedGame.teamId} vs. ${selectedGame.opponent} (${formatGameDate(selectedGame.gameDate)}) — Live MongoDB API`
              : isLoadingGames
                ? "Loading games from MongoDB API..."
                : selectedTeamId !== "ALL"
                  ? `No games found for ${selectedTeamId}`
                  : "No games found in MongoDB"}
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
          {
            availableTeams.length > 0 && (
              <div className="flex w-full min-w-0 max-w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
                <label
                  htmlFor="team-select"
                  className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-400"
                >
                  Team:
                </label>
                <select
                  id="team-select"
                  value={selectedTeamId}
                  onChange={(e) => handleTeamChange(e.target.value)}
                  className={`${selectClass} w-full min-w-0 max-w-full sm:w-auto`}
                >
                  <option value="ALL">All Teams</option>
                  {availableTeams.map((team) => (
                    <option key={team.teamId} value={team.teamId}>
                      {team.name && team.name !== team.teamId
                        ? `${team.name} (${team.teamId})`
                        : team.teamId}
                    </option>
                  ))}
                </select>
              </div>
            )
          }

          {visibleGames.length > 0 && (
            <div className="flex w-full min-w-0 max-w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
              <label
                htmlFor="game-select"
                className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-400"
              >
                Game:
              </label>
              <select
                id="game-select"
                value={selectedGame?.id ?? ""}
                onChange={(e) => {
                  setSelectedGameId(e.target.value);
                  setShowDeleteGameConfirm(false);
                }}
                className={`${selectClass} w-full min-w-0 max-w-full sm:w-auto`}
              >
                {
                  visibleGames.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.teamId} vs. {g.opponent} ({formatGameDate(g.gameDate)})
                    </option>
                  ))
                }
              </select>
            </div>
          )}

          <div className="flex min-w-0 max-w-full items-center gap-2">
            <label
              htmlFor="down-filter"
              className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-400"
            >
              Filter Tendencies:
            </label>
            <select
              id="down-filter"
              value={downFilter}
              onChange={(e) =>
                setDownFilter(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
              }
              className={`${selectClass} min-w-0 max-w-full`}
            >
              <option value="ALL">All Downs</option>
              <option value={1}>1st Down</option>
              <option value={2}>2nd Down</option>
              <option value={3}>3rd Down</option>
              <option value={4}>4th Down</option>
            </select>
          </div>

          <button
            type="button"
            aria-expanded={showNewTeamForm}
            aria-controls="new-team-form"
            onClick={() => {
              setShowNewTeamForm((prev) => !prev);
              setShowNewGameForm(false);
              setShowDeleteTeamConfirm(false);
              setShowDeleteGameConfirm(false);
              setAddTeamError(null);
            }}
            className={`min-h-9 rounded-lg border border-slate-500 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-orange-400 hover:bg-slate-700 ${focusRingClass}`}
          >
            {showNewTeamForm ? "Cancel Team" : "+ New Team"}
          </button>

          {selectedTeamId !== "ALL" && (
            <button
              type="button"
              aria-label={`Delete Team ${selectedTeamId}`}
              aria-expanded={showDeleteTeamConfirm}
              aria-controls="delete-team-confirm"
              onClick={() => {
                setShowDeleteTeamConfirm((prev) => !prev);
                setShowDeleteGameConfirm(false);
                setShowNewTeamForm(false);
                setShowNewGameForm(false);
              }}
              className={`min-h-9 rounded-lg border border-red-400/70 bg-red-950/60 px-3 py-1.5 text-sm font-medium text-red-100 transition hover:bg-red-900/70 ${focusRingClass}`}
            >
              Delete Team
            </button>
          )}

          <button
            type="button"
            aria-expanded={showNewGameForm}
            aria-controls="new-game-form"
            onClick={() => {
              setShowNewGameForm((prev) => {
                const next = !prev;
                if (next && selectedTeamId !== "ALL") {
                  setNewTeamId(selectedTeamId);
                }
                return next;
              });
              setShowNewTeamForm(false);
              setShowDeleteTeamConfirm(false);
              setShowDeleteGameConfirm(false);
              setNewFilmUrlError(null);
            }}
            className={`min-h-9 rounded-lg border border-slate-500 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-orange-400 hover:bg-slate-700 ${focusRingClass}`}
          >
            {showNewGameForm ? "Cancel" : "+ New Game"}
          </button>

          {selectedGame && (
            <button
              type="button"
              aria-label={`Delete Game ${selectedGame.teamId} vs. ${selectedGame.opponent}`}
              aria-expanded={showDeleteGameConfirm}
              aria-controls="delete-game-confirm"
              onClick={() => {
                setShowDeleteGameConfirm((prev) => !prev);
                setShowDeleteTeamConfirm(false);
                setShowNewTeamForm(false);
                setShowNewGameForm(false);
              }}
              className={`min-h-9 rounded-lg border border-red-400/70 bg-red-950/60 px-3 py-1.5 text-sm font-medium text-red-100 transition hover:bg-red-900/70 ${focusRingClass}`}
            >
              Delete Game
            </button>
          )}
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {errorMessage && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-950/60 px-4 py-3 text-sm text-red-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={handleRetry}
              className={`min-h-8 shrink-0 rounded-lg border border-red-300/70 bg-red-900/60 px-3 py-1.5 text-xs font-semibold text-red-100 transition hover:bg-red-800/70 ${focusRingClass}`}
            >
              Retry
            </button>
          </div>
        )}

        {showDeleteTeamConfirm && selectedTeamId !== "ALL" && (
          <div
            id="delete-team-confirm"
            role="region"
            aria-label="Confirm team deletion"
            className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/50 bg-red-950/70 p-4 text-sm text-red-100"
          >
            <p>
              Delete team <strong className="font-semibold text-white">{selectedTeamId}</strong>
              {visibleGames.length > 0
                ? ` and its ${visibleGames.length} ${visibleGames.length === 1 ? "game" : "games"}`
                : ""}
              ? This cannot be undone.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDeletingTeam}
                onClick={handleDeleteTeam}
                className={`min-h-9 rounded-lg bg-red-700 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                {isDeletingTeam ? "Deleting..." : "Confirm Delete"}
              </button>
              <button
                type="button"
                disabled={isDeletingTeam}
                onClick={() => setShowDeleteTeamConfirm(false)}
                className={`min-h-9 rounded-lg border border-slate-500 bg-slate-800 px-3.5 py-1.5 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                Keep Team
              </button>
            </div>
          </div>
        )}

        {showDeleteGameConfirm && selectedGame && (
          <div
            id="delete-game-confirm"
            role="region"
            aria-label="Confirm game deletion"
            className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/50 bg-red-950/70 p-4 text-sm text-red-100"
          >
            <p>
              Delete game{" "}
              <strong className="font-semibold text-white">
                {selectedGame.teamId} vs. {selectedGame.opponent} ({formatGameDate(selectedGame.gameDate)})
              </strong>
              {selectedGame.events.length > 0
                ? ` and its ${selectedGame.events.length} ${selectedGame.events.length === 1 ? "play" : "plays"}`
                : ""}
              ? This cannot be undone.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDeletingGame}
                onClick={handleDeleteGame}
                className={`min-h-9 rounded-lg bg-red-700 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                {isDeletingGame ? "Deleting..." : "Confirm Delete"}
              </button>
              <button
                type="button"
                disabled={isDeletingGame}
                onClick={() => setShowDeleteGameConfirm(false)}
                className={`min-h-9 rounded-lg border border-slate-500 bg-slate-800 px-3.5 py-1.5 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                Keep Game
              </button>
            </div>
          </div>
        )}

        {showNewTeamForm && (
          <form
            id="new-team-form"
            onSubmit={handleCreateTeam}
            className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label htmlFor="add-team-id" className="mb-1 block text-xs font-medium text-slate-300">
                New Team ID
              </label>
              <input
                id="add-team-id"
                value={addTeamId}
                onChange={(e) => {
                  setAddTeamId(e.target.value);
                  if (addTeamError) setAddTeamError(null);
                }}
                placeholder="e.g. MILLARD-SOUTH-VARSITY"
                required
                aria-invalid={Boolean(addTeamError)}
                aria-describedby={addTeamError ? "add-team-error" : undefined}
                className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${addTeamError ? "border-red-400" : "border-slate-500"
                  } ${focusRingClass}`}
              />
              {addTeamError && (
                <p id="add-team-error" className="mt-1 text-xs font-medium text-red-300">
                  {addTeamError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="add-team-name" className="mb-1 block text-xs font-medium text-slate-300">
                Team Name (optional)
              </label>
              <input
                id="add-team-name"
                value={addTeamName}
                onChange={(e) => setAddTeamName(e.target.value)}
                placeholder="e.g. Millard South Varsity"
                className={inputClass}
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={isCreatingTeam}
                className={`min-h-9 w-full rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                {isCreatingTeam ? "Creating Team..." : "Create Team"}
              </button>
            </div>
          </form>
        )}

        {showNewGameForm && (
          <form
            id="new-game-form"
            onSubmit={handleCreateGame}
            className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label htmlFor="new-team-id" className="mb-1 block text-xs font-medium text-slate-300">
                Team ID
              </label>
              <input
                id="new-team-id"
                value={newTeamId}
                onChange={(e) => setNewTeamId(e.target.value)}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="new-opponent" className="mb-1 block text-xs font-medium text-slate-300">
                Opponent
              </label>
              <input
                id="new-opponent"
                value={newOpponent}
                onChange={(e) => setNewOpponent(e.target.value)}
                placeholder="e.g. Lincoln East"
                required
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="new-game-date" className="mb-1 block text-xs font-medium text-slate-300">
                Game Date
              </label>
              <input
                id="new-game-date"
                type="date"
                value={newGameDate}
                onChange={(e) => setNewGameDate(e.target.value)}
                required
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label htmlFor="new-film-url" className="mb-1 block text-xs font-medium text-slate-300">
                YouTube Film URL (optional)
              </label>
              <input
                id="new-film-url"
                value={newFilmUrl}
                onChange={(e) => {
                  setNewFilmUrl(e.target.value);
                  if (newFilmUrlError) setNewFilmUrlError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                aria-invalid={Boolean(newFilmUrlError)}
                aria-describedby={newFilmUrlError ? "new-film-url-error" : undefined}
                className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${newFilmUrlError ? "border-red-400" : "border-slate-500"
                  } ${focusRingClass}`}
              />
              {newFilmUrlError && (
                <p id="new-film-url-error" className="mt-1 text-xs font-medium text-red-300">
                  {newFilmUrlError}
                </p>
              )}
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={isCreatingGame}
                className={`min-h-9 w-full rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
              >
                {isCreatingGame ? "Creating..." : "Create Game"}
              </button>
            </div>
          </form>
        )}

        {selectedGame ? (
          <FilmTimelineTagger
            key={selectedGame.id}
            gameId={selectedGame.id}
            initialFilmUrl={selectedGame.filmUrl ?? ""}
            tendencies={tendencies}
            isLoadingTendencies={isLoadingTendencies}
            recentPlays={recentPlays}
            totalPlayCount={selectedGame.events.length}
            onTagPlay={handleTagPlay}
            onDeletePlay={handleDeletePlay}
            onSaveFilmUrl={handleSaveFilmUrl}
          />
        ) : (
          !isLoadingGames && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              {selectedTeamId !== "ALL" ? (
                <>
                  No games are currently stored for{" "}
                  <strong className="text-slate-200">{selectedTeamId}</strong>. Click{" "}
                  <strong className="text-slate-200">+ New Game</strong> above to start a breakdown.
                </>
              ) : (
                <>
                  No games are currently stored. Click{" "}
                  <strong className="text-slate-200">+ New Game</strong> above to start a breakdown.
                </>
              )}
            </div>
          )
        )}
      </main>
    </div>
  );
}

export default App;
