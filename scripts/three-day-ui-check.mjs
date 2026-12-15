import assert from "node:assert/strict";
import { chromium, webkit, expect } from "playwright/test";
import AxeBuilder from "@axe-core/playwright";

export async function runThreeDayChecks({ server, model, browsers, prepare, fixtureBackend, navigate, assertLayout, settlePresentation }) {
  const nutrition = await server.ssrLoadModule("/src/features/nutrition/model.ts");
  const start = "2026-11-19", today = "2026-12-14";
  for (const [engine, width, colorScheme] of [
    [webkit, 402, "dark"], [webkit, 320, "light"], [chromium, 1440, "light"],
  ]) {
    const seed = model.emptyStore(start);
    seed.nutrition = nutrition.saveProfile(nutrition.emptyNutrition(), {
      age: 30, heightCm: 175, startWeightKg: 80, equation: "male", baselineSteps: 2500,
    }, start, [], start + "T19:00:00Z");
    seed.coaching = {
      version: 1, homeFrom: start, legacyImported: true,
      choices: { previous: {
        id: "previous", effectiveOn: start, updatedAt: start + "T19:00:00Z",
        mode: "home", date: "", time: "", weekdays: [], minutes: 60,
        stage: "introduction", rhythm: { kind: "every-other-day", anchor: start },
      } },
    };
    const browser = await engine.launch();
    browsers.push(browser);
    const context = await browser.newContext({
      viewport: { width, height: 874 }, colorScheme, timezoneId: "America/Vancouver",
      reducedMotion: "reduce", isMobile: width < 720, hasTouch: width < 720,
    });
    const backend = fixtureBackend(seed);
    const signedIn = width === 402;
    const { page, errors } = await prepare(context, backend, signedIn ? undefined : seed, today + "T19:00:00Z");
    if (signedIn) {
      await page.getByRole("button", { name: "Account and sync settings", exact: true }).click();
      await page.getByLabel("Email", { exact: true }).fill("fixture@example.test");
      await page.getByLabel("Password", { exact: true }).fill("fixture-password");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.locator(".account-row")).toContainText("fixture@example.test");
    }
    const check = async (screen, selector) => {
      await settlePresentation(page);
      await assertLayout(page, "3 days " + screen + " " + width);
      await page.screenshot({ path: `outputs/ui-check/three-${width}-${screen}.png` });
      const audit = await new AxeBuilder({ page }).include(selector).withRules(["color-contrast"]).analyze();
      assert.deepEqual(audit.violations.map(v => v.nodes.map(n => n.failureSummary)), []);
    };
    const coach = page.locator(".coach-plan");
    await coach.getByRole("button", { name: /Start a 3-day plan/ }).click();
    await expect(coach.getByLabel("First training day")).toHaveValue(today);
    const preview = coach.locator(".coach-schedule-preview li");
    for (const [i, title] of ["Full body A", "Full body B", "Full body C"].entries())
      await expect(preview.nth(i * 2)).toContainText(title);
    await coach.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.locator(".block-progress")).toContainText("0/3 lifts this week");
    if (signedIn) {
      await expect.poll(() => Object.values(backend.snapshot().coaching.choices)
        .some(c => c.rhythm?.kind === "three-weekly" && c.effectiveOn === today)).toBe(true);
      await expect(page.getByRole("button", { name: "Account and sync settings", exact: true }))
        .toContainText("Synced across devices");
    }
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(page.locator(".training-rail [data-state=lift]")).toHaveCount(3);
    await check("coach", ".block-progress");
    await page.locator(".training-rail button").first().click();
    await expect(page.locator("#today-move-machine-chest-press")).toContainText("2 sets");
    await check("today", ".strength-cue");
    await navigate(page, "Gym");
    await expect(page.locator(".gym-day-context")).toContainText("Full body A");
    await expect(page.locator(".gym-session-guidance")).toContainText("Full body · Week 1");
    await navigate(page, "Diet");
    await expect(page.locator(".mp-session-guidance")).toContainText("Evening lift");
    await expect(page.locator(".fuel-meters progress")).toHaveCount(2);
    await expect(page.locator(".fuel-target")).toContainText("1,950 kcal");
    await expect(page.getByLabel("Jump to diet week").locator("option:checked")).toContainText("Week of");
    await check("diet", ".fuel-budget");
    await page.locator(".meal-shortcut button").click();
    await expect(page.locator(".mp-meal[data-next-meal]")).toBeFocused();
    await page.locator(".mp-meal[data-next-meal] .mp-eaten-button").click();
    await expect(page.locator(".meal-shortcut")).toContainText(/Lunch/i);
    await page.getByRole("button", { name: "Next diet day" }).click();
    await expect(page.locator(".fuel-target")).toContainText("1,800 kcal");
    await expect(page.locator(".mp-session-guidance")).toHaveCount(0);
    await page.getByRole("button", { name: "Previous diet day" }).click();
    await page.getByText("Cook batch", { exact: true }).first().click();
    const instructions = page.locator(".mp-recipe-row .mp-instructions").first();
    await instructions.locator("summary").click();
    await expect(instructions).toContainText("For all portions");
    await instructions.getByRole("button", { name: "Cook step by step" }).click();
    await instructions.getByRole("button", { name: "Next step" }).click();
    await expect(instructions.locator(".cook-step")).toContainText("Step 2 of");
    await check("cook", ".cook-step");
    await navigate(page, "Progress");
    await expect(page.locator(".block-progress")).toContainText("Strength check");
    await navigate(page, "Coach");
    await page.locator(".training-rail button").nth(1).click();
    await expect(page.locator(".strength-cue")).toContainText("Recovery");
    await navigate(page, "Today");
    const choice = page.locator(".session-choice");
    await choice.getByText("Room only").click();
    await expect(page.locator(".move-main-button")).toHaveCount(4);
    await check("room", ".session-choice");
    await choice.getByText("Full gym").click();
    await expect(page.locator("#today-heading")).toHaveText("Full body A");
    await choice.getByText("Room only").click();
    for (const id of ["wall-sit", "push-up", "glute-bridge", "dead-bug"]) {
      await page.locator("#today-move-" + id + " [aria-label^='Technique:']").click();
      await expect.poll(() => page.locator("#today-move-" + id + " .entry-thumbnail img").evaluate(img => img.naturalWidth)).toBe(512);
      await expect(page.locator(".detail-media-panel .video-poster")).toBeVisible();
      await page.locator(".detail-media-panel .gif-toggle-button").click();
      const gif = page.locator(".detail-media-panel .exercise-gif");
      await expect(gif).toHaveAttribute("src", "/guides/" + id + ".gif");
      await expect.poll(() => gif.evaluate(el => el.naturalWidth)).toBe(512);
      await page.getByRole("button", { name: "Close exercise details" }).click();
    }
    await page.locator("#today-move-push-up .move-check-button").click();
    await expect(choice).toHaveCount(0);
    await navigate(page, "Gym");
    await expect(page.locator(".gym-day-context")).toContainText("Room strength");
    await navigate(page, "Progress");
    await expect(page.locator(".week-wins")).toContainText("2 working sets");
    await expect(page.locator(".week-wins")).toContainText("1 meal logged");
    await check("wins", ".week-wins");
    await page.locator(".progress-story-heading").scrollIntoViewIfNeeded();
    await check("history", ".progress-story-heading");
    if (signedIn) await expect.poll(() => backend.snapshot().days[today]?.sessionSnapshot?.code).toBe("ROOM");
    await page.reload();
    await navigate(page, "Today");
    await expect(page.locator("#today-heading")).toHaveText("Room strength");
    await expect(page.locator("#today-move-push-up .move-check-button")).toHaveAttribute("aria-label", /Reopen/);
    await page.locator("#today-move-wall-sit .entry-swap-button").click();
    await expect(page.locator(".swap-option-grid button")).toHaveCount(2);
    await page.locator(".swap-option-grid button").last().click();
    await page.locator("#exercise-detail-tab-technique").click();
    await page.locator(".detail-media-panel .gif-toggle-button").click();
    const seated = page.locator(".detail-media-panel .exercise-gif");
    await expect(seated).toHaveAttribute("src", "/guides/seated-quad-extension.gif");
    await expect.poll(() => seated.evaluate(img => img.naturalWidth)).toBe(512);
    await page.getByRole("button", { name: "Close exercise details" }).click();
    await page.getByRole("button", { name: "Mark Complete", exact: true }).click();
    await navigate(page, "Coach");
    await expect(page.locator(".block-progress")).toContainText("0/3 lifts this week");
    await expect(page.locator(".block-progress")).toContainText("1 room workout");
    await expect(page.locator(".week-wins")).toContainText("8 working sets");
    assert.deepEqual(errors, []);
    await context.close();
    await browser.close();
    console.log(`PASS three-day ${width}/${colorScheme}: schedule, Today, Gym, meals, cooking, recovery, room guides, wins, reload`);
  }
}
