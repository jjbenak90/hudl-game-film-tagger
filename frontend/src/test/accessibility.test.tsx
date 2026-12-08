import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import * as api from "../api/filmTaggerApi";
import type { GameBreakdown } from "../api/filmTaggerApi";
import {
  FilmTimelineTagger,
  type FormationTendency,
  type LoggedPlay,
} from "../components/FilmTimelineTagger";

vi.mock("../api/filmTaggerApi", async (importOriginal) => {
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

const WCAG_AA_RUN_OPTIONS: axe.RunOptions = {
  iframes: false,
  runOnly: {
    type: "tag",
    values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  },
  // jsdom does not compute CSS styles reliably for axe color-contrast;
  // exact WCAG luminance contrast ratios are verified mathematically in wcagContrast.test.ts.
  rules: {
    "color-contrast": { enabled: false },
  },
};

const SEEDED_PLAYS: LoggedPlay[] = [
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
    customTags: { hashMark: "RIGHT", coverageShell: "Cover 3" },
  },
];

const SEEDED_GAME: GameBreakdown = {
  id: "67101f40a1b2c3d4e5f60001",
  teamId: "LINCOLN-NORTH-STAR-VARSITY",
  opponent: "Omaha Westside",
  gameDate: "2026-10-16T19:00:00Z",
  sport: "Football",
  events: SEEDED_PLAYS,
};

const SEEDED_TENDENCIES: FormationTendency[] = [
  {
    formation: "Trips Right",
    playType: "PASS",
    down: 2,
    distanceBucket: "Medium (4-6)",
    downAndDistance: "2nd & Medium (4-6)",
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

describe("WCAG 2.2 Level A & AA automated axe-core checks", () => {
  beforeEach(() => {
    vi.mocked(api.listGames).mockResolvedValue([SEEDED_GAME]);
    vi.mocked(api.listTeams).mockResolvedValue([
      { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
    ]);
    vi.mocked(api.getTeamTendencies).mockResolvedValue(SEEDED_TENDENCIES);
  });

  it("has zero axe WCAG A/AA violations in the loaded App state", async () => {
    const { container } = render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });
    await screen.findByRole("cell", { name: "22.00" });

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations with the + New Game form expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    await user.click(await screen.findByRole("button", { name: "+ New Game" }));
    await screen.findByRole("textbox", { name: "Opponent" });

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations with the + New Team form expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    await user.click(await screen.findByRole("button", { name: "+ New Team" }));
    await screen.findByRole("textbox", { name: "New Team ID" });

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations with the Delete Team confirmation expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    await user.selectOptions(
      await screen.findByRole("combobox", { name: "Team:" }),
      "LINCOLN-NORTH-STAR-VARSITY"
    );
    await user.click(
      await screen.findByRole("button", { name: "Delete Team LINCOLN-NORTH-STAR-VARSITY" })
    );
    await screen.findByRole("region", { name: "Confirm team deletion" });

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations with the Delete Game confirmation expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByRole("heading", { name: "Logged Play Timeline (2)" });

    await user.click(
      await screen.findByRole("button", {
        name: "Delete Game LINCOLN-NORTH-STAR-VARSITY vs. Omaha Westside",
      })
    );
    await screen.findByRole("region", { name: "Confirm game deletion" });

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations in the API error alert state", async () => {
    vi.mocked(api.listGames).mockRejectedValueOnce(new Error("API unavailable"));

    const { container } = render(<App />);
    await screen.findByRole("alert");

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations in the empty-games state", async () => {
    vi.mocked(api.listGames).mockResolvedValueOnce([]);
    vi.mocked(api.listTeams).mockResolvedValueOnce([]);

    const { container } = render(<App />);
    await screen.findByText("No games found in MongoDB");

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations when YouTube URL validation error is shown", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <main>
        <FilmTimelineTagger
          gameId="g1"
          tendencies={[]}
          isLoadingTendencies={true}
          recentPlays={SEEDED_PLAYS}
          onTagPlay={vi.fn().mockResolvedValue(undefined)}
          onDeletePlay={vi.fn()}
        />
      </main>
    );

    const urlInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
    await user.clear(urlInput);
    await user.type(urlInput, "not-a-valid-url");
    await user.click(await screen.findByRole("button", { name: "Load Film" }));

    expect(urlInput).toHaveAttribute("aria-invalid", "true");

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });

  it("has zero axe WCAG A/AA violations with queued customTags and custom tag validation error shown", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <main>
        <FilmTimelineTagger
          gameId="g1"
          tendencies={SEEDED_TENDENCIES}
          recentPlays={SEEDED_PLAYS}
          onTagPlay={vi.fn().mockResolvedValue(undefined)}
          onDeletePlay={vi.fn()}
        />
      </main>
    );

    await user.click(await screen.findByRole("button", { name: "coverageShell" }));
    await user.keyboard("Cover 3{Enter}");
    await screen.findByRole("button", { name: "Remove coverageShell tag" });

    // Trigger custom tag validation error while a queued chip is also rendered
    await user.click(await screen.findByRole("button", { name: "+ Add Tag" }));
    expect(await screen.findByRole("textbox", { name: "Tag Key" })).toHaveAttribute(
      "aria-invalid",
      "true"
    );

    const results = await axe.run(container, WCAG_AA_RUN_OPTIONS);
    expect(results.violations).toEqual([]);
  });
});
