/** All training days use the existing exercise catalogue. The warm-ups have
 * separate IDs so their lighter loads never count as working-set evidence. */
export type FullBodyDay = "strength-a" | "strength-b" | "strength-c";
export type StrengthStage = 1 | 2 | 3 | 4;

export const phases = {
  1: { name: "Find your working weight", next: 6, change: "a third set for presses and rows" },
  2: { name: "Build upper-body strength", next: 12, change: "a third set for hips and thighs" },
  3: { name: "Build lower-body strength", next: 24, change: "rear-shoulder work on B days" },
  4: { name: "Build reps and strength", next: null, change: "" },
} as const;

// These are coaching checkpoints, not promises of results at a specific date.
export function strengthStage(qualified: number): StrengthStage {
  return qualified >= 24 ? 4 : qualified >= 12 ? 3 : qualified >= 6 ? 2 : 1;
}

export const focus = {
  "strength-a": "Chest, back and biceps",
  "strength-b": "Shoulders, glutes and triceps",
  "strength-c": "Hinge, chest and arms",
};

export const strengthEffort =
  "Use the warm-up to find a challenging weight. Finish working sets with about two clean reps left. Build reps before adding weight. Stop before form breaks.";

export function fullBodySession(day: FullBodyDay, stage: StrengthStage) {
  const overhead = day === "strength-b";
  const press = overhead ? "seated-db-overhead" : "machine-chest-press";
  const hinge = overhead ? "glute-bridge" : "db-rdl";
  const ids = [
    "warmup-ramp-home-wall-sit",
    "wall-sit",
    ...(!overhead ? ["hip-hinge-drill"] : []),
    "warmup-treadmill-walk",
    ...(!overhead ? ["warmup-ramp-db-rdl"] : []),
    overhead ? "warmup-ramp-seated-db-overhead" : "warmup-ramp-home-machine-press",
    "warmup-ramp-single-arm-row",
    ...(day === "strength-c" ? [hinge, press, "single-arm-row"] : [press, "single-arm-row", hinge]),
    ...(overhead && stage === 4 ? ["incline-reverse-fly"] : []),
    ...(!overhead ? ["mi6-cable-curl"] : []),
    ...(day !== "strength-a" ? ["mi6-bar-pressdown"] : []),
    "dead-bug",
  ];
  const targets: Record<string, string> = {
    "wall-sit": "10-20 sec, shallow and pain-free",
    "hip-hinge-drill": "6-8 easy unloaded reps",
    "warmup-treadmill-walk": "10 min, easy to brisk",
    "warmup-ramp-db-rdl": "6 easy reps with light dumbbells",
    "warmup-ramp-home-machine-press": "6-8 easy reps; use a clearly lighter pin",
    "warmup-ramp-seated-db-overhead": "6-8 easy reps; use light dumbbells",
    "warmup-ramp-single-arm-row": "6-8 easy per side; use a light dumbbell",
    "machine-chest-press": "8-12 reps",
    "seated-db-overhead": "8-12 reps",
    "single-arm-row": "8-12 per side",
    "db-rdl": "8-10 reps",
    "glute-bridge": "10-15 reps; pause at the top",
    "incline-reverse-fly": "12-15 controlled reps",
    "mi6-cable-curl": "10-15 reps",
    "mi6-bar-pressdown": "10-15 reps",
    "dead-bug": stage < 3 ? "6-8 per side" : "8-10 per side",
  };
  return { ids, targets, summary: `${focus[day]}. ${strengthEffort} Follow the rest time on each move. Take longer if needed.` };
}

// A swap inherits the original slot's volume, never the original pounds.
export function strengthSets(stage: StrengthStage, id: string) {
  if (stage >= 2 && ["machine-chest-press", "single-arm-row", "seated-db-overhead"].includes(id)) return 3;
  if (stage >= 3 && ["wall-sit", "db-rdl", "glute-bridge"].includes(id)) return 3;
  return 2;
}

export const homeFuel = {
  title: "Evening lift",
  timings: { breakfast: "Morning", lunch: "Midday", snack: "1-3 hours before lifting", dinner: "After lifting" },
  detail: "Use the planned snack before your session. Keep water nearby and have your dinner afterwards. No extra shake needed if your meals cover protein.",
  prepared: "Keep the batch as portioned. Just move the snack.",
};

/** Compare the same exercise and same load only. Never convert a higher load
 * with fewer reps into a fictional strength record or estimate a max. */
export function repChange(attempts: { weight: number; reps: number }[]) {
  const latest = attempts.at(-1);
  if (!latest) return null;
  const first = attempts.slice(0, -1).find((a) => a.weight === latest.weight);
  return { ...latest, change: first ? latest.reps - first.reps : null };
}
