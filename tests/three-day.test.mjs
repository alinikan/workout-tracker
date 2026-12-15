import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import {
  saveCoachChoice, threeDayStart, cancelPendingAlternatingSwitch, coachActivity,
} from "../src/features/coaching/plan.ts";
import { addDays } from "../src/features/momentum/plan.ts";
import { createMealPrep, ingredientsForRecipe, prepBatch } from "../src/features/mealPrep/plan.ts";

const server = await createServer({
  envDir: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const app = await server.ssrLoadModule("/src/App.tsx");
const start = "2026-10-01", anchor = "2026-10-30";
const date = n => addDays(anchor, n);
const liftDate = n => date(Math.floor(n / 3) * 7 + (n % 3) * 2);
const home = {
  mode: "home", date: "", time: "", weekdays: [], minutes: 60, stage: "introduction",
};
function fixture() {
  const store = app.emptyStore(start);
  const initial = { version: 1, homeFrom: start, legacyImported: true, choices: {} };
  store.coaching = saveCoachChoice(initial,
    { ...home, rhythm: { kind: "three-weekly", anchor } }, date(-2), start, date(-2) + "T19:00:00Z");
  const days = today => app.coachPlanDays(
    app.buildPlanDays(start, today), store.coaching, store.days, today,
  );
  const on = day => days(day).find(d => d.iso === day);
  return { initial, store, days, on };
}

function record(day) {
  const log = app.completePlanDay(day, app.normalizeDayLog());
  for (const [id, rows] of Object.entries(log.exercises)) {
    if (["cardio", "warmup"].includes(app.exerciseMap[id].family)) continue;
    for (const row of rows) Object.assign(row, {
      reps: "12", weight: ["dead-bug", "wall-sit", "glute-bridge"].includes(id) ? "" : "30",
      effort: "about-right",
    });
  }
  return { ...log, sessionSnapshot: day.session };
}

test("room days preserve fuel and effort without inflating full lifts, load or volume", () => {
  const { store, days, on } = fixture();
  const day = on(anchor);
  const blank = app.normalizeDayLog();
  assert.ok(app.canChooseRoom(day, blank, anchor));
  for (const log of [{ exercises: { "wall-sit": [{ reps: "8" }] } }, { swaps: { "wall-sit": "seated-quad-extension" } },
    { readiness: { jointPain: "concerning" } }, { daySkipReason: "time" }, { completed: true }])
    assert.ok(!app.canChooseRoom(day, app.normalizeDayLog(log), anchor));
  assert.ok(!app.canChooseRoom(day, blank, date(1)));
  assert.ok(!app.canChooseRoom(on(date(1)), blank, date(1)));
  const room = { ...day, session: app.roomSession };
  const moves = app.scheduledExercisesForDay(room);
  assert.equal(moves.length, 4);
  for (const move of moves) {
    assert.equal(app.locationGuideForExercise(move).type, "upstairs");
    assert.ok(move.youtubeId && move.cues.length >= 3 && move.logType !== "weight");
    assert.equal(app.recommendedSets(room, move, 0), 2);
    assert.equal(app.recommendedSets(room, move, 0, "yellow"), 1);
  }
  assert.ok(app.fuelForProjectedDay(room));
  assert.ok(!app.fuelForProjectedDay(room, { daySkipReason: "time" }));
  const log = app.completePlanDay(room, { ...blank, sessionSnapshot: app.roomSession, swaps: { "wall-sit": "seated-quad-extension" } });
  assert.equal(app.activeExerciseFor(moves[0], log).trainingLocation, "upstairs");
  const before = app.trainingProgressFor(days(anchor), store, anchor);
  store.days[anchor] = app.normalizeDayLog(JSON.parse(JSON.stringify(log)));
  const after = app.trainingProgressFor(days(anchor), store, anchor);
  assert.equal(after.target, before.target);
  assert.equal(after.credits, 0);
  assert.equal(on(anchor).session.code, "ROOM");
  const summary = app.blockSummary(days(anchor), store.days, anchor, anchor);
  assert.deepEqual([summary.scheduled, summary.weekly, summary.roomWins, summary.qualified], [3, 0, 1, 0]);
  assert.equal(on(date(2)).session.title, "Full body B");
  for (let i = 1; i <= 5; i++) store.days[liftDate(i)] = record(on(liftDate(i)));
  assert.equal(on(liftDate(6)).session.connected.strengthStage, 1);
});

test("rest doesn't earn a streak or break it, and a missed session preserves the best run", () => {
  const { days } = fixture();
  const week = days(date(9)).filter(day => day.iso >= anchor);
  const completed = new Set(Array.from({ length: 7 }, (_, i) => date(i)));
  assert.deepEqual(app.trainingStreak(week, completed, date(7)), { current: 3, best: 3 });
  assert.deepEqual(app.trainingStreak(week, completed, date(8)), { current: 0, best: 3 });
});

test("partial efforts count once, not old swaps, warmups, rest days or future food", () => {
  const { store, days } = fixture();
  store.days[anchor] = app.normalizeDayLog({ sessionSnapshot: app.roomSession,
    exercises: { "push-up": [{ done: true }, { done: false }], "wall-sit": [{ done: true }] },
    swaps: { "wall-sit": "seated-quad-extension" } });
  store.days[date(2)] = app.normalizeDayLog({ exercises: { "warmup-ramp-home-wall-sit": [{ done: true }] } });
  for (const id of [0, 3]) store.dietDays[date(id)] = { meals: { breakfast: true, lunch: true } };
  const read = () => app.weeklyWins(days(date(2)), store, date(2));
  assert.deepEqual(read().slice(-3).map(d => [d.sets, d.meals]), [[1, 2], [0, 0], [0, 0]]);
  store.days[anchor].exercises["push-up"][0].done = false;
  store.dietDays[anchor].meals.lunch = false;
  assert.deepEqual(read().at(-3), { date: anchor, sets: 0, meals: 1 });
});

test("Friday starts alternate Fri/Sun/Tue including both DST changes without rewriting history", () => {
  const { store, initial, days } = fixture();
  const projected = days(date(370));
  const before = app.coachPlanDays(app.buildPlanDays(start, date(370)), initial, {}, date(370));
  assert.deepEqual(projected.filter(d => d.iso < anchor), before.filter(d => d.iso < anchor));
  assert.equal(threeDayStart(store.coaching, date(-1)), null);
  assert.equal(threeDayStart(cancelPendingAlternatingSwitch(store.coaching, date(-1)), anchor), null);
  assert.deepEqual(app.normalizeStore(JSON.parse(JSON.stringify(store))).coaching, store.coaching);
  assert.throws(() => saveCoachChoice(initial, { ...home, rhythm: { kind: "three-weekly", anchor } }, date(1), start));
  for (const [i, day] of projected.filter(d => d.iso >= anchor).entries()) {
    const slot = ["A", null, "B", null, "C", null, null][i % 7];
    if (slot) {
      assert.equal(day.session.title, "Full body " + slot);
      assert.equal(day.session.connected.strengthStage, 1);
      assert.equal(app.recommendedSets(day, app.exerciseMap["single-arm-row"], 0), 2);
      assert.equal(day.session.exerciseIds[1], "wall-sit");
      assert.ok(day.session.exerciseIds.every(id => app.exerciseMap[id]));
    } else assert.ok(app.isRestDay(day), day.iso);
  }
});

test("earned stages change future sets at 6/12/24, including a new B accessory and same-load rep comparison", () => {
  const { store, days, on } = fixture();
  const first = on(anchor);
  for (let i = 0; i < 26; i++) {
    const day = on(liftDate(i));
    const stage = i < 6 ? 1 : i < 12 ? 2 : i < 24 ? 3 : 4;
    assert.equal(day.session.connected.strengthStage, stage, day.iso);
    assert.equal(app.recommendedSets(day, app.exerciseMap["single-arm-row"], 0), stage >= 2 ? 3 : 2);
    assert.equal(app.recommendedSets(day, app.exerciseMap["wall-sit"], 0), stage >= 3 ? 3 : 2);
    assert.equal(app.recommendedSets(day, app.exerciseMap["single-arm-row"], 0, "yellow"), 1);
    assert.equal(day.session.exerciseIds.includes("incline-reverse-fly"), i === 25);
    const log = record(day);
    if (!i) log.exercises["single-arm-row"][0].reps = "8";
    store.days[day.iso] = log;
  }
  const latest = liftDate(25);
  const projected = days(latest);
  const summary = app.blockSummary(projected, store.days, anchor, latest);
  assert.equal(summary.qualified, 26);
  assert.equal(summary.completed, 26);
  assert.equal(summary.weekly, 2);
  assert.equal(summary.comparisons[1].result.change, 4);
  assert.deepEqual(projected.find(d => d.iso === anchor).session, first.session);
  assert.deepEqual(app.normalizeStore(store).days[latest].sessionSnapshot, on(latest).session);
  const back = liftDate(36);
  assert.equal(on(back).session.connected.strengthStage, 1);
  assert.equal(app.blockSummary(days(back), store.days, anchor, back).completed, 26);
});

test("missing evidence, very hard, reduced and future sessions do not increase volume", () => {
  const { store, on, days } = fixture();
  for (let i = 0; i < 7; i++) {
    const day = on(liftDate(i));
    const log = record(day);
    const row = log.exercises["single-arm-row"][0];
    if (i === 0) row.reps = "3";
    if (i === 1) row.weight = "";
    if (i === 2) row.effort = "very-hard";
    if (i === 3) log.readiness = { energy: "low" };
    if (i === 4) log.daySkipReason = "time";
    if (i === 5) log.exercises = app.completePlanDay(day, app.normalizeDayLog()).exercises;
    store.days[day.iso] = log;
  }
  const asOf = liftDate(5);
  assert.equal(app.blockSummary(days(asOf), store.days, anchor, asOf).qualified, 0);
  assert.equal(on(liftDate(7)).session.connected.strengthStage, 1);
});

test("the next weight requires two matching wins and never coincides with a new set", () => {
  const { store, days, on } = fixture();
  const row = app.exerciseMap["single-arm-row"];
  const suggestion = i => {
    const day = on(liftDate(i));
    return app.smartLoadSuggestion(days(day.iso), store, day, row, day.session.exerciseIds.indexOf(row.id)).action?.kind;
  };
  for (let i = 0; i < 8; i++) {
    const day = on(liftDate(i));
    const log = record(day);
    if (i === 1) assert.equal(suggestion(i), "confirm");
    if (i === 2) assert.equal(suggestion(i), "increase");
    if (i === 6) assert.equal(suggestion(i), "new-set");
    if (i === 7) assert.equal(suggestion(i), "confirm");
    store.days[day.iso] = log;
  }
  assert.equal(suggestion(8), "increase");
  store.days[liftDate(7)].exercises[row.id][0].effort = "very-hard";
  assert.notEqual(suggestion(8), "increase");
});

test("all three sessions keep warm-ups separate from the working sets and require no leg machine", () => {
  const { on } = fixture();
  for (const i of [0, 1, 2]) {
    const day = on(liftDate(i));
    const moves = app.scheduledExercisesForDay(day);
    const order = moves.map(move => ["Upstairs OK", "Downstairs", "Either"].indexOf(app.locationGuideForExercise(move).label));
    assert.deepEqual(order, order.toSorted((a, b) => a - b));
    assert.ok(!moves.some(move => ["mi6-seated-row", "mi6-leg-extension", "seated-leg-extension"].includes(move.id)));
    const log = record(day);
    for (const move of moves.filter(m => m.family === "warmup")) assert.equal(log.exercises[move.id].length, 1);
    assert.equal(log.exercises["wall-sit"].length, 2);
    assert.equal(log.exercises["single-arm-row"].length, 2);
    log.completed = false;
    const arm = moves.find(move => move.family === "arms");
    log.exercises[arm.id][1].done = false;
    assert.equal(app.isPlanDayComplete(day, log), false);
  }
});

test("class, recovery and food projections share the calendar and preserve the three-day cadence", () => {
  const { store, on } = fixture();
  assert.equal(app.fuelForProjectedDay(on(anchor)), true);
  assert.equal(app.fuelForProjectedDay(on(date(1))), false);
  assert.equal(app.fuelForProjectedDay(on(anchor), { daySkipReason: "time" }), false);
  store.coaching = saveCoachChoice(store.coaching, { ...home, mode: "trial", date: date(3) },
    date(1), start, date(1) + "T18:00:00Z");
  assert.equal(coachActivity(store.coaching, start, date(3)).activity, "class");
  assert.ok(app.fuelForProjectedDay(on(date(3))));
  for (const i of [2, 4]) assert.ok(app.isRestDay(on(date(i))));
  assert.equal(on(date(7)).session.title, "Full body A");
});

test("cooking quantities include every plate, including different lift and rest portions", () => {
  const batch = prepBatch(createMealPrep(anchor), anchor, day => ({
    training: day === anchor, weightKg: 80,
    nutrition: { version: 1, calories: day === anchor ? 2050 : 1850, protein: 145 },
  }));
  const before = structuredClone(batch);
  const recipes = new Set(batch.servings.map(({ serving }) => serving.recipe.id));
  const ingredients = [...recipes].flatMap(id => ingredientsForRecipe(batch, id));
  for (const food of batch.ingredients) {
    const amount = ingredients.filter(i => i.id === food.id && i.unit === food.unit).reduce((sum, i) => sum + i.amount, 0);
    assert.ok(Math.abs(amount - food.amount) < 0.01, food.id);
  }
  assert.deepEqual(batch, before);
});
