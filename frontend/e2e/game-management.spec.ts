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
    await expect(page.getByRole("cell", { name: "Trips Right" })).toBeVisible();

    // Switch to second team's game and confirm timeline, tendencies, and saved film URL update
    const gameSelect = page.getByRole("combobox", { name: "Game:" });
    await gameSelect.selectOption("67101f40a1b2c3d4e5f60002");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Wing-T" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "9.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Trips Right" })).not.toBeVisible();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0"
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
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0"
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
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0"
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
});
