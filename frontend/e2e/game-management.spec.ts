import { expect, test } from "@playwright/test";
import { createDefaultSeededGames, setupStatefulMockApi } from "./helpers/mockApi";

test.describe("Game management & multi-game switching", () => {
  test("creates a new game, selects it, persists across reload, and switches between games", async ({
    page,
  }) => {
    const initial = [
      ...createDefaultSeededGames(),
      {
        id: "67101f40a1b2c3d4e5f60002",
        teamId: "OMAHA-CENTRAL",
        opponent: "Millard North",
        gameDate: "2026-10-09T19:00:00Z",
        sport: "Football",
        filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
        events: [
          {
            eventId: "oc-1",
            timestampMs: 30000,
            quarter: 1,
            down: 1,
            distance: 10,
            formation: "Wing-T",
            playType: "RUN",
            yardsGained: 9,
            isExplosive: false,
          },
        ],
      },
    ];

    await setupStatefulMockApi(page, { initialGames: initial });
    await page.goto("/");

    // Initial game loaded
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    await expect(page.getByRole("row", { name: /Trips Right.*2nd & Medium/ })).toBeVisible();

    // Switch to second team's game and confirm timeline, tendencies, and saved film URL update
    const gameSelect = page.getByRole("combobox", { name: "Game:" });
    await gameSelect.selectOption("67101f40a1b2c3d4e5f60002");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Wing-T" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "9.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Trips Right" })).not.toBeVisible();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );

    // Open + New Game form, verify aria-expanded, and create a brand-new game (reusing a YouTube URL is allowed)
    const toggleBtn = page.getByRole("button", { name: "+ New Game" });
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    await toggleBtn.click();

    const cancelBtn = page.getByRole("button", { name: "Cancel" });
    await expect(cancelBtn).toHaveAttribute("aria-expanded", "true");

    await page.getByRole("textbox", { name: "Team ID" }).fill("LINCOLN-EAST");
    await page.getByRole("textbox", { name: "Opponent" }).fill("Bellevue West");
    await page.getByLabel("Game Date").fill("2026-10-30");
    await page
      .getByRole("textbox", { name: "YouTube Film URL (optional)" })
      .fill("https://www.youtube.com/watch?v=XQidK23zSPU");
    await page.getByRole("button", { name: "Create Game" }).click();

    // Newly created game is selected with empty tendencies and its saved film URL
    await expect(page.getByText(/LINCOLN-EAST vs\. Bellevue West.*Live MongoDB API/)).toBeVisible();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );
    await expect(
      page.getByRole("cell", { name: "No plays match the current down filter." })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "+ New Game" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );

    // Reload page and confirm new game and its saved filmUrl persisted as the top game
    await page.reload();
    await expect(page.getByText(/LINCOLN-EAST vs\. Bellevue West.*Live MongoDB API/)).toBeVisible();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );
  });

  test("handles empty database cleanly and allows creating the first game to start tagging", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { initialGames: [] });
    await page.goto("/");

    await expect(page.getByText("No games found in MongoDB")).toBeVisible();
    await expect(page.getByText(/No games are currently stored\./)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Game:" })).not.toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Game Film Play Breakdown" })
    ).not.toBeVisible();

    await page.getByRole("button", { name: "+ New Game" }).click();
    await page.getByRole("textbox", { name: "Team ID" }).fill("FIRST-TEAM");
    await page.getByRole("textbox", { name: "Opponent" }).fill("Kearney");
    await page.getByRole("button", { name: "Create Game" }).click();

    await expect(page.getByRole("heading", { name: "Game Film Play Breakdown" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Game:" })).toBeVisible();

    // Immediately tag a play on the newly created game
    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("25");
    await page.getByRole("textbox", { name: "Formation" }).fill("Empty 5-Wide");
    await page.getByRole("spinbutton", { name: "Yards Gained" }).fill("19");
    await page.getByRole("button", { name: "Log Play Tag" }).click();

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Empty 5-Wide" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "19.00" })).toBeVisible();
  });

  test("filters games by Team dropdown and creates a new team that persists across reload", async ({
    page,
  }) => {
    const initialGames = [
      ...createDefaultSeededGames(),
      {
        id: "67101f40a1b2c3d4e5f60002",
        teamId: "OMAHA-WESTSIDE-VARSITY",
        opponent: "Millard South",
        gameDate: "2026-10-09T19:00:00Z",
        sport: "Football",
        filmUrl: "https://www.youtube.com/watch?v=vEbSw8pRlNA",
        events: [
          {
            eventId: "ow-1",
            timestampMs: 22000,
            quarter: 1,
            down: 1,
            distance: 10,
            formation: "Pistol Strong",
            playType: "RUN",
            yardsGained: 7,
            isExplosive: false,
          },
        ],
      },
    ];

    await setupStatefulMockApi(page, {
      initialGames,
      initialTeams: [
        { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
        { teamId: "OMAHA-WESTSIDE-VARSITY", name: "Omaha Westside Varsity" },
      ],
    });
    await page.goto("/");

    // Filter games by selecting OMAHA-WESTSIDE-VARSITY in the Team dropdown
    const teamSelect = page.getByRole("combobox", { name: "Team:" });
    await teamSelect.selectOption("OMAHA-WESTSIDE-VARSITY");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Pistol Strong" })).toBeVisible();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/vEbSw8pRlNA?start=0&autoplay=0&playsinline=1"
    );

    // Add a brand-new team via + New Team
    const newTeamBtn = page.getByRole("button", { name: "+ New Team" });
    await expect(newTeamBtn).toHaveAttribute("aria-expanded", "false");
    await newTeamBtn.click();

    await page.getByRole("textbox", { name: "New Team ID" }).fill("MILLARD-SOUTH-VARSITY");
    await page.getByRole("textbox", { name: "Team Name (optional)" }).fill("Millard South Varsity");
    await page.getByRole("button", { name: "Create Team" }).click();

    // New team is selected with its own empty state
    await expect(teamSelect).toHaveValue("MILLARD-SOUTH-VARSITY");
    await expect(page.getByText("No games found for MILLARD-SOUTH-VARSITY")).toBeVisible();

    // Reload and verify the new team persisted in the Team dropdown
    await page.reload();
    await expect(
      page.getByRole("combobox", { name: "Team:" }).locator("option[value='MILLARD-SOUTH-VARSITY']")
    ).toHaveCount(1);

    // Select the new team, open + New Game -> Team ID is pre-filled, create its first game
    await page.getByRole("combobox", { name: "Team:" }).selectOption("MILLARD-SOUTH-VARSITY");
    await page.getByRole("button", { name: "+ New Game" }).click();
    await expect(page.getByRole("textbox", { name: "Team ID" })).toHaveValue(
      "MILLARD-SOUTH-VARSITY"
    );
    await page.getByRole("textbox", { name: "Opponent" }).fill("Elkhorn South");
    await page.getByRole("button", { name: "Create Game" }).click();

    await expect(
      page.getByText(/MILLARD-SOUTH-VARSITY vs\. Elkhorn South.*Live MongoDB API/)
    ).toBeVisible();
  });

  test("confirms and cascade-deletes a selected team and its games across reload", async ({
    page,
  }) => {
    const initialGames = [
      ...createDefaultSeededGames(),
      {
        id: "67101f40a1b2c3d4e5f60002",
        teamId: "OMAHA-WESTSIDE-VARSITY",
        opponent: "Millard South",
        gameDate: "2026-10-09T19:00:00Z",
        sport: "Football",
        filmUrl: "https://www.youtube.com/watch?v=vEbSw8pRlNA",
        events: [],
      },
    ];

    await setupStatefulMockApi(page, {
      initialGames,
      initialTeams: [
        { teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" },
        { teamId: "OMAHA-WESTSIDE-VARSITY", name: "Omaha Westside Varsity" },
      ],
    });
    await page.goto("/");

    const teamSelect = page.getByRole("combobox", { name: "Team:" });
    await expect(page.getByRole("button", { name: /Delete Team/i })).not.toBeVisible();

    await teamSelect.selectOption("OMAHA-WESTSIDE-VARSITY");
    const deleteTeamBtn = page.getByRole("button", {
      name: "Delete Team OMAHA-WESTSIDE-VARSITY",
    });
    await deleteTeamBtn.click();

    const confirmRegion = page.getByRole("region", { name: "Confirm team deletion" });
    await expect(confirmRegion).toContainText(
      "Delete team OMAHA-WESTSIDE-VARSITY and its 1 game? This cannot be undone."
    );

    // Cancel preserves team & games
    await page.getByRole("button", { name: "Keep Team" }).click();
    await expect(confirmRegion).not.toBeVisible();
    await expect(teamSelect).toHaveValue("OMAHA-WESTSIDE-VARSITY");

    // Confirm removes team & games and persists across reload
    await deleteTeamBtn.click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();

    await expect(teamSelect).toHaveValue("ALL");
    await expect(teamSelect.locator("option[value='OMAHA-WESTSIDE-VARSITY']")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("combobox", { name: "Team:" }).locator("option[value='OMAHA-WESTSIDE-VARSITY']")
    ).toHaveCount(0);
  });

  test("confirms and deletes a single game while keeping other games, and persists across reload", async ({
    page,
  }) => {
    const initialGames = [
      ...createDefaultSeededGames(),
      {
        id: "67101f40a1b2c3d4e5f60002",
        teamId: "LINCOLN-NORTH-STAR-VARSITY",
        opponent: "Lincoln East",
        gameDate: "2026-10-09T19:00:00Z",
        sport: "Football",
        filmUrl: "https://www.youtube.com/watch?v=XQidK23zSPU",
        events: [
          {
            eventId: "le-1",
            timestampMs: 20000,
            quarter: 1,
            down: 1,
            distance: 10,
            formation: "Bunch Left",
            playType: "PASS",
            yardsGained: 12,
            isExplosive: false,
          },
        ],
      },
    ];

    await setupStatefulMockApi(page, { initialGames });
    await page.goto("/");

    const deleteGameBtn = page.getByRole("button", {
      name: "Delete Game LINCOLN-NORTH-STAR-VARSITY vs. Omaha Westside",
    });
    await deleteGameBtn.click();

    const confirmRegion = page.getByRole("region", { name: "Confirm game deletion" });
    await expect(confirmRegion).toContainText(
      "Delete game LINCOLN-NORTH-STAR-VARSITY vs. Omaha Westside (Oct 16, 2026) and its 4 plays? This cannot be undone."
    );

    // Cancel keeps game intact
    await page.getByRole("button", { name: "Keep Game" }).click();
    await expect(confirmRegion).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // Confirm removes only Omaha Westside game, selects Lincoln East, and recalculates tendencies
    await deleteGameBtn.click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();

    await expect(
      page.getByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Lincoln East.*Live MongoDB API/)
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Bunch Left" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Trips Right" })).not.toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("combobox", { name: "Game:" }).locator("option[value='67101f40a1b2c3d4e5f60001']")
    ).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
  });
});
