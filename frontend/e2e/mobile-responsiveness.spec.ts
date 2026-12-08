import { expect, test, type Page } from "@playwright/test";

const SEEDED_GAMES = [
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

const ALL_TENDENCIES = [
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
    formation: "Trips Right",
    playType: "PASS",
    down: 3,
    distanceBucket: "Medium (4-6)",
    downAndDistance: "3rd & Medium (4-6)",
    playCount: 1,
    avgYardsPerPlay: 16,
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
  {
    formation: "Spread Doubles",
    playType: "PLAY_ACTION",
    down: 1,
    distanceBucket: "10",
    downAndDistance: "1st & 10",
    playCount: 1,
    avgYardsPerPlay: 11,
    explosivePlays: 0,
  },
];

const THIRD_DOWN_TENDENCIES = [
  {
    formation: "Trips Right",
    playType: "PASS",
    down: 3,
    distanceBucket: "Medium (4-6)",
    downAndDistance: "3rd & Medium (4-6)",
    playCount: 1,
    avgYardsPerPlay: 16,
    explosivePlays: 1,
  },
];

async function mockApi(page: Page, options?: { failGames?: boolean }) {
  const control = { failGames: options?.failGames ?? false };

  await page.route("**/api/games", async (route) => {
    if (route.request().method() === "GET") {
      if (control.failGames) {
        await route.fulfill({ status: 503, body: "Service Unavailable" });
        return;
      }
      await route.fulfill({ json: SEEDED_GAMES });
      return;
    }
    await route.continue();
  });

  await page.route("**/api/games/*/events", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        json: { eventId: "e2e-created-1", ...body },
      });
      return;
    }
    await route.continue();
  });

  await page.route("**/api/games/*/events/*", async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    await route.continue();
  });

  await page.route("**/api/teams", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        json: [{ teamId: "LINCOLN-NORTH-STAR-VARSITY", name: "Lincoln North Star Varsity" }],
      });
      return;
    }
    await route.continue();
  });

  await page.route("**/api/teams/*/tendencies*", async (route) => {
    const url = new URL(route.request().url());
    const down = url.searchParams.get("down");
    await route.fulfill({
      json: down === "3" ? THIRD_DOWN_TENDENCIES : ALL_TENDENCIES,
    });
  });

  // Prevent external YouTube network fetches during offline/fast E2E runs
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html><body></body></html>" })
  );

  return control;
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Document scrollWidth (${metrics.scrollWidth}px) exceeds viewport (${metrics.innerWidth}px)`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

const MOBILE_VIEWPORTS = [
  { name: "320px (WCAG 1.4.10 Reflow)", width: 320, height: 640 },
  { name: "375px (iPhone SE)", width: 375, height: 667 },
  { name: "390px (iPhone 14)", width: 390, height: 844 },
];

for (const vp of MOBILE_VIEWPORTS) {
  test.describe(`Mobile responsiveness at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("renders with zero horizontal overflow across all states, stacks forms vertically, and meets >=24px touch targets", async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const api = await mockApi(page, { failGames: true });
      await page.goto("/");

      // 1. Error alert state fits cleanly without overflow & Retry button >= 24px
      const alert = page.getByRole("alert");
      await expect(alert).toBeVisible();
      await assertNoHorizontalOverflow(page);

      const retryBtn = page.getByRole("button", { name: "Retry" });
      const retryBox = await retryBtn.boundingBox();
      expect(retryBox).not.toBeNull();
      expect(retryBox!.height).toBeGreaterThanOrEqual(24);
      expect(retryBox!.width).toBeGreaterThanOrEqual(24);

      api.failGames = false;
      await retryBtn.click();

      // 2. Loaded state fits cleanly with zero horizontal overflow
      await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
      await assertNoHorizontalOverflow(page);

      // 3. Header Game select stays inside viewport and stacks below its label on mobile
      const gameSelect = page.getByRole("combobox", { name: "Game:" });
      const gameSelectBox = await gameSelect.boundingBox();
      expect(gameSelectBox).not.toBeNull();
      expect(gameSelectBox!.x).toBeGreaterThanOrEqual(0);
      expect(gameSelectBox!.x + gameSelectBox!.width).toBeLessThanOrEqual(vp.width + 1);
      expect(gameSelectBox!.height).toBeGreaterThanOrEqual(24);

      // 4. YouTube URL form stacks vertically (Load Film below URL input) and fits inside viewport
      const urlInput = page.getByRole("textbox", { name: "YouTube Film URL:" });
      const loadBtn = page.getByRole("button", { name: "Load Film" });
      const urlBox = await urlInput.boundingBox();
      const loadBox = await loadBtn.boundingBox();
      expect(urlBox).not.toBeNull();
      expect(loadBox).not.toBeNull();
      expect(loadBox!.y).toBeGreaterThanOrEqual(urlBox!.y + urlBox!.height - 2);
      expect(loadBox!.x + loadBox!.width).toBeLessThanOrEqual(vp.width + 1);

      // 5. Video iframe keeps ~16:9 aspect ratio within viewport width
      const iframe = page.getByTitle("YouTube game film player");
      const iframeBox = await iframe.boundingBox();
      expect(iframeBox).not.toBeNull();
      expect(iframeBox!.x + iframeBox!.width).toBeLessThanOrEqual(vp.width + 1);
      expect(Math.abs(iframeBox!.width / iframeBox!.height - 16 / 9)).toBeLessThan(0.2);

      // 6. Play Tagger form stacks cleanly into a single column on mobile (< 640px)
      const timestampBox = await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).boundingBox();
      const quarterBox = await page.getByRole("spinbutton", { name: "Quarter" }).boundingBox();
      const formationBox = await page.getByRole("textbox", { name: "Formation" }).boundingBox();
      const logBtn = page.getByRole("button", { name: "Log Play Tag" });
      const logBtnBox = await logBtn.boundingBox();

      expect(timestampBox).not.toBeNull();
      expect(quarterBox).not.toBeNull();
      expect(formationBox).not.toBeNull();
      expect(logBtnBox).not.toBeNull();
      expect(quarterBox!.y).toBeGreaterThanOrEqual(timestampBox!.y + timestampBox!.height - 2);
      expect(formationBox!.y).toBeGreaterThanOrEqual(quarterBox!.y + quarterBox!.height - 2);
      expect(logBtnBox!.y).toBeGreaterThanOrEqual(formationBox!.y + formationBox!.height - 2);

      // 7. Tendencies table scroll container stays bounded inside viewport
      const tableWrapperWidth = await page.getByRole("table").evaluate((el) => {
        return el.parentElement ? el.parentElement.getBoundingClientRect().right : 0;
      });
      expect(tableWrapperWidth).toBeLessThanOrEqual(vp.width + 1);

      // 8. Every interactive button and select meets WCAG 2.5.8 >= 24x24px target size
      const interactiveControls = [
        page.getByRole("combobox", { name: "Game:" }),
        page.getByRole("combobox", { name: "Filter Tendencies:" }),
        page.getByRole("button", { name: "+ New Game" }),
        loadBtn,
        logBtn,
        page.getByRole("button", { name: "hashMark" }),
        page.getByRole("button", { name: "+ Add Tag" }),
        page.getByRole("button", { name: "Jump to 145s" }),
        page.getByRole("button", { name: "Delete play at 145 seconds" }),
      ];

      for (const control of interactiveControls) {
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(24);
        expect(box!.width).toBeGreaterThanOrEqual(24);
        expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 1);
      }

      // 9. + New Game form stacks vertically with zero overflow
      await page.getByRole("button", { name: "+ New Game" }).click();
      const teamBox = await page.getByRole("textbox", { name: "Team ID" }).boundingBox();
      const opponentBox = await page.getByRole("textbox", { name: "Opponent" }).boundingBox();
      const createBtnBox = await page.getByRole("button", { name: "Create Game" }).boundingBox();
      expect(teamBox).not.toBeNull();
      expect(opponentBox).not.toBeNull();
      expect(createBtnBox).not.toBeNull();
      expect(opponentBox!.y).toBeGreaterThanOrEqual(teamBox!.y + teamBox!.height - 2);
      expect(createBtnBox!.y).toBeGreaterThanOrEqual(opponentBox!.y + opponentBox!.height - 2);
      await assertNoHorizontalOverflow(page);
      await page.getByRole("button", { name: "Cancel" }).click();

      // 10. Invalid YouTube URL inline error fits cleanly without overflow
      await urlInput.fill("not-a-valid-url");
      await loadBtn.click();
      await expect(urlInput).toHaveAttribute("aria-invalid", "true");
      await assertNoHorizontalOverflow(page);

      expect(pageErrors).toEqual([]);
    });
  });
}

test.describe("Mobile interactive flow at 375px", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("logs a play, filters by down, and deletes it on mobile with zero overflow", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("180");
    await page.getByRole("spinbutton", { name: "Yards Gained" }).fill("24");
    await page.getByRole("button", { name: "Log Play Tag" }).click();

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const downFilter = page.getByRole("combobox", { name: "Filter Tendencies:" });
    await downFilter.selectOption("3");
    await expect(page.getByRole("cell", { name: "16.00" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await downFilter.selectOption("ALL");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();

    await page.getByRole("button", { name: "Delete play at 180 seconds" }).click();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});

test.describe("Tablet and Desktop responsive breakpoints", () => {
  test("uses 4-column tagger grid and horizontal URL/new-game bars at 1280px desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // URL input and Load Film sit side-by-side on desktop
    const urlBox = await page.getByRole("textbox", { name: "YouTube Film URL:" }).boundingBox();
    const loadBox = await page.getByRole("button", { name: "Load Film" }).boundingBox();
    expect(Math.abs(urlBox!.y - loadBox!.y)).toBeLessThan(12);
    expect(loadBox!.x).toBeGreaterThan(urlBox!.x + urlBox!.width - 2);

    // Play Tagger row 1 (Timestamp, Quarter, Down, Distance) shares the same row
    const tsBox = await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).boundingBox();
    const qtrBox = await page.getByRole("spinbutton", { name: "Quarter" }).boundingBox();
    const downBox = await page.getByRole("spinbutton", { name: "Down" }).boundingBox();
    const distBox = await page.getByRole("spinbutton", { name: "Distance" }).boundingBox();
    expect(Math.abs(tsBox!.y - qtrBox!.y)).toBeLessThan(6);
    expect(Math.abs(qtrBox!.y - downBox!.y)).toBeLessThan(6);
    expect(Math.abs(downBox!.y - distBox!.y)).toBeLessThan(6);

    // New Game form lays out horizontally in 4 columns at lg (1280px)
    await page.getByRole("button", { name: "+ New Game" }).click();
    const teamBox = await page.getByRole("textbox", { name: "Team ID" }).boundingBox();
    const oppBox = await page.getByRole("textbox", { name: "Opponent" }).boundingBox();
    const createBox = await page.getByRole("button", { name: "Create Game" }).boundingBox();
    expect(Math.abs(teamBox!.y - oppBox!.y)).toBeLessThan(6);
    expect(createBox!.x).toBeGreaterThan(oppBox!.x + oppBox!.width - 2);
  });

  test("renders cleanly without overflow at 768px tablet", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await mockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // At md (768px), Play Tagger uses 4 columns
    const tsBox = await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).boundingBox();
    const distBox = await page.getByRole("spinbutton", { name: "Distance" }).boundingBox();
    expect(Math.abs(tsBox!.y - distBox!.y)).toBeLessThan(6);
  });
});
