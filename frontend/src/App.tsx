import { useCallback, useEffect, useMemo, useState } from "react";
import {
  API_BASE_URL,
  appendPlayEvent,
  createGame,
  deletePlayEvent,
  getTeamTendencies,
  listGames,
  updateGameFilmUrl,
  type GameBreakdown,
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
  const [selectedGameId, setSelectedGameId] = useState<string>("");
  const [tendencies, setTendencies] = useState<FormationTendency[]>([]);
  const [downFilter, setDownFilter] = useState<number | "ALL">("ALL");

  const [isLoadingGames, setIsLoadingGames] = useState(true);
  const [isLoadingTendencies, setIsLoadingTendencies] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [showNewGameForm, setShowNewGameForm] = useState(false);
  const [newTeamId, setNewTeamId] = useState("LINCOLN-NORTH-VARSITY");
  const [newOpponent, setNewOpponent] = useState("");
  const [newGameDate, setNewGameDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newFilmUrl, setNewFilmUrl] = useState("");
  const [newFilmUrlError, setNewFilmUrlError] = useState<string | null>(null);
  const [isCreatingGame, setIsCreatingGame] = useState(false);

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? games[0] ?? null,
    [games, selectedGameId]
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

    listGames(undefined, controller.signal)
      .then((data) => {
        setGames(data);
        setSelectedGameId((prev) =>
          prev && data.some((g) => g.id === prev) ? prev : (data[0]?.id ?? "")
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

  const recentPlays = useMemo(
    () => (selectedGame ? [...selectedGame.events].reverse() : []),
    [selectedGame]
  );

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
                : "No games found in MongoDB"}
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
          {games.length > 0 && (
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
                onChange={(e) => setSelectedGameId(e.target.value)}
                className={`${selectClass} w-full min-w-0 max-w-full sm:w-auto`}
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.teamId} vs. {g.opponent} ({formatGameDate(g.gameDate)})
                  </option>
                ))}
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
            aria-expanded={showNewGameForm}
            aria-controls="new-game-form"
            onClick={() => {
              setShowNewGameForm((prev) => !prev);
              setNewFilmUrlError(null);
            }}
            className={`min-h-9 rounded-lg border border-slate-500 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-orange-400 hover:bg-slate-700 ${focusRingClass}`}
          >
            {showNewGameForm ? "Cancel" : "+ New Game"}
          </button>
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
                className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${
                  newFilmUrlError ? "border-red-400" : "border-slate-500"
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
            onTagPlay={handleTagPlay}
            onDeletePlay={handleDeletePlay}
            onSaveFilmUrl={handleSaveFilmUrl}
          />
        ) : (
          !isLoadingGames && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
              No games are currently stored. Click <strong className="text-slate-200">+ New Game</strong>{" "}
              above to start a breakdown.
            </div>
          )
        )}
      </main>
    </div>
  );
}

export default App;
