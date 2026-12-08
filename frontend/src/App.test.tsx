import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as api from "./api/filmTaggerApi";
import type { GameBreakdown } from "./api/filmTaggerApi";
import type { FormationTendency } from "./components/FilmTimelineTagger";

vi.mock("./api/filmTaggerApi", async (importOriginal) => {
  const actual = await importOriginal<typeof api>();
  return {
    ...actual,
    listGames: vi.fn(),
    createGame: vi.fn(),
    deleteGame: vi.fn(),
    listTeams: vi.fn(),
    createTeam: vi.fn(),
    deleteTeam: vi.fn(),
    updateGameFilmUrl: vi.fn(),
    appendPlayEvent: vi.fn(),
    deletePlayEvent: vi.fn(),
    getTeamTendencies: vi.fn(),
  };
});

const SEEDED_GAME: GameBreakdown = {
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
      customTags: { hashMark: "LEFT" },
    },
    {
      eventId: "seed-2",
      timestampMs: 49000,
      quarter: 1,
      down: 3,
      distance: 6,
      formation: "Trips Right",
      playType: "PASS",
      yardsGained: 22,
      isExplosive: true,
    },
  ],
};

const ALL_TENDENCIES: FormationTendency[] = [
  {
    formation: "Trips Right",
    playType: "PASS",
    down: 3,
    distanceBucket: "Medium (4-6)",
    downAndDistance: "3rd & Medium (4-6)",
    playCount: 1,
    avgYardsPerPlay: 22,
    explosivePlays: 1,
  },
  {
    formation: "I-Form Right",
    playType: "RUN",
    down: 1,
    distanceBucket: "10",
    downAndDistance: "1st & 10",
    playCount: 1,
    avgYardsPerPlay: 6,
    explosivePlays: 0,
  },
];

describe("App (live API integration)", () => {
  beforeEach(() => {
    vi.mocked(api.listGames).mockResolvedValue([SEEDED_GAME]);
    vi.mocked(api.listTeams).mockResolvedValue([
      { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
    ]);
    vi.mocked(api.getTeamTendencies).mockResolvedValue(ALL_TENDENCIES);
  });

  it("loads games and tendencies from the API and supports server-side down filtering", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Omaha Westside.*Live MongoDB API/);
    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (2)" })
    ).toBeInTheDocument();
    expect(await screen.findByRole("columnheader", { name: "Down & Distance" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "3rd & Medium (4-6)" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "1st & 10" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "22.00" })).toBeInTheDocument();

    vi.mocked(api.getTeamTendencies).mockResolvedValueOnce([ALL_TENDENCIES[0]]);
    const downFilterSelect = await screen.findByRole("combobox", { name: "Filter Tendencies:" });
    await user.selectOptions(downFilterSelect, "3");

    await waitFor(() => {
      expect(api.getTeamTendencies).toHaveBeenCalledWith(
        "LINCOLN-NORTH-STAR-VARSITY",
        3,
        expect.any(AbortSignal)
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole("cell", { name: "6.00" })).not.toBeInTheDocument();
    });

    // Logged Play Timeline is also filtered to 3rd-down plays only
    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (1)" })
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Jump to 49s" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Jump to 14s" })).not.toBeInTheDocument();

    // Selecting a down with 0 matching plays shows empty-filter guidance in timeline
    vi.mocked(api.getTeamTendencies).mockResolvedValueOnce([]);
    await user.selectOptions(downFilterSelect, "4");
    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (0)" })
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No logged plays match the current down filter.")
    ).toBeInTheDocument();

    // Resetting to All Downs restores all logged plays
    vi.mocked(api.getTeamTendencies).mockResolvedValueOnce(ALL_TENDENCIES);
    await user.selectOptions(downFilterSelect, "ALL");
    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (2)" })
    ).toBeInTheDocument();
  });

  it("shows an error alert when API is unreachable and recovers on Retry", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listGames)
      .mockRejectedValueOnce(new Error("Connection refused"))
      .mockResolvedValueOnce([SEEDED_GAME]);

    render(<App />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Connection refused");

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    await screen.findByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Omaha Westside.*Live MongoDB API/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a new game via the inline form and selects it", async () => {
    const user = userEvent.setup();
    const newGame: GameBreakdown = {
      id: "67101f40a1b2c3d4e5f60002",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
      sport: "Football",
      events: [],
    };
    vi.mocked(api.createGame).mockResolvedValueOnce(newGame);

    render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    await user.click(await screen.findByRole("button", { name: "+ New Game" }));
    await user.type(await screen.findByRole("textbox", { name: "Opponent" }), "Lincoln East");
    await user.click(await screen.findByRole("button", { name: "Create Game" }));

    await waitFor(() => {
      expect(api.createGame).toHaveBeenCalledWith(
        expect.objectContaining({
          teamId: "LINCOLN-NORTH-STAR-VARSITY",
          opponent: "Lincoln East",
          sport: "Football",
        })
      );
    });

    await screen.findByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Lincoln East.*Live MongoDB API/);
    expect(await screen.findByRole("combobox", { name: "Game:" })).toHaveValue(newGame.id);
  });

  it("tags and deletes a play through the API and refreshes tendencies", async () => {
    const user = userEvent.setup();
    vi.mocked(api.appendPlayEvent).mockResolvedValueOnce({
      eventId: "created-ev-1",
      timestampMs: 90000,
      quarter: 1,
      down: 1,
      distance: 10,
      formation: "Trips Right",
      playType: "PASS",
      yardsGained: 18,
      isExplosive: true,
    });
    vi.mocked(api.deletePlayEvent).mockResolvedValueOnce(undefined);

    render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    const timestampInput = await screen.findByRole("spinbutton", { name: "Timestamp (sec)" });
    await user.clear(timestampInput);
    await user.type(timestampInput, "90");

    const yardsInput = await screen.findByRole("spinbutton", { name: "Yards Gained" });
    await user.clear(yardsInput);
    await user.type(yardsInput, "18");

    await user.click(await screen.findByRole("button", { name: "Log Play Tag" }));

    await screen.findByRole("heading", { name: "Logged Play Timeline (3)" });
    expect(api.appendPlayEvent).toHaveBeenCalledWith(
      SEEDED_GAME.id,
      expect.objectContaining({ timestampMs: 90000, yardsGained: 18, isExplosive: true })
    );

    await user.click(await screen.findByRole("button", { name: "Delete play at 90 seconds" }));

    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });
    expect(api.deletePlayEvent).toHaveBeenCalledWith(SEEDED_GAME.id, "created-ev-1");
  });

  it("toggles the new-game form and renders all UI states without inline styles", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listGames)
      .mockRejectedValueOnce(new Error("Temporary outage"))
      .mockResolvedValueOnce([SEEDED_GAME]);

    const { container } = render(<App />);

    await screen.findByRole("alert");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    const newGameToggle = await screen.findByRole("button", { name: "+ New Game" });
    expect(newGameToggle).toHaveAttribute("aria-expanded", "false");
    expect(newGameToggle).toHaveAttribute("aria-controls", "new-game-form");

    await user.click(newGameToggle);
    const opponentInput = await screen.findByRole("textbox", { name: "Opponent" });
    expect(opponentInput.closest("form")).toHaveAttribute("id", "new-game-form");
    const cancelToggle = await screen.findByRole("button", { name: "Cancel" });
    expect(cancelToggle).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    await user.click(cancelToggle);
    expect(screen.queryByRole("textbox", { name: "Opponent" })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "+ New Game" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
  });

  it("shows empty-state guidance when no games exist", async () => {
    vi.mocked(api.listGames).mockResolvedValueOnce([]);
    vi.mocked(api.listTeams).mockResolvedValueOnce([]);

    const { container } = render(<App />);

    expect(await screen.findByText("No games found in MongoDB")).toBeInTheDocument();
    expect(
      await screen.findByText(/No games are currently stored\./)
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Team:" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Game:" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Game Film Play Breakdown" })
    ).not.toBeInTheDocument();
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("exposes top-level banner, main, and region landmarks with keyboard-first skip link (WCAG 1.3.1, 2.4.1)", async () => {
    const user = userEvent.setup();
    render(<App />);

    const skipLink = await screen.findByRole("link", { name: "Skip to main content" });
    const banner = await screen.findByRole("banner");
    const main = await screen.findByRole("main");
    const breakdownRegion = await screen.findByRole("region", {
      name: "Game Film Play Breakdown",
    });

    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(skipLink).toHaveClass("focus:bg-orange-500", "focus:text-slate-950");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(main).not.toContainElement(banner);
    expect(main).toContainElement(breakdownRegion);

    await user.tab();
    expect(skipLink).toHaveFocus();
  });

  it("applies AA contrast, focus, 320px reflow, and >=24px target sizing across all App controls (WCAG 1.4.3, 1.4.10, 1.4.11, 2.4.7, 2.5.8)", async () => {
    const user = userEvent.setup();
    vi.mocked(api.listGames)
      .mockRejectedValueOnce(new Error("API offline"))
      .mockResolvedValueOnce([SEEDED_GAME]);

    render(<App />);

    // Error alert reflow + Retry button border, focus contrast, and minimum target size
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("flex-wrap");
    const retryBtn = await screen.findByRole("button", { name: "Retry" });
    expect(retryBtn).toHaveClass(
      "min-h-8",
      "border-red-300/70",
      "focus-visible:outline-orange-400"
    );
    expect(retryBtn).not.toHaveClass("focus:outline-none");

    await user.click(retryBtn);

    // Header controls: 320px reflow guards, >= 3:1 borders, visible focus outlines, >= 24px targets
    const gameSelect = await screen.findByRole("combobox", { name: "Game:" });
    const downSelect = await screen.findByRole("combobox", { name: "Filter Tendencies:" });
    const newGameBtn = await screen.findByRole("button", { name: "+ New Game" });

    expect(gameSelect).toHaveClass(
      "min-h-9",
      "w-full",
      "min-w-0",
      "max-w-full",
      "border-slate-500",
      "focus-visible:outline-orange-400"
    );
    expect(gameSelect.parentElement).toHaveClass("min-w-0", "max-w-full");
    expect(gameSelect).not.toHaveClass("focus:outline-none", "border-slate-700");

    expect(downSelect).toHaveClass(
      "min-h-9",
      "min-w-0",
      "max-w-full",
      "border-slate-500",
      "focus-visible:outline-orange-400"
    );
    expect(newGameBtn).toHaveClass(
      "min-h-9",
      "border-slate-500",
      "focus-visible:outline-orange-400"
    );

    // Open New Game form and verify AA contrast, borders, focus rings, and target sizes on every field
    await user.click(newGameBtn);
    const teamInput = await screen.findByRole("textbox", { name: "Team ID" });
    const opponentInput = await screen.findByRole("textbox", { name: "Opponent" });
    const gameDateInput = await screen.findByLabelText("Game Date");
    const filmUrlInput = await screen.findByRole("textbox", {
      name: "YouTube Film URL (optional)",
    });
    const createBtn = await screen.findByRole("button", { name: "Create Game" });

    for (const input of [teamInput, opponentInput, gameDateInput, filmUrlInput]) {
      expect(input).toHaveClass(
        "placeholder:text-slate-400",
        "border-slate-500",
        "focus-visible:outline-orange-400"
      );
      expect(input).not.toHaveClass("placeholder:text-slate-500", "focus:outline-none");
    }

    expect(createBtn).toHaveClass(
      "min-h-9",
      "bg-orange-500",
      "text-slate-950",
      "focus-visible:outline-orange-400"
    );
    expect(createBtn).not.toHaveClass("text-white");
  });

  it("persists per-game filmUrl when loading film, switching games, or creating a new game", async () => {
    const user = userEvent.setup();
    const secondGame: GameBreakdown = {
      id: "67101f40a1b2c3d4e5f60002",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
      events: [],
    };
    vi.mocked(api.listGames).mockResolvedValueOnce([SEEDED_GAME, secondGame]);
    vi.mocked(api.updateGameFilmUrl).mockResolvedValueOnce({
      gameId: SEEDED_GAME.id,
      filmUrl: "https://www.youtube.com/watch?v=vEbSw8pRlNA",
    });

    render(<App />);

    // Game 1 starts with its saved filmUrl
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/Ns6cdTzH2Rg?start=0&autoplay=0&playsinline=1"
    );

    // Update Game 1's filmUrl via Load Film
    const filmInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
    await user.clear(filmInput);
    await user.type(filmInput, "vEbSw8pRlNA");
    await user.click(await screen.findByRole("button", { name: "Load Film" }));

    await waitFor(() => {
      expect(api.updateGameFilmUrl).toHaveBeenCalledWith(SEEDED_GAME.id, "vEbSw8pRlNA");
    });

    // Switch to Game 2 -> loads Game 2's unique filmUrl
    const gameSelect = await screen.findByRole("combobox", { name: "Game:" });
    await user.selectOptions(gameSelect, secondGame.id);
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );

    // Switch back to Game 1 -> shows updated saved filmUrl
    await user.selectOptions(gameSelect, SEEDED_GAME.id);
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/vEbSw8pRlNA?start=0&autoplay=0&playsinline=1"
    );

    // Create a game with an invalid film URL -> inline error; then reuse Game 2's URL -> succeeds
    await user.click(await screen.findByRole("button", { name: "+ New Game" }));
    await user.type(await screen.findByRole("textbox", { name: "Opponent" }), "Millard West");
    const newFilmInput = await screen.findByRole("textbox", {
      name: "YouTube Film URL (optional)",
    });
    await user.type(newFilmInput, "not-a-valid-url");
    await user.click(await screen.findByRole("button", { name: "Create Game" }));

    expect(newFilmInput).toHaveAttribute("aria-invalid", "true");
    expect(newFilmInput).toHaveAccessibleDescription(
      "Enter a valid YouTube URL or 11-character video ID."
    );
    expect(api.createGame).not.toHaveBeenCalled();

    vi.mocked(api.createGame).mockResolvedValueOnce({
      id: "67101f40a1b2c3d4e5f60009",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Millard West",
      gameDate: "2026-10-30T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
      events: [],
    });

    await user.clear(newFilmInput);
    await user.type(newFilmInput, "https://www.youtube.com/watch?v=XQidK23zSPU");
    await user.click(await screen.findByRole("button", { name: "Create Game" }));

    await waitFor(() => {
      expect(api.createGame).toHaveBeenCalledWith(
        expect.objectContaining({
          opponent: "Millard West",
          filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
        })
      );
    });
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );
  });

  it("filters games via the Team dropdown and creates a new team with inline duplicate validation", async () => {
    const user = userEvent.setup();
    const westsideGame: GameBreakdown = {
      id: "67101f40a1b2c3d4e5f60003",
      teamId: "OMAHA-WESTSIDE-VARSITY",
      opponent: "Millard South",
      gameDate: "2026-10-09T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=vEbSw8pRlNA",
      events: [],
    };
    vi.mocked(api.listGames).mockResolvedValueOnce([SEEDED_GAME, westsideGame]);
    vi.mocked(api.listTeams).mockResolvedValueOnce([
      { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
      { teamId: "OMAHA-WESTSIDE-VARSITY", name: "Omaha Westside Varsity" },
    ]);

    render(<App />);

    const teamSelect = await screen.findByRole("combobox", { name: "Team:" });
    expect(teamSelect).toHaveValue("ALL");

    // Filter to OMAHA-WESTSIDE-VARSITY -> Game dropdown shows only Westside's game
    await user.selectOptions(teamSelect, "OMAHA-WESTSIDE-VARSITY");
    const gameSelect = await screen.findByRole("combobox", { name: "Game:" });
    expect(gameSelect).toHaveValue(westsideGame.id);
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/vEbSw8pRlNA?start=0&autoplay=0&playsinline=1"
    );

    // Toggle + New Team form and verify duplicate team inline error
    const newTeamToggle = await screen.findByRole("button", { name: "+ New Team" });
    expect(newTeamToggle).toHaveAttribute("aria-expanded", "false");
    expect(newTeamToggle).toHaveAttribute("aria-controls", "new-team-form");
    await user.click(newTeamToggle);

    const newTeamIdInput = await screen.findByRole("textbox", { name: "New Team ID" });
    const newTeamNameInput = await screen.findByRole("textbox", {
      name: "Team Name (optional)",
    });
    await user.type(newTeamIdInput, "OMAHA-WESTSIDE-VARSITY");
    await user.click(await screen.findByRole("button", { name: "Create Team" }));

    expect(newTeamIdInput).toHaveAttribute("aria-invalid", "true");
    expect(newTeamIdInput).toHaveAccessibleDescription(
      "Team 'OMAHA-WESTSIDE-VARSITY' already exists."
    );
    expect(api.createTeam).not.toHaveBeenCalled();

    // Create a brand-new team -> selects it, shows team empty state, and pre-fills + New Game
    vi.mocked(api.createTeam).mockResolvedValueOnce({
      id: "67101f40a1b2c3d4e5f60077",
      teamId: "MILLARD-SOUTH-VARSITY",
      name: "Millard South Varsity",
    });

    await user.clear(newTeamIdInput);
    await user.type(newTeamIdInput, "MILLARD-SOUTH-VARSITY");
    await user.type(newTeamNameInput, "Millard South Varsity");
    await user.click(await screen.findByRole("button", { name: "Create Team" }));

    await waitFor(() => {
      expect(api.createTeam).toHaveBeenCalledWith({
        teamId: "MILLARD-SOUTH-VARSITY",
        name: "Millard South Varsity",
      });
    });

    expect(await screen.findByRole("combobox", { name: "Team:" })).toHaveValue(
      "MILLARD-SOUTH-VARSITY"
    );
    expect(await screen.findByText("No games found for MILLARD-SOUTH-VARSITY")).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "+ New Game" }));
    expect(await screen.findByRole("textbox", { name: "Team ID" })).toHaveValue(
      "MILLARD-SOUTH-VARSITY"
    );
  });

  it("confirms and cascade-deletes a selected team and its games, and surfaces delete errors", async () => {
    const user = userEvent.setup();
    const westsideGame: GameBreakdown = {
      id: "67101f40a1b2c3d4e5f60003",
      teamId: "OMAHA-WESTSIDE-VARSITY",
      opponent: "Millard South",
      gameDate: "2026-10-09T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=vEbSw8pRlNA",
      events: [],
    };
    vi.mocked(api.listGames).mockResolvedValueOnce([SEEDED_GAME, westsideGame]);
    vi.mocked(api.listTeams).mockResolvedValueOnce([
      { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
      { teamId: "OMAHA-WESTSIDE-VARSITY", name: "Omaha Westside Varsity" },
    ]);

    render(<App />);

    const teamSelect = await screen.findByRole("combobox", { name: "Team:" });
    expect(screen.queryByRole("button", { name: /Delete Team/i })).not.toBeInTheDocument();

    // Select a specific team -> Delete Team button appears
    await user.selectOptions(teamSelect, "OMAHA-WESTSIDE-VARSITY");
    const deleteTeamBtn = await screen.findByRole("button", {
      name: "Delete Team OMAHA-WESTSIDE-VARSITY",
    });
    expect(deleteTeamBtn).toHaveAttribute("aria-expanded", "false");
    expect(deleteTeamBtn).toHaveAttribute("aria-controls", "delete-team-confirm");

    // Open inline confirmation and cancel via Keep Team
    await user.click(deleteTeamBtn);
    const confirmRegion = await screen.findByRole("region", {
      name: "Confirm team deletion",
    });
    expect(confirmRegion).toHaveTextContent(
      /Delete team OMAHA-WESTSIDE-VARSITY and its 1 game\? This cannot be undone\./
    );

    await user.click(await screen.findByRole("button", { name: "Keep Team" }));
    expect(
      screen.queryByRole("region", { name: "Confirm team deletion" })
    ).not.toBeInTheDocument();
    expect(api.deleteTeam).not.toHaveBeenCalled();

    // Failed delete surfaces error alert without removing team
    vi.mocked(api.deleteTeam).mockRejectedValueOnce(new Error("API 500"));
    await user.click(deleteTeamBtn);
    await user.click(await screen.findByRole("button", { name: "Confirm Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not delete team: API 500"
    );
    expect(teamSelect).toHaveValue("OMAHA-WESTSIDE-VARSITY");

    // Successful delete removes team & its games and resets to All Teams
    vi.mocked(api.deleteTeam).mockResolvedValueOnce(undefined);
    await user.click(await screen.findByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.deleteTeam).toHaveBeenCalledWith("OMAHA-WESTSIDE-VARSITY");
    });
    expect(await screen.findByRole("combobox", { name: "Team:" })).toHaveValue("ALL");
    expect(
      screen.queryByRole("option", { name: /OMAHA-WESTSIDE-VARSITY/ })
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (2)" })
    ).toBeInTheDocument();
  });

  it("confirms and deletes a single game, refreshes tendencies for remaining games, and handles delete errors", async () => {
    const user = userEvent.setup();
    const secondGame: GameBreakdown = {
      id: "67101f40a1b2c3d4e5f60002",
      teamId: "LINCOLN-NORTH-STAR-VARSITY",
      opponent: "Lincoln East",
      gameDate: "2026-10-23T19:00:00Z",
      sport: "Football",
      filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
      events: [],
    };
    vi.mocked(api.listGames).mockResolvedValueOnce([SEEDED_GAME, secondGame]);

    render(<App />);

    const deleteGameBtn = await screen.findByRole("button", {
      name: "Delete Game LINCOLN-NORTH-STAR-VARSITY vs. Omaha Westside",
    });
    expect(deleteGameBtn).toHaveAttribute("aria-expanded", "false");
    expect(deleteGameBtn).toHaveAttribute("aria-controls", "delete-game-confirm");

    // Open inline confirmation and cancel via Keep Game
    await user.click(deleteGameBtn);
    const confirmRegion = await screen.findByRole("region", {
      name: "Confirm game deletion",
    });
    expect(confirmRegion).toHaveTextContent(
      /Delete game LINCOLN-NORTH-STAR-VARSITY vs\. Omaha Westside \(Oct 16, 2026\) and its 2 plays\? This cannot be undone\./
    );

    await user.click(await screen.findByRole("button", { name: "Keep Game" }));
    expect(
      screen.queryByRole("region", { name: "Confirm game deletion" })
    ).not.toBeInTheDocument();
    expect(api.deleteGame).not.toHaveBeenCalled();

    // Failed delete shows alert and retains game
    vi.mocked(api.deleteGame).mockRejectedValueOnce(new Error("API 500"));
    await user.click(deleteGameBtn);
    await user.click(await screen.findByRole("button", { name: "Confirm Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not delete game: API 500"
    );
    expect(await screen.findByRole("combobox", { name: "Game:" })).toHaveValue(SEEDED_GAME.id);

    // Successful delete removes only SEEDED_GAME, selects secondGame, and refreshes tendencies
    vi.mocked(api.deleteGame).mockResolvedValueOnce(undefined);
    vi.mocked(api.getTeamTendencies).mockResolvedValueOnce([]);
    await user.click(await screen.findByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.deleteGame).toHaveBeenCalledWith(SEEDED_GAME.id);
    });
    await screen.findByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Lincoln East.*Live MongoDB API/);
    expect(await screen.findByRole("combobox", { name: "Game:" })).toHaveValue(secondGame.id);
    expect(
      await screen.findByRole("cell", { name: "No plays match the current down filter." })
    ).toBeInTheDocument();
  });
});
