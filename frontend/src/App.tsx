import { useCallback, useEffect, useMemo, useState } from "react";
import {
  API_BASE_URL,
  appendPlayEvent,
  createGame,
  deletePlayEvent,
  getTeamTendencies,
  listGames,
  type GameBreakdown,
} from "./api/filmTaggerApi";
import {
  FilmTimelineTagger,
  type FormationTendency,
  type LoggedPlay,
} from "./components/FilmTimelineTagger";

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

    setIsCreatingGame(true);
    setErrorMessage(null);
    try {
      const created = await createGame({
        teamId: newTeamId.trim(),
        opponent: newOpponent.trim(),
        gameDate: `${newGameDate}T19:00:00Z`,
        sport: "Football",
      });
      setGames((prev) => [created, ...prev]);
      setSelectedGameId(created.id);
      setNewOpponent("");
      setShowNewGameForm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create game";
      setErrorMessage(`Could not create game: ${msg}`);
    } finally {
      setIsCreatingGame(false);
    }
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
    <main style={{ maxWidth: "960px", margin: "0 auto", padding: "1.5rem", fontFamily: "system-ui, sans-serif" }}>
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "1rem",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h1 style={{ margin: 0 }}>Hudl Game Film Tagger</h1>
          <p style={{ margin: "0.25rem 0 0", color: "#555" }}>
            {selectedGame
              ? `${selectedGame.teamId} vs. ${selectedGame.opponent} (${formatGameDate(selectedGame.gameDate)}) — Live MongoDB API`
              : isLoadingGames
                ? "Loading games from MongoDB API..."
                : "No games found in MongoDB"}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
          {games.length > 0 && (
            <div>
              <label htmlFor="game-select" style={{ marginRight: "0.4rem", fontWeight: 600 }}>
                Game:
              </label>
              <select
                id="game-select"
                value={selectedGame?.id ?? ""}
                onChange={(e) => setSelectedGameId(e.target.value)}
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.teamId} vs. {g.opponent} ({formatGameDate(g.gameDate)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="down-filter" style={{ marginRight: "0.4rem", fontWeight: 600 }}>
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

          <button type="button" onClick={() => setShowNewGameForm((prev) => !prev)}>
            {showNewGameForm ? "Cancel" : "+ New Game"}
          </button>
        </div>
      </header>

      {errorMessage && (
        <div
          role="alert"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            padding: "0.75rem 1rem",
            marginBottom: "1rem",
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "6px",
            color: "#991b1b",
          }}
        >
          <span>{errorMessage}</span>
          <button type="button" onClick={handleRetry}>
            Retry
          </button>
        </div>
      )}

      {showNewGameForm && (
        <form
          onSubmit={handleCreateGame}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: "0.75rem",
            padding: "1rem",
            border: "1px solid #d1d5db",
            borderRadius: "6px",
            marginBottom: "1rem",
            backgroundColor: "#f9fafb",
          }}
        >
          <div>
            <label htmlFor="new-team-id" style={{ display: "block", fontSize: "0.85rem" }}>
              Team ID
            </label>
            <input
              id="new-team-id"
              value={newTeamId}
              onChange={(e) => setNewTeamId(e.target.value)}
              required
              style={{ width: "100%" }}
            />
          </div>

          <div>
            <label htmlFor="new-opponent" style={{ display: "block", fontSize: "0.85rem" }}>
              Opponent
            </label>
            <input
              id="new-opponent"
              value={newOpponent}
              onChange={(e) => setNewOpponent(e.target.value)}
              placeholder="e.g. Lincoln East"
              required
              style={{ width: "100%" }}
            />
          </div>

          <div>
            <label htmlFor="new-game-date" style={{ display: "block", fontSize: "0.85rem" }}>
              Game Date
            </label>
            <input
              id="new-game-date"
              type="date"
              value={newGameDate}
              onChange={(e) => setNewGameDate(e.target.value)}
              required
              style={{ width: "100%" }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <button
              type="submit"
              disabled={isCreatingGame}
              style={{ width: "100%", padding: "0.45rem", fontWeight: 600 }}
            >
              {isCreatingGame ? "Creating..." : "Create Game"}
            </button>
          </div>
        </form>
      )}

      {selectedGame ? (
        <FilmTimelineTagger
          gameId={selectedGame.id}
          tendencies={tendencies}
          isLoadingTendencies={isLoadingTendencies}
          recentPlays={recentPlays}
          onTagPlay={handleTagPlay}
          onDeletePlay={handleDeletePlay}
        />
      ) : (
        !isLoadingGames && (
          <p style={{ color: "#555" }}>
            No games are currently stored. Click <strong>+ New Game</strong> above to start a breakdown.
          </p>
        )
      )}
    </main>
  );
}

export default App;