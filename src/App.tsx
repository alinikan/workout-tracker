import { Fragment, type FormEvent, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  Activity,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Dumbbell,
  LibraryBig,
  Mail,
  Play,
  Scale,
  Search,
  ShoppingBasket,
  Sparkles,
  Trophy,
  UserRound,
  Video,
  X,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { isSupabaseConfigured, supabase, supabaseConfigError } from "./lib/supabaseClient";
import { canClaimLocalProgress, mergeProgressChanges, sameData } from "./lib/syncMerge";
import { ProductNavigation, ProgressRing, type ProductMode } from "./components/PremiumUI";
import { WorkoutMove } from "./components/WorkoutMove";
import { LoadGuidance, type LoadRecommendation, type MoveLoadGuidance } from "./components/LoadGuidance";
import { ProgramControls, TrainingJourney } from "./components/ProgramControls";
import NutritionCoach from "./features/nutrition/NutritionCoach";
import { emptyNutrition, normalizeNutrition, budgetFor as nutritionBudgetFor, planFor as nutritionPlanFor,
  profileFor as nutritionProfileFor, recentReference as nutritionReferenceFor, restartNutrition, foodEvidence, trainingFuelDay,
  type NutritionState, type ReviewEvidence, type WeightEvidence } from "./features/nutrition/model";
import { DeviceSaveStatus, SectionTabs, UndoNotice } from "./components/SessionUI";
import { WeightTrendChart } from "./components/WeightTrendChart";
import { savePresentation, undoUnchangedFields } from "./lib/presentationState";
import { initialProgram, isCalendarDate, normalizeProgram, restartedProgram, resolveResetConflict, type ProgramState } from "./lib/programLifecycle";
import { useMomentum } from "./features/momentum/useMomentum";
import CoachPlan from "./features/coaching/CoachPlan";
import { BlockProgress, WeekRail, WeeklyWins } from "./features/coaching/BlockProgress";
import { alternatingChoice, emptyCoaching, normalizeCoaching, coachActivity, coachTargets, classFuel, homeProjectionStart, threeDayStart, walkingMinutes, type CoachSchedule } from "./features/coaching/plan";
import { fullBodySession, strengthSets, strengthStage, homeFuel, phases, focus, repChange, type StrengthStage, type FullBodyDay } from "./features/coaching/threeDay";
import { alternatingSets, alternatingStageFor, alternatingStages, alternatingTargets, isAlternatingStage, type AlternatingStage } from "./features/coaching/alternating";
import { MealPrepPlanner } from "./features/mealPrep/MealPrepPlanner";
import { createMealPrep, normalizeMealPrep, prepBatch, prepBlockFor, prepServing, recipeForPrepSlot, startPrepSchedule, type MealPrepState, type PrepContext } from "./features/mealPrep/plan";
import { prepRecipeMap } from "./features/mealPrep/recipes";
import { currentJourney as momentumJourney, sortedSlots as momentumSlots } from "./features/momentum/plan";
import { resolveDay as momentumDay } from "./features/momentum/coaching";
import { isHomePlan } from "./features/momentum/trial";
import type { MomentumData } from "./features/momentum/types";

/**
 * App.tsx is intentionally the main "product brain" for this personal tracker.
 *
 * Tutorial map:
 * 1. Types describe the shape of workout, diet, progress, and sync data.
 * 2. Static data defines the exercise library, recipes, weekly schedule, and meal plan.
 * 3. Pure helper functions calculate dates, phases, progressive targets, swaps, and summaries.
 * 4. Storage helpers normalize/merge localStorage and Supabase data so old saves keep working.
 * 5. React components render the coach hub, workout tracker, diet tracker, modals, and Gym Mode.
 *
 * Keeping those layers in one file makes the app easy to customize for a single-person project:
 * change an exercise, recipe, or schedule in one place, then run the tests to make sure the main
 * behaviors are still present.
 */

// These union types keep navigation, day labels, movement categories, and statuses typo-proof.
// When TypeScript sees a value like "strength" or "diet", it can verify that the UI and helpers
// only use the values this app actually understands.
type SessionType = "strength" | "cardio" | "movement" | "recovery";
type AppMode = "hub" | "workout" | "diet";
type AppSection = "today" | "gym" | "week" | "progress" | "library";
type PrimaryDestination = "today" | "gym" | "diet" | "progress" | "coach";
type PlanWeekday = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
type IconName =
  | "activity"
  | "calendar"
  | "cart"
  | "check"
  | "chevronLeft"
  | "chevronRight"
  | "cloud"
  | "dumbbell"
  | "library"
  | "mail"
  | "play"
  | "progress"
  | "scale"
  | "search"
  | "spark"
  | "swap"
  | "trophy"
  | "user"
  | "video"
  | "x";

type Resource = {
  label: string;
  url: string;
};

type MotionDemo = {
  workoutXId: string;
  label: string;
  match: "exact" | "reference";
};

type TrainingLocation = "upstairs" | "downstairs" | "downstairs-outside" | "either" | "titan";
type SkipReason = "time" | "pain" | "equipment" | "fatigue" | "other" | "forgotten";
type MoveStatus = "pending" | "done" | "skipped";
type DayStatus = "incomplete" | "complete" | "finished-with-skips" | "skipped";
type DietMealSlot = "breakfast" | "lunch" | "snack" | "dinner";
type DietDayType = "strength" | "cardio" | "recovery";
type ExercisePriority = "main" | "accessory" | "optional";
type EffortFeedback = "too-easy" | "about-right" | "very-hard";
type ReadinessStatus = "green" | "yellow" | "red";
type EnergyLevel = "low" | "normal" | "great";
type SorenessLevel = "none" | "mild" | "high";
type JointPainLevel = "none" | "mild" | "concerning";
type SleepLevel = "poor" | "okay" | "good";
type MonthlyRecovery = "easy" | "about-right" | "very-hard";
type CalorieMode = "calculated" | "lower" | "higher";

type ExerciseTiming = {
  minRestSeconds: number;
  maxRestSeconds: number;
  setSeconds: number;
  setupSeconds: number;
};

type ReadinessLog = {
  energy?: EnergyLevel;
  soreness?: SorenessLevel;
  jointPain?: JointPainLevel;
  sleep?: SleepLevel;
};

type UserSettings = {
  calorieMode: CalorieMode;
};

type SkipRequest = {
  date: string;
  // null selects a whole workout day; the captured date is always the write target.
  originalExerciseId: string | null;
  source: "today" | "gym" | "detail";
};

type DietRecipe = {
  id: string;
  slot: DietMealSlot;
  title: string;
  shortTitle: string;
  photo: string;
  calories: string;
  protein: string;
  tags: string[];
  ingredients: string[];
  prep: string[];
  plate: string[];
};

type ShoppingCategory = "Protein & dairy" | "Produce" | "Carbs" | "Pantry";

type ShoppingItem = {
  name: string;
  category: ShoppingCategory;
  portions: string[];
  recipeNames: string[];
};

type WeightWeekSummary = {
  week: number;
  startIso: string;
  endIso: string;
  loggedDays: number;
  forgottenDays: number;
  openDays: number;
  missingDays: number;
  average: number | null;
};

type WeightEntry = {
  date: string;
  dayNumber: number;
  weight: number;
  note: string;
};

type ProteinReference = {
  weight: number | null;
  label: string;
  detail: string;
};

type AdaptiveDietTone = "logging" | "hold" | "fuel" | "tighten" | "consistency";

type WeightTrendSignal = {
  status: "waiting" | "fast-loss" | "on-track-loss" | "steady" | "stalled" | "gaining";
  label: string;
  detail: string;
  deltaKg: number | null;
};

type TrainingAdherenceSignal = {
  completed: number;
  total: number;
  percent: number;
  enough: boolean;
  label: string;
};

type AdaptiveDietCoach = {
  tone: AdaptiveDietTone;
  label: string;
  headline: string;
  detail: string;
  trend: WeightTrendSignal;
  adherence: TrainingAdherenceSignal;
};

type SmartPortionAdvice = {
  tone: AdaptiveDietTone;
  title: string;
  status: string;
  detail: string;
  items: string[];
};

// Lucide gives every product surface the same optical weight and stroke language. Keeping this
// small adapter means the rest of the application can continue using its semantic icon names.
const iconComponents: Record<IconName, LucideIcon> = {
  activity: Activity,
  calendar: CalendarDays,
  cart: ShoppingBasket,
  check: Check,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  cloud: Cloud,
  dumbbell: Dumbbell,
  library: LibraryBig,
  mail: Mail,
  play: Play,
  progress: ChartNoAxesCombined,
  scale: Scale,
  search: Search,
  spark: Sparkles,
  swap: ArrowLeftRight,
  trophy: Trophy,
  user: UserRound,
  video: Video,
  x: X,
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const Component = iconComponents[name];
  return <Component aria-hidden="true" size={size} strokeWidth={2.1} />;
}

const primaryDockItems: Array<{
  id: PrimaryDestination;
  label: string;
  icon: IconName;
}> = [
  { id: "today", label: "Today", icon: "activity" },
  { id: "gym", label: "Gym", icon: "dumbbell" },
  { id: "diet", label: "Diet", icon: "cart" },
  { id: "progress", label: "Progress", icon: "progress" },
  { id: "coach", label: "Coach", icon: "user" },
];

// The iPhone gets one navigation dock in every product area. Today is intentionally first because
// it is the user's main working surface; Week and Library remain contextual Workout tools.
function PrimaryAppDock({
  active,
  onSelect,
  notice,
}: {
  active: PrimaryDestination;
  onSelect: (destination: PrimaryDestination) => void;
  notice?: ReactNode;
}) {
  const dock = useRef<HTMLElement>(null);
  useEffect(() => {
    // Measure the whole dock, including Undo and safe-area padding. Gym's action
    // bar and document padding use this value rather than guessing a phone size.
    const measure = () => document.documentElement.style.setProperty("--control-dock-height", `${dock.current?.getBoundingClientRect().height ?? 88}px`);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (dock.current) observer?.observe(dock.current);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  return (
    <footer className="mobile-control-dock" ref={dock}>
    {notice}
    <nav className="primary-app-dock" aria-label="Recomp app navigation">
      {primaryDockItems.map((item) => (
        <button
          key={item.id}
          className={active === item.id ? "active" : ""}
          type="button"
          aria-current={active === item.id ? "page" : undefined}
          onClick={() => onSelect(item.id)}
        >
          <span className="primary-dock-icon">
            {active === item.id && (
              <motion.span
                className="primary-dock-active"
                layoutId="primary-dock-active"
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
            <Icon name={item.icon} size={20} />
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
    </footer>
  );
}

function AchievementMoment({ label }: { label: string | null }) {
  return (
    <AnimatePresence>
      {label && (
        <motion.aside
          className="achievement-moment"
          role="status"
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        >
          <span><Trophy aria-hidden="true" size={20} /></span>
          <div>
            <small>Achievement unlocked</small>
            <strong>{label}</strong>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

type Exercise = {
  id: string;
  name: string;
  shortName: string;
  family: "legs" | "push" | "pull" | "hinge" | "core" | "arms" | "warmup" | "cardio";
  equipment: string;
  loadNote?: string;
  target: string;
  reps: string;
  rest: string;
  cues: string[];
  avoid: string[];
  progression: string;
  priority?: ExercisePriority;
  timing?: Partial<ExerciseTiming>;
  motionDemo?: MotionDemo;
  youtubeId?: string;
  logType?: "weight" | "done" | "reps" | "seconds";
  loadLabel?: string;
  trainingLocation?: TrainingLocation;
  locationNote?: string;
  swapIds?: string[];
  resources: Resource[];
};

type SessionTemplate = {
  title: string;
  type: SessionType;
  code: string;
  time: string;
  summary: string;
  accent: string;
  exerciseIds: string[];
  tasks: string[];
  finisher?: string;
  connected?: { kind: "home" | "trial" | "class" | "easy"; sets: 1 | 2; targets: Record<string, string>; alternatingStage?: AlternatingStage; strengthStage?: StrengthStage };
};

type SetLog = {
  weight: string;
  reps: string;
  effort?: EffortFeedback;
  done: boolean;
};

type DayLog = {
  completed: boolean;
  // Freeze the earned level when a current/past day is first edited; later history edits
  // must not add sets to a workout that was already logged at an easier level.
  trainingWeek?: number;
  sessionSnapshot?: SessionTemplate;
  daySkipReason?: SkipReason;
  warmup: Record<string, boolean>;
  tasks: Record<string, boolean>;
  exercises: Record<string, SetLog[]>;
  skips: Record<string, SkipReason>;
  swaps: Record<string, string>;
  readiness: ReadinessLog;
  monthlyRecovery?: MonthlyRecovery;
  notes: string;
};

type MetricLog = {
  weight: string;
  weightKg: string;
  weightForgotten: boolean;
  photoReminderDone: boolean;
  note: string;
};

type DietDayLog = {
  completed: boolean;
  meals: Record<DietMealSlot, boolean>;
  swaps: Partial<Record<DietMealSlot, string>>;
  notes: string;
  // A checked meal is a historical fact, not a pointer to a changing menu.
  recipes?: Partial<Record<DietMealSlot, string>>;
  portions?: Partial<Record<DietMealSlot, { plate: string[]; calories: number; protein: number; portionVersion?: 2 }>>;
};

type TrackerStore = {
  program: ProgramState;
  days: Record<string, DayLog>;
  dietDays: Record<string, DietDayLog>;
  metrics: Record<string, MetricLog>;
  settings: UserSettings;
  mealPrep: MealPrepState;
  nutrition: NutritionState;
  coaching: CoachSchedule;
};

type StoreMeta = {
  localUpdatedAt?: string;
  lastCloudSyncedAt?: string;
  cloudUpdatedAt?: string;
  lastUserId?: string;
};

type CloudStatus = "local-only" | "signed-out" | "loading" | "saving" | "synced" | "error";

type PlanDay = {
  iso: string;
  index: number;
  week: number;
  trainingWeek?: number;
  dayName: string;
  planDayName: PlanWeekday;
  session: SessionTemplate;
};

// Storage keys are versioned. If the saved data shape ever needs a hard migration, changing these
// names is the simple escape hatch; otherwise the normalizers below keep older saved rows readable.
const STORAGE_KEY = "body-recomp-gym-tracker-v1";
const STORAGE_META_KEY = "body-recomp-gym-tracker-meta-v1";

// This date is only a migration fallback for pre-lifecycle saves, never a new
// user's start date. Calendar dates grow; training has 26 earned levels / 78 lifts.
const LEGACY_START_DATE = "2026-08-31";
const PROGRAM_DAYS = 182;
const TRAINING_WEEKS = 26;
const STRENGTH_SESSIONS_PER_WEEK = 3;
const PROGRAM_STRENGTH_SESSIONS = TRAINING_WEEKS * STRENGTH_SESSIONS_PER_WEEK;

// Strength sessions start with a short, repeatable warm-up. The extra squat, hinge, push-up, and
// plank drills stay in the library, but Month 1 should not feel like a long circuit before lifting.
const strengthWarmupIds = [
  "seated-knee-extension-warmup",
  "standing-supported-hip-abduction",
  "warmup-treadmill-walk",
];

const skipReasonOptions: Array<{ id: Exclude<SkipReason, "forgotten">; label: string }> = [
  { id: "time", label: "Time" },
  { id: "pain", label: "Pain" },
  { id: "equipment", label: "Equipment" },
  { id: "fatigue", label: "Fatigue" },
  { id: "other", label: "Other" },
];

const effortOptions: Array<{ id: EffortFeedback; label: string; detail: string }> = [
  {
    id: "too-easy",
    label: "Too easy",
    detail: "The set finished with more reps available than planned.",
  },
  {
    id: "about-right",
    label: "About right",
    detail: "The set matched the target effort and form stayed clean.",
  },
  {
    id: "very-hard",
    label: "Very hard",
    detail: "Form slowed down or the set felt close to failure.",
  },
];

const readinessQuestions = {
  energy: [
    { id: "low", label: "Low" },
    { id: "normal", label: "Normal" },
    { id: "great", label: "Great" },
  ],
  soreness: [
    { id: "none", label: "None" },
    { id: "mild", label: "Mild" },
    { id: "high", label: "High" },
  ],
  jointPain: [
    { id: "none", label: "None" },
    { id: "mild", label: "Mild" },
    { id: "concerning", label: "Concerning" },
  ],
  sleep: [
    { id: "poor", label: "Poor" },
    { id: "okay", label: "Okay" },
    { id: "good", label: "Good" },
  ],
} satisfies {
  energy: Array<{ id: EnergyLevel; label: string }>;
  soreness: Array<{ id: SorenessLevel; label: string }>;
  jointPain: Array<{ id: JointPainLevel; label: string }>;
  sleep: Array<{ id: SleepLevel; label: string }>;
};

const monthlyRecoveryOptions: Array<{ id: MonthlyRecovery; label: string }> = [
  { id: "easy", label: "Easy" },
  { id: "about-right", label: "About right" },
  { id: "very-hard", label: "Very hard" },
];

// These accessories were added to the lower-body days and scale separately from the main compound
// lifts so quads and hamstrings get direct machine work without making early weeks overwhelming.
const lowerMachineAccessoryIds = ["seated-leg-extension", "seated-leg-curl"];

// Meal slots are defined once and reused by logs, UI cards, swap filtering, and completion checks.
const dietMealSlots: Array<{ id: DietMealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

// Macro targets are intentionally presented as ranges. A beginner can follow the meals without
// micromanaging, while still understanding why strength days carry more carbs than recovery days.
const dietTargets: Record<DietDayType, { label: string; calories: string; protein: string; carbs: string; fat: string }> = {
  strength: {
    label: "Strength day",
    calories: "~2,050 kcal",
    protein: "150-165 g protein",
    carbs: "205-230 g carbs",
    fat: "55-65 g fat",
  },
  cardio: {
    label: "Cardio day",
    calories: "~1,950 kcal",
    protein: "150-165 g protein",
    carbs: "175-205 g carbs",
    fat: "55-65 g fat",
  },
  recovery: {
    label: "Recovery day",
    calories: "~1,850 kcal",
    protein: "150-165 g protein",
    carbs: "135-165 g carbs",
    fat: "60-75 g fat",
  },
};

const defaultDietCalories: Record<DietDayType, number> = {
  strength: 2050,
  cardio: 1950,
  recovery: 1850,
};

const emptyStore = (startedOn = isoFromDate(new Date())): TrackerStore => ({
  program: initialProgram(startedOn),
  days: {},
  dietDays: {},
  metrics: {},
  settings: createEmptySettings(),
  mealPrep: createMealPrep(startedOn),
  nutrition: emptyNutrition(),
  coaching: emptyCoaching(),
});

// The to-buy list groups recipe ingredients into a small number of store sections. It is not tied
// to one store, so it works for Costco, a normal grocery store, or whatever is convenient.
const shoppingCategories: ShoppingCategory[] = ["Protein & dairy", "Produce", "Carbs", "Pantry"];

// Unsplash image URLs are generated from stable photo IDs so recipe cards feel visual without
// shipping large image files inside the repository.
const foodPhoto = (photoId: string) =>
  `https://images.unsplash.com/${photoId}?auto=format&fit=crop&w=900&q=80`;

// Factory helpers create fresh log objects. Returning a new object each time avoids accidentally
// sharing nested state between days, which is a common React bug in trackers.
const emptySet = (): SetLog => ({
  weight: "",
  reps: "",
  done: false,
});

const createEmptySettings = (): UserSettings => ({
  calorieMode: "calculated",
});

const createEmptyDay = (): DayLog => ({
  completed: false,
  warmup: {},
  tasks: {},
  exercises: {},
  skips: {},
  swaps: {},
  readiness: {},
  notes: "",
});

const createEmptyMetric = (): MetricLog => ({
  weight: "",
  weightKg: "",
  weightForgotten: false,
  photoReminderDone: false,
  note: "",
});

const createEmptyDietDay = (): DietDayLog => ({
  completed: false,
  meals: {
    breakfast: false,
    lunch: false,
    snack: false,
    dinner: false,
  },
  swaps: {},
  notes: "",
});

function isEffortFeedback(value: unknown): value is EffortFeedback {
  return effortOptions.some((option) => option.id === value);
}

function isMonthlyRecovery(value: unknown): value is MonthlyRecovery {
  return monthlyRecoveryOptions.some((option) => option.id === value);
}

function isCalorieMode(value: unknown): value is CalorieMode {
  return value === "calculated" || value === "lower" || value === "higher";
}

function normalizeSetLogShape(row: Partial<SetLog> | undefined): SetLog {
  return {
    weight: typeof row?.weight === "string" ? row.weight : "",
    reps: typeof row?.reps === "string" ? row.reps : "",
    effort: isEffortFeedback(row?.effort) ? row.effort : undefined,
    done: Boolean(row?.done),
  };
}

function normalizeExerciseRows(value: unknown): Record<string, SetLog[]> {
  if (!isRecord(value)) return {};

  return Object.entries(value).reduce<Record<string, SetLog[]>>((merged, [exerciseId, rows]) => {
    if (Array.isArray(rows)) {
      merged[exerciseId] = rows.map((row) => normalizeSetLogShape(row as Partial<SetLog> | undefined));
    }
    return merged;
  }, {});
}

function normalizeReadiness(value: unknown): ReadinessLog {
  if (!isRecord(value)) return {};

  return {
    energy:
      value.energy === "low" || value.energy === "normal" || value.energy === "great"
        ? value.energy
        : undefined,
    soreness:
      value.soreness === "none" || value.soreness === "mild" || value.soreness === "high"
        ? value.soreness
        : undefined,
    jointPain:
      value.jointPain === "none" || value.jointPain === "mild" || value.jointPain === "concerning"
        ? value.jointPain
        : undefined,
    sleep:
      value.sleep === "poor" || value.sleep === "okay" || value.sleep === "good"
        ? value.sleep
        : undefined,
  };
}

function normalizeSettings(value: unknown): UserSettings {
  const base = createEmptySettings();
  if (!isRecord(value)) return base;

  return {
    calorieMode: isCalorieMode(value.calorieMode) ? value.calorieMode : base.calorieMode,
  };
}

// A connected prescription is historical data, not trusted executable UI input.
// Reject malformed snapshots as a whole; never mix half an old template with a new schedule.
function normalizeSessionSnapshot(value: unknown): SessionTemplate | undefined {
  if (!isRecord(value) || !["strength", "cardio", "movement", "recovery"].includes(String(value.type))
    || !["title", "code", "time", "summary", "accent"].every(key => typeof value[key] === "string")
    || !Array.isArray(value.exerciseIds) || !value.exerciseIds.every(id => typeof id === "string" && exerciseMap[id])
    || !Array.isArray(value.tasks) || !value.tasks.every(task => typeof task === "string")) return undefined;
  if (value.connected && (!isRecord(value.connected) || !["home", "trial", "class", "easy"].includes(String(value.connected.kind))
    || (value.connected.sets !== 1 && value.connected.sets !== 2) || !isRecord(value.connected.targets)
    || (value.connected.alternatingStage !== undefined && (value.connected.kind !== "home" || !isAlternatingStage(value.connected.alternatingStage)))
    || (value.connected.strengthStage !== undefined && (value.connected.kind !== "home" || !isAlternatingStage(value.connected.strengthStage) || value.connected.alternatingStage !== undefined))
    || !Object.values(value.connected.targets).every(target => typeof target === "string"))) return undefined;
  return value as SessionTemplate;
}

// Normalizers act like small migrations. They protect the UI when localStorage or Supabase contains
// older data from before diet tracking, kg weigh-ins, skips, or swaps existed.
function normalizeDayLog(log: DayLog | undefined): DayLog {
  const savedSkipReason = isSkipReason(log?.daySkipReason) ? log.daySkipReason : undefined;
  // A real completion from another device beats an automatic rollover skip. Deliberate skip
  // reasons still beat a stale completed flag, preserving the existing safety invariant.
  const completedOverAutomaticSkip = savedSkipReason === "forgotten" && Boolean(log?.completed);
  return {
    ...createEmptyDay(),
    ...log,
    trainingWeek: typeof log?.trainingWeek === "number" && Number.isInteger(log.trainingWeek) && log.trainingWeek >= 1 && log.trainingWeek <= TRAINING_WEEKS
      ? log.trainingWeek : undefined,
    sessionSnapshot: normalizeSessionSnapshot(log?.sessionSnapshot),
    completed: (!savedSkipReason || completedOverAutomaticSkip) && Boolean(log?.completed),
    daySkipReason: completedOverAutomaticSkip ? undefined : savedSkipReason,
    warmup: log?.warmup ?? {},
    tasks: log?.tasks ?? {},
    exercises: normalizeExerciseRows(log?.exercises),
    skips: normalizeSkips(log?.skips),
    swaps: log?.swaps ?? {},
    readiness: normalizeReadiness(log?.readiness),
    monthlyRecovery: isMonthlyRecovery(log?.monthlyRecovery) ? log.monthlyRecovery : undefined,
    notes: log?.notes ?? "",
  };
}

function normalizeMetricLogShape(metric: Partial<MetricLog> | undefined): MetricLog {
  return {
    weight: typeof metric?.weight === "string" ? metric.weight : "",
    weightKg: typeof metric?.weightKg === "string" ? metric.weightKg : "",
    weightForgotten: Boolean(metric?.weightForgotten),
    photoReminderDone: Boolean(metric?.photoReminderDone),
    note: typeof metric?.note === "string" ? metric.note : "",
  };
}

function normalizeDietMeals(value: unknown): Record<DietMealSlot, boolean> {
  const base = createEmptyDietDay().meals;
  if (!isRecord(value)) return base;

  return dietMealSlots.reduce<Record<DietMealSlot, boolean>>((merged, slot) => {
    merged[slot.id] = Boolean(value[slot.id]);
    return merged;
  }, base);
}

function normalizeDietSwaps(value: unknown): Partial<Record<DietMealSlot, string>> {
  if (!isRecord(value)) return {};

  return dietMealSlots.reduce<Partial<Record<DietMealSlot, string>>>((merged, slot) => {
    const recipeId = value[slot.id];
    if (typeof recipeId === "string") merged[slot.id] = recipeId;
    return merged;
  }, {});
}

function normalizeDietDayLog(log: DietDayLog | undefined): DietDayLog {
  return {
    completed: Boolean(log?.completed),
    meals: normalizeDietMeals(log?.meals),
    swaps: normalizeDietSwaps(log?.swaps),
    notes: log?.notes ?? "",
    recipes: normalizeDietSwaps(log?.recipes),
    portions: normalizeMealPortions(log?.portions),
  };
}

// Only retain finite, displayable nutrition snapshots from local/cloud JSON.
// This is additive: older records without snapshots still use their legacy menu.
function normalizeMealPortions(value: unknown): NonNullable<DietDayLog["portions"]> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(dietMealSlots.flatMap(({ id }) => {
    const entry = value[id];
    if (!isRecord(entry) || !Array.isArray(entry.plate) ||
      !entry.plate.every((line) => typeof line === "string") ||
      typeof entry.calories !== "number" || !Number.isFinite(entry.calories) || entry.calories < 0 ||
      typeof entry.protein !== "number" || !Number.isFinite(entry.protein) || entry.protein < 0) return [];
    return [[id, { plate: entry.plate, calories: entry.calories, protein: entry.protein, ...(entry.portionVersion === 2 ? { portionVersion: 2 as const } : {}) }]];
  }));
}

function isSkipReason(value: unknown): value is SkipReason {
  return value === "forgotten" || skipReasonOptions.some((reason) => reason.id === value);
}

function normalizeSkips(value: unknown): Record<string, SkipReason> {
  if (!isRecord(value)) return {};

  return Object.entries(value).reduce<Record<string, SkipReason>>((merged, [exerciseId, reason]) => {
    if (isSkipReason(reason)) merged[exerciseId] = reason;
    return merged;
  }, {});
}

function skipReasonLabel(reason: SkipReason) {
  if (reason === "forgotten") return "Not logged before the next day";
  return skipReasonOptions.find((option) => option.id === reason)?.label ?? "Other";
}

// Exercise library data powers every workout surface: Today, Gym Mode, detail sheets, library
// search, swaps, YouTube embeds, optional GIF demos, and progress calculations.
const exerciseMap: Record<string, Exercise> = {
  "warmup-treadmill-walk": {
    id: "warmup-treadmill-walk",
    youtubeId: "2m7WxCkS4zc",
    name: "Treadmill Easy Walk",
    shortName: "Easy walk",
    family: "warmup",
    equipment: "Treadmill",
    trainingLocation: "downstairs",
    locationNote: "Do this on the downstairs treadmill so you finish warm and can start the equipment ramp sets right away.",
    target: "General warm-up",
    reps: "10 min easy",
    rest: "None",
    cues: [
      "Start at an easy pace that raises body temperature without making you breathe hard.",
      "Keep posture tall, arms relaxed, and steps quiet.",
      "Step off feeling warmer and more awake, not tired.",
    ],
    avoid: [
      "Do not turn the warm-up into cardio training.",
      "Do not hold the treadmill rails unless you need balance.",
    ],
    progression: "Build from 10 minutes toward 12-15 minutes as fitness improves, but keep it easy enough that the lifting still feels sharp.",
    motionDemo: {
      workoutXId: "3666",
      label: "Walking on incline treadmill",
      match: "reference",
    },
    logType: "done",
    loadLabel: "easy pace",
    resources: [
      {
        label: "CDC intensity guide",
        url: "https://www.cdc.gov/physical-activity-basics/measuring/index.html",
      },
    ],
  },
  "treadmill-walk": {
    id: "treadmill-walk",
    name: "Treadmill Brisk Walk",
    shortName: "Treadmill",
    family: "cardio",
    equipment: "Treadmill or outdoor route",
    trainingLocation: "downstairs-outside",
    locationNote: "Use the downstairs treadmill or an outdoor route; keep the effort at the planned talk-test pace.",
    target: "Moderate cardio",
    reps: "Talk test pace",
    rest: "As needed",
    cues: [
      "Start easy, then settle into a pace where breathing is elevated but controlled.",
      "Use speed first, then add incline only if your joints feel good.",
      "Keep shoulders relaxed, ribs stacked, and steps quiet.",
    ],
    avoid: [
      "Do not turn every walk into a max-effort test.",
      "Do not hold the treadmill rails unless you need balance.",
    ],
    progression: "Add 5 minutes per week or a small incline before chasing speed.",
    motionDemo: {
      workoutXId: "3666",
      label: "Walking on incline treadmill",
      match: "exact",
    },
    logType: "done",
    loadLabel: "pace",
    resources: [
      {
        label: "CDC intensity guide",
        url: "https://www.cdc.gov/physical-activity-basics/measuring/index.html",
      },
    ],
  },
  "cardio-cooldown-walk": {
    id: "cardio-cooldown-walk",
    name: "Treadmill Cool-Down Walk",
    shortName: "Cool-down",
    family: "cardio",
    equipment: "Treadmill or outdoor route",
    trainingLocation: "downstairs-outside",
    locationNote: "Cool down downstairs on the treadmill, or outside if the whole cardio session was outdoors.",
    target: "Cool-down",
    reps: "5 min easy",
    rest: "Done after cardio",
    cues: [
      "Reduce speed and incline until breathing settles.",
      "Keep walking until your heart rate feels clearly lower.",
      "Finish with relaxed shoulders and normal breathing.",
    ],
    avoid: [
      "Do not stop abruptly after a brisk walk unless you need to.",
      "Do not use the cool-down as extra hard cardio.",
    ],
    progression: "Keep this easy; the goal is recovery between sessions.",
    motionDemo: {
      workoutXId: "3666",
      label: "Walking on incline treadmill",
      match: "reference",
    },
    logType: "done",
    loadLabel: "easy pace",
    resources: [
      {
        label: "CDC intensity guide",
        url: "https://www.cdc.gov/physical-activity-basics/measuring/index.html",
      },
    ],
  },
  "long-cardio-walk": {
    id: "long-cardio-walk",
    name: "Long Brisk Walk",
    shortName: "Long walk",
    family: "cardio",
    equipment: "Treadmill or outdoor route",
    trainingLocation: "downstairs-outside",
    locationNote: "Use the downstairs treadmill or an outdoor route. This is not an upstairs-in-the-unit item unless you have enough walking space.",
    target: "Long moderate cardio",
    reps: "45-60 min",
    rest: "As needed",
    cues: [
      "Use the talk test: you can talk in short sentences, but you cannot sing.",
      "Keep the pace purposeful and sustainable for the whole session.",
      "Use incline only if joints feel good and your stride stays smooth.",
    ],
    avoid: [
      "Do not turn the long walk into intervals.",
      "Do not chase incline if it changes your posture or bothers your knees.",
    ],
    progression: "Build duration first, then add a small incline if recovery is good.",
    motionDemo: {
      workoutXId: "3666",
      label: "Walking on incline treadmill",
      match: "exact",
    },
    logType: "done",
    loadLabel: "pace",
    resources: [
      {
        label: "CDC intensity guide",
        url: "https://www.cdc.gov/physical-activity-basics/measuring/index.html",
      },
    ],
  },
  "seated-knee-extension-warmup": {
    id: "seated-knee-extension-warmup",
    name: "Seated Knee Extension Warm-Up",
    shortName: "Knee extension",
    family: "warmup",
    equipment: "Chair or bench",
    trainingLocation: "upstairs",
    locationNote: "Good upstairs before you go down. It warms the quads without asking you to squat or sit into a deep knee bend.",
    target: "Quadriceps activation without deep knee bend",
    reps: "8-12 each side",
    rest: "Easy",
    cues: [
      "Sit tall near the front of a chair or bench with both feet flat.",
      "Straighten one knee slowly until the thigh feels lightly active, then hold for one calm count.",
      "Lower with control, switch sides, and keep the range pain-free instead of forcing the knee fully locked.",
    ],
    avoid: [
      "Do not kick or swing the lower leg.",
      "Do not force a locked knee if the front of the knee or hip pinches.",
      "Do not treat this as a heavy leg-extension set; it is joint-friendly prep.",
    ],
    progression: "Add reps and a longer top hold only when the motion feels smooth and pain-free.",
    motionDemo: {
      workoutXId: "0585",
      label: "Leg extension pattern reference",
      match: "reference",
    },
    youtubeId: "8ORm_-xfJV4",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "CUH early knee exercises",
        url: "https://www.cuh.nhs.uk/our-services/physiotherapy-outpatients/outpatient-physio-resources/resources/knee/early-knee-exercises/",
      },
      {
        label: "NHS knee osteoarthritis exercises",
        url: "https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/leg-and-foot-problems-and-conditions/exercises-for-osteoarthritis-of-the-knee",
      },
      {
        label: "Mayo patellofemoral pain overview",
        url: "https://www.mayoclinic.org/diseases-conditions/patellofemoral-pain-syndrome/symptoms-causes/syc-20350792",
      },
    ],
  },
  "standing-supported-hip-abduction": {
    id: "standing-supported-hip-abduction",
    name: "Standing Supported Hip Abduction",
    shortName: "Hip abduction",
    family: "warmup",
    equipment: "Wall, counter, or stable post",
    trainingLocation: "upstairs",
    locationNote: "Good upstairs if you have a stable counter or wall. It wakes up the side hip without squatting.",
    target: "Side hip and knee-control prep",
    reps: "8-12 each side",
    rest: "Easy",
    cues: [
      "Hold a stable support, stand tall, and keep the working-side toes pointing mostly forward.",
      "Move the leg out to the side from the hip, leading gently with the heel instead of twisting the foot open.",
      "Pause briefly when the side hip tightens, then lower slowly without leaning your torso.",
    ],
    avoid: [
      "Do not swing the leg or use momentum.",
      "Do not lean your upper body away to make the leg go higher.",
      "Do not force a big range if the hip or outside knee feels blocked.",
    ],
    progression: "Move from 8 to 12 clean reps, then add a two-second side hold before considering a light band.",
    motionDemo: {
      workoutXId: "1427",
      label: "Straight leg outer hip abductor reference",
      match: "reference",
    },
    youtubeId: "qBqKuEQl9sI",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "South Tees hip abduction",
        url: "https://www.southtees.nhs.uk/resources/hip-abduction-in-standing/",
      },
      {
        label: "AAOS knee conditioning program",
        url: "https://www.orthoinfo.org/recovery/knee-conditioning-program",
      },
      {
        label: "Hip strengthening meta-analysis",
        url: "https://pubmed.ncbi.nlm.nih.gov/35988215/",
      },
    ],
  },
  "bodyweight-squat": {
    id: "bodyweight-squat",
    name: "Bodyweight Squat",
    shortName: "Squat",
    family: "warmup",
    equipment: "Bodyweight",
    trainingLocation: "upstairs",
    locationNote: "Optional only. Use this upstairs only if a squat pattern feels natural and pain-free; otherwise use the seated knee-extension and supported hip-abduction warm-ups.",
    target: "Optional squat-pattern practice",
    reps: "8-12 warm-up reps",
    rest: "Easy",
    cues: [
      "Feet about hip to shoulder width, chest tall, weight balanced across the full foot.",
      "Use only the range that feels available; a small comfortable bend is enough for practice.",
      "Let knees track in the same direction as your toes instead of forcing them into a textbook line.",
    ],
    avoid: [
      "Do not force a deep sit-down position.",
      "Do not use this if the hips or knees feel physically blocked.",
      "Do not round the low back at the bottom.",
    ],
    progression: "Keep this as optional skill practice. The main plan no longer depends on squats for lower-body progress.",
    motionDemo: {
      workoutXId: "1685",
      label: "Squat to overhead reach",
      match: "reference",
    },
    youtubeId: "UYbsgiiZgao",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "NASM prisoner squat",
        url: "https://www.nasm.org/resource-center/exercise-library/prisoner-squat",
      },
    ],
  },
  "hip-hinge-drill": {
    id: "hip-hinge-drill",
    name: "Hip-Hinge Drill",
    shortName: "Hip hinge",
    family: "warmup",
    equipment: "Bodyweight",
    trainingLocation: "upstairs",
    locationNote: "Good to do upstairs before heading down; keep the transition short so you do not cool off before lifting.",
    target: "Hinge pattern",
    reps: "8-12 warm-up reps",
    rest: "Easy",
    cues: [
      "Soften the knees, push hips back, and keep ribs and pelvis stacked.",
      "You should feel hamstrings load without your spine rounding.",
      "Imagine closing a car door with your hips.",
    ],
    avoid: ["Squatting the drill.", "Reaching down by rounding your back."],
    progression: "Add reps first, then use a slower hinge and brief hamstring stretch in later phases.",
    motionDemo: {
      workoutXId: "0044",
      label: "Hip-hinge pattern reference",
      match: "reference",
    },
    youtubeId: "sinpFajtRPw",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "Mayo hip hinge video",
        url: "https://www.youtube.com/watch?v=sinpFajtRPw",
      },
      {
        label: "NASM dumbbell RDL",
        url: "https://www.nasm.org/resource-center/exercise-library/dumbbell-romanian-deadlift",
      },
    ],
  },
  "incline-push-up": {
    id: "incline-push-up",
    name: "Incline Push-Up",
    shortName: "Incline push-up",
    family: "warmup",
    equipment: "Bench",
    trainingLocation: "upstairs",
    locationNote: "Good upstairs if you have a stable counter, bench, or sturdy surface; otherwise do it downstairs.",
    target: "Pressing warm-up",
    reps: "6-10 warm-up reps",
    rest: "Easy",
    cues: [
      "Hands on a bench, body in one line, elbows roughly 45 degrees from your body.",
      "Lower chest toward the bench and press away smoothly.",
      "Choose a higher surface if the rep slows or your hips sag.",
    ],
    avoid: ["Sagging hips.", "Elbows flaring straight out."],
    progression: "Add reps first, then use a slightly lower bench only if shoulder position stays clean.",
    motionDemo: {
      workoutXId: "0493",
      label: "Incline push-up",
      match: "exact",
    },
    youtubeId: "0JUrOH--Kdk",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "NASM incline push-up",
        url: "https://www.nasm.org/resource-center/exercise-library/incline-push-up",
      },
    ],
  },
  "warmup-front-plank": {
    id: "warmup-front-plank",
    name: "Warm-Up Front Plank",
    shortName: "Warm-up plank",
    family: "warmup",
    equipment: "Mat or floor",
    trainingLocation: "upstairs",
    locationNote: "Good upstairs on a mat or floor before you go down to the gym.",
    target: "Core brace rehearsal",
    reps: "20-30 sec",
    rest: "Easy",
    cues: [
      "Elbows under shoulders, ribs down, glutes lightly squeezed.",
      "Hold only long enough to wake up your brace.",
      "Stop before your hips sag or shoulders shrug.",
    ],
    avoid: ["Holding your breath.", "Sagging hips.", "Turning it into a max plank test."],
    progression: "Build the warm-up hold gradually, but stop before it turns into fatigue.",
    motionDemo: {
      workoutXId: "0464",
      label: "Front plank reference",
      match: "reference",
    },
    youtubeId: "GgOnCjmyTfY",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "ACE plank",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/32/front-plank/",
      },
      {
        label: "Mayo plank video",
        url: "https://www.youtube.com/watch?v=GgOnCjmyTfY",
      },
    ],
  },
  "warmup-ramp-leg-press": {
    id: "warmup-ramp-leg-press",
    name: "Warm-Up Ramp: Leg Press",
    shortName: "Leg press ramp",
    family: "warmup",
    equipment: "Leg press machine",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs at the leg press immediately before your working Leg Press sets.",
    target: "Specific warm-up for the first working lift",
    reps: "2 lighter sets",
    rest: "45-60 sec",
    cues: [
      "Use the same seat, foot position, and pain-free range of motion planned for your Leg Press.",
      "Set 1 should feel very easy and teach the path.",
      "Set 2 should feel closer to working weight but still clearly lighter.",
    ],
    avoid: [
      "Do not count ramp sets as working sets.",
      "Do not tire out your legs before the real Leg Press work.",
      "Do not force a deeper knee bend in warm-ups than you can repeat in working sets.",
    ],
    progression: "As your working weight rises, let the ramp weights rise too, but keep both sets crisp and non-fatiguing.",
    motionDemo: {
      workoutXId: "0739",
      label: "Sled 45 degree leg press",
      match: "reference",
    },
    youtubeId: "cDGOn-yfKJA",
    resources: [
      {
        label: "NASM beginner routine",
        url: "https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine",
      },
      {
        label: "ACSM progression model",
        url: "https://pubmed.ncbi.nlm.nih.gov/11828249/",
      },
    ],
  },
  "warmup-ramp-incline-db-press": {
    id: "warmup-ramp-incline-db-press",
    name: "Warm-Up Ramp: Incline Dumbbell Press",
    shortName: "Incline ramp",
    family: "warmup",
    equipment: "Incline bench and lighter dumbbells",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs at the bench immediately before your working Incline Dumbbell Press sets.",
    target: "Specific warm-up for the second working lift",
    reps: "2 lighter sets",
    rest: "45-60 sec",
    cues: [
      "Use the same bench angle and shoulder setup planned for Incline Dumbbell Press.",
      "Set 1 should feel like rehearsal with very light dumbbells.",
      "Set 2 should move smoothly while still leaving your chest and shoulders fresh.",
    ],
    avoid: [
      "Do not turn these into hard pressing sets.",
      "Do not bounce the dumbbells or change the bench angle.",
      "Do not use warm-up weight that makes the first working set weaker.",
    ],
    progression: "Use slightly heavier ramp dumbbells only when the working sets have clearly moved up.",
    motionDemo: {
      workoutXId: "0314",
      label: "Dumbbell incline bench press",
      match: "reference",
    },
    youtubeId: "JKnpHchOWPU",
    resources: [
      {
        label: "NASM beginner routine",
        url: "https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine",
      },
      {
        label: "NSCA dynamic warm-up",
        url: "https://www.nsca.com/education/articles/kinetic-select/introduction-to-dynamic-warm-up/",
      },
    ],
  },
  "warmup-ramp-goblet-squat": {
    id: "warmup-ramp-goblet-squat",
    name: "Warm-Up Ramp: Goblet Squat",
    shortName: "Goblet ramp",
    family: "warmup",
    equipment: "Bodyweight, light dumbbell, or light kettlebell",
    trainingLocation: "downstairs",
    locationNote: "Optional only. Use this downstairs only if you intentionally swap into Goblet Squat and the squat pattern feels comfortable.",
    target: "Optional squat-specific warm-up",
    reps: "2 lighter sets",
    rest: "45-60 sec",
    cues: [
      "Use the same comfortable stance and depth planned for Goblet Squat.",
      "Start with bodyweight or a very light weight, then use a second light set only if the first feels natural.",
      "Treat both sets as skill practice for bracing and knee tracking, not as a required deep squat.",
    ],
    avoid: [
      "Do not force a deep squat position.",
      "Do not use this if the hips or knees feel blocked.",
      "Do not make the second warm-up set feel like a working set.",
    ],
    progression: "Use this only as a swap-specific rehearsal. The default plan uses supported lower-body work instead.",
    motionDemo: {
      workoutXId: "1760",
      label: "Dumbbell goblet squat",
      match: "reference",
    },
    youtubeId: "nfX7IFK9UNI",
    resources: [
      {
        label: "NASM beginner routine",
        url: "https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine",
      },
      {
        label: "NSCA dynamic warm-up",
        url: "https://www.nsca.com/education/articles/kinetic-select/introduction-to-dynamic-warm-up/",
      },
    ],
  },
  "warmup-ramp-single-arm-row": {
    id: "warmup-ramp-single-arm-row",
    name: "Warm-Up Ramp: Single-Arm Dumbbell Row",
    shortName: "Row ramp",
    family: "warmup",
    equipment: "Bench and lighter dumbbell",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs at the bench right before Single-Arm Dumbbell Row.",
    target: "Specific warm-up for the second working lift",
    reps: "2 lighter sets each side",
    rest: "45-60 sec",
    cues: [
      "Use the same bench support and torso angle planned for Single-Arm Dumbbell Row.",
      "Do one light set each side, then one slightly heavier but still easy set each side.",
      "Feel the shoulder blade move before the working sets begin.",
    ],
    avoid: [
      "Do not twist your torso to lift the warm-up dumbbell.",
      "Do not shrug the shoulder toward your ear.",
      "Do not use these sets to test strength.",
    ],
    progression: "Let the ramp dumbbell rise only after the main row loads rise and the movement stays controlled.",
    motionDemo: {
      workoutXId: "0292",
      label: "Dumbbell one-arm bent-over row",
      match: "reference",
    },
    youtubeId: "k0cTJCfxa0Y",
    resources: [
      {
        label: "NASM beginner routine",
        url: "https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine",
      },
      {
        label: "ACSM progression model",
        url: "https://pubmed.ncbi.nlm.nih.gov/11828249/",
      },
    ],
  },
  "treadmill-finisher": {
    id: "treadmill-finisher",
    name: "Brisk Treadmill Finisher",
    shortName: "Finisher",
    family: "cardio",
    equipment: "Treadmill",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs after lifting and before the final floor core block, so you can head upstairs afterward if you want.",
    target: "Post-lift moderate cardio",
    reps: "10 min brisk",
    rest: "After lifting",
    cues: [
      "Use a purposeful walk after the weights are done.",
      "Keep intensity moderate: breathing is elevated, but you can still talk.",
      "Choose speed first, then add incline only if it feels smooth.",
    ],
    avoid: [
      "Do not sprint after a full-body lift.",
      "Do not hold the rails to force a higher incline.",
    ],
    progression: "Start at 10 minutes, build toward 12-15 minutes in later phases, and add incline only if recovery stays good.",
    motionDemo: {
      workoutXId: "3666",
      label: "Walking on incline treadmill",
      match: "exact",
    },
    logType: "done",
    loadLabel: "pace",
    resources: [
      {
        label: "CDC intensity guide",
        url: "https://www.cdc.gov/physical-activity-basics/measuring/index.html",
      },
    ],
  },
  "mobility-flow": {
    id: "mobility-flow",
    name: "Light Mobility Flow",
    shortName: "Mobility",
    family: "warmup",
    equipment: "Open floor space",
    trainingLocation: "upstairs",
    locationNote: "Good upstairs on recovery or movement days if you have enough open floor space.",
    target: "Light mobility and stretching",
    reps: "5-10 min",
    rest: "Easy",
    cues: [
      "Move slowly through hips, upper back, shoulders, and ankles.",
      "Use pain-free ranges and breathe normally.",
      "Finish feeling looser, not stretched to the limit.",
    ],
    avoid: [
      "Do not force deep stretches.",
      "Do not bounce into painful positions.",
      "Do not turn recovery work into a hard workout.",
    ],
    progression: "Add a few minutes only if it helps you feel better for the next lift.",
    motionDemo: {
      workoutXId: "1604",
      label: "World's greatest stretch",
      match: "reference",
    },
    logType: "done",
    loadLabel: "easy",
    resources: [
      {
        label: "ACE flexibility guide",
        url: "https://www.acefitness.org/resources/everyone/blog/6646/6-flexibility-exercises-for-beginners/",
      },
    ],
  },
  "leg-press": {
    id: "leg-press",
    name: "Leg Press",
    shortName: "Leg press",
    family: "legs",
    equipment: "Leg press machine",
    target: "Quadriceps, glutes, hamstrings in a supported pain-free range",
    reps: "8-12",
    rest: "90 sec",
    cues: [
      "Set the seat so your hips and knees feel comfortable, with back and tailbone flat on the pad.",
      "Use the foot angle that matches your natural hip and knee line; a slight toe-out position is fine if it feels better.",
      "Lower only as far as you can control without knee or hip pinching, then press through the whole foot without locking the knees.",
    ],
    avoid: [
      "Do not force a 90-degree knee bend or deep position just because a demo shows it.",
      "Do not let knees collapse inward or twist away from the toe line.",
      "Do not let hips lift off the pad.",
    ],
    progression: "When all sets hit the top of the rep range with the same comfortable depth and no knee or hip discomfort, add the smallest available load next time.",
    motionDemo: {
      workoutXId: "0739",
      label: "Sled 45 degree leg press",
      match: "exact",
    },
    youtubeId: "cDGOn-yfKJA",
    swapIds: ["seated-leg-extension", "glute-bridge"],
    resources: [
      {
        label: "NASM video guide",
        url: "https://www.nasm.org/resource-center/exercise-library/leg-press",
      },
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/154/seated-leg-press/",
      },
      {
        label: "Mayo demo",
        url: "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/leg-press/vid-20084684",
      },
    ],
  },
  "seated-leg-extension": {
    id: "seated-leg-extension",
    name: "Seated Leg Extension",
    shortName: "Leg extension",
    family: "legs",
    equipment: "Leg extension machine",
    loadNote: "Dedicated machine only; it is not part of your current home equipment. This entry remains for past sessions or an equipped gym. At home choose the cable or no-machine swap. On a real machine align the pivot with your knee, keep the pad above the ankle and log that machine's selected pin pounds separately.",
    target: "Quadriceps",
    reps: "10-15",
    rest: "60-75 sec",
    cues: [
      "Set the seat so your knees line up with the machine pivot and the shin pad sits just above your ankles.",
      "Keep hips and back pressed into the pad, hold the handles, and extend smoothly.",
      "Pause with quads squeezed, then lower under control without letting the stack slam.",
    ],
    avoid: [
      "Do not kick the weight up with momentum.",
      "Do not lock the knees hard at the top.",
      "Do not let hips lift or your back arch away from the pad.",
    ],
    progression: "Treat this as a quad accessory: add load only after every set reaches 15 controlled reps without knee discomfort.",
    motionDemo: {
      workoutXId: "0585",
      label: "Lever leg extension",
      match: "exact",
    },
    youtubeId: "m0FOpMEgero",
    resources: [
      {
        label: "GoodLife machine guide",
        url: "https://blog.goodlifefitness.com/video/how-to-use-the-leg-extension-and-curl-machines",
      },
      {
        label: "REP Fitness guide",
        url: "https://repfitness.com/blogs/training/leg-extensions",
      },
      {
        label: "Gym.com demo",
        url: "https://gym.com/exercises/leg-extension-machine",
      },
    ],
  },
  "glute-bridge": {
    id: "glute-bridge",
    name: "Glute Bridge",
    shortName: "Glute bridge",
    family: "hinge",
    equipment: "Mat or floor",
    trainingLocation: "downstairs",
    locationNote: "Keep this working hinge exercise downstairs inside the main strength block. Use a mat there so you do not interrupt the lifting session with a trip upstairs.",
    target: "Glutes, hamstrings, and posterior hip without a squat",
    reps: "10-15",
    rest: "60-75 sec",
    cues: [
      "Lie on your back with knees bent, feet flat, and feet placed where your knees and hips feel comfortable.",
      "Brace lightly, squeeze the glutes, and lift until hips feel extended without arching the low back.",
      "Pause for one count, then lower with control and keep the knees tracking naturally over the feet.",
    ],
    avoid: [
      "Do not push so high that the low back arches.",
      "Do not let the knees collapse or flare into a painful position.",
      "Do not load this with weight until the bodyweight version feels smooth.",
    ],
    progression: "Add reps first, then a longer top hold. Add a light dumbbell across the hips only when bodyweight reps feel easy and pain-free.",
    motionDemo: {
      workoutXId: "3013",
      label: "Low glute bridge on floor",
      match: "exact",
    },
    youtubeId: "wPM8icPu6H8",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "WorkoutX barbell glute bridge guide",
        url: "https://workoutxapp.com/exercises/barbell-glute-bridge.html",
      },
      {
        label: "NHS knee exercises",
        url: "https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/leg-and-foot-problems-and-conditions/exercises-for-osteoarthritis-of-the-knee",
      },
      {
        label: "Mayo bridge with fitness ball demo",
        url: "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/bridge-with-fitness-ball/vid-20084672",
      },
    ],
  },
  "incline-db-press": {
    id: "incline-db-press",
    name: "Incline Dumbbell Press",
    shortName: "Incline press",
    family: "push",
    equipment: "Incline bench and dumbbells",
    target: "Upper chest, shoulders, triceps",
    reps: "8-12",
    rest: "90 sec",
    cues: [
      "Set bench around 30 to 45 degrees, feet planted, shoulder blades pulled down and back.",
      "Lower the dumbbells under control toward the upper chest.",
      "Press up and slightly inward without banging the dumbbells together.",
    ],
    avoid: [
      "Do not set the bench so steep that it turns into a shoulder press.",
      "Do not arch the low back to chase heavier weight.",
    ],
    progression: "Add load only after every set reaches 12 clean reps with stable shoulders.",
    motionDemo: {
      workoutXId: "0314",
      label: "Dumbbell incline bench press",
      match: "exact",
    },
    youtubeId: "JKnpHchOWPU",
    swapIds: ["machine-chest-press", "push-up"],
    resources: [
      {
        label: "NASM two-arm guide",
        url: "https://www.nasm.org/resource-center/exercise-library/two-arm-incline-dumbbell-chest-press",
      },
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/25/incline-chest-press/",
      },
    ],
  },
  "lat-pulldown": {
    id: "lat-pulldown",
    name: "Seated Lat Pulldown",
    shortName: "Lat pulldown",
    family: "pull",
    equipment: "Lat pulldown machine",
    target: "Lats, upper back, biceps",
    reps: "8-12",
    rest: "90 sec",
    cues: [
      "Anchor thighs, brace torso, and begin by pulling shoulder blades down.",
      "Drive elbows toward your sides until they stop moving downward.",
      "Return with control and let the lats stretch without shrugging.",
    ],
    avoid: [
      "Do not lean far back to turn it into a row.",
      "Do not pull behind the neck.",
      "Do not yank with momentum.",
    ],
    progression: "Add load only when the bar path stays smooth and your chest stays proud.",
    motionDemo: {
      workoutXId: "0198",
      label: "Seated cable pulldown to the front of the chest",
      match: "exact",
    },
    youtubeId: "AkjdxVHfe6o",
    swapIds: ["assisted-pull-up", "seated-cable-row"],
    resources: [
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/158/seated-lat-pulldown/",
      },
      {
        label: "Mayo lat pull video",
        url: "https://www.youtube.com/watch?v=NbHnnvHkajg",
      },
      {
        label: "NASM form article",
        url: "https://www.nasm.org/resource-center/blog/training/the-biomechanics-of-the-lat-pulldown-muscles-grip-and-form",
      },
    ],
  },
  "db-rdl": {
    id: "db-rdl",
    name: "Dumbbell Romanian Deadlift",
    shortName: "DB RDL",
    family: "hinge",
    equipment: "Dumbbells",
    target: "Hamstrings, glutes, posterior chain",
    reps: "8-12",
    rest: "90-120 sec",
    cues: [
      "Soft knees, long spine, shoulders down, dumbbells close to your legs.",
      "Push hips back until hamstrings feel stretched.",
      "Stand by driving hips forward, not by leaning backward.",
    ],
    avoid: [
      "Do not turn it into a squat.",
      "Do not chase the floor if your back rounds.",
      "Do not let dumbbells drift away from your legs.",
    ],
    progression: "When 12s are crisp at the same depth, move up one dumbbell size.",
    motionDemo: {
      workoutXId: "1459",
      label: "Dumbbell Romanian deadlift",
      match: "exact",
    },
    youtubeId: "5WxMW-Fu5KU",
    swapIds: ["glute-bridge", "barbell-rdl"],
    resources: [
      {
        label: "NASM video guide",
        url: "https://www.nasm.org/resource-center/exercise-library/dumbbell-romanian-deadlift",
      },
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/317/romanian-deadlift/",
      },
    ],
  },
  "seated-leg-curl": {
    id: "seated-leg-curl",
    name: "Seated Leg Curl Machine",
    shortName: "Seated leg curl",
    family: "hinge",
    equipment: "Seated leg curl machine",
    loadNote: "A multi-gym attachment is not automatically a seated leg curl. Use this entry only if its manual supports seated curls with the correct thigh restraint and pivot alignment. A standing/prone attachment needs its own setup; keep the original machine or ask for a matching alternative.",
    target: "Hamstrings, calves",
    reps: "10-15",
    rest: "60-75 sec",
    cues: [
      "Adjust the seat so your knees line up with the machine pivot and the ankle pad sits just above your heels.",
      "Pin your thighs with the top pad, brace, and keep your back against the seat.",
      "Curl down by squeezing hamstrings, pause briefly, then return slowly with tension.",
    ],
    avoid: [
      "Do not lift hips or arch your lower back to finish the rep.",
      "Do not let the weight snap back on the return.",
      "Do not use a setup that pulls your knees away from the machine pivot.",
    ],
    progression: "Use controlled accessory reps. Add load only after every set reaches 15 clean reps with hips pinned and no knee irritation.",
    motionDemo: {
      workoutXId: "0599",
      label: "Lever seated leg curl",
      match: "exact",
    },
    youtubeId: "_2Kd0d-JEUM",
    resources: [
      {
        label: "NASM seated leg curl",
        url: "https://www.nasm.org/resource-center/exercise-library/seated-leg-curl",
      },
      {
        label: "NASM setup guide",
        url: "https://www.nasm.org/workout-exercise-guidance/how-to-seated-leg-curl",
      },
      {
        label: "ACE hamstrings blueprint",
        url: "https://www.acefitness.org/resources/pros/expert-articles/9015/the-hamstrings-blueprint-evidence-based-exercises-for-better-function/",
      },
    ],
  },
  "cable-crunch": {
    id: "cable-crunch",
    name: "Kneeling Cable Crunch",
    shortName: "Cable crunch",
    family: "core",
    equipment: "Cable machine and rope attachment",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs at the cable stack. Start light enough that the abs move the torso, not the arms or hips.",
    target: "Progressively loadable abs and obliques",
    reps: "10-15",
    rest: "45-60 sec",
    cues: [
      "Attach a rope high, kneel 1-2 feet from the stack, and keep the rope near the sides of your head.",
      "Exhale and curl ribs toward pelvis while hips stay mostly still.",
      "Return slowly to a stretch without letting the cable yank your low back into extension.",
    ],
    avoid: [
      "Do not pull the rope down with your arms.",
      "Do not turn the movement into a hip hinge.",
      "Do not chase heavy plates before you can feel the abs control every rep.",
    ],
    progression: "Use this as the loadable ab movement from Month 3 onward. Add reps first, then one small cable-stack jump when every set reaches 15 controlled reps.",
    motionDemo: {
      workoutXId: "0175",
      label: "Cable kneeling crunch",
      match: "exact",
    },
    youtubeId: "2-qTH6z6j28",
    resources: [
      {
        label: "WorkoutX cable crunch",
        url: "https://workoutxapp.com/exercises/cable-standing-crunch-with-rope-attachment.html",
      },
      {
        label: "Weight Training Guide video",
        url: "https://weighttraining.guide/exercises/kneeling-cable-crunch/",
      },
      {
        label: "NASM core programming",
        url: "https://www.nasm.org/resource-center/blog/training/best-abs-exercises",
      },
    ],
  },
  "front-plank": {
    id: "front-plank",
    name: "Front Plank",
    shortName: "Plank",
    family: "core",
    equipment: "Mat or floor",
    trainingLocation: "either",
    locationNote: "Either place is fine. If you go upstairs after lifting, keep the transition short and finish before you cool down.",
    target: "Core stability",
    reps: "20-45 sec",
    rest: "45-60 sec",
    cues: [
      "Elbows under shoulders, legs long, body in one line from head to heels.",
      "Ribs down, glutes gently squeezed, breathe behind the brace.",
      "Stop the set when hips sag or the low back takes over.",
    ],
    avoid: ["Holding your breath.", "Letting hips sag.", "Shrugging shoulders into ears."],
    progression: "Add 5 seconds only when the current hold is clean.",
    motionDemo: {
      workoutXId: "0464",
      label: "Front plank reference",
      match: "reference",
    },
    youtubeId: "mwlp75MS6Rg",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "NASM video guide",
        url: "https://www.nasm.org/resource-center/exercise-library/plank",
      },
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/32/front-plank/",
      },
      {
        label: "Mayo plank video",
        url: "https://www.youtube.com/watch?v=GgOnCjmyTfY",
      },
    ],
  },
  "dead-bug": {
    id: "dead-bug",
    name: "Dead Bug",
    shortName: "Dead bug",
    family: "core",
    equipment: "Mat or open floor",
    trainingLocation: "either",
    locationNote: "Either place is fine. Upstairs is practical if you have a mat and go there right after the lifting block.",
    target: "Dynamic abs, deep core, anti-extension control",
    reps: "8-12 each side",
    rest: "45-60 sec",
    cues: [
      "Lie on your back with arms up and hips and knees bent to 90 degrees.",
      "Exhale, bring ribs down, and keep the low back gently connected to the floor.",
      "Extend one arm and the opposite leg slowly, then return and alternate sides.",
    ],
    avoid: [
      "Do not let the low back arch away from the floor.",
      "Do not rush the reps or twist through the hips.",
      "Do not extend farther than you can control.",
    ],
    progression: "Add reps first, then slow the tempo or reach longer only while your ribs stay down.",
    motionDemo: {
      workoutXId: "0276",
      label: "Dead bug",
      match: "exact",
    },
    youtubeId: "bxn9FBrt4-A",
    logType: "done",
    loadLabel: "body",
    resources: [
      {
        label: "NASM dead bug",
        url: "https://www.nasm.org/resource-center/exercise-library/dead-bug",
      },
      {
        label: "NASM core programming",
        url: "https://www.nasm.org/resource-center/blog/training/best-abs-exercises",
      },
    ],
  },
  "dumbbell-biceps-curl": {
    id: "dumbbell-biceps-curl",
    name: "Dumbbell Biceps Curl",
    shortName: "DB curl",
    family: "arms",
    equipment: "Dumbbells",
    target: "Biceps, brachialis, forearms",
    reps: "10-15",
    rest: "60 sec",
    cues: [
      "Stand or sit tall with dumbbells at your sides and palms facing forward.",
      "Keep elbows close to your body and curl smoothly without swinging.",
      "Lower under control until the arms are long and wrists stay straight.",
    ],
    avoid: [
      "Do not lean back or swing the dumbbells to start the rep.",
      "Do not let elbows drift far forward before the curl finishes.",
      "Do not bend the wrists to force extra range.",
    ],
    progression: "Use small load jumps only after every set reaches 15 clean reps without swinging.",
    motionDemo: {
      workoutXId: "0416",
      label: "Dumbbell standing biceps curl",
      match: "exact",
    },
    youtubeId: "2k9co4UIlEw",
    swapIds: ["mi6-cable-curl"],
    resources: [
      {
        label: "FITTR dumbbell curl video",
        url: "https://coaching.fittr.com/exercise-video/dumbbell-bicep-curls-192/",
      },
      {
        label: "ACE seated biceps curl",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/44/seated-biceps-curl/",
      },
      {
        label: "Mayo biceps curl",
        url: "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/biceps-curl/vid-20084675",
      },
      {
        label: "NASM arm exercise guide",
        url: "https://www.nasm.org/resource-center/blog/training/9-of-the-best-arm-sculpting-exercises-to-tone-and-strengthen",
      },
    ],
  },
  "rope-triceps-pressdown": {
    id: "rope-triceps-pressdown",
    name: "Cable Rope Triceps Pressdown",
    shortName: "Rope pressdown",
    family: "arms",
    equipment: "Cable machine and rope attachment",
    target: "Triceps",
    reps: "10-15",
    rest: "60 sec",
    cues: [
      "Set the pulley high, stand tall, and pin elbows near your ribs.",
      "Press the rope down until arms are straight without leaning over the cable.",
      "Let the rope return under control until forearms rise, then repeat.",
    ],
    avoid: [
      "Do not let the elbows flare or drift forward.",
      "Do not use bodyweight to slam the rope down.",
      "Do not let the weight stack bounce between reps.",
    ],
    progression: "Add load only when elbows stay pinned and the return stays quiet for every rep.",
    motionDemo: {
      workoutXId: "0200",
      label: "Cable pushdown with rope attachment",
      match: "exact",
    },
    youtubeId: "4GHNbhQS-Zw",
    swapIds: ["mi6-bar-pressdown"],
    resources: [
      {
        label: "FITTR rope pressdown video",
        url: "https://www.fittr.com/exercise-video/cable-pushdown-with-rope-attachment-2/",
      },
      {
        label: "ACE tricep pressdown",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/333/tricep-pressdown/",
      },
      {
        label: "NASM arm exercise guide",
        url: "https://www.nasm.org/resource-center/blog/training/9-of-the-best-arm-sculpting-exercises-to-tone-and-strengthen",
      },
    ],
  },
  "goblet-squat": {
    id: "goblet-squat",
    name: "Goblet Squat",
    shortName: "Goblet squat",
    family: "legs",
    equipment: "Dumbbell or kettlebell",
    target: "Optional squat-pattern swap for quads, glutes, and core",
    reps: "8-12",
    rest: "90 sec",
    cues: [
      "Hold one weight vertically at chest height with elbows near the ribs.",
      "Brace, use only the squat depth your hips and knees clearly allow, and keep the chest tall.",
      "Stand by driving through the floor and keeping knees tracking in the same direction as the toes.",
    ],
    avoid: [
      "Do not let the weight drift away from your chest.",
      "Do not force a deep sit-down position if your hips or knees feel blocked.",
      "Do not use this as your default lower-body move unless it feels natural and pain-free.",
    ],
    progression: "Use this only as an optional swap. Add weight after every set reaches 12 with the same comfortable depth and posture.",
    motionDemo: {
      workoutXId: "1760",
      label: "Dumbbell goblet squat",
      match: "exact",
    },
    youtubeId: "nfX7IFK9UNI",
    swapIds: ["leg-press", "seated-leg-extension", "glute-bridge"],
    resources: [
      {
        label: "NASM video guide",
        url: "https://www.nasm.org/resource-center/exercise-library/goblet-squat",
      },
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/362/goblet-squat/",
      },
    ],
  },
  "single-arm-row": {
    id: "single-arm-row",
    name: "Single-Arm Dumbbell Row",
    shortName: "1-arm row",
    family: "pull",
    equipment: "Bench and dumbbell",
    target: "Lats, rhomboids, traps, rear delts",
    reps: "8-12 each side",
    rest: "75-90 sec",
    cues: [
      "Support one hand on the bench, brace, and keep hips square.",
      "Row the dumbbell toward your hip with elbow close to your side.",
      "Lower under control until the arm is long without twisting the torso.",
    ],
    avoid: [
      "Do not rotate your chest open to finish the rep.",
      "Do not shrug the working shoulder.",
      "Do not throw the weight upward.",
    ],
    progression: "Increase when both sides hit 12 reps without torso rotation.",
    motionDemo: {
      workoutXId: "0292",
      label: "Dumbbell one-arm bent-over row",
      match: "exact",
    },
    youtubeId: "k0cTJCfxa0Y",
    swapIds: ["seated-cable-row", "mi6-seated-row"],
    resources: [
      {
        label: "ACE single-arm row",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/126/single-arm-row/",
      },
      {
        label: "PureGym row demo",
        url: "https://www.puregym.com/exercises/back/rows/single-arm-dumbbell-row/",
      },
    ],
  },
  "push-up": {
    id: "push-up",
    name: "Push-Up",
    shortName: "Push-up",
    family: "push",
    equipment: "Bodyweight or bench",
    trainingLocation: "downstairs",
    locationNote: "Do this downstairs when it appears in Strength B because it sits inside the main lifting block.",
    target: "Chest, shoulders, triceps, core",
    reps: "6-15",
    rest: "60-75 sec",
    cues: [
      "Start from a rigid plank, hands slightly wider than shoulders.",
      "Lower chest toward the floor with elbows about 45 degrees from your body.",
      "Use a bench incline or knees if full reps lose shape.",
    ],
    avoid: ["Sagging hips.", "Flaring elbows straight out.", "Half reps just to add reps."],
    progression: "First earn 15 clean incline reps, then lower the surface or move to floor reps.",
    motionDemo: {
      workoutXId: "0662",
      label: "Push-up",
      match: "exact",
    },
    youtubeId: "WDIpL0pjun0",
    logType: "done",
    loadLabel: "body",
    swapIds: ["incline-db-press", "machine-chest-press"],
    resources: [
      {
        label: "NASM push-up",
        url: "https://www.nasm.org/resource-center/exercise-library/push-up",
      },
      {
        label: "ACE push-up",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/41/push-up/",
      },
      {
        label: "Mayo knee option",
        url: "https://www.youtube.com/watch?v=WcHtt6zT3Go",
      },
    ],
  },
  "seated-db-overhead": {
    id: "seated-db-overhead",
    youtubeId: "qEwKCR5JCog",
    name: "Seated Dumbbell Overhead Press",
    shortName: "DB shoulder press",
    family: "push",
    equipment: "Bench and dumbbells",
    target: "Shoulders, triceps, upper chest",
    reps: "8-12",
    rest: "75-90 sec",
    cues: [
      "Sit tall with back supported and feet flat.",
      "Brace abs, start dumbbells between shoulders and ears, wrists neutral.",
      "Press overhead without leaning back or turning it into an incline press.",
    ],
    avoid: [
      "Do not overarch the low back.",
      "Do not force elbows directly out to the side if shoulders complain.",
      "Do not lock out hard at the top.",
    ],
    progression: "Add load only when every rep has a stable rib cage and smooth descent.",
    motionDemo: {
      workoutXId: "0405",
      label: "Dumbbell seated shoulder press",
      match: "exact",
    },
    swapIds: ["machine-shoulder-press"],
    resources: [
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/45/seated-overhead-press/",
      },
      {
        label: "PureGym shoulder press",
        url: "https://www.puregym.com/exercises/arms-and-shoulders/shoulder-press/seated-shoulder-press/",
      },
    ],
  },
  "incline-reverse-fly": {
    id: "incline-reverse-fly",
    youtubeId: "Smof_df5Tng",
    name: "Incline Reverse Fly",
    shortName: "Reverse fly",
    family: "pull",
    equipment: "Incline bench and dumbbells",
    target: "Rear delts, upper back",
    reps: "12-15",
    rest: "60 sec",
    cues: [
      "Chest supported on an incline bench, arms long with a slight elbow bend.",
      "Raise dumbbells out to the sides to about shoulder height.",
      "Move with the rear shoulders and shoulder blades, not momentum.",
    ],
    avoid: [
      "Do not fling the weights behind your head.",
      "Do not shrug up.",
      "Do not use a weight that turns the set into swinging.",
    ],
    progression: "Progress slowly; clean 15s matter more than heavier dumbbells here.",
    motionDemo: {
      workoutXId: "0326",
      label: "Dumbbell incline rear lateral raise",
      match: "exact",
    },
    resources: [
      {
        label: "ACE guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/34/incline-reverse-fly/",
      },
    ],
  },
  "barbell-rdl": {
    id: "barbell-rdl",
    name: "Barbell or Dumbbell Romanian Deadlift",
    shortName: "RDL",
    family: "hinge",
    equipment: "Barbell or dumbbells",
    target: "Hamstrings, glutes, posterior chain",
    reps: "8-10",
    rest: "90-120 sec",
    cues: [
      "Use the same hinge pattern as the dumbbell RDL.",
      "Keep the bar close to your legs and brace before every rep.",
      "If bar setup feels awkward, use dumbbells without guilt.",
    ],
    avoid: [
      "Do not pull from the floor like a conventional deadlift.",
      "Do not round the low back.",
      "Do not add load faster than your hinge skill improves.",
    ],
    progression: "Use dumbbells until the hinge is automatic; then try the bar if setup is safe.",
    motionDemo: {
      workoutXId: "0085",
      label: "Barbell Romanian deadlift",
      match: "exact",
    },
    youtubeId: "V8Hdl1FiNt4",
    swapIds: ["db-rdl"],
    resources: [
      {
        label: "NASM dumbbell RDL",
        url: "https://www.nasm.org/resource-center/exercise-library/dumbbell-romanian-deadlift",
      },
      {
        label: "ACE RDL guide",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/317/romanian-deadlift/",
      },
    ],
  },
  "cable-chest-fly": {
    id: "cable-chest-fly",
    name: "Standing Cable Chest Fly",
    shortName: "Cable fly",
    family: "push",
    equipment: "Dual-cable machine or HOIST Mi6 with two handles",
    loadNote: "The HOIST Mi6 is a suitable setup for this movement. Use equal pin settings, log pounds PER STACK, and keep pulley height and stance consistent. Do not compare Mi6 pin numbers with another cable machine.",
    target: "Chest, front shoulders",
    reps: "10-15",
    rest: "60 sec",
    cues: [
      "Set handles around shoulder height, step forward, and keep a slight elbow bend.",
      "Bring hands together in front of the chest and pause briefly.",
      "Return slowly until hands line up around the chest, not far behind you.",
    ],
    avoid: [
      "Do not overload and turn it into a press.",
      "Do not let shoulders roll forward.",
      "Do not stretch beyond control.",
    ],
    progression: "Add reps first; increase weight only when the arc stays smooth.",
    motionDemo: {
      workoutXId: "0227",
      label: "Cable standing fly",
      match: "exact",
    },
    youtubeId: "XY6JrX1wyxk",
    swapIds: ["pec-deck-fly"],
    resources: [
      {
        label: "NASM cable crossover",
        url: "https://www.nasm.org/resource-center/exercise-library/cable-crossover",
      },
      {
        label: "ACE standing fly",
        url: "https://www.acefitness.org/resources/everyone/exercise-library/160/standing-chest-fly/",
      },
      {
        label: "PureGym cable fly",
        url: "https://www.puregym.com/exercises/chest/chest-fly/cable-flyes/",
      },
    ],
  },
  "machine-chest-press": {
    id: "machine-chest-press",
    name: "Machine Chest Press",
    shortName: "Machine press",
    family: "push",
    equipment: "Selectorized multi-gym chest-press arms",
    priority: "main",
    loadNote: "Log the selected stack pounds on this machine. Keep the same seat, backrest, and grip setting when comparing sessions; do not copy dumbbell pounds.",
    target: "Chest, front shoulders, triceps",
    reps: "8-12",
    rest: "90 sec",
    cues: [
      "Set the seat so the handles begin around mid-chest height.",
      "Use the fixed arms only in the manufacturer's chest-press position. Pick the grip that keeps wrists straight and shoulders comfortable; different grips do not turn fixed chest-press arms into an overhead press.",
      "Brace, keep shoulder blades lightly back, and press the handles forward smoothly.",
      "Return under control until the chest is stretched without shoulders rolling forward.",
    ],
    avoid: [
      "Do not let the handles snap back into the stack.",
      "Do not shrug or let shoulders drift toward the ears.",
      "Do not chase a longer range if the front of the shoulder complains.",
    ],
    progression: "Use this as the stable press swap. Add the smallest load jump after all sets hit the top of the range cleanly.",
    motionDemo: {
      workoutXId: "0577",
      label: "Lever chest press",
      match: "exact",
    },
    youtubeId: "lRo9zZ7EwpM",
    resources: [
      {
        label: "NASM chest press machine",
        url: "https://www.nasm.org/resource-center/exercise-library/chest-press-machine",
      },
      {
        label: "Mayo chest press",
        url: "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/chest-press/vid-20084687",
      },
    ],
  },
  "assisted-pull-up": {
    id: "assisted-pull-up",
    name: "Band-Assisted Pull-Up",
    shortName: "Assisted pull-up",
    family: "pull",
    equipment: "Pull-up bar and band, assisted pull-up machine, or documented HOIST Mi6 assisted setup",
    loadNote: "Assistance works backward from normal weight logging: more assistance makes the exercise easier. On the Mi6, use only the manufacturer-documented assisted pull-up setup and compatible strap; never improvise a loose foot or knee connection.",
    target: "Lats, upper back, biceps",
    reps: "6-10",
    rest: "90 sec",
    cues: [
      "Use enough assistance that every rep is smooth and controlled.",
      "Start from a long-arm hang, pull shoulder blades down, then drive elbows toward your ribs.",
      "Lower slowly until arms are long again without dropping into the shoulders.",
    ],
    avoid: [
      "Do not kick, swing, or shorten the bottom range.",
      "Do not use so much assistance that the set feels like cardio.",
      "Do not crane the neck to clear the bar.",
    ],
    progression: "Reduce band or machine assistance gradually while keeping clean vertical pulling mechanics.",
    motionDemo: {
      workoutXId: "0017",
      label: "Assisted pull-up",
      match: "exact",
    },
    youtubeId: "B_VkNQS5YLs",
    resources: [
      {
        label: "HOIST Mi6 exercise guide: assisted pull-up",
        url: "https://hoistfitnesscom.s3.amazonaws.com/Resources/ExerciseManuals/Mi6-Exercise-Manual.pdf",
      },
      {
        label: "NASM band-assisted pull-up",
        url: "https://www.nasm.org/resource-center/exercise-library/band-assisted-pull-up",
      },
      {
        label: "Macros machine assisted pull-up",
        url: "https://macrosinc.net/exercises/back/assisted-machine-pull-up/",
      },
    ],
  },
  "seated-cable-row": {
    id: "seated-cable-row",
    name: "Seated Cable Row",
    shortName: "Seated row",
    family: "pull",
    equipment: "Seated cable row machine",
    target: "Lats, rhomboids, traps, biceps",
    reps: "8-12",
    rest: "75-90 sec",
    cues: [
      "Sit tall with ribs down, knees softly bent, and arms long at the start.",
      "Row the handle toward the lower ribs while keeping shoulders away from ears.",
      "Return with control until the back stretches without rounding forward.",
    ],
    avoid: [
      "Do not lean back and turn each rep into a body swing.",
      "Do not shrug before the handle moves.",
      "Do not let the cable pull you into a rounded spine.",
    ],
    progression: "Add load only when the torso stays still and every rep finishes with elbows moving behind the body.",
    motionDemo: {
      workoutXId: "0861",
      label: "Cable seated row",
      match: "exact",
    },
    youtubeId: "k0cTJCfxa0Y",
    resources: [
      {
        label: "NASM seated machine row",
        url: "https://www.nasm.org/resource-center/exercise-library/seated-machine-row-close-grip",
      },
      {
        label: "PureGym seated row machine",
        url: "https://www.puregym.com/lets-get-started/workout-builder/equipment-how-tos/",
      },
    ],
  },
  "machine-shoulder-press": {
    id: "machine-shoulder-press",
    name: "Machine Shoulder Press",
    shortName: "Machine shoulder",
    family: "push",
    equipment: "Dedicated shoulder press machine",
    loadNote: "Do not use fixed chest-press arms for this vertical press unless your exact multi-gym manual explicitly provides a shoulder-press position. Multiple grips alone do not make a chest press safe for overhead pressing.",
    target: "Shoulders, triceps, upper chest",
    reps: "8-12",
    rest: "75-90 sec",
    cues: [
      "Set the seat so handles begin around shoulder or ear height.",
      "Keep ribs down and press up through a comfortable shoulder path.",
      "Lower slowly until the handles return to the start without bouncing the stack.",
    ],
    avoid: [
      "Do not arch the low back to finish reps.",
      "Do not force elbows directly out to the sides if shoulders feel pinched.",
      "Do not lock out hard or lose control at the bottom.",
    ],
    progression: "Use this as the stable vertical press swap. Add load after the same smooth path is repeatable for every set.",
    motionDemo: {
      workoutXId: "0603",
      label: "Lever shoulder press",
      match: "exact",
    },
    youtubeId: "jUB9xk16y5M",
    resources: [
      {
        label: "Muscle & Strength machine shoulder press",
        url: "https://www.muscleandstrength.com/exercises/machine-shoulder-press",
      },
      {
        label: "PureGym shoulder press machine",
        url: "https://www.puregym.com/lets-get-started/workout-builder/equipment-how-tos/",
      },
    ],
  },
  "pec-deck-fly": {
    id: "pec-deck-fly",
    name: "Pec Deck Fly",
    shortName: "Pec deck",
    family: "push",
    equipment: "Pec deck or chest fly machine",
    target: "Chest, front shoulders",
    reps: "10-15",
    rest: "60 sec",
    cues: [
      "Set the seat so elbows and hands move around chest height.",
      "Keep chest tall and bring the pads or handles together without turning it into a press.",
      "Open slowly until the chest stretches while shoulders stay controlled.",
    ],
    avoid: [
      "Do not let shoulders roll forward at the finish.",
      "Do not overload and shorten the arc.",
      "Do not bounce out of the stretched position.",
    ],
    progression: "Add reps first; increase load only when the fly arc stays smooth and chest-led.",
    motionDemo: {
      workoutXId: "0596",
      label: "Lever seated fly",
      match: "exact",
    },
    youtubeId: "Lw6A9NCwReU",
    resources: [
      {
        label: "FITTR pec deck fly",
        url: "https://www.fittr.com/exercise-video/lever-pec-deck-fly-13/",
      },
      {
        label: "Live Lean pec deck fly",
        url: "https://www.liveleantv.com/how-to-do-a-pec-deck-fly/",
      },
    ],
  },
  "mi6-seated-row": {
    id: "mi6-seated-row",
    name: "HOIST Mi6 Seated Cable Row",
    shortName: "Mi6 seated row",
    family: "pull",
    priority: "main",
    equipment: "HOIST Mi6, stable bench, dual-cable long bar",
    loadNote: "Log the selected pin pounds PER STACK, with both stacks equal. HOIST specifies a 2:1 ratio at each pulley, so the handle resistance is about half that stack's selected weight before cable/attachment effects. Do not sum the pin values or compare them with another machine. Keep bench, pulley height, and grip consistent.",
    reps: "8-12",
    target: "Upper back, lats, and biceps",
    rest: "90 sec",
    cues: [
      "Place a stable bench facing the Mi6. Set both pulleys around seated torso height, lock their adjustments, and attach the long bar to BOTH cables at its designated attachment points.",
      "Choose equal light pins. Sit upright with feet firmly planted; use the underhand grip described in the HOIST seated mid-row guide, with wrists straight.",
      "Pull toward your lower ribs with elbows close, keeping your chest still and shoulders down.",
      "Pause briefly, then straighten your arms slowly without rounding your back or letting the stacks slam.",
    ],
    avoid: ["Do not improvise a sliding chair or foot anchor; keep the original supported dumbbell row if the bench cannot stay secure.", "Do not lean back to finish a rep or attach a dual-cable bar to only one pulley."],
    progression: "Build controlled reps on this exact setup before increasing both stack pins equally. This horizontal row replaces the row slot, not the vertical lat pulldown.",
    motionDemo: { workoutXId: "0239", label: "Straight-back seated row; Mi6 bar and grip differ, follow the setup notes", match: "reference" },
    youtubeId: "k0cTJCfxa0Y",
    resources: [{ label: "HOIST Mi6 exercise guide: seated mid-row", url: "https://hoistfitnesscom.s3.amazonaws.com/Resources/ExerciseManuals/Mi6-Exercise-Manual.pdf" }],
  },
  "mi6-cable-curl": {
    id: "mi6-cable-curl",
    name: "HOIST Mi6 Cable Bar Curl",
    shortName: "Mi6 cable curl",
    family: "arms",
    equipment: "HOIST Mi6 low pulley and short curl bar",
    loadNote: "Log the selected pin pounds on ONE stack. HOIST specifies a 2:1 pulley ratio, so handle resistance is about half the selected stack weight before cable/attachment effects. Keep this history separate from dumbbell curls and other cable machines.",
    reps: "10-15",
    target: "Biceps and forearms",
    rest: "60 sec",
    cues: [
      "Lower one pulley fully, lock it, and clip the short curl bar to that cable. Select a light pin before lifting.",
      "Face the pulley with feet comfortably apart. Hold the bar palms up, wrists straight, elbows beside your ribs, and step back just enough to keep the cable taut.",
      "Bend only your elbows to curl the bar toward your shoulders; stop before your elbows travel forward.",
      "Lower slowly until arms are comfortably straight. Keep breathing and leave the planned reps in reserve.",
    ],
    avoid: ["Do not lean back, swing, or curl by bending the wrists.", "Do not copy the weight used for dumbbells; cable leverage is different."],
    progression: "Use this instead of the scheduled dumbbell curl, not as extra arm volume. Build reps first, then consider the smallest pin increase.",
    motionDemo: { workoutXId: "0868", label: "Low cable bar curl", match: "exact" },
    youtubeId: "NFzTWp2qpiE",
    resources: [
      { label: "HOIST Mi6 exercise guide: standing bicep curl", url: "https://hoistfitnesscom.s3.amazonaws.com/Resources/ExerciseManuals/Mi6-Exercise-Manual.pdf" },
      { label: "PureGym cable curl guide", url: "https://www.puregym.com/exercises/arms-and-shoulders/bicep-curl/cable-bicep-curls/" },
    ],
  },
  "mi6-bar-pressdown": {
    id: "mi6-bar-pressdown",
    name: "HOIST Mi6 Short-Bar Triceps Pressdown",
    shortName: "Mi6 pressdown",
    family: "arms",
    equipment: "HOIST Mi6 high pulley and short curl bar",
    loadNote: "Log the selected pin pounds on ONE stack. HOIST specifies a 2:1 pulley ratio, so handle resistance is about half the selected stack weight before cable/attachment effects. Use the same bar and pulley setting; do not carry across rope or other-machine records.",
    reps: "10-15",
    target: "Triceps",
    rest: "60 sec",
    cues: [
      "Set one pulley high, lock it, and attach the short bar. Select a light pin and face the machine with a stable stance.",
      "Hold the bar palms down with straight wrists. Bring your elbows beside your ribs and keep your upper arms still.",
      "Straighten your elbows to press the bar toward your thighs without bending your body over it.",
      "Return slowly until your elbows are bent about a right angle. Keep the stack quiet and shoulders relaxed.",
    ],
    avoid: ["Do not slam the bar down with your body weight or flare the elbows.", "If the bar bothers your wrists, use the original rope option only if you have a compatible rope; stop painful reps."],
    progression: "Replace the rope pressdown in its existing slot. Add load only after repeatable, controlled top-range reps.",
    motionDemo: { workoutXId: "0201", label: "Cable bar triceps pushdown", match: "exact" },
    youtubeId: "E-cV_8XCw1o",
    resources: [
      { label: "HOIST Mi6 included short bar and resistance ratio", url: "https://www.hoistfitness.com/products/mi6-functional-trainer" },
      { label: "ACE triceps pressdown", url: "https://www.acefitness.org/resources/everyone/exercise-library/185/triceps-pressdown/" },
    ],
  },
};

// Home equipment does not include a dedicated leg-extension machine. Keep a
// separate cable identity: its leverage and load history are not interchangeable.
exerciseMap["mi6-leg-extension"] = {
  id: "mi6-leg-extension", name: "Seated Cable Knee Extension", shortName: "Cable knee extension", family: "legs",
  equipment: "Mi6 low pulley, ankle strap and stable bench or chair", trainingLocation: "downstairs",
  locationNote: "Use the home cable station. Only use a seat that stays stable with a clear cable path; otherwise choose the no-machine swap.",
  loadNote: "Record the selected pounds on one Mi6 stack, not your previous machine weight. The Mi6's 2:1 ratio and this setup change resistance. Start at the lightest controllable setting; do not improvise an unstable seat or pinch the cable under a leg.",
  target: "Quadriceps through knee extension, without a squat", reps: "8-12 per leg", rest: "60-90 sec after both sides",
  cues: ["Position a stable seat facing away from one low pulley. Clip the ankle strap just above your shoe; keep the cable behind the working shin, clear of the seat and the other foot.", "Keep the thigh supported, sit tall and plant the other foot. Begin with a comfortable knee bend; test the cable path with minimal resistance first.", "Straighten the working knee slowly without lifting the thigh or snapping the joint. Pause briefly, then lower over two to three seconds.", "Finish the listed repetitions on each leg. Use a comfortable natural leg position; stop if the seat moves, the cable rubs or your knee hurts."],
  avoid: ["Do not force the feet or knees into a new alignment.", "Do not kick, swing the hip, trap the cable or copy another machine's load.", "If the setup is not stable or comfortable, select the bodyweight seated knee-extension swap instead."],
  progression: "Build controlled repetitions on BOTH legs first. Keep several comfortable repetitions available. Only then consider the smallest stack change; this movement starts its own load history.",
  youtubeId: "ebjD98gZd8E", swapIds: ["seated-quad-extension"],
  resources: [{label: "Cable setup and technique", url: "https://fitwill.app/exercise/5664/cable-seated-leg-extension/"}, {label: "Seated knee-extension guidance", url: "https://www.unmc.edu/cctr/community/proactive/fourtypes/strength_8_seated_knee_extension.pdf"}],
};
exerciseMap["seated-quad-extension"] = {
  ...exerciseMap["seated-knee-extension-warmup"], id: "seated-quad-extension", name: "Seated Knee Extension (No Machine)", shortName: "Seated quad extension",
  family: "legs", logType: "done", motionDemo: undefined, trainingLocation: "downstairs", reps: "10-15 per leg, slow return", rest: "60 sec after both sides",
  target: "Lighter quadriceps work without a cable or machine", swapIds: ["mi6-leg-extension"],
  loadNote: "A deliberately lighter, bodyweight option, not an equal-load machine replacement. Use the same stable seat and a slow two-to-three-second lowering phase. No weight entry is required.",
  locationNote: "Use a chair downstairs inside the strength session so you do not interrupt lifting with an upstairs trip.",
  progression: "Build comfortable control, not forced range. Move to the cable version only when a stable setup and a very light resistance are comfortable.",
};
exerciseMap["seated-leg-extension"].swapIds = ["mi6-leg-extension", "seated-quad-extension"];
// Reverse Nordic is a quadriceps movement, NOT a Nordic hamstring curl.
// These are alternatives, not two extra demanding quad exercises per session.
exerciseMap["reverse-nordic"] = {
  id: "reverse-nordic", name: "Nordic Leg Extension (Reverse Nordic)", shortName: "Reverse Nordic", family: "legs",
  equipment: "Bodyweight and a thick kneeling pad", logType: "reps", trainingLocation: "upstairs",
  target: "Quadriceps", reps: "4-6 small-range reps", rest: "90-120 sec",
  cues: ["Kneel on a thick pad with knees comfortably spaced. Only use this option if kneeling and bending your knees are comfortable.", "Keep shoulders, hips and knees in one line. Reach your hands forward and lean back just a few degrees, slowly, without bending at your hips.", "Return upright by tightening your thighs. Begin with a very small range; you do not need to reach the floor.", "Stop before losing control. If kneeling, knee bending or returning upright is uncomfortable, use the seated no-machine swap instead."],
  avoid: ["Do not force knee alignment or a deep lean.", "Do not attempt a hamstring Nordic curl or anchor your ankles.", "Do not add weights or train to failure."],
  progression: "First repeat 4-6 comfortable controlled reps. Increase range slightly only after repeated comfortable sessions; never increase range, reps and sets together.",
  youtubeId: "PvJDjcfZe1c", swapIds: ["wall-sit", "seated-quad-extension"],
  resources: [{label: "E3 Rehab: reverse Nordic setup and regressions", url: "https://e3rehab.com/reversenordic/"}],
};
exerciseMap["wall-sit"] = {
  id: "wall-sit", name: "Bodyweight Wall Sit", shortName: "Wall sit", family: "legs",
  equipment: "A clear wall and non-slip floor", logType: "seconds", trainingLocation: "upstairs",
  target: "Quadriceps isometric hold", reps: "10-20 sec comfortable hold", rest: "60-90 sec",
  cues: ["Place your back against a sturdy wall, feet comfortably apart and forward from the wall.", "Slide down only a little until you feel your thighs working. Start shallow: a 90-degree knee bend is not required.", "Keep your feet planted and breathe normally for 10-20 seconds. End the hold before shaking or losing control.", "Slide back up and rest. If sitting down into the position is difficult or painful, choose the seated no-machine swap instead."],
  avoid: ["Do not force a deep squat position or hold your breath.", "Do not add a weight plate or push through knee pain."],
  progression: "Build comfortable hold time gradually, not added weight. Keep the same shallow depth; change only one variable at a time.",
  youtubeId: "RG7z0P9qrLk", swapIds: ["reverse-nordic", "seated-quad-extension"],
  resources: [{label: "E3 Rehab wall sit demonstration", url: "https://www.youtube.com/watch?v=RG7z0P9qrLk"}],
};
exerciseMap["seated-quad-extension"].logType = "reps";
exerciseMap["incline-push-up"].logType = "reps";
exerciseMap["seated-quad-extension"].swapIds = ["wall-sit", "reverse-nordic"];
// Historical equipment entries stay readable; no future home plan requires them.
exerciseMap["mi6-leg-extension"].swapIds = ["wall-sit", "reverse-nordic", "seated-quad-extension"];
exerciseMap["seated-leg-extension"].swapIds = ["wall-sit", "reverse-nordic", "seated-quad-extension"];
exerciseMap["single-arm-row"].swapIds = ["seated-cable-row", "mi6-seated-row"];
exerciseMap["single-arm-row"].trainingLocation = "downstairs";
exerciseMap["single-arm-row"].youtubeId = "pYcpY20QaE8";
if (exerciseMap["warmup-ramp-single-arm-row"]) exerciseMap["warmup-ramp-single-arm-row"].youtubeId = "pYcpY20QaE8";
exerciseMap["seated-cable-row"].youtubeId = "7o2oolbmzeI";
exerciseMap["mi6-seated-row"].youtubeId = undefined;
exerciseMap["machine-chest-press"].swapIds = ["incline-db-press", "incline-push-up"];
exerciseMap["mi6-seated-row"].swapIds = ["single-arm-row", "seated-cable-row"];
exerciseMap["mi6-cable-curl"].swapIds = ["dumbbell-biceps-curl"];
exerciseMap["mi6-bar-pressdown"].swapIds = ["rope-triceps-pressdown"];

// A warm-up reuses the exact movement's media/setup, never an unrelated demonstration.
for (const [id, sourceId] of [["warmup-ramp-home-wall-sit", "wall-sit"], ["warmup-ramp-home-reverse-nordic", "reverse-nordic"], ["warmup-ramp-home-seated-quad", "seated-quad-extension"], ["warmup-ramp-home-leg-extension", "seated-leg-extension"], ["warmup-ramp-home-cable-extension", "mi6-leg-extension"], ["warmup-ramp-home-machine-press", "machine-chest-press"]]) {
  const source = exerciseMap[sourceId];
  exerciseMap[id] = { ...source, id, name: `${source.name} Warm-Up`, shortName: `${source.shortName} warm-up`,
    family: "warmup", priority: "main", swapIds: undefined,
    reps: source.logType === "seconds" ? "5-10 sec shallow, easy rehearsal" : source.logType === "reps" ? "2-3 small, easy reps" : "5-8 easy reps with a clearly lighter pin than working sets", rest: "45-60 sec",
    cues: [tracksWeight(source) ? "Use the lightest comfortable setting, clearly below your working weight. This is preparation, not a hard set." : "Rehearse a smaller, easier range or shorter hold than your working set. Use bodyweight only and do not create fatigue.", ...source.cues],
    progression: "Keep this easy. Do not turn a warm-up into another working set." };
}
// Preparation alternatives use their own warm-up identities. Saving one must
// never overwrite the working exercise's swap, completed sets, or load history.
const bodyweightQuadPrepIds = ["warmup-ramp-home-wall-sit", "warmup-ramp-home-reverse-nordic", "warmup-ramp-home-seated-quad"];
exerciseMap["warmup-ramp-seated-db-overhead"] = {
  ...exerciseMap["seated-db-overhead"], id: "warmup-ramp-seated-db-overhead", family: "warmup",
  name: "Seated Dumbbell Shoulder Press Warm-Up", shortName: "Shoulder warm-up", swapIds: undefined,
  reps: "6-8 easy reps", rest: "45-60 sec", progression: "Keep this lighter than your working sets.",
  cues: ["Use a very light pair of dumbbells. Stop well before fatigue.", ...exerciseMap["seated-db-overhead"].cues],
};
exerciseMap["warmup-ramp-db-rdl"] = {
  ...exerciseMap["db-rdl"], id: "warmup-ramp-db-rdl", family: "warmup",
  name: "Dumbbell Romanian Deadlift Warm-Up", shortName: "Hinge warm-up", swapIds: undefined,
  reps: "6 easy reps", rest: "45-60 sec", progression: "Practice the hinge without tiring your legs.",
  cues: ["Use very light dumbbells, clearly below your working load.", ...exerciseMap["db-rdl"].cues],
};
for (const id of bodyweightQuadPrepIds) exerciseMap[id].swapIds = bodyweightQuadPrepIds.filter(option => option !== id);
exerciseMap["warmup-ramp-home-seated-quad"].trainingLocation = "upstairs";
exerciseMap["warmup-ramp-home-seated-quad"].locationNote = "Use a stable chair in your unit for this easy preparation, then head downstairs for the equipment work.";
exerciseMap["warmup-ramp-home-wall-sit"].cues = [
  "Stand with your back against a sturdy wall, feet comfortably apart and forward from the wall.",
  "Slide down only a little. Stay shallow and comfortable; a right-angle knee bend is not required.",
  "Hold easily for 5-10 seconds while breathing normally, then slide up. This is preparation, not a tiring working hold.",
  "This warm-up stays separate from your working exercise. Choose its own Swap if you want different preparation; use the seated option if the wall position is uncomfortable.",
];
exerciseMap["muay-thai-trial"] = {
  id: "muay-thai-trial", name: "Muay Thai / Kickboxing Trial", shortName: "One coached trial", family: "cardio", logType: "done",
  trainingLocation: "titan", locationNote: "Attend your confirmed visit at Titan, not the home gym. Follow the coach's introduction and take breaks whenever needed.",
  equipment: "Titan Training Centre; confirm date, time, room and any loan equipment with the coach",
  reps: "10-20 active technique minutes with breaks or observation", rest: "As needed", target: "One manageable introduction, not a fitness test",
  cues: ["Confirm your place with Titan. Tell the coach this is your first trial and keep the session easy.", "Take breaks or observe instead of trying to match experienced participants.", "This replaces the home workout; do not add lifting or a hard finisher afterwards."],
  avoid: ["Do not push through dizziness or painful movements. Stop and tell the coach.", "Do not mark this complete before actually attending."],
  progression: "One trial does not activate recurring classes. Continue the home routine until you choose a longer-term plan.", resources: [],
};
exerciseMap["home-easy-walk"] = { ...exerciseMap["warmup-treadmill-walk"], id: "home-easy-walk", name: "Easy Treadmill Walk", shortName: "Easy walk", family: "cardio", reps: "10-15 easy conversational minutes" };
exerciseMap["muay-thai-class"] = {
  ...exerciseMap["muay-thai-trial"], id: "muay-thai-class", name: "Muay Thai / Kickboxing Class", shortName: "Coached Muay Thai",
  reps: "Attend the class at your own pace; take breaks as needed", target: "Coached technique and manageable practice",
  cues: ["Follow your coach's introduction or beginner class and adapt the intensity to your experience.", "Take breaks when you need them. The timetable duration is not a requirement for continuous hard exercise.", "The class replaces today's home training. Do not add a catch-up lift or hard finisher."],
  progression: "Choose a suitable class level with your coach. Attendance does not automatically authorize sparring or more intense classes.",
};

// Diet recipes are the nutrition equivalent of the exercise library: each recipe needs a slot,
// portioned ingredients, a photo, and plate guidance so the daily plan can rotate variety while
// still staying aligned with fat-loss targets.
const dietRecipes: DietRecipe[] = [
  {
    id: "oats-yogurt-berries",
    slot: "breakfast",
    title: "Oats, Greek Yogurt, Berries",
    shortTitle: "Oats + yogurt",
    photo: foodPhoto("photo-1511690743698-d9d85f2fbf38"),
    calories: "~470 kcal",
    protein: "~39 g",
    tags: ["fruit", "oats", "whole grain", "lifting friendly"],
    ingredients: ["200 g Greek yogurt", "50 g oats", "15 g whey", "100 g berries", "10 g chia (optional; skip to save calories)"],
    prep: ["Mix yogurt, oats, whey, berries, and optional chia.", "Add water for texture and refrigerate overnight if you want."],
    plate: ["One bowl", "Use the full yogurt/oat mix", "Berries on top"],
  },
  {
    id: "egg-wrap-orange",
    slot: "breakfast",
    title: "Egg Wrap With Orange",
    shortTitle: "Egg wrap",
    photo: foodPhoto("photo-1525351484163-7529414344d8"),
    calories: "~430-500 kcal",
    protein: "~36 g",
    tags: ["fruit", "whole grain", "hot meal"],
    ingredients: ["2 eggs", "150 g egg whites", "1 whole-wheat wrap", "100-150 g peppers or spinach", "Salsa (optional; choose a low-sugar salsa)", "1 orange"],
    prep: ["Cook vegetables first, then add egg whites and eggs.", "Wrap with optional salsa and eat the orange on the side."],
    plate: ["One filled wrap", "One orange", "Keep added oil measured or use spray"],
  },
  {
    id: "cottage-bowl-kiwi",
    slot: "breakfast",
    title: "Cottage Cheese Oat Bowl",
    shortTitle: "Cottage bowl",
    photo: foodPhoto("photo-1494597564530-871f2b93ac55"),
    calories: "~460 kcal",
    protein: "~36 g",
    tags: ["fruit", "oats", "no cook"],
    ingredients: ["250 g cottage cheese", "40 g oats", "1 apple or kiwi", "Cinnamon (optional)"],
    prep: ["Add cottage cheese to a bowl.", "Stir in oats, fruit, and optional cinnamon."],
    plate: ["One bowl", "Use one fruit serving", "No extra nuts unless planned"],
  },
  {
    id: "yogurt-muesli-pear",
    slot: "breakfast",
    title: "Greek Yogurt Muesli Bowl",
    shortTitle: "Yogurt muesli",
    photo: foodPhoto("photo-1488477181946-6428a0291777"),
    calories: "~430 kcal",
    protein: "~36-38 g",
    tags: ["fruit", "whole grain", "no cook"],
    ingredients: ["300 g Greek yogurt", "45 g unsweetened whole-grain muesli", "1 kiwi or pear"],
    prep: ["Spoon yogurt into a bowl.", "Add muesli and sliced fruit."],
    plate: ["One bowl", "Check muesli added sugar", "Keep fruit to one serving"],
  },
  {
    id: "yogurt-oat-pear",
    slot: "breakfast",
    title: "Greek Yogurt Oat Pear Bowl",
    shortTitle: "Yogurt oat pear",
    photo: foodPhoto("photo-1488477181946-6428a0291777"),
    calories: "~430 kcal",
    protein: "~37-40 g",
    tags: ["fruit", "oats", "no cook", "easy groceries"],
    ingredients: ["300 g Greek yogurt", "45 g oats", "1 kiwi or pear", "Cinnamon (optional)"],
    prep: ["Spoon yogurt into a bowl.", "Stir in oats, then add sliced fruit and optional cinnamon."],
    plate: ["One bowl", "45 g oats", "One fruit serving"],
  },
  {
    id: "egg-potato-citrus",
    slot: "breakfast",
    title: "Egg and Potato Plate",
    shortTitle: "Egg + potato",
    photo: foodPhoto("photo-1533089860892-a7c6f0a88666"),
    calories: "~445 kcal",
    protein: "~37 g",
    tags: ["fruit", "potato", "hot meal"],
    ingredients: ["2 eggs", "180 g egg whites", "200 g potato", "150 g tomatoes or mushrooms", "1 citrus fruit"],
    prep: ["Cook potato ahead or microwave it.", "Cook vegetables, add whites and eggs, then plate with fruit."],
    plate: ["Eggs and whites", "200 g potato", "Moderate vegetables"],
  },
  {
    id: "yogurt-bowl-kiwi",
    slot: "breakfast",
    title: "Yogurt Bowl With Kiwi",
    shortTitle: "Yogurt bowl",
    photo: foodPhoto("photo-1490474418585-ba9bad8fd0ea"),
    calories: "~390 kcal",
    protein: "~39 g",
    tags: ["fruit", "oats", "recovery friendly"],
    ingredients: ["250 g Greek yogurt", "40 g oats", "10 g whey", "100 g berries or 1 kiwi"],
    prep: ["Mix yogurt, oats, and whey.", "Top with berries or sliced kiwi."],
    plate: ["One bowl", "Keep oats at 40 g on recovery days", "Use one fruit serving"],
  },
  {
    id: "chicken-rice-bowl",
    slot: "lunch",
    title: "Chicken Rice Bowl",
    shortTitle: "Chicken rice",
    photo: foodPhoto("photo-1546069901-ba9599a7e63c"),
    calories: "~500-600 kcal",
    protein: "~37-40 g",
    tags: ["lean protein", "rice", "vegetables", "lifting friendly"],
    ingredients: ["100 g cooked chicken", "150-180 g cooked rice", "180-220 g mixed vegetables", "5-10 g olive oil (optional; use spray to save calories)", "Salsa (optional; choose a low-sugar salsa)"],
    prep: ["Warm chicken, rice, and vegetables.", "Add optional salsa and use measured olive oil only if planned."],
    plate: ["100 g chicken", "150-180 g cooked rice", "About 200 g vegetables"],
  },
  {
    id: "chicken-quinoa-veg-bowl",
    slot: "lunch",
    title: "Chicken Quinoa Veg Bowl",
    shortTitle: "Chicken quinoa",
    photo: foodPhoto("photo-1546069901-ba9599a7e63c"),
    calories: "~520 kcal",
    protein: "~40-43 g",
    tags: ["lean protein", "whole grain", "vegetables", "easy groceries"],
    ingredients: ["115 g cooked chicken", "140 g cooked quinoa", "200 g vegetables", "Yogurt sauce (optional; keep it light)"],
    prep: ["Warm chicken, quinoa, and vegetables.", "Finish with optional light yogurt sauce."],
    plate: ["115 g chicken", "140 g quinoa", "200 g vegetables"],
  },
  {
    id: "tuna-quinoa-cucumber-bowl",
    slot: "lunch",
    title: "Tuna Quinoa Cucumber Bowl",
    shortTitle: "Tuna quinoa",
    photo: foodPhoto("photo-1547496502-affa22d38842"),
    calories: "~490 kcal",
    protein: "~39-42 g",
    tags: ["lean protein", "whole grain", "no cook", "vegetables"],
    ingredients: ["100 g light tuna", "150 g cooked quinoa", "200 g cucumber and salad vegetables", "5 g olive oil (optional; use lemon or vinegar to save calories)"],
    prep: ["Drain tuna and add it to a bowl.", "Toss with quinoa, cucumber, salad vegetables, and optional measured oil."],
    plate: ["100 g tuna", "150 g quinoa", "200 g vegetables"],
  },
  {
    id: "lean-beef-rice-bowl",
    slot: "lunch",
    title: "Lean Beef Rice Bowl",
    shortTitle: "Beef rice",
    photo: foodPhoto("photo-1559847844-5315695dadae"),
    calories: "~520-570 kcal",
    protein: "~39-44 g",
    tags: ["lean protein", "rice", "vegetables", "meal prep", "lifting friendly"],
    ingredients: ["120 g cooked extra-lean beef", "150 g cooked rice", "220 g mixed vegetables", "Salsa or crushed tomatoes (optional; choose low-sugar)", "5 g olive oil (optional; use spray to save calories)"],
    prep: ["Cook extra-lean beef and drain visible fat.", "Serve with measured rice, vegetables, and optional salsa or crushed tomatoes."],
    plate: ["120 g beef", "150 g rice", "220 g vegetables", "0-5 g oil"],
  },
  {
    id: "turkey-lentil-rice",
    slot: "lunch",
    title: "Turkey Lentil Rice Bowl",
    shortTitle: "Turkey lentil",
    photo: foodPhoto("photo-1512621776951-a57141f2eefd"),
    calories: "~560 kcal",
    protein: "~39-41 g",
    tags: ["legumes", "rice", "vegetables"],
    ingredients: ["90 g cooked extra-lean turkey", "120 g cooked lentils", "120 g cooked rice", "180 g peppers and tomatoes", "Yogurt sauce (optional; keep it light)"],
    prep: ["Warm turkey, lentils, rice, and vegetables.", "Finish with optional light yogurt sauce."],
    plate: ["90 g turkey", "120 g lentils", "120 g rice", "180 g vegetables"],
  },
  {
    id: "tuna-chickpea-quinoa",
    slot: "lunch",
    title: "Tuna Chickpea Quinoa Bowl",
    shortTitle: "Tuna chickpea",
    photo: foodPhoto("photo-1547496502-affa22d38842"),
    calories: "~500 kcal",
    protein: "~38-40 g",
    tags: ["legumes", "whole grain", "no cook", "vegetables"],
    ingredients: ["80-90 g light tuna", "100 g chickpeas", "120 g cooked quinoa", "180 g salad vegetables"],
    prep: ["Rinse chickpeas and drain tuna.", "Toss with quinoa and salad vegetables."],
    plate: ["One large bowl", "100 g chickpeas", "180 g vegetables"],
  },
  {
    id: "tofu-edamame-stir-fry",
    slot: "lunch",
    title: "Tofu Edamame Stir-Fry",
    shortTitle: "Tofu edamame",
    photo: foodPhoto("photo-1512058564366-18510be2db19"),
    calories: "~600 kcal",
    protein: "~35-40 g",
    tags: ["plant protein", "legumes", "brown rice", "vegetables"],
    ingredients: ["180 g firm tofu", "100 g shelled edamame", "120 g cooked brown rice", "200 g mixed vegetables"],
    prep: ["Pan-cook tofu and vegetables.", "Add edamame and serve over brown rice."],
    plate: ["180 g tofu", "100 g edamame", "120 g rice", "200 g vegetables"],
  },
  {
    id: "beef-whole-grain-pasta",
    slot: "dinner",
    title: "Beef Whole-Grain Pasta",
    shortTitle: "Beef pasta",
    photo: foodPhoto("photo-1551183053-bf91a1d81141"),
    calories: "~560 kcal",
    protein: "~38-40 g",
    tags: ["whole grain", "red meat", "vegetables"],
    ingredients: ["100 g extra-lean beef", "150 g cooked whole-grain pasta", "100 g marinara (optional; use crushed tomatoes to save calories)", "180 g mushrooms or zucchini"],
    prep: ["Cook beef, vegetables, and optional marinara or crushed tomatoes together.", "Serve over measured pasta."],
    plate: ["100 g beef", "150 g cooked pasta", "180 g vegetables"],
  },
  {
    id: "lean-beef-potato-plate",
    slot: "dinner",
    title: "Lean Beef Potato Plate",
    shortTitle: "Beef potato",
    photo: foodPhoto("photo-1544025162-d76694265947"),
    calories: "~540-600 kcal",
    protein: "~40-45 g",
    tags: ["lean protein", "potato", "vegetables", "post-workout", "easy groceries"],
    ingredients: ["120 g cooked extra-lean beef", "300 g potato", "220 g vegetables", "Salsa or crushed tomatoes (optional; choose low-sugar)", "5 g olive oil (optional; use spray to save calories)"],
    prep: ["Cook extra-lean beef and drain visible fat.", "Plate with potatoes, vegetables, and optional salsa or crushed tomatoes."],
    plate: ["120 g beef", "300 g potato", "220 g vegetables", "0-5 g oil"],
  },
  {
    id: "egg-lentil-quinoa",
    slot: "lunch",
    title: "Egg Lentil Quinoa Bowl",
    shortTitle: "Egg lentil",
    photo: foodPhoto("photo-1511690656952-34342bb7c2f2"),
    calories: "~565 kcal",
    protein: "~38 g",
    tags: ["legumes", "whole grain", "vegetables"],
    ingredients: ["2 eggs", "150 g cooked lentils", "100 g cooked quinoa", "200 g vegetables", "30 g feta (optional; skip to save calories)"],
    prep: ["Warm lentils, quinoa, and vegetables.", "Top with eggs and optional measured feta."],
    plate: ["2 eggs", "150 g lentils", "100 g quinoa", "200 g vegetables"],
  },
  {
    id: "egg-quinoa-veg-bowl",
    slot: "lunch",
    title: "Egg Quinoa Veg Bowl",
    shortTitle: "Egg quinoa",
    photo: foodPhoto("photo-1511690656952-34342bb7c2f2"),
    calories: "~520 kcal",
    protein: "~38-41 g",
    tags: ["eggs", "whole grain", "vegetables", "easy groceries"],
    ingredients: ["2 eggs", "200 g egg whites", "130 g cooked quinoa", "200 g vegetables", "30 g feta (optional; skip to save calories)"],
    prep: ["Warm quinoa and vegetables.", "Cook eggs and egg whites, then plate with optional measured feta."],
    plate: ["2 eggs plus whites", "130 g quinoa", "200 g vegetables"],
  },
  {
    id: "turkey-bean-chili-lunch",
    slot: "lunch",
    title: "Turkey Bean Chili Bowl",
    shortTitle: "Turkey chili",
    photo: foodPhoto("photo-1528712306091-ed0763094c98"),
    calories: "~560 kcal",
    protein: "~39-42 g",
    tags: ["legumes", "rice", "vegetables"],
    ingredients: ["90 g cooked extra-lean turkey", "140 g kidney or black beans", "180 g tomatoes and peppers", "100 g cooked rice"],
    prep: ["Simmer turkey, beans, tomatoes, and peppers.", "Serve with measured rice."],
    plate: ["90 g turkey", "140 g beans", "100 g rice", "180 g vegetables"],
  },
  {
    id: "chicken-tomato-rice-bowl",
    slot: "lunch",
    title: "Chicken Tomato Rice Bowl",
    shortTitle: "Chicken tomato rice",
    photo: foodPhoto("photo-1512621776951-a57141f2eefd"),
    calories: "~540 kcal",
    protein: "~40-43 g",
    tags: ["lean protein", "rice", "vegetables", "meal prep"],
    ingredients: ["120 g cooked chicken", "150 g cooked rice", "200 g tomatoes and peppers", "Salsa (optional; choose a low-sugar salsa)"],
    prep: ["Warm chicken, rice, tomatoes, and peppers.", "Add optional salsa for flavor."],
    plate: ["120 g chicken", "150 g rice", "200 g vegetables"],
  },
  {
    id: "cottage-banana",
    slot: "snack",
    title: "Cottage Cheese and Banana",
    shortTitle: "Cottage banana",
    photo: foodPhoto("photo-1505253716362-afaea1d3d1af"),
    calories: "~330 kcal",
    protein: "~31 g",
    tags: ["fruit", "lifting carb", "pre-workout"],
    ingredients: ["250 g cottage cheese", "1 medium banana"],
    prep: ["Add cottage cheese to a bowl.", "Slice banana on top or eat it beside the bowl."],
    plate: ["250 g cottage cheese", "1 banana", "No extra toppings unless planned"],
  },
  {
    id: "yogurt-rice-cakes",
    slot: "snack",
    title: "Greek Yogurt, Rice Cakes, Jam",
    shortTitle: "Yogurt cakes",
    photo: foodPhoto("photo-1505576399279-565b52d4ac71"),
    calories: "~315 kcal",
    protein: "~27 g",
    tags: ["low fibre", "lifting carb", "pre-workout"],
    ingredients: ["250 g Greek yogurt", "2 rice cakes", "15 g jam (optional; skip to save calories)"],
    prep: ["Spoon yogurt into a bowl.", "Add optional jam to rice cakes and eat together."],
    plate: ["250 g yogurt", "2 rice cakes", "15 g jam only if planned"],
  },
  {
    id: "after-work-yogurt-banana-toast",
    slot: "snack",
    title: "After-Work Yogurt Banana Toast",
    shortTitle: "Yogurt banana toast",
    photo: foodPhoto("photo-1494597564530-871f2b93ac55"),
    calories: "~380-430 kcal",
    protein: "~31-35 g",
    tags: ["fruit", "lifting carb", "pre-workout", "easy groceries"],
    ingredients: ["250 g Greek yogurt", "1 banana", "1 slice whole-grain bread", "10 g jam (optional; skip to save calories)"],
    prep: ["Eat yogurt with the banana.", "Toast the bread and add optional measured jam if you need extra quick carbs."],
    plate: ["250 g yogurt", "1 banana", "1 slice toast", "10 g jam only if planned"],
  },
  {
    id: "yogurt-oats-bowl",
    slot: "snack",
    title: "Greek Yogurt Oats Bowl",
    shortTitle: "Yogurt oats",
    photo: foodPhoto("photo-1488477304112-4944851de03d"),
    calories: "~410 kcal",
    protein: "~39 g",
    tags: ["fruit", "oats", "filling"],
    ingredients: ["250 g Greek yogurt", "40 g oats", "100 g berries", "10 g whey"],
    prep: ["Mix yogurt, oats, berries, and whey.", "Let it sit if you want softer oats."],
    plate: ["One bowl", "40 g oats", "100 g berries"],
  },
  {
    id: "turkey-sandwich-fruit",
    slot: "snack",
    title: "Turkey Sandwich and Fruit",
    shortTitle: "Turkey sandwich",
    photo: foodPhoto("photo-1528735602780-2552fd46c7af"),
    calories: "~420 kcal",
    protein: "~35-39 g",
    tags: ["fruit", "whole grain", "portable", "lifting carb"],
    ingredients: ["100 g turkey slices", "2 slices whole-grain bread", "Mustard (optional)", "1 orange or apple"],
    prep: ["Build sandwich with turkey and optional mustard.", "Eat fruit on the side."],
    plate: ["One sandwich", "100 g turkey", "One fruit serving"],
  },
  {
    id: "chicken-sandwich-fruit",
    slot: "snack",
    title: "Chicken Sandwich and Fruit",
    shortTitle: "Chicken sandwich",
    photo: foodPhoto("photo-1528735602780-2552fd46c7af"),
    calories: "~420 kcal",
    protein: "~36-40 g",
    tags: ["fruit", "whole grain", "portable", "lifting carb"],
    ingredients: ["100 g cooked chicken", "2 slices whole-grain bread", "Mustard (optional)", "1 orange or apple"],
    prep: ["Build sandwich with chicken and optional mustard.", "Eat fruit on the side."],
    plate: ["One sandwich", "100 g chicken", "One fruit serving"],
  },
  {
    id: "savoury-tuna-plate",
    slot: "snack",
    title: "Savoury Tuna Plate",
    shortTitle: "Tuna plate",
    photo: foodPhoto("photo-1512621776951-a57141f2eefd"),
    calories: "~390 kcal",
    protein: "~36-39 g",
    tags: ["legumes", "portable", "recovery friendly"],
    ingredients: ["100 g light tuna", "60 g hummus (optional; use 30 g to save calories)", "Whole-grain crackers (optional; skip to save calories)", "Cucumber"],
    prep: ["Drain tuna and plate with optional measured hummus.", "Add crackers only if planned, plus cucumber."],
    plate: ["100 g tuna", "30-60 g hummus if used", "One measured cracker serving if used"],
  },
  {
    id: "emergency-shake-meal",
    slot: "snack",
    title: "Emergency Shake Meal",
    shortTitle: "Shake meal",
    photo: foodPhoto("photo-1553530666-ba11a7da3888"),
    calories: "~420 kcal",
    protein: "~36-40 g",
    tags: ["emergency", "fruit", "lifting carb"],
    ingredients: ["30 g whey", "300 mL milk or water (use water to save calories)", "1 banana", "20 g oats"],
    prep: ["Blend whey, milk or water, banana, and oats.", "Use when solid food is impractical."],
    plate: ["One shake", "Do not add another routine shake afterward"],
  },
  {
    id: "greek-yogurt-melon",
    slot: "snack",
    title: "Greek Yogurt and Melon",
    shortTitle: "Yogurt melon",
    photo: foodPhoto("photo-1505252585461-04db1eb84625"),
    calories: "~400 kcal",
    protein: "~36 g",
    tags: ["fruit", "oats", "cardio friendly"],
    ingredients: ["300 g Greek yogurt", "30 g oats", "150 g melon or berries", "10 g nuts (optional; skip to save calories)"],
    prep: ["Add yogurt and oats to a bowl.", "Top with fruit and optional measured nuts."],
    plate: ["300 g yogurt", "30 g oats", "150 g fruit", "10 g nuts only if planned"],
  },
  {
    id: "cottage-apple",
    slot: "snack",
    title: "Cottage Cheese and Apple",
    shortTitle: "Cottage apple",
    photo: foodPhoto("photo-1568702846914-96b305d2aaeb"),
    calories: "~365 kcal",
    protein: "~36 g",
    tags: ["fruit", "no cook", "recovery friendly"],
    ingredients: ["300 g cottage cheese", "1 apple"],
    prep: ["Add cottage cheese to a bowl.", "Slice apple and add cinnamon if you want."],
    plate: ["300 g cottage cheese", "One apple"],
  },
  {
    id: "salmon-potato-dinner",
    slot: "dinner",
    title: "Salmon Potato Plate",
    shortTitle: "Salmon potato",
    photo: foodPhoto("photo-1467003909585-2f8a72700288"),
    calories: "~650 kcal",
    protein: "~41 g",
    tags: ["fatty fish", "potato", "vegetables", "post-workout"],
    ingredients: ["125-150 g cooked salmon", "250 g potato", "200 g vegetables", "40 g avocado (optional; halve or skip to save calories)"],
    prep: ["Cook salmon close to dinner.", "Plate with potato, vegetables, and optional avocado."],
    plate: ["125-150 g salmon", "250 g potato", "200 g vegetables", "0-40 g avocado"],
  },
  {
    id: "chicken-potato-apple",
    slot: "dinner",
    title: "Chicken Potato Plate With Apple",
    shortTitle: "Chicken potato",
    photo: foodPhoto("photo-1543352634-a1c51d9f1fa7"),
    calories: "~550 kcal",
    protein: "~39 g",
    tags: ["fruit", "potato", "lean protein", "vegetables"],
    ingredients: ["100 g cooked chicken", "250 g potato", "200 g vegetables", "60 g avocado (optional; halve or skip to save calories)", "1 apple"],
    prep: ["Warm chicken, potato, and vegetables.", "Add optional avocado and eat apple on the side."],
    plate: ["100 g chicken", "250 g potato", "200 g vegetables", "0-60 g avocado"],
  },
  {
    id: "chicken-sweet-potato",
    slot: "dinner",
    title: "Chicken Sweet Potato Plate",
    shortTitle: "Chicken sweet potato",
    photo: foodPhoto("photo-1504674900247-0877df9cc836"),
    calories: "~510 kcal",
    protein: "~40 g",
    tags: ["lean protein", "potato", "vegetables"],
    ingredients: ["105 g cooked chicken", "250 g sweet potato", "200 g vegetables", "5 g olive oil (optional; use spray to save calories)"],
    prep: ["Warm chicken and sweet potato.", "Add vegetables and measured olive oil only if planned."],
    plate: ["105 g chicken", "250 g sweet potato", "200 g vegetables", "5 g oil only if planned"],
  },
  {
    id: "white-fish-plate",
    slot: "dinner",
    title: "White Fish Plate",
    shortTitle: "White fish",
    photo: foodPhoto("photo-1519708227418-c8fd9a32b7a2"),
    calories: "~520 kcal",
    protein: "~40 g",
    tags: ["lean protein", "potato", "vegetables"],
    ingredients: ["150 g white fish", "250 g potato", "200 g vegetables", "10 g olive oil (optional; use spray to save calories)"],
    prep: ["Bake or pan-cook fish gently.", "Serve with potato, vegetables, and measured oil only if planned."],
    plate: ["150 g white fish", "250 g potato", "200 g vegetables"],
  },
  {
    id: "salmon-quinoa",
    slot: "dinner",
    title: "Salmon Quinoa Plate",
    shortTitle: "Salmon quinoa",
    photo: foodPhoto("photo-1467003909585-2f8a72700288"),
    calories: "~550 kcal",
    protein: "~39-41 g",
    tags: ["fatty fish", "whole grain", "vegetables"],
    ingredients: ["130 g cooked salmon", "140 g cooked quinoa", "180 g red or green vegetables"],
    prep: ["Cook salmon and vegetables.", "Serve over measured quinoa."],
    plate: ["130 g salmon", "140 g quinoa", "180 g vegetables"],
  },
  {
    id: "turkey-bean-chili",
    slot: "dinner",
    title: "Turkey Bean Chili",
    shortTitle: "Turkey chili",
    photo: foodPhoto("photo-1528712306091-ed0763094c98"),
    calories: "~560 kcal",
    protein: "~39-42 g",
    tags: ["legumes", "rice", "vegetables"],
    ingredients: ["90 g cooked extra-lean turkey", "140 g kidney or black beans", "180 g tomatoes and peppers", "100 g cooked rice"],
    prep: ["Simmer turkey, beans, tomatoes, and peppers.", "Serve with measured rice."],
    plate: ["90 g turkey", "140 g beans", "100 g rice", "180 g vegetables"],
  },
  {
    id: "egg-fried-rice",
    slot: "dinner",
    title: "Egg Fried Rice",
    shortTitle: "Egg fried rice",
    photo: foodPhoto("photo-1603133872878-684f208fb84b"),
    calories: "~560 kcal",
    protein: "~39-41 g",
    tags: ["whole grain", "vegetables", "hot meal"],
    ingredients: ["2 eggs", "180 g egg whites", "150 g cooked brown rice", "200 g peas and carrots"],
    prep: ["Cook eggs, whites, vegetables, and rice in a pan.", "Use measured oil or spray."],
    plate: ["2 eggs plus whites", "150 g brown rice", "200 g vegetables"],
  },
  {
    id: "tofu-lentil-curry",
    slot: "dinner",
    title: "Tofu Lentil Curry",
    shortTitle: "Tofu curry",
    photo: foodPhoto("photo-1585937421612-70a008356fbe"),
    calories: "~600 kcal",
    protein: "~35-40 g",
    tags: ["plant protein", "legumes", "rice", "vegetables"],
    ingredients: ["200 g firm tofu", "120 g lentils", "150 g vegetables", "100 g cooked rice", "Light curry sauce (optional; keep it light)"],
    prep: ["Warm tofu, lentils, vegetables, and optional light curry sauce.", "Serve over measured rice."],
    plate: ["200 g tofu", "120 g lentils", "100 g rice", "150 g vegetables"],
  },
];

// The recipe cards stay compact by default. These step lists are shown only when the user expands
// "Make It", which keeps the daily diet page clean while still helping a beginner cook the meal.
const recipeHowToSteps: Record<string, string[]> = {
  "oats-yogurt-berries": [
    "Add 200 g Greek yogurt to a bowl.",
    "Stir in 15 g whey until the yogurt looks smooth and there are no dry powder pockets.",
    "Add 50 g oats and mix again. If it feels too thick, stir in 1-2 tbsp cold water.",
    "Fold in 100 g berries. Add 10 g chia only if you want the higher-calorie, thicker version.",
    "Eat right away for chewy oats, or cover and refrigerate overnight for a softer bowl.",
  ],
  "egg-wrap-orange": [
    "Slice the peppers or spinach into small pieces so they cook quickly.",
    "Heat a nonstick pan on medium, add spray or a tiny measured amount of oil, then cook the vegetables for 2-3 minutes.",
    "Whisk 2 eggs with 150 g egg whites in a bowl, pour them into the pan, and stir slowly until the eggs are fully set.",
    "Warm the whole-wheat wrap for 15-20 seconds, then place the cooked eggs in the center.",
    "Add salsa if using it, fold the sides in, roll the wrap tightly, and eat the orange on the side.",
  ],
  "cottage-bowl-kiwi": [
    "Add 250 g cottage cheese to a bowl.",
    "Stir in 40 g oats until they are evenly mixed through the cottage cheese.",
    "Dice the apple or kiwi into small bite-size pieces.",
    "Add the fruit on top and sprinkle cinnamon if you want more sweetness without extra calories.",
    "Let it sit for 5 minutes if you want the oats softer, or eat it immediately.",
  ],
  "yogurt-muesli-pear": [
    "Spoon 300 g Greek yogurt into a bowl.",
    "Add 45 g unsweetened whole-grain muesli and stir until every spoonful has yogurt and grains.",
    "Slice the kiwi or pear thinly so it spreads across the whole bowl.",
    "Place the fruit on top and let the bowl sit for 3-5 minutes if you want the grains softer.",
    "Keep the fruit to one serving and skip extra toppings unless you intentionally planned them.",
  ],
  "yogurt-oat-pear": [
    "Spoon 300 g Greek yogurt into a bowl.",
    "Add 45 g oats and stir until the oats are coated in yogurt.",
    "Slice the kiwi or pear into small pieces and add it on top.",
    "Add cinnamon if you want it sweeter without adding calories.",
    "Let the bowl sit for 5 minutes for softer oats, or cover and refrigerate it overnight.",
  ],
  "egg-potato-citrus": [
    "Poke the potato with a fork and microwave it for 5-8 minutes, until a fork slides through the center.",
    "Slice tomatoes or mushrooms while the potato rests.",
    "Cook the vegetables in a nonstick pan for 2-3 minutes.",
    "Whisk 2 eggs with 180 g egg whites, add them to the pan, and cook on low-medium until fully set.",
    "Cut the potato open, plate it beside the eggs, and eat the citrus fruit on the side.",
  ],
  "yogurt-bowl-kiwi": [
    "Add 250 g Greek yogurt to a bowl.",
    "Stir in 10 g whey first so the powder disappears into the yogurt.",
    "Mix in 40 g oats.",
    "Top with 100 g berries or one sliced kiwi.",
    "Eat now for more texture, or chill it for a softer recovery-day bowl.",
  ],
  "chicken-rice-bowl": [
    "Warm 150-180 g cooked rice in a bowl or pan.",
    "Warm 100 g cooked chicken until it is hot all the way through.",
    "Heat 180-220 g mixed vegetables in the same pan, or microwave them until hot.",
    "Add the rice, chicken, and vegetables to one bowl.",
    "Add salsa if using it. Add olive oil only if you measured 5-10 g and want that version.",
  ],
  "chicken-quinoa-veg-bowl": [
    "Warm 140 g cooked quinoa until hot.",
    "Warm 115 g cooked chicken until hot all the way through.",
    "Cook or microwave 200 g vegetables until tender but not mushy.",
    "Add quinoa first, chicken second, and vegetables around the side of the bowl.",
    "Add a light yogurt sauce only if using it; keep it thin and measured.",
  ],
  "tuna-quinoa-cucumber-bowl": [
    "Drain 100 g light tuna and flake it with a fork.",
    "Add 150 g cooked quinoa to a bowl. Use it cold or warm, whichever you prefer.",
    "Chop 200 g cucumber and salad vegetables into small pieces.",
    "Mix tuna, quinoa, cucumber, and salad vegetables together.",
    "Use lemon or vinegar for the lower-calorie version; add 5 g olive oil only if you measured it.",
  ],
  "lean-beef-rice-bowl": [
    "Warm 150 g cooked rice in a bowl or pan.",
    "Cook 120 g extra-lean beef in a nonstick pan over medium heat, breaking it into small pieces as it browns.",
    "Drain or blot away visible fat if any collects in the pan.",
    "Add 220 g mixed vegetables to the pan and cook for 3-5 minutes, until hot and tender.",
    "Put rice in the bowl first, spoon beef and vegetables over it, then add salsa or crushed tomatoes if using them.",
    "Use spray for the leanest version; add 5 g olive oil only if you measured it.",
  ],
  "turkey-lentil-rice": [
    "Warm 90 g cooked extra-lean turkey in a pan.",
    "Add 120 g cooked lentils, 120 g cooked rice, and 180 g peppers and tomatoes.",
    "Stir everything together over medium heat for 3-5 minutes until hot.",
    "Add a small spoon of light yogurt sauce if using it.",
    "Serve as one bowl with turkey and lentils spread evenly through the rice.",
  ],
  "tuna-chickpea-quinoa": [
    "Drain the tuna and flake it with a fork.",
    "Rinse 100 g chickpeas, drain them well, and add them to a bowl.",
    "Add 120 g cooked quinoa and 180 g salad vegetables.",
    "Stir in the tuna until the protein is spread through the bowl.",
    "Season with lemon, vinegar, pepper, or herbs instead of adding unplanned oil.",
  ],
  "tofu-edamame-stir-fry": [
    "Drain 180 g firm tofu and cut it into cubes.",
    "Cook the tofu in a nonstick pan over medium heat until several sides are lightly golden.",
    "Add 200 g mixed vegetables and cook for 3-5 minutes.",
    "Add 100 g shelled edamame and stir until hot.",
    "Serve the tofu, edamame, and vegetables over 120 g cooked brown rice.",
  ],
  "beef-whole-grain-pasta": [
    "Cook or warm 150 g cooked whole-grain pasta and set it aside.",
    "Cook 100 g extra-lean beef in a pan over medium heat, breaking it into small pieces.",
    "Add 180 g mushrooms or zucchini and cook until softened.",
    "Stir in 100 g marinara, or use crushed tomatoes for the lower-calorie version.",
    "Spoon the beef and vegetable sauce over the measured pasta.",
  ],
  "lean-beef-potato-plate": [
    "Cook 300 g potato until soft: microwave it, boil it, or roast it without unmeasured oil.",
    "Cook 120 g extra-lean beef in a nonstick pan over medium heat, breaking it apart until no pink remains.",
    "Drain or blot visible fat from the beef before plating.",
    "Cook 220 g vegetables in the same pan or microwave them until hot.",
    "Plate potato on one side, beef on the other, and vegetables in the largest section of the plate.",
    "Add salsa or crushed tomatoes if using them. Use spray for the leanest version; add 5 g olive oil only if measured.",
  ],
  "egg-lentil-quinoa": [
    "Warm 150 g cooked lentils, 100 g cooked quinoa, and 200 g vegetables together in a pan or microwave-safe bowl.",
    "Cook 2 eggs in a nonstick pan until the whites and yolks are set.",
    "Put the lentil-quinoa vegetable mix into a bowl.",
    "Place the eggs on top.",
    "Add 30 g feta only if using the higher-calorie version.",
  ],
  "egg-quinoa-veg-bowl": [
    "Warm 130 g cooked quinoa and 200 g vegetables together.",
    "Whisk 2 eggs with 200 g egg whites.",
    "Cook the egg mixture in a nonstick pan on low-medium, stirring slowly until fully set.",
    "Add the quinoa and vegetables to a bowl, then place the eggs on top.",
    "Add 30 g feta only if you want that optional version.",
  ],
  "turkey-bean-chili-lunch": [
    "Add 90 g cooked extra-lean turkey to a small pot or pan.",
    "Add 140 g kidney or black beans plus 180 g tomatoes and peppers.",
    "Simmer for 8-10 minutes, stirring sometimes, until the chili thickens.",
    "Warm 100 g cooked rice separately.",
    "Serve the chili over the measured rice.",
  ],
  "chicken-tomato-rice-bowl": [
    "Warm 150 g cooked rice.",
    "Warm 120 g cooked chicken until hot.",
    "Heat 200 g tomatoes and peppers in a pan until softened.",
    "Combine rice, chicken, tomatoes, and peppers in one bowl.",
    "Add low-sugar salsa if you want more flavor without adding much fat.",
  ],
  "cottage-banana": [
    "Add 250 g cottage cheese to a bowl.",
    "Slice one medium banana into coins.",
    "Place the banana on top of the cottage cheese or eat it beside the bowl.",
    "Stir only if you like a sweeter mixed texture.",
    "Do not add extra granola, nuts, honey, or peanut butter unless you planned those calories.",
  ],
  "yogurt-rice-cakes": [
    "Spoon 250 g Greek yogurt into a bowl.",
    "Place 2 rice cakes on a plate.",
    "Spread 15 g jam on the rice cakes only if you want the extra quick carbs.",
    "Take bites of rice cake with spoonfuls of yogurt, or break the rice cakes into the yogurt for crunch.",
    "Skip the jam for the lower-calorie version.",
  ],
  "after-work-yogurt-banana-toast": [
    "Spoon 250 g Greek yogurt into a bowl.",
    "Slice one banana and eat it with the yogurt.",
    "Toast 1 slice whole-grain bread until lightly crisp.",
    "Add 10 g jam to the toast only if you need extra quick carbs before the gym.",
    "Eat this 60-120 minutes before lifting so it has time to settle.",
  ],
  "yogurt-oats-bowl": [
    "Add 250 g Greek yogurt to a bowl.",
    "Stir in 10 g whey until smooth.",
    "Add 40 g oats and mix until evenly coated.",
    "Fold in 100 g berries.",
    "Let it sit for 5-10 minutes if you want the oats softer.",
  ],
  "turkey-sandwich-fruit": [
    "Lay 2 slices whole-grain bread on a plate.",
    "Add 100 g turkey slices evenly across one slice.",
    "Spread mustard if using it.",
    "Close the sandwich and cut it in half if that makes it easier to eat.",
    "Eat one orange or apple on the side.",
  ],
  "chicken-sandwich-fruit": [
    "Lay 2 slices whole-grain bread on a plate.",
    "Add 100 g cooked chicken evenly across one slice.",
    "Spread mustard if using it.",
    "Close the sandwich and press it gently so it holds together.",
    "Eat one orange or apple on the side.",
  ],
  "savoury-tuna-plate": [
    "Drain 100 g light tuna and flake it with a fork.",
    "Add the tuna to a plate beside sliced cucumber.",
    "Add 30-60 g hummus only if using it; choose 30 g for the lower-calorie version.",
    "Add whole-grain crackers only if planned.",
    "Eat the tuna with cucumber slices, hummus, and crackers as one measured snack plate.",
  ],
  "emergency-shake-meal": [
    "Pour 300 mL milk or water into the blender first. Use water for the lower-calorie version.",
    "Add 30 g whey, 1 banana, and 20 g oats.",
    "Blend for 20-30 seconds.",
    "Stop and scrape the sides if powder sticks, then blend again until smooth.",
    "Drink it as the meal replacement and do not add another routine shake afterward.",
  ],
  "greek-yogurt-melon": [
    "Add 300 g Greek yogurt to a bowl.",
    "Stir in 30 g oats.",
    "Cut 150 g melon or berries into bite-size pieces and add them on top.",
    "Add 10 g nuts only if using the higher-calorie version.",
    "Let it sit briefly if you want the oats softer.",
  ],
  "cottage-apple": [
    "Add 300 g cottage cheese to a bowl.",
    "Slice one apple into thin pieces or small cubes.",
    "Place the apple on top of the cottage cheese.",
    "Add cinnamon if you want more flavor.",
    "Eat it as one bowl; skip extra nuts, granola, or honey unless planned.",
  ],
  "salmon-potato-dinner": [
    "Cook or warm 250 g potato until soft.",
    "Cook salmon gently in a pan or oven until it flakes with a fork, or warm 125-150 g cooked salmon.",
    "Cook 200 g vegetables until hot and tender.",
    "Plate potato, salmon, and vegetables in separate sections.",
    "Add 40 g avocado only if using that optional version; halve or skip it to save calories.",
  ],
  "chicken-potato-apple": [
    "Cook or warm 250 g potato until soft.",
    "Warm 100 g cooked chicken until hot.",
    "Cook 200 g vegetables until tender.",
    "Plate the chicken, potato, and vegetables together.",
    "Add 60 g avocado only if using it, and eat the apple on the side.",
  ],
  "chicken-sweet-potato": [
    "Cook or warm 250 g sweet potato until soft.",
    "Warm 105 g cooked chicken until hot.",
    "Cook 200 g vegetables until tender.",
    "Plate chicken, sweet potato, and vegetables together.",
    "Use spray for the lowest-calorie version; add 5 g olive oil only if measured.",
  ],
  "white-fish-plate": [
    "Cook or warm 250 g potato until soft.",
    "Pat 150 g white fish dry and season it simply.",
    "Bake or pan-cook the fish gently until it flakes easily with a fork.",
    "Cook 200 g vegetables until hot.",
    "Plate fish, potato, and vegetables; use spray instead of 10 g olive oil if saving calories.",
  ],
  "salmon-quinoa": [
    "Warm 140 g cooked quinoa.",
    "Cook salmon gently until it flakes with a fork, or warm 130 g cooked salmon.",
    "Cook 180 g red or green vegetables until tender.",
    "Put quinoa on the plate first, then salmon, then vegetables.",
    "Keep sauce light so this stays close to the planned calories.",
  ],
  "turkey-bean-chili": [
    "Add 90 g cooked extra-lean turkey to a small pot.",
    "Add 140 g kidney or black beans plus 180 g tomatoes and peppers.",
    "Simmer for 8-10 minutes, stirring sometimes, until thick and hot.",
    "Warm 100 g cooked rice separately.",
    "Serve the chili over the rice as one measured dinner bowl.",
  ],
  "egg-fried-rice": [
    "Warm 150 g cooked brown rice so it separates easily.",
    "Cook 200 g peas and carrots in a nonstick pan for 2-3 minutes.",
    "Whisk 2 eggs with 180 g egg whites.",
    "Push the vegetables to one side, add the eggs, and stir until fully set.",
    "Add the rice, mix everything together, and season lightly.",
  ],
  "tofu-lentil-curry": [
    "Cut 200 g firm tofu into cubes.",
    "Cook the tofu in a nonstick pan until lightly golden.",
    "Add 120 g lentils, 150 g vegetables, and light curry sauce if using it.",
    "Simmer for 5-8 minutes until hot and slightly thick.",
    "Serve the curry over 100 g cooked rice.",
  ],
};

function detailedRecipeHowTo(recipe: DietRecipe) {
  return recipeHowToSteps[recipe.id] ?? recipe.prep;
}

// Maps turn arrays into lookup tables. This is faster and less error-prone than repeatedly scanning
// the whole recipe list when rendering swaps or restoring saved diet choices.
const dietRecipeMap = dietRecipes.reduce<Record<string, DietRecipe>>((map, recipe) => {
  map[recipe.id] = recipe;
  return map;
}, {});

// This weekly meal map is the default nutrition calendar. Swaps are stored separately per day, so
// changing a meal here updates future defaults without erasing a user's saved swap history.
const weeklyDietMealMap: Record<PlanWeekday, Record<DietMealSlot, string>> = {
  Monday: {
    breakfast: "oats-yogurt-berries",
    lunch: "chicken-rice-bowl",
    snack: "cottage-banana",
    dinner: "salmon-potato-dinner",
  },
  Tuesday: {
    breakfast: "egg-wrap-orange",
    lunch: "tuna-quinoa-cucumber-bowl",
    snack: "yogurt-oats-bowl",
    dinner: "chicken-potato-apple",
  },
  Wednesday: {
    breakfast: "cottage-bowl-kiwi",
    lunch: "chicken-quinoa-veg-bowl",
    snack: "after-work-yogurt-banana-toast",
    dinner: "beef-whole-grain-pasta",
  },
  Thursday: {
    breakfast: "yogurt-oat-pear",
    lunch: "lean-beef-rice-bowl",
    snack: "chicken-sandwich-fruit",
    dinner: "white-fish-plate",
  },
  Friday: {
    breakfast: "oats-yogurt-berries",
    lunch: "chicken-rice-bowl",
    snack: "cottage-banana",
    dinner: "salmon-quinoa",
  },
  Saturday: {
    breakfast: "egg-potato-citrus",
    lunch: "chicken-tomato-rice-bowl",
    snack: "greek-yogurt-melon",
    dinner: "chicken-sweet-potato",
  },
  Sunday: {
    breakfast: "yogurt-bowl-kiwi",
    lunch: "egg-quinoa-veg-bowl",
    snack: "cottage-apple",
    dinner: "lean-beef-potato-plate",
  },
};

// The weekly schedule is the source of truth for membership and normal exercise order. Strength
// days receive one final stable location grouping in scheduledExercisesForDay(): upstairs prep,
// downstairs work, treadmill finisher, then flexible floor work. IDs and saved logs do not change.
const weeklySchedule: Record<string, SessionTemplate> = {
  Monday: {
    title: "Strength A",
    type: "strength",
    code: "A",
    time: "45-85 min",
    summary: "Beginner-friendly full-body strength: gentle upstairs knee/hip prep, downstairs treadmill warm-up, ramp sets, four main lifts, optional finisher, and flexible floor core.",
    accent: "strength-a",
    exerciseIds: [
      ...strengthWarmupIds,
      "warmup-ramp-leg-press",
      "warmup-ramp-incline-db-press",
      "leg-press",
      "incline-db-press",
      "lat-pulldown",
      "db-rdl",
      "seated-leg-extension",
      "seated-leg-curl",
      "treadmill-finisher",
      "front-plank",
      "cable-crunch",
      "dead-bug",
    ],
    tasks: ["Follow every move in order", "Use the planned RIR target instead of training to failure", "Use pain-free knee and hip ranges; never force a deep squat"],
    finisher: "Optional brisk treadmill walk at talk-test pace; duration progresses by month.",
  },
  Tuesday: {
    title: "Cardio Base",
    type: "cardio",
    code: "CB",
    time: "30-60 min",
    summary: "Treadmill walk: easy warm-up, progressive talk-test walking block, and easy cool-down.",
    accent: "cardio",
    exerciseIds: ["warmup-treadmill-walk", "treadmill-walk", "cardio-cooldown-walk"],
    tasks: ["Complete the easy warm-up", "Complete the brisk walking block", "Complete the easy cool-down"],
  },
  Wednesday: {
    title: "Strength B",
    type: "strength",
    code: "B",
    time: "45-85 min",
    summary: "Beginner-friendly Strength B: supported legs, row, glute bridge, push-up path, seated shoulder press, and dead bug before later accessories appear.",
    accent: "strength-b",
    exerciseIds: [
      ...strengthWarmupIds,
      "warmup-ramp-leg-press",
      "warmup-ramp-single-arm-row",
      "leg-press",
      "single-arm-row",
      "glute-bridge",
      "push-up",
      "seated-db-overhead",
      "incline-reverse-fly",
      "dumbbell-biceps-curl",
      "rope-triceps-pressdown",
      "treadmill-finisher",
      "front-plank",
      "dead-bug",
      "cable-crunch",
    ],
    tasks: ["Follow every move in order", "Use the planned RIR target instead of training to failure", "Use pain-free knee and hip ranges; never force a deep squat"],
    finisher: "Optional brisk treadmill walk at talk-test pace; duration progresses by month.",
  },
  Thursday: {
    title: "Easy Movement",
    type: "movement",
    code: "EM",
    time: "20-35 min",
    summary: "Easy/moderate walk plus light mobility. Optional movement practice appears later only if it helps recovery.",
    accent: "movement",
    exerciseIds: ["treadmill-walk", "mobility-flow", "hip-hinge-drill", "incline-push-up", "warmup-front-plank"],
    tasks: ["Easy/moderate walk", "5-10 min light mobility", "Keep intensity easy enough that Friday feels better"],
  },
  Friday: {
    title: "Strength C",
    type: "strength",
    code: "C",
    time: "45-85 min",
    summary: "Beginner-friendly Strength C repeats important lifts, keeps the RDL pattern, adds leg curl early, and brings in fly/arms/core only after the base is earned.",
    accent: "strength-c",
    exerciseIds: [
      ...strengthWarmupIds,
      "warmup-ramp-leg-press",
      "warmup-ramp-incline-db-press",
      "leg-press",
      "incline-db-press",
      "lat-pulldown",
      "barbell-rdl",
      "seated-leg-curl",
      "seated-leg-extension",
      "cable-chest-fly",
      "dumbbell-biceps-curl",
      "rope-triceps-pressdown",
      "treadmill-finisher",
      "dead-bug",
      "front-plank",
      "cable-crunch",
    ],
    tasks: ["Follow every move in order", "Use the planned RIR target instead of training to failure", "Use pain-free knee and hip ranges; never force a deep squat"],
    finisher: "Optional brisk treadmill walk at talk-test pace; duration progresses by month.",
  },
  Saturday: {
    title: "Long Cardio",
    type: "cardio",
    code: "LC",
    time: "35-75 min",
    summary: "Longer talk-test treadmill walk or outdoor walk that builds gradually across six months.",
    accent: "cardio-long",
    exerciseIds: ["long-cardio-walk"],
    tasks: ["Complete the planned longer walk", "Use talk-test intensity", "Outdoor route is fine if joints feel good"],
  },
  Sunday: {
    title: "Recovery",
    type: "recovery",
    code: "R",
    time: "15-30 min",
    summary: "Rest from hard training; easy walk if you want; review weight average, meal prep optional.",
    accent: "recovery",
    exerciseIds: [],
    tasks: ["Review weekly average weight", "Meal prep optional", "Easy walk optional"],
  },
};

const sessionTypeLabels: Record<SessionType, string> = {
  strength: "Strength",
  cardio: "Cardio",
  movement: "Movement",
  recovery: "Recovery",
};

// Library order mirrors a beginner's mental flow: warm-ups first, then major movement patterns,
// accessories, cardio, and mobility.
const libraryOrder = [
  "warmup-treadmill-walk",
  "seated-knee-extension-warmup",
  "standing-supported-hip-abduction",
  "hip-hinge-drill",
  "incline-push-up",
  "warmup-front-plank",
  "bodyweight-squat",
  "warmup-ramp-leg-press",
  "warmup-ramp-incline-db-press",
  "warmup-ramp-goblet-squat",
  "warmup-ramp-single-arm-row",
  "leg-press",
  "seated-leg-extension",
  "wall-sit",
  "reverse-nordic",
  "seated-quad-extension",
  "seated-leg-curl",
  "glute-bridge",
  "incline-db-press",
  "machine-chest-press",
  "lat-pulldown",
  "assisted-pull-up",
  "seated-cable-row",
  "db-rdl",
  "barbell-rdl",
  "goblet-squat",
  "front-plank",
  "dead-bug",
  "cable-crunch",
  "dumbbell-biceps-curl",
  "mi6-cable-curl",
  "rope-triceps-pressdown",
  "mi6-bar-pressdown",
  "single-arm-row",
  "push-up",
  "seated-db-overhead",
  "machine-shoulder-press",
  "incline-reverse-fly",
  "cable-chest-fly",
  "pec-deck-fly",
  "treadmill-finisher",
  "treadmill-walk",
  "cardio-cooldown-walk",
  "long-cardio-walk",
  "mobility-flow",
];

// Date helpers always work from noon local time instead of midnight. That avoids daylight-saving
// edge cases where adding a day at midnight can accidentally cross an hour boundary.
function dateFromIso(iso: string) {
  return new Date(`${iso}T12:00:00`);
}

function isoFromDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(iso: string, amount: number) {
  const next = dateFromIso(iso);
  next.setDate(next.getDate() + amount);
  return isoFromDate(next);
}

function diffDays(fromIso: string, toIso: string) {
  const from = dateFromIso(fromIso).getTime();
  const to = dateFromIso(toIso).getTime();
  return Math.round((to - from) / 86_400_000);
}

function dayName(iso: string) {
  return dateFromIso(iso).toLocaleDateString("en-US", { weekday: "long" });
}

function formatDate(iso: string, style: "short" | "long" = "long") {
  return dateFromIso(iso).toLocaleDateString("en-US", {
    weekday: style === "long" ? "long" : "short",
    month: "short",
    day: "numeric",
  });
}

// Training phases are monthly so a true beginner can adapt before the app adds meaningful work.
// Calendar week and earned training week can differ; the UI uses earned training week for targets.
function coachingWeek(planDay: PlanDay) {
  return planDay.trainingWeek ?? planDay.week;
}

function withTrainingWeek(planDay: PlanDay, trainingWeek: number): PlanDay {
  return {
    ...planDay,
    trainingWeek: Math.max(1, Math.min(26, trainingWeek)),
  };
}

function trainingMonthForWeek(week: number) {
  if (week <= 4) return 1;
  if (week <= 8) return 2;
  if (week <= 12) return 3;
  if (week <= 16) return 4;
  if (week <= 20) return 5;
  if (week <= 24) return 6;
  return 7;
}

function phaseForWeek(week: number) {
  if (week <= 4) {
    return {
      label: "Weeks 1-4",
      title: "Foundation",
      sets: "Mostly 2 working sets",
      timeCap: "45-60 min",
      rir: "3-4 RIR",
      note: "Quality first: learn setup, breathing, bracing, pain-free range, logging, and finish feeling able to train again in two days.",
    };
  }
  if (week <= 8) {
    return {
      label: "Weeks 5-8",
      title: "Build",
      sets: "Main lifts 3 sets, accessories 2",
      timeCap: "50-65 min",
      rir: "2-3 RIR",
      note: "Consistency earns more work. Use double progression: build reps with clean form, then increase the smallest available weight.",
    };
  }
  if (week <= 12) {
    return {
      label: "Weeks 9-12",
      title: "Progress",
      sets: "Main lifts 3 sets, selected accessories 2-3",
      timeCap: "55-70 min",
      rir: "2-3 RIR",
      note: "Training now looks like training: direct arms, loadable core, stronger walks, and a Month 3 checkpoint without max testing.",
    };
  }
  if (week <= 16) {
    return {
      label: "Weeks 13-16",
      title: "Build Again",
      sets: "Main lifts 3 sets; one main lift may use 4",
      timeCap: "60-75 min",
      rir: "2-3 RIR",
      note: "Add useful volume cautiously. Week 16 can be lighter if recovery, soreness, or adherence says the block was hard.",
    };
  }
  if (week <= 20) {
    return {
      label: "Weeks 17-20",
      title: "Stronger Training",
      sets: "Major lifts 3 quality sets, one or two may use 4",
      timeCap: "65-80 min",
      rir: "1-3 RIR",
      note: "Push performance without marathon workouts. Difficulty comes from load, reps, control, and cardio capacity.",
    };
  }
  if (week <= 24) {
    return {
      label: "Weeks 21-24",
      title: "Consolidate and Perform",
      sets: "Hold volume, improve quality",
      timeCap: "65-85 min",
      rir: "1-3 RIR",
      note: "Month 6 is not about endless extra exercises. Use the fitness you built: better reps, better loads, better pace.",
    };
  }
  return {
    label: "Weeks 25-26",
    title: "Final Comparison",
    sets: "Compare without maxing",
    timeCap: "60-75 min",
    rir: "2-3 RIR",
    note: "Compare body-weight average, optional photos, strength trends, cardio duration, and consistency against the start.",
  };
}

function isRampWarmup(exercise: Exercise) {
  return exercise.id.startsWith("warmup-ramp-");
}

function isConsolidationWeek(week: number) {
  return week === 8 || week === 16 || week === 24 || week === 25;
}

function rirTargetForWeek(week: number) {
  if (week <= 4) return "3-4 RIR";
  if (week <= 16) return "2-3 RIR";
  if (week <= 24) return "1-3 RIR";
  return "2-3 RIR";
}

function rirExplanationForWeek(week: number) {
  return `${rirTargetForWeek(week)} means you stop while you still have that many clean reps left. 4 RIR = about 4 more reps possible; 1 RIR = maybe 1 more; 0 RIR = no more reps, which this plan does not require.`;
}

function readinessStatusFor(readiness: ReadinessLog): ReadinessStatus {
  if (readiness.jointPain === "concerning") return "red";
  if (readiness.energy === "low" && readiness.sleep === "poor") return "red";
  if (readiness.soreness === "high" && readiness.jointPain === "mild") return "red";
  if (
    readiness.energy === "low" ||
    readiness.soreness === "high" ||
    readiness.jointPain === "mild" ||
    readiness.sleep === "poor"
  ) {
    return "yellow";
  }
  return "green";
}

function readinessCopy(status: ReadinessStatus) {
  if (status === "red") {
    return {
      label: "Red day",
      detail:
        "Switch to recovery work, stop painful movements, and seek assessment if pain is concerning, new, swollen, unstable, locking, or weight-bearing is difficult.",
    };
  }
  if (status === "yellow") {
    return {
      label: "Yellow day",
      detail: "Keep the main lifts, remove optional work, and let the app trim one set from non-main work.",
    };
  }
  return {
    label: "Green day",
    detail: "Do the normal workout with the planned RIR target and full rest.",
  };
}

function exercisePriorityFor(exercise: Exercise, planDay: PlanDay): ExercisePriority {
  // Direct arm work is prescribed on normal A/B/C days. An easier day
  // can still drop it, but finishing the last main lift must not tick it off.
  if (planDay.session.connected?.strengthStage && exercise.family === "arms") return "accessory";
  if (exercise.priority) return exercise.priority;
  if (planDay.session.type === "cardio" && exercise.family === "cardio") return "main";
  if (isRampWarmup(exercise) || exercise.family === "warmup") return "accessory";
  if (exercise.id === "treadmill-finisher") return "optional";
  if (exercise.family === "arms" || exercise.id === "cable-chest-fly") return "optional";
  if (
    [
      "leg-press",
      "incline-db-press",
      "lat-pulldown",
      "db-rdl",
      "barbell-rdl",
      "single-arm-row",
      "glute-bridge",
      "push-up",
      "seated-db-overhead",
    ].includes(exercise.id)
  ) {
    return "main";
  }
  return "accessory";
}

function exercisePriorityLabel(priority: ExercisePriority) {
  return {
    main: "Main",
    accessory: "Accessory",
    optional: "Optional",
  }[priority];
}

function exerciseIntroductionWeek(planDay: PlanDay, exerciseId: string) {
  if (planDay.session.connected) return 1;
  if (planDay.session.type === "cardio" || planDay.session.type === "recovery") return 1;

  if (planDay.session.type === "movement") {
    if (["treadmill-walk", "mobility-flow"].includes(exerciseId)) return 1;
    return 5;
  }

  const title = planDay.session.title;
  if (
    strengthWarmupIds.includes(exerciseId) ||
    exerciseId.startsWith("warmup-ramp-") ||
    ["leg-press", "incline-db-press", "lat-pulldown", "db-rdl", "barbell-rdl"].includes(exerciseId)
  ) {
    return 1;
  }
  if (title === "Strength B" && ["single-arm-row", "glute-bridge", "push-up", "seated-db-overhead", "dead-bug"].includes(exerciseId)) {
    return 1;
  }
  if (title === "Strength C" && ["seated-leg-curl", "dead-bug"].includes(exerciseId)) {
    return 1;
  }
  if (title === "Strength A" && ["front-plank", "treadmill-finisher"].includes(exerciseId)) {
    return 1;
  }
  if (lowerMachineAccessoryIds.includes(exerciseId) || exerciseId === "warmup-front-plank") return 5;
  if (
    [
      "incline-reverse-fly",
      "dumbbell-biceps-curl",
      "rope-triceps-pressdown",
      "cable-crunch",
      "dead-bug",
      "front-plank",
      "treadmill-finisher",
    ].includes(exerciseId)
  ) {
    return 9;
  }
  if (exerciseId === "cable-chest-fly") return 13;
  return 1;
}

// A short substitution, never an extra lift. Reuse the catalogue IDs for media
// and logging, but don't give this session a stage or a progression credit.
const roomSession: SessionTemplate = {
  title: "Room strength", type: "strength", code: "ROOM", accent: "strength-b", time: "15-20 min",
  summary: "March easily for 2 minutes. Rehearse each move before its working sets. Leave about two good reps. Rest 60-90 seconds, longer if needed.",
  exerciseIds: ["wall-sit", "push-up", "glute-bridge", "dead-bug"], tasks: [],
  connected: { kind: "home", sets: 2, targets: {
    "wall-sit": "10-20 sec, shallow and pain-free",
    "seated-quad-extension": "8-12 controlled reps per leg",
    "push-up": "5-12 clean reps",
    "glute-bridge": "10-15 reps, pause at the top",
    "dead-bug": "6-8 slow reps per side",
  } },
};

function canChooseRoom(day: PlanDay, log: DayLog, today: string) {
  return day.iso === today && Boolean(day.session.connected?.strengthStage)
    && !log.sessionSnapshot && !log.completed && !log.daySkipReason && readinessStatusFor(log.readiness) === "green"
    && !Object.keys(log.exercises).length && !Object.keys(log.skips).length && !Object.keys(log.swaps).length;
}

function roomExercise(move: Exercise): Exercise {
  return { ...move, trainingLocation: "upstairs", locationNote: "Stay in your room for the entire session.",
    swapIds: move.id === "wall-sit" ? ["seated-quad-extension"] : [],
    ...(move.id === "push-up" ? { equipment: "Floor or fixed counter",
      cues: ["Use the floor if you can keep a straight line. Otherwise start with hands on a stable, fixed counter.",
        "Brace from shoulders to heels. Lower your chest with elbows angled slightly back.",
        "Press back up without sagging. Stop before your next rep would lose shape."],
      progression: "Build to 12 clean reps per set before trying a slightly lower, stable surface." } : {}),
    ...(move.id === "glute-bridge" ? { progression: "Build to 15 clean reps, then hold the top for two seconds. Stay unweighted.",
      resources: move.resources.filter(link => !/barbell|fitness ball/i.test(link.label)) } : {}),
    ...(move.id === "seated-quad-extension" ? { equipment: "Sturdy chair", progression: "Add a short pause at the top. Keep this unweighted." } : {}),
  };
}

function scheduledExercisesForDay(planDay: PlanDay, log?: DayLog) {
  const readiness = log ? readinessStatusFor(log.readiness) : "green";

  if (readiness === "red" && planDay.session.type === "strength") {
    return ["warmup-treadmill-walk", "mobility-flow"].flatMap((id) =>
      exerciseMap[id] ? [exerciseMap[id]] : [],
    );
  }

  if (planDay.session.code === "ROOM") return planDay.session.exerciseIds.map(id => roomExercise(exerciseMap[id]));
  const week = coachingWeek(planDay);
  return planDay.session.exerciseIds
    .flatMap((id) => (exerciseMap[id] ? [exerciseMap[id]] : []))
    .filter((exercise) => exerciseIntroductionWeek(planDay, exercise.id) <= week)
    .filter((exercise) => {
      if (readiness !== "yellow") return true;
      if (planDay.session.connected?.strengthStage && exercise.family === "arms") return false;
      return exercisePriorityFor(exercise, planDay) !== "optional";
    })
    // Stable grouping changes only travel order, never exercise IDs or saved logs.
    // Main floor lifts stay downstairs; cable core work precedes the treadmill
    // finisher, then optional upstairs floor core ends the visit in one trip.
    .sort((a, b) => workoutLocationOrder(planDay, a, log) - workoutLocationOrder(planDay, b, log));
}

function workoutLocationOrder(planDay: PlanDay, original: Exercise, log?: DayLog) {
  if (planDay.session.type !== "strength") return 0;
  const exercise = log ? activeExerciseFor(original, log) : original;
  const location = trainingLocationForExercise(exercise);
  if (location === "upstairs") return isRampWarmup(exercise) ? 0 : 1;
  if (exercise.id === "warmup-treadmill-walk") return 10;
  if (isRampWarmup(exercise)) return 20;
  if (location === "either") return 50;
  if (exercise.id === "treadmill-finisher") return 40;
  return 30;
}

function mainLiftIndex(planDay: PlanDay, exercise: Exercise) {
  const mainIds = planDay.session.exerciseIds
    .flatMap((id) => (exerciseMap[id] ? [exerciseMap[id]] : []))
    .filter((item) => exerciseIntroductionWeek(planDay, item.id) <= coachingWeek(planDay))
    .filter((item) => exercisePriorityFor(item, planDay) === "main")
    .map((item) => item.id);
  return mainIds.indexOf(exercise.id);
}

// This is the volume progression engine. It adds work month by month, then lets completion and
// readiness decide whether today receives normal, reduced, or recovery-focused work.
function recommendedSets(
  planDay: PlanDay,
  exercise: Exercise,
  index: number,
  readinessStatus: ReadinessStatus = "green",
  originalExercise: Exercise = exercise,
) {
  if (planDay.session.connected) {
    if (exercise.family === "warmup" || exercise.family === "cardio") return 1;
    if (readinessStatus === "red" || readinessStatus === "yellow") return 1;
    if (planDay.session.connected.strengthStage) return strengthSets(planDay.session.connected.strengthStage, originalExercise.id);
    const stage = planDay.session.connected.alternatingStage;
    if (stage) return alternatingSets(stage, originalExercise.id);
    // Two lifts earn one training level. After eight completed home lifts,
    // add only one set to the main press/row; accessories remain at two.
    const earnedMainSet = planDay.session.connected.kind === "home" && coachingWeek(planDay) >= 5
      && ["machine-chest-press", "single-arm-row"].includes(originalExercise.id);
    return planDay.session.connected.sets + (earnedMainSet ? 1 : 0);
  }
  const week = coachingWeek(planDay);
  // A swap changes the movement and its load history, not the program slot.
  // Derive volume from the original slot so an equivalent machine option does
  // not silently lose a late-phase set or become optional.
  const priority = exercisePriorityFor(originalExercise, planDay);
  const mainIndex = mainLiftIndex(planDay, originalExercise);
  let sets = 1;

  if (isRampWarmup(exercise)) sets = week <= 4 ? 1 : 2;
  else if (exercise.family === "warmup" || exercise.family === "cardio") sets = 1;
  else if (planDay.session.type !== "strength") sets = 1;
  else if (week <= 4) sets = 2;
  else if (isConsolidationWeek(week)) sets = priority === "main" ? 2 : 1;
  else if (week <= 8) sets = priority === "main" && mainIndex < 4 ? 3 : 2;
  else if (week <= 12) sets = priority === "main" ? 3 : exercise.family === "core" ? 3 : 2;
  else if (week <= 16) sets = priority === "main" && mainIndex === 0 ? 4 : priority === "main" ? 3 : 2;
  else if (week <= 20) sets = priority === "main" && mainIndex >= 0 && mainIndex < 2 ? 4 : priority === "main" ? 3 : 3;
  else if (week <= 24) sets = priority === "main" && mainIndex === 0 ? 4 : priority === "main" ? 3 : 2;
  else sets = priority === "main" ? 3 : 2;

  if (readinessStatus === "yellow" && priority !== "main" && exercise.family !== "warmup") {
    sets = Math.max(1, sets - 1);
  }
  if (readinessStatus === "red") sets = 1;

  return Math.max(1, sets + Math.min(0, index) * 0);
}

// Warm-up targets progress just enough to prepare the user. They do not become a long workout
// before the actual workout.
function warmupTarget(planDay: PlanDay, exercise: Exercise) {
  const week = coachingWeek(planDay);
  if (exercise.id === "warmup-treadmill-walk") {
    if (week <= 4) return "5-7 min easy";
    if (week <= 8) return "6-8 min easy";
    if (week <= 16) return "7-9 min easy";
    if (week <= 24) return "8-10 min easy";
    return "6-8 min easy comparison week";
  }

  if (exercise.id === "seated-knee-extension-warmup") {
    if (week <= 4) return "8 each side with 1-sec hold";
    if (week <= 12) return "10 each side controlled";
    return "10-12 each side controlled";
  }

  if (exercise.id === "standing-supported-hip-abduction") {
    if (week <= 4) return "8 each side, slow";
    if (week <= 12) return "10 each side, slow";
    return "10-12 each side with quiet torso";
  }

  if (exercise.id === "bodyweight-squat") return "Optional only: 6-10 comfortable reps";
  if (exercise.id === "hip-hinge-drill") return week <= 4 ? "Optional: 8 smooth reps" : "8-10 smooth reps";
  if (exercise.id === "incline-push-up") return week <= 4 ? "Optional: 6 clean reps" : "6-10 clean reps";
  if (exercise.id === "warmup-front-plank") return week <= 4 ? "Optional: 15-20 sec" : "20-30 sec";
  if (exercise.id === "mobility-flow") return week <= 4 ? "5-10 min light" : "8-12 min light";

  return exercise.reps;
}

// Ramp warm-ups are expressed as percentages of working pounds. They prepare the lift and never
// count as working sets.
function rampWarmupTarget(planDay: PlanDay, exercise: Exercise) {
  const week = coachingWeek(planDay);
  const isUpperBody = exercise.id.includes("press") || exercise.id.includes("row");
  if (week <= 4) {
    return isUpperBody
      ? "1-2 practice sets: 40-60% working lbs"
      : "1-2 practice sets: 50-65% working lbs";
  }
  if (isConsolidationWeek(week)) {
    return isUpperBody
      ? "1-2 easy sets: 40-55% working lbs"
      : "1-2 easy sets: 45-60% working lbs";
  }
  if (week <= 12) {
    return isUpperBody
      ? "2 ramp sets: 50-70% working lbs"
      : "2 ramp sets: 55-75% working lbs";
  }
  if (week <= 20) {
    return isUpperBody
      ? "2 ramp sets: 55-75% working lbs"
      : "2 ramp sets: 60-80% working lbs";
  }
  return isUpperBody
    ? "2 ramp sets: 60-80% working lbs"
    : "2 ramp sets: 65-85% working lbs";
}

function warmupProgressionForExercise(planDay: PlanDay, exercise: Exercise) {
  if (isRampWarmup(exercise)) {
    return "Ramp sets are practice/preparation and do not count as working sets. They rise only when your working pounds rise.";
  }

  if (exercise.id === "warmup-treadmill-walk") {
    return "Use 5-7 easy minutes in Month 1, then nudge duration up only when lifting still feels sharp.";
  }

  if (exercise.family === "warmup") {
    return `${exercise.progression} Keep this short and pain-free; it should help the lifts, not tire you out.`;
  }

  return exercise.progression;
}

// Most exercises start with a broad rep range in the library. This function narrows or advances
// that range by month so the same exercise becomes more demanding without adding endless exercises.
function rangedTarget(base: string, week: number) {
  const month = trainingMonthForWeek(week);

  if (base.includes("20-45 sec")) {
    if (month === 1) return "20-30 sec";
    if (month === 2) return "25-40 sec";
    if (month === 3) return "30-45 sec";
    if (month <= 5) return "35-55 sec";
    return "40-60 sec";
  }

  if (base.includes("6-15")) {
    if (month === 1) return "6-10 reps";
    if (month === 2) return "8-12 reps";
    return "8-15 reps";
  }

  if (base.includes("12-15")) {
    if (month === 1) return "12 reps";
    return "12-15 reps";
  }

  if (base.includes("10-15")) {
    if (month === 1) return "10-12 reps";
    return "10-15 reps";
  }

  if (base.includes("8-10")) {
    if (month === 1) return "8 reps";
    return "8-10 reps";
  }

  if (base.includes("8-12")) {
    if (month === 1) return "8-10 reps";
    return "8-12 reps";
  }

  return base;
}

function cardioMinutesRange(planDay: PlanDay, exercise: Exercise): [number, number] | null {
  const week = coachingWeek(planDay);
  const month = trainingMonthForWeek(week);

  if (exercise.id === "warmup-treadmill-walk") {
    if (month === 1) return [5, 7];
    if (month === 2) return [6, 8];
    if (month <= 4) return [7, 9];
    return [8, 10];
  }

  if (exercise.id === "cardio-cooldown-walk") return [5, 5];

  if (exercise.id === "treadmill-walk" && planDay.session.title === "Cardio Base") {
    if (month === 1) return [20, 30];
    if (month === 2) return [25, 35];
    if (month === 3) return [30, 40];
    if (month === 4) return [35, 45];
    if (month === 5) return [40, 45];
    return [40, 50];
  }

  if (exercise.id === "treadmill-walk" && planDay.session.title === "Easy Movement") {
    if (month === 1) return [20, 30];
    if (month === 2) return [25, 30];
    return [25, 35];
  }

  if (exercise.id === "long-cardio-walk") {
    if (month === 1) return [35, 45];
    if (month === 2) return [40, 50];
    if (month === 3) return [45, 55];
    if (month === 4) return [50, 60];
    if (month === 5) return [55, 65];
    return [60, 75];
  }

  if (exercise.id === "treadmill-finisher") {
    if (month === 1) return [5, 10];
    if (month === 2) return [8, 10];
    if (month === 3) return [10, 12];
    return [10, 12];
  }

  return null;
}

// Cardio targets are calculated because walking duration should build from sedentary-friendly
// amounts toward serious six-month conditioning without becoming punishing HIIT.
function cardioTarget(planDay: PlanDay, exercise: Exercise) {
  const range = cardioMinutesRange(planDay, exercise);
  if (!range) return exercise.reps;

  const [low, high] = range;
  const minutes = low === high ? `${low} min` : `${low}-${high} min`;
  if (exercise.id === "warmup-treadmill-walk") return `${minutes} easy`;
  if (exercise.id === "cardio-cooldown-walk") return `${minutes} easy cool-down`;
  if (exercise.id === "treadmill-finisher") return `${minutes} optional brisk`;
  if (planDay.session.title === "Easy Movement") return `${minutes} easy/moderate walk`;
  return `${minutes} talk-test moderate`;
}

function exerciseTimingFor(planDay: PlanDay, exercise: Exercise): ExerciseTiming {
  const priority = exercisePriorityFor(exercise, planDay);
  const base: ExerciseTiming =
    isRampWarmup(exercise)
      ? { minRestSeconds: 45, maxRestSeconds: 60, setSeconds: 40, setupSeconds: 75 }
      : exercise.family === "warmup"
        ? { minRestSeconds: 0, maxRestSeconds: 0, setSeconds: 45, setupSeconds: 45 }
        : exercise.family === "cardio"
          ? { minRestSeconds: 0, maxRestSeconds: 0, setSeconds: 60, setupSeconds: 60 }
          : exercise.family === "core"
            ? { minRestSeconds: 45, maxRestSeconds: 60, setSeconds: 45, setupSeconds: 45 }
            : priority === "main"
              ? { minRestSeconds: 90, maxRestSeconds: 120, setSeconds: 45, setupSeconds: 90 }
              : priority === "accessory"
                ? { minRestSeconds: 60, maxRestSeconds: 75, setSeconds: 40, setupSeconds: 60 }
                : { minRestSeconds: 60, maxRestSeconds: 75, setSeconds: 35, setupSeconds: 45 };

  return {
    ...base,
    ...exercise.timing,
  };
}

function restTimerSecondsFor(planDay: PlanDay, exercise: Exercise) {
  return exerciseTimingFor(planDay, exercise).maxRestSeconds;
}

function restForExercise(planDay: PlanDay, exercise: Exercise) {
  const timing = exerciseTimingFor(planDay, exercise);
  if (timing.maxRestSeconds === 0) return exercise.rest;
  if (timing.minRestSeconds === timing.maxRestSeconds) return `${timing.maxRestSeconds} sec`;
  return `${timing.minRestSeconds}-${timing.maxRestSeconds} sec`;
}

function sessionTimeEstimateForDay(planDay: PlanDay, log?: DayLog) {
  const readiness = log ? readinessStatusFor(log.readiness) : "green";
  const exercises = scheduledExercisesForDay(planDay, log);
  const totals = exercises.reduce(
    (sum, exercise, index) => {
      const timing = exerciseTimingFor(planDay, exercise);
      const cardioRange = cardioMinutesRange(planDay, exercise);
      const setCount = recommendedSets(planDay, exercise, index, readiness);
      const restCount = Math.max(0, setCount - 1);
      const transitionSeconds = timing.setupSeconds;

      if (cardioRange) {
        sum.min += cardioRange[0] * 60 + transitionSeconds;
        sum.max += cardioRange[1] * 60 + transitionSeconds;
        return sum;
      }

      sum.min += setCount * timing.setSeconds + restCount * timing.minRestSeconds + transitionSeconds;
      sum.max += setCount * timing.setSeconds + restCount * timing.maxRestSeconds + transitionSeconds;
      return sum;
    },
    { min: 0, max: 0 },
  );

  return {
    min: Math.max(0, Math.round(totals.min / 60)),
    max: Math.max(0, Math.round(totals.max / 60)),
    count: exercises.length,
  };
}

function sessionTimeForDay(planDay: PlanDay, log?: DayLog) {
  if (planDay.session.connected) return planDay.session.time;
  if (planDay.session.type === "recovery" && planDay.session.exerciseIds.length === 0) {
    return "Estimated total gym time: 0-20 min";
  }

  const estimate = sessionTimeEstimateForDay(planDay, log);
  if (!estimate.count) return planDay.session.time;
  return `Estimated total gym time: ${estimate.min}-${estimate.max} min`;
}

function sessionTimeDetailForDay(planDay: PlanDay, log?: DayLog) {
  if (planDay.session.code === "ROOM") return planDay.session.summary;
  const estimate = sessionTimeEstimateForDay(planDay, log);
  if (!estimate.count) return "Includes optional easy walking, weekly review, and meal prep if you choose them.";
  return "Includes warm-up, working sets, rest between sets, setup, transitions, cardio, and core work.";
}

function sessionSummaryForDay(planDay: PlanDay) {
  if (planDay.session.connected) return planDay.session.summary;
  if (planDay.session.type === "strength") {
    const scheduled = scheduledExercisesForDay(planDay);
    const finisher = scheduled.some((exercise) => exercise.id === "treadmill-finisher")
      ? cardioTarget(planDay, exerciseMap["treadmill-finisher"])
      : "no required finisher";
    const hasDirectArms = scheduled.some((exercise) => exercise.family === "arms");
    const hasLowerMachines = lowerMachineAccessoryIds.some((id) =>
      scheduled.some((exercise) => exercise.id === id),
    );
    const hasCableCore = scheduled.some((exercise) => exercise.id === "cable-crunch");
    const lowerMachineText = hasLowerMachines ? "quad/hamstring machine accessories, " : "";
    const armText = hasDirectArms ? "direct arms, " : "";
    const coreText = hasCableCore ? "plank/dead bug plus loadable core, " : "simple core, ";
    return `Short warm-up, lift-specific ramp warm-ups, full-body weights, ${lowerMachineText}${armText}${coreText}and ${finisher}.`;
  }

  if (planDay.session.title === "Cardio Base") {
    return `Treadmill walk: ${warmupTarget(planDay, exerciseMap["warmup-treadmill-walk"])}, ${cardioTarget(
      planDay,
      exerciseMap["treadmill-walk"],
    )}, then 5 min easy cool-down.`;
  }

  if (planDay.session.title === "Easy Movement") {
    return `Easy/moderate walk, ${warmupTarget(planDay, exerciseMap["mobility-flow"])}, and optional movement practice only if it makes Friday feel better.`;
  }

  if (planDay.session.title === "Long Cardio") {
    return `${cardioTarget(planDay, exerciseMap["long-cardio-walk"])} at talk-test pace.`;
  }

  return planDay.session.summary;
}

function dietDayTypeForPlanDay(planDay: PlanDay): DietDayType {
  if (planDay.session.type === "strength") return "strength";
  if (planDay.session.type === "cardio") return "cardio";
  return "recovery";
}

function dietSlotLabel(slot: DietMealSlot) {
  return dietMealSlots.find((item) => item.id === slot)?.label ?? slot;
}

// Meal timing is intentionally relative instead of exact clock time. That keeps the app useful for
// workdays, weekends, and after-work gym sessions without pretending everyone eats on one schedule.
function dietTimingForSlot(planDay: PlanDay, slot: DietMealSlot) {
  if (slot === "breakfast") return "Morning";
  if (slot === "lunch") {
    return planDay.session.type === "strength" ? "Midday · 3-4 hr pre-gym" : "Midday";
  }
  if (slot === "dinner") {
    return planDay.session.type === "strength" ? "Post-workout evening" : "Evening";
  }
  if (planDay.session.type === "strength") return "After work · 60-120 min pre-gym";
  if (planDay.session.type === "cardio") return "60-120 min pre-cardio if hungry";
  return "Afternoon";
}

function dietCoachNoteForDay(planDay: PlanDay) {
  if (planDay.session.type === "strength") {
    return "After-work lifting day: keep lunch complete, then eat the snack 60-120 minutes before the gym for your 25-40 g lifting-carb dose. Bring water and do not push through dizziness.";
  }
  if (planDay.session.type === "cardio") {
    return "Keep normal measured carbs and hydrate around the treadmill work. If cardio is after work and you feel under-fueled, use the snack 60-120 minutes before you start.";
  }
  return "Keep protein stable, use slightly lower starch portions, and let this be an easier nutrition day.";
}

// Fueling advice supports ordinary meal planning; it cannot diagnose exercise-related dizziness.
// The existing snack slot supplies practical guidance without a separate tracking feature.
function afterWorkGymFuelForDay(planDay: PlanDay, snackRecipe: DietRecipe) {
  if (planDay.session.type === "strength") {
    return {
      title: "After-work gym fuel",
      label: "5pm+ lifting",
      steps: [
        {
          label: "Lunch",
          detail: "Eat the full lunch 3-4 hours before training when possible.",
        },
        {
          label: "Snack",
          detail: `Eat ${snackRecipe.shortTitle} 60-120 minutes before lifting.`,
        },
        {
          label: "Hydration",
          detail: "Drink 2-3 cups of water across the 2-3 hours before the gym, then sip during sets.",
        },
      ],
      caution:
        "If dizziness starts, stop the set, sit or lie down, breathe slowly, sip water, and do not restart hard sets that day. If you actually faint, have chest pain, feel an irregular heartbeat, or this repeats, get medical care.",
    };
  }

  if (planDay.session.type === "cardio") {
    return {
      title: "Cardio fuel check",
      label: "Steady energy",
      steps: [
        {
          label: "Before",
          detail: "If lunch was early or light, eat the snack 60-120 minutes before cardio.",
        },
        {
          label: "Hydration",
          detail: "Bring water and keep the pace at talk-test intensity.",
        },
        {
          label: "During",
          detail: "Slow down if you feel lightheaded; do not chase the treadmill number.",
        },
      ],
      caution:
        "If you feel faint, stop, sit down, hydrate, and end the hard part for the day. Repeated dizziness deserves medical follow-up.",
    };
  }

  return {
    title: "Recovery fuel check",
    label: "Easy day",
    steps: [
      {
        label: "Protein",
        detail: "Keep protein steady even when calories are lower.",
      },
      {
        label: "Carbs",
        detail: "Use the planned snack if a walk or busy workday leaves you flat.",
      },
      {
        label: "Hydration",
        detail: "Drink normally through the day and avoid starting activity dehydrated.",
      },
    ],
    caution: "Recovery days should feel easy. Lightheadedness is a stop signal, not a challenge.",
  };
}

function baseDietRecipeFor(planDay: PlanDay, slot: DietMealSlot) {
  return dietRecipeMap[weeklyDietMealMap[planDay.planDayName][slot]];
}

// A saved swap is only accepted if it still belongs to the same meal slot. That prevents a stale
// or manually edited save from putting a dinner recipe into breakfast.
function activeDietRecipeFor(planDay: PlanDay, log: DietDayLog, slot: DietMealSlot) {
  const baseRecipe = baseDietRecipeFor(planDay, slot);
  const swappedRecipe = log.swaps[slot] ? dietRecipeMap[log.swaps[slot] ?? ""] : null;
  return swappedRecipe?.slot === slot ? swappedRecipe : baseRecipe;
}

function dietSwapOptionsFor(slot: DietMealSlot, currentRecipeId: string) {
  return dietRecipes.filter((recipe) => recipe.slot === slot && recipe.id !== currentRecipeId);
}

// Completion is derived from the four meal checks. This keeps "Mark eaten" and full-day completion
// in sync instead of requiring the user to press one extra final button.
function withAutomaticDietCompletion(log: DietDayLog) {
  const completed = dietMealSlots.every((slot) => log.meals[slot.id]);
  return {
    ...log,
    completed,
  };
}

/** Legacy meals keep their original identity after the batch planner is added.
 * New checkmarks save an explicit recipe and portion, so changing tomorrow's
 * batch can never turn yesterday's eaten chicken into a different meal. */
function savedMealOverrides(
  date: string,
  state: MealPrepState,
  log: { eaten: Partial<Record<DietMealSlot, boolean>>; swaps?: Partial<Record<DietMealSlot, string>>; recipes?: Partial<Record<DietMealSlot, string>> },
  legacy: Record<DietMealSlot, string>,
) {
  return Object.fromEntries(dietMealSlots.flatMap(({ id }) => {
    const saved = (log.eaten[id] || date < state.startedOn ? log.recipes?.[id] : undefined) ?? log.swaps?.[id];
    const recipe = saved ?? (log.eaten[id] || date < state.startedOn ? legacy[id] : undefined);
    return recipe ? [[id, recipe]] : [];
  })) as Partial<Record<DietMealSlot, string>>;
}

function LegacyMeal({ recipe, slot, eaten, onToggle, disabled = false }: {
  recipe: DietRecipe; slot: DietMealSlot; eaten: boolean; onToggle: () => void; disabled?: boolean;
}) {
  return <article className={`diet-meal-card prep-legacy-meal slot-${slot} ${eaten ? "complete" : ""}`}>
    <div className="diet-meal-header"><img src={recipe.photo} alt="" loading="lazy" />
      <div><p className="eyebrow">{dietSlotLabel(slot)} · Saved earlier meal</p><h3>{recipe.title}</h3></div>
    </div>
    <p>{recipe.plate.join(" · ")}</p>
    <details><summary>Recipe details</summary><ul>{recipe.ingredients.map((line) => <li key={line}>{line}</li>)}</ul>
      <ol>{detailedRecipeHowTo(recipe).map((line, index) => <li key={index}>{line}</li>)}</ol>
    </details>
    <button type="button" className="diet-complete-button" aria-pressed={eaten} disabled={disabled} onClick={onToggle}>
      <Icon name={eaten ? "check" : "activity"} size={18} />{eaten ? "Done" : "Mark eaten"}
    </button>
  </article>;
}

// The app now uses kg for body weight, but this fallback preserves older saves that stored the
// value in the legacy weight field.
function weightKgFromMetric(metric: MetricLog) {
  const entered = metric.weightKg.trim();
  if (entered && !/^\d+(?:[.,]\d+)?$/.test(entered)) return null;
  const directKg = entered ? Number(entered.replace(",", ".")) : null;
  if (directKg !== null) return directKg > 0 && directKg <= 500 ? directKg : null;

  const legacyPounds = /^\d+(?:[.,]\d+)?$/.test(metric.weight.trim())
    ? Number(metric.weight.replace(",", ".")) : null;
  return legacyPounds !== null && legacyPounds > 0 && legacyPounds * 0.45359237 <= 500
    ? legacyPounds * 0.45359237 : null;
}

// A forgotten weigh-in is an explicit missing-data state, never a zero and never an estimated
// value. A real weight always wins if an older sync payload happens to contain both states.
function isWeightForgotten(metric: MetricLog) {
  return metric.weightForgotten && weightKgFromMetric(metric) === null;
}

function proteinReferenceFromMetrics(
  planDays: PlanDay[],
  metrics: Record<string, MetricLog>,
  throughIndex: number,
): ProteinReference {
  const entries = planDays
    .slice(0, Math.min(Math.max(throughIndex + 1, 1), planDays.length))
    .map((day) => ({
      date: day.iso,
      weight: weightKgFromMetric(normalizeMetricLogShape(metrics[day.iso])),
    }))
    .filter((entry): entry is { date: string; weight: number } => entry.weight !== null);

  if (!entries.length) {
    return {
      weight: null,
      label: "Waiting for weigh-ins",
      detail: "Log morning weight in Coach Hub and protein will calculate automatically.",
    };
  }

  // "Recent" means calendar days, not the last seven entries over several months.
  const referenceDate = planDays[Math.min(Math.max(throughIndex, 0), planDays.length - 1)].iso;
  const recentEntries = entries.filter((entry) => diffDays(entry.date, referenceDate) < 14).slice(-7);

  if (recentEntries.length >= 3) {
    const average =
      recentEntries.reduce((sum, entry) => sum + entry.weight, 0) / recentEntries.length;
    return {
      weight: average,
      label: "Recent average",
      detail: `${formatLoadValue(average)} kg from your latest ${
        recentEntries.length
      } logged mornings.`,
    };
  }

  const latest = entries.at(-1);
  const isStale = latest ? diffDays(latest.date, referenceDate) >= 14 : false;

  return {
    weight: latest?.weight ?? null,
    label: isStale ? "Older weigh-in" : "Latest weigh-in",
    detail: latest
      ? `${formatLoadValue(latest.weight)} kg from ${formatDate(
          latest.date,
          "short",
        )}. ${isStale ? "Add a current weigh-in to refresh this estimate." : "Add 3+ recent logs to switch to an average."}`
      : "Log morning weight in Coach Hub and protein will calculate automatically.",
  };
}

function personalizedDietTarget(
  type: DietDayType,
  settings: UserSettings,
  proteinReferenceWeightKg: number | null,
) {
  const base = dietTargets[type];
  const adjustment =
    settings.calorieMode === "lower" ? -150 : settings.calorieMode === "higher" ? 150 : 0;
  const calories = defaultDietCalories[type] + adjustment;
  const protein = proteinReferenceWeightKg
    ? `${Math.round(proteinReferenceWeightKg * 1.6)}-${Math.round(
        proteinReferenceWeightKg * 2,
      )} g protein`
    : "1.6-2.0 g/kg protein";
  const modeLabel =
    settings.calorieMode === "lower"
      ? "small deficit nudge"
      : settings.calorieMode === "higher"
        ? "training support nudge"
        : "base target";

  return {
    ...base,
    calories: `~${calories.toLocaleString("en-US")} kcal`,
    protein,
    modeLabel,
  };
}

// Smart portions use trend-level evidence, not one emotional weigh-in. The app waits for completed
// weeks before calling weight loss too fast, on track, stalled, or gaining.
function completedWeightWeeksBefore(
  planDays: PlanDay[],
  metrics: Record<string, MetricLog>,
  throughIndex: number,
) {
  const safeIndex = Math.max(0, Math.min(throughIndex, planDays.length - 1));
  const completedWeekCount = Math.floor(safeIndex / 7);

  return Array.from({ length: completedWeekCount }, (_item, weekIndex) =>
    weightWeekSummary(planDays, metrics, weekIndex),
  );
}

function weightTrendSignalFor(
  planDays: PlanDay[],
  metrics: Record<string, MetricLog>,
  throughIndex: number,
  proteinReference: ProteinReference,
): WeightTrendSignal {
  const usableWeeks = completedWeightWeeksBefore(planDays, metrics, throughIndex);
  const previous = usableWeeks.at(-2);
  const current = usableWeeks.at(-1);

  // Do not bridge empty weeks or act on one weigh-in. Four mornings is an app
  // confidence rule, not a clinical threshold, and missing days are never zeroes.
  if (!previous || !current || previous.average === null || current.average === null ||
      previous.loggedDays < 4 || current.loggedDays < 4) {
    return {
      status: "waiting",
      label: "Trend learning",
      detail:
        "Log at least 4 mornings in each of the last two completed weeks before changing portions. Missing weeks and single readings are not enough evidence.",
      deltaKg: null,
    };
  }

  const deltaKg = current.average - previous.average;
  const absDelta = Math.abs(deltaKg);
  const referenceWeight = proteinReference.weight ?? current.average;
  const fastLossCutoff = Math.max(0.7, Math.min(0.95, referenceWeight * 0.01));
  const missingDays = previous.missingDays + current.missingDays;
  const reliability =
    missingDays > 0
      ? ` ${missingDays} of 14 mornings are missing, so the signal is useful but not perfect.`
      : " All 14 mornings are logged, so the signal is clean.";
  const detail = `Week ${previous.week} averaged ${formatLoadValue(
    previous.average,
  )} kg. Week ${current.week} averaged ${formatLoadValue(current.average)} kg.${reliability}`;

  if (deltaKg <= -fastLossCutoff) {
    return {
      status: "fast-loss",
      label: `${formatLoadValue(absDelta)} kg down fast`,
      detail,
      deltaKg,
    };
  }

  if (deltaKg <= -0.25) {
    return {
      status: "on-track-loss",
      label: `${formatLoadValue(absDelta)} kg down`,
      detail,
      deltaKg,
    };
  }

  if (deltaKg > 0.25) {
    return {
      status: "gaining",
      label: `${formatLoadValue(absDelta)} kg up`,
      detail,
      deltaKg,
    };
  }

  const recentThree = usableWeeks.slice(-3);
  const stalledForTwoComparisons =
    recentThree.length === 3 && recentThree.every((week) => week.average !== null && week.loggedDays >= 4) &&
    recentThree
      .slice(1)
      .every((week, index) => week.average! - recentThree[index].average! > -0.2);

  return {
    status: stalledForTwoComparisons ? "stalled" : "steady",
    label: stalledForTwoComparisons ? "Two-week stall" : "Nearly steady",
    detail,
    deltaKg,
  };
}

// Workout adherence decides whether the app should tighten food or first ask for consistency. If a
// user is missing many sessions, cutting portions harder is less useful than making the routine
// repeatable.
function recentTrainingAdherenceFor(
  planDays: PlanDay[],
  store: TrackerStore,
  throughIndex: number,
  windowDays = 14,
): TrainingAdherenceSignal {
  const safeIndex = Math.max(0, Math.min(throughIndex, planDays.length - 1));
  const recentDays = planDays
    .slice(Math.max(0, safeIndex - windowDays), safeIndex)
    .filter((day) => day.session.type !== "recovery");
  const completed = recentDays.filter((day) => {
    const coachedDay = withTrainingWeek(day, earnedTrainingWeekForDay(planDays, store, day));
    return isPlanDayComplete(coachedDay, normalizeDayLog(store.days[day.iso]));
  }).length;
  const total = recentDays.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    completed,
    total,
    percent,
    enough: total > 0 && percent >= 75,
    label: total > 0 ? `${completed}/${total} training days (${percent}%)` : "No training days yet",
  };
}

function adaptiveDietCoachForDay({
  planDays,
  store,
  planDay,
  proteinReference,
  readinessStatus,
  analysisIndex,
}: {
  planDays: PlanDay[];
  store: TrackerStore;
  planDay: PlanDay;
  proteinReference: ProteinReference;
  readinessStatus: ReadinessStatus;
  analysisIndex: number;
}): AdaptiveDietCoach {
  const trend = weightTrendSignalFor(planDays, store.metrics, analysisIndex, proteinReference);
  const adherence = recentTrainingAdherenceFor(planDays, store, analysisIndex);
  const trainingDay = planDay.session.type !== "recovery";
  const dayType = dietDayTypeForPlanDay(planDay);

  if (trend.status === "waiting" && store.settings.calorieMode !== "higher" &&
      !(trainingDay && readinessStatus !== "green")) {
    return {
      tone: "logging",
      label: "Learning",
      headline: "Use the recipe amounts while the app learns your trend.",
      detail:
        "Make each recipe with the ingredient and plate amounts shown. Protein follows your logged weight, but calorie changes wait for reliable weekly averages so one noisy scale day does not rewrite your meals.",
      trend,
      adherence,
    };
  }

  if (
    trend.status === "fast-loss" ||
    store.settings.calorieMode === "higher" ||
    (trainingDay && readinessStatus !== "green")
  ) {
    return {
      tone: "fuel",
      label: "Fuel",
      headline: "Protect training fuel today.",
      detail:
        "Your workout performance matters for gaining muscle while losing fat. Keep the planned protein and carbs around training, especially if energy or weekly averages suggest you may be under-fueled.",
      trend,
      adherence,
    };
  }

  if (
    store.settings.calorieMode === "lower" ||
    (trend.status === "stalled" && adherence.enough)
  ) {
    return {
      tone: "tighten",
      label: "Tighten",
      headline: "Trim optional calories without cutting protein.",
      detail:
        "Make at most one small adjustment to breakfast today. Keep protein, lunch, pre-workout food, and dinner steady. Review the next completed week before considering another change.",
      trend,
      adherence,
    };
  }

  if ((trend.status === "stalled" || trend.status === "gaining") && !adherence.enough) {
    return {
      tone: "consistency",
      label: "Consistency",
      headline: "Keep portions steady and win the routine first.",
      detail:
        "The weight trend is not clearly moving down yet, but recent training consistency is the first lever. Follow the listed recipe amounts before making food smaller.",
      trend,
      adherence,
    };
  }

  return {
    tone: "hold",
    label: "Hold",
    headline: dayType === "recovery" ? "Keep recovery portions measured." : "Stay with the current plan.",
    detail:
      "Your weekly-average trend does not call for a bigger change today. Keep protein on target, keep portions measured, and let the next completed week confirm the pattern.",
    trend,
    adherence,
  };
}

function estimatedRecipeProteinGrams(recipe: DietRecipe) {
  const proteinValues = recipe.protein
    .match(/\d+/g)
    ?.map(Number)
    .filter((value) => Number.isFinite(value));

  if (!proteinValues?.length) return null;
  return proteinValues.reduce((sum, value) => sum + value, 0) / proteinValues.length;
}

function mealProteinTargetForSlot(slot: DietMealSlot, referenceWeightKg: number) {
  const slotShare: Record<DietMealSlot, number> = {
    breakfast: 0.24,
    lunch: 0.28,
    snack: 0.2,
    dinner: 0.28,
  };

  return Math.round(referenceWeightKg * 1.6 * slotShare[slot]);
}

function dailyProteinRangeForWeight(referenceWeightKg: number) {
  return {
    low: Math.round(referenceWeightKg * 1.6),
    high: Math.round(referenceWeightKg * 2),
  };
}

function recipeText(recipe: DietRecipe) {
  return `${recipe.title} ${recipe.ingredients.join(" ")} ${recipe.plate.join(" ")}`.toLowerCase();
}

function proteinBoostForRecipe(recipe: DietRecipe, slot: DietMealSlot) {
  const text = recipeText(recipe);

  if (text.includes("chicken")) return "Add 25-40 g cooked chicken breast or skinless thigh";
  if (text.includes("beef")) return "Add 25-35 g cooked extra-lean beef";
  if (text.includes("salmon") || text.includes("white fish")) return "Add 25-35 g cooked fish";
  if (text.includes("tuna")) return "Add 25-35 g drained light tuna";
  if (text.includes("greek yogurt") || text.includes("yogurt")) return "Add 50-100 g Greek yogurt or 5-10 g whey";
  if (text.includes("cottage")) return "Add 50-100 g cottage cheese";
  if (text.includes("egg whites") || text.includes("eggs")) return "Add 50-100 g egg whites instead of another whole egg";
  if (text.includes("tofu") || text.includes("edamame")) return "Add 50 g tofu or edamame";
  if (slot === "snack") return "Add 5-10 g whey or 50-100 g Greek yogurt";
  return "Add 25-40 g cooked chicken or 25-35 g extra-lean beef";
}

function carbPortionTweakForRecipe(recipe: DietRecipe) {
  const text = recipeText(recipe);

  if (text.includes("rice")) {
    return {
      keep: "Keep the rice measured instead of eyeballing the bowl",
      add: "Add 40-60 g cooked rice if training energy has been low",
      reduce: "Reduce cooked rice by 35-50 g away from the pre-workout meal",
    };
  }
  if (text.includes("potato")) {
    return {
      keep: "Keep the potato portion measured",
      add: "Add 75-100 g potato if lifting performance has felt flat",
      reduce: "Reduce potato by 75-100 g on recovery or tightening days",
    };
  }
  if (text.includes("pasta")) {
    return {
      keep: "Keep pasta to the listed cooked weight",
      add: "Add 40-50 g cooked pasta after a hard lift if dinner is post-workout",
      reduce: "Reduce cooked pasta by 40-50 g on tightening days",
    };
  }
  if (text.includes("quinoa")) {
    return {
      keep: "Keep quinoa to the listed cooked weight",
      add: "Add 35-50 g cooked quinoa if this meal is supporting training",
      reduce: "Reduce cooked quinoa by 35-50 g away from training",
    };
  }
  if (text.includes("oats") || text.includes("muesli")) {
    return {
      keep: "Keep oats or grains weighed before mixing",
      add: "Add 10-15 g oats if hunger or training energy is low",
      reduce: "Reduce oats or grains by 10-15 g if this is not near training",
    };
  }
  if (text.includes("bread") || text.includes("wrap")) {
    return {
      keep: "Keep the planned bread or wrap serving",
      add: "Add 1 extra slice of toast only when you truly need more pre-workout fuel",
      reduce: "Use one fewer half-slice or a smaller wrap away from training",
    };
  }
  if (text.includes("banana") || text.includes("fruit") || text.includes("apple") || text.includes("orange")) {
    return {
      keep: "Keep the planned fruit serving",
      add: "Add one fruit serving if lunch was light before training",
      reduce: "Do not cut fruit first; trim optional fats before removing fruit",
    };
  }

  return {
    keep: "Use the listed carb portion",
    add: "Add one measured fruit or starch serving only if training feels under-fueled",
    reduce: "Trim optional calories first before cutting the main meal",
  };
}

function optionalCalorieTweakForRecipe(recipe: DietRecipe) {
  const text = recipeText(recipe);

  if (text.includes("olive oil") || text.includes(" oil")) return "Use spray or 0-5 g oil";
  if (text.includes("avocado")) return "Use 0-20 g avocado when tightening";
  if (text.includes("nuts")) return "Skip optional nuts when tightening";
  if (text.includes("jam")) return "Skip optional jam unless this is your protected pre-workout snack";
  if (text.includes("feta")) return "Skip optional feta or keep it to a measured 15 g";
  if (text.includes("hummus")) return "Use 30 g hummus instead of 60 g when tightening";
  if (text.includes("marinara") || text.includes("salsa") || text.includes("sauce")) {
    return "Use measured low-sugar sauce and do not add extra oil";
  }
  return "Do not add unlisted oils, sauces, nuts, or extra toppings";
}

function isProtectedPreWorkoutSnack(planDay: PlanDay, slot: DietMealSlot, recipe: DietRecipe) {
  return (
    slot === "snack" &&
    planDay.session.type !== "recovery"
  );
}

function smartPortionAdviceForMeal(
  planDay: PlanDay,
  slot: DietMealSlot,
  recipe: DietRecipe,
  coach: AdaptiveDietCoach,
  proteinReference: ProteinReference,
): SmartPortionAdvice {
  const protectedSnack = isProtectedPreWorkoutSnack(planDay, slot, recipe);
  const proteinEstimate = estimatedRecipeProteinGrams(recipe);
  const carbTweak = carbPortionTweakForRecipe(recipe);
  const optionalTweak = optionalCalorieTweakForRecipe(recipe);
  // One daily adjustment, not a separate cut at every meal. Lunch and dinner
  // surround the user's after-work training and remain protected.
  const adjustThisMeal = slot === "breakfast";
  const mealTone = coach.tone === "tighten" && !adjustThisMeal ? "hold" : coach.tone;
  const items: string[] = [];

  if (proteinReference.weight) {
    const dailyRange = dailyProteinRangeForWeight(proteinReference.weight);
    const mealTarget = mealProteinTargetForSlot(slot, proteinReference.weight);
    const estimatedText = proteinEstimate ? `about ${Math.round(proteinEstimate)} g` : "the listed";

    if (proteinEstimate !== null && proteinEstimate + 3 < mealTarget) {
      items.push(
        `Protein: ${proteinBoostForRecipe(
          recipe,
          slot,
        )} if needed toward ~${mealTarget} g. This is a small option, not a guarantee of meeting your ${dailyRange.low}-${dailyRange.high} g daily target; check the food label.`,
      );
    } else {
      items.push(
        `Protein: use the listed portion. It gives ${estimatedText} protein, which fits your ${dailyRange.low}-${dailyRange.high} g daily target from your ${proteinReference.label.toLowerCase()}.`,
      );
    }
  } else {
    items.push(
      "Protein: use the listed portion today. After a few Coach Hub weigh-ins, this line becomes a body-weight-based target.",
    );
  }

  if (protectedSnack) {
    items.push(
      "Carbs: Protect this pre-workout snack 60-120 minutes before lifting. Do not cut the banana, toast, oats, or other planned training carb first.",
    );
  } else if (coach.tone === "fuel" && adjustThisMeal) {
    items.push(`Carbs: ${carbTweak.add}.`);
  } else if (coach.tone === "tighten" && adjustThisMeal) {
    items.push(`Carbs: ${carbTweak.reduce}.`);
  } else if (dietDayTypeForPlanDay(planDay) === "recovery") {
    items.push(`Carbs: ${carbTweak.keep}; recovery days do not need extra starch.`);
  } else {
    items.push(`Carbs: ${carbTweak.keep}.`);
  }

  if (coach.tone === "tighten" && adjustThisMeal) {
    items.push(`Alternative: ${optionalTweak}. Choose this OR the carb change above, not both.`);
  } else if (coach.tone === "fuel") {
    items.push("Optional calories: keep fats and sauces measured, but do not remove planned training carbs today.");
  } else {
    items.push("Use the listed portions; optional ingredients remain your choice.");
  }

  if (coach.tone === "consistency") {
    items.push("Coach rule: finish the planned meal and workouts consistently before making the plate smaller.");
  }

  const title =
    mealTone === "fuel"
      ? "Keep the full recipe"
      : mealTone === "tighten"
        ? "Make one small change"
        : coach.tone === "consistency"
          ? "Use the recipe amounts"
          : coach.tone === "logging"
            ? "Use the recipe amounts"
            : "Keep the recipe amounts";

  const status =
    mealTone === "tighten"
      ? "One change today"
      : mealTone === "fuel"
        ? "Training fuel"
        : coach.tone === "tighten"
          ? "No change to this meal"
          : "No change today";

  const detail =
    mealTone === "tighten"
      ? "Make only one of the suggested adjustments below. Keep the recipe's protein amount unchanged."
      : protectedSnack
        ? "Use the ingredient and plate amounts shown in the recipe. This pre-workout snack stays intact because you usually train after work."
        : mealTone === "fuel"
          ? "Use the listed recipe amounts and follow the fuel note below; today is not a day to reduce the planned training food."
          : coach.tone === "consistency"
            ? "Use the ingredient and plate amounts shown in the recipe. The app is keeping food steady while workout consistency improves."
            : coach.tone === "logging"
              ? "Use the ingredient and plate amounts shown in the recipe. The app needs more weekly weight data before recommending a change."
              : coach.tone === "tighten"
                ? "Use this recipe exactly as listed. Today's single portion adjustment is assigned to breakfast, not this meal."
                : "No portion change is recommended for this meal today. Use the ingredient and plate amounts shown in the recipe.";

  return {
    tone: mealTone,
    title,
    status,
    detail,
    items,
  };
}

// The to-buy list normalizes detailed recipe lines into useful grocery names. For example, several
// fruit portions become one "plan fruit" item instead of a noisy repeated list.
function shoppingIngredientFor(ingredient: string): { name: string; category: ShoppingCategory } {
  const lower = ingredient.toLowerCase();

  if (lower.includes("yogurt")) return { name: "Plain Greek yogurt", category: "Protein & dairy" };
  if (lower.includes("cottage")) return { name: "Cottage cheese", category: "Protein & dairy" };
  if (lower.includes("whey")) return { name: "Whey protein", category: "Protein & dairy" };
  if (lower.includes("egg whites")) return { name: "Liquid egg whites", category: "Protein & dairy" };
  if (lower.includes("eggs") || lower.includes("2 eggs")) return { name: "Eggs", category: "Protein & dairy" };
  if (lower.includes("chicken")) return { name: "Chicken breast or skinless chicken thighs", category: "Protein & dairy" };
  if (lower.includes("turkey")) return { name: "Extra-lean turkey", category: "Protein & dairy" };
  if (lower.includes("salmon")) return { name: "Salmon", category: "Protein & dairy" };
  if (lower.includes("white fish")) return { name: "White fish", category: "Protein & dairy" };
  if (lower.includes("tuna")) return { name: "Canned light tuna", category: "Protein & dairy" };
  if (lower.includes("tofu")) return { name: "Firm tofu", category: "Protein & dairy" };
  if (lower.includes("edamame")) return { name: "Shelled edamame", category: "Protein & dairy" };
  if (lower.includes("beef")) return { name: "Extra-lean beef", category: "Protein & dairy" };
  if (lower.includes("feta")) return { name: "Feta", category: "Protein & dairy" };
  if (lower.includes("milk")) return { name: "Milk", category: "Protein & dairy" };

  if (
    lower.includes("berries") ||
    lower.includes("banana") ||
    lower.includes("apple") ||
    lower.includes("orange") ||
    lower.includes("kiwi") ||
    lower.includes("pear") ||
    lower.includes("melon") ||
    lower.includes("citrus")
  ) {
    return { name: "Plan fruit: berries, bananas, apples, oranges, kiwi, pears, melon", category: "Produce" };
  }
  if (
    lower.includes("vegetables") ||
    lower.includes("peppers") ||
    lower.includes("spinach") ||
    lower.includes("tomatoes") ||
    lower.includes("mushrooms") ||
    lower.includes("zucchini") ||
    lower.includes("salad") ||
    lower.includes("cucumber") ||
    lower.includes("peas") ||
    lower.includes("carrots")
  ) {
    return { name: "Mixed vegetables and salad vegetables", category: "Produce" };
  }
  if (lower.includes("avocado")) return { name: "Avocado", category: "Produce" };

  if (lower.includes("oats")) return { name: "Oats", category: "Carbs" };
  if (lower.includes("muesli")) return { name: "Unsweetened muesli", category: "Carbs" };
  if (lower.includes("rice cakes")) return { name: "Rice cakes", category: "Carbs" };
  if (lower.includes("rice")) return { name: "Rice or brown rice", category: "Carbs" };
  if (lower.includes("quinoa")) return { name: "Quinoa", category: "Carbs" };
  if (lower.includes("pasta")) return { name: "Whole-grain pasta", category: "Carbs" };
  if (lower.includes("wrap")) return { name: "Whole-wheat wraps", category: "Carbs" };
  if (lower.includes("bread")) return { name: "Whole-grain bread", category: "Carbs" };
  if (lower.includes("potato")) return { name: "Potatoes and sweet potatoes", category: "Carbs" };
  if (lower.includes("crackers")) return { name: "Whole-grain crackers", category: "Carbs" };
  if (lower.includes("lentils")) return { name: "Lentils", category: "Carbs" };
  if (lower.includes("beans") || lower.includes("chickpeas")) return { name: "Beans and chickpeas", category: "Carbs" };

  if (lower.includes("chia")) return { name: "Chia seeds", category: "Pantry" };
  if (lower.includes("olive oil") || lower.includes("oil")) return { name: "Olive oil or spray oil", category: "Pantry" };
  if (lower.includes("salsa")) return { name: "Salsa", category: "Pantry" };
  if (lower.includes("jam")) return { name: "Jam", category: "Pantry" };
  if (lower.includes("cinnamon")) return { name: "Cinnamon", category: "Pantry" };
  if (lower.includes("mustard")) return { name: "Mustard", category: "Pantry" };
  if (lower.includes("hummus")) return { name: "Hummus", category: "Pantry" };
  if (lower.includes("marinara")) return { name: "Marinara", category: "Pantry" };
  if (lower.includes("curry")) return { name: "Light curry sauce", category: "Pantry" };
  if (lower.includes("nuts")) return { name: "Nuts", category: "Pantry" };
  if (lower.includes("sauce")) return { name: "Light sauces", category: "Pantry" };

  return { name: ingredient.replace(/^\d+(?:-\d+)?\s*(?:g|mL)?\s*/i, ""), category: "Pantry" };
}

// Shopping groups are generated from the active recipes for the selected week, including swaps.
// That way the list matches what the user actually plans to eat.
function shoppingItemsForRecipes(recipes: DietRecipe[]) {
  const itemMap = new Map<string, ShoppingItem>();

  recipes.forEach((recipe) => {
    recipe.ingredients.forEach((ingredient) => {
      const item = shoppingIngredientFor(ingredient);
      const key = `${item.category}:${item.name}`;
      const existing = itemMap.get(key) ?? {
        name: item.name,
        category: item.category,
        portions: [],
        recipeNames: [],
      };

      if (!existing.portions.includes(ingredient)) existing.portions.push(ingredient);
      if (!existing.recipeNames.includes(recipe.shortTitle)) existing.recipeNames.push(recipe.shortTitle);
      itemMap.set(key, existing);
    });
  });

  return shoppingCategories
    .map((category) => ({
      category,
      items: [...itemMap.values()]
        .filter((item) => item.category === category)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((group) => group.items.length > 0);
}

// Weekly averages use only logged mornings and report missing days. That is more honest than
// filling blanks with guesses and helps the user understand how reliable each comparison is.
function weightWeekSummary(planDays: PlanDay[], metrics: Record<string, MetricLog>, weekIndex: number): WeightWeekSummary {
  const days = planDays.slice(weekIndex * 7, weekIndex * 7 + 7);
  const dayMetrics = days.map((day) => normalizeMetricLogShape(metrics[day.iso]));
  const loggedWeights = dayMetrics
    .map(weightKgFromMetric)
    .filter((weight): weight is number => weight !== null);
  const forgottenDays = dayMetrics.filter(isWeightForgotten).length;
  const average =
    loggedWeights.length > 0
      ? loggedWeights.reduce((sum, weight) => sum + weight, 0) / loggedWeights.length
      : null;

  return {
    week: weekIndex + 1,
    startIso: days[0]?.iso ?? planDays[0]?.iso ?? isoFromDate(new Date()),
    endIso: days[days.length - 1]?.iso ?? planDays[0]?.iso ?? isoFromDate(new Date()),
    loggedDays: loggedWeights.length,
    forgottenDays,
    openDays: Math.max(0, days.length - loggedWeights.length - forgottenDays),
    missingDays: Math.max(0, days.length - loggedWeights.length),
    average,
  };
}

function weightCoverageLabel(summary: WeightWeekSummary) {
  const parts = [`${summary.loggedDays}/7 logged`];
  if (summary.forgottenDays > 0) parts.push(`${summary.forgottenDays} forgotten`);
  if (summary.openDays > 0) parts.push(`${summary.openDays} open`);
  return parts.join(" · ");
}

// The coach insight waits for two completed weeks because one or two scale readings can be noisy
// from water, salt, soreness, or late meals.
function weightComparisonInsight(previous: WeightWeekSummary | null, current: WeightWeekSummary | null) {
  if (!previous || !current) {
    return {
      tone: "locked",
      headline: "Weekly comparison unlocks after Week 2 is finished.",
      detail: "Keep logging morning weight in Coach Hub. The app will compare the first two full weeks once both weeks have passed.",
    };
  }

  if (previous.average === null || current.average === null || previous.loggedDays < 4 || current.loggedDays < 4) {
    return {
      tone: "waiting",
      headline: "Log at least 4 mornings in each week for a useful comparison.",
      detail: `Week ${previous.week}: ${previous.loggedDays}/7 logged. Week ${current.week}: ${current.loggedDays}/7 logged.`,
    };
  }

  const delta = current.average - previous.average;
  const absoluteDelta = Math.abs(delta);
  const direction = delta < 0 ? "down" : delta > 0 ? "up" : "unchanged";
  const missingTotal = previous.missingDays + current.missingDays;
  const forgottenTotal = previous.forgottenDays + current.forgottenDays;
  const reliability =
    missingTotal > 0
      ? ` Missing ${missingTotal} of 14 mornings${forgottenTotal ? ` (${forgottenTotal} marked forgotten)` : ""}, so the average uses logged days only.`
      : " All 14 mornings are logged, so this is a clean comparison.";
  const headline =
    absoluteDelta < 0.2
      ? "Average weight is basically steady."
      : `Average weight is ${direction} ${formatLoadValue(absoluteDelta)} kg.`;

  return {
    tone: delta < -0.2 ? "down" : delta > 0.2 ? "up" : "steady",
    headline,
    detail: `Week ${previous.week} averaged ${formatLoadValue(previous.average)} kg. Week ${current.week} averaged ${formatLoadValue(current.average)} kg.${reliability}`,
  };
}

// SVG charts need normalized x/y coordinates. This model converts kg entries into a viewBox path
// while adding padding so the highest and lowest dots do not sit on the chart edge.
function weightChartModel(entries: WeightEntry[]) {
  if (entries.length === 0) return null;

  const weights = entries.map((entry) => entry.weight);
  const rawMin = Math.min(...weights);
  const rawMax = Math.max(...weights);
  const spread = Math.max(0.6, rawMax - rawMin);
  const min = rawMin - spread * 0.12;
  const max = rawMax + spread * 0.12;
  const range = Math.max(0.6, max - min);
  const elapsedDays = diffDays(entries[0].date, entries[entries.length - 1].date);
  const points = entries.map((entry) => {
    const x = elapsedDays === 0 ? 50 : (diffDays(entries[0].date, entry.date) / elapsedDays) * 100;
    const y = 64 - ((entry.weight - min) / range) * 52;

    return {
      ...entry,
      x,
      y,
    };
  });
  const first = entries[0];
  const last = entries[entries.length - 1];
  const delta = last.weight - first.weight;

  return {
    delta,
    highest: rawMax,
    lowest: rawMin,
    points,
    path: points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" "),
    windowLabel: `${formatDate(first.date, "short")} - ${formatDate(last.date, "short")}`,
  };
}

// This copy turns raw weight data into a calmer coaching message. It pushes the user toward weekly
// averages and consistency instead of reacting emotionally to one high or low morning.
function weightMomentumCoach(
  entries: WeightEntry[],
  previous: WeightWeekSummary | null,
  current: WeightWeekSummary | null,
) {
  if (entries.length === 0) {
    return {
      headline: "Start with the first dot.",
      detail: "Log morning weight today. The trend chart becomes useful after several logged mornings, and the weekly comparison unlocks after two finished weeks.",
    };
  }

  if (entries.length < 4) {
    return {
      headline: "Good start. Build the signal.",
      detail: `You have ${entries.length} weigh-in${entries.length === 1 ? "" : "s"}. Aim for 4-7 morning logs per week so one random high or low day does not mess with your confidence.`,
    };
  }

  if (previous && current && previous.average !== null && current.average !== null &&
      previous.loggedDays >= 4 && current.loggedDays >= 4) {
    const delta = current.average - previous.average;
    const absDelta = Math.abs(delta);

    if (absDelta < 0.2) {
      return {
        headline: "Stable trend. Keep collecting data.",
        detail: "Your weekly average is nearly unchanged. That can be normal with new training, soreness, salt, or late meals. Follow the plan and judge the next full week.",
      };
    }

    if (delta < 0) {
      return {
        headline: "Your weight trend is moving down.",
        detail: `The latest completed weekly average is down ${formatLoadValue(absDelta)} kg. Keep meals measured, keep lifting, and avoid cutting food harder while performance feels good.`,
      };
    }

    return {
      headline: "Average is up. Check the context.",
      detail: `The latest completed weekly average is up ${formatLoadValue(absDelta)} kg. Review missed meals, weekend portions, sodium, sleep, and whether workouts caused soreness before changing the plan.`,
    };
  }

  const first = entries[0];
  const last = entries[entries.length - 1];
  const delta = last.weight - first.weight;
  const movementText =
    delta === 0
      ? "with no net change"
      : `${formatLoadValue(Math.abs(delta))} kg ${delta < 0 ? "down" : "up"}`;

  return {
    headline: "Trend is forming.",
    detail: `From ${formatDate(first.date, "short")} to ${formatDate(last.date, "short")}, scale weight moved ${movementText}. Keep focusing on weekly averages, not one-day noise.`,
  };
}

// Target and rest helpers are read by every workout view. Centralizing them means Today, Gym Mode,
// detail sheets, and the library always agree about what the user should do.
function targetForExercise(planDay: PlanDay, exercise: Exercise) {
  if (isRampWarmup(exercise) && !tracksWeight(exercise)) return exercise.logType === "seconds" ? "5-10 sec shallow, easy rehearsal" : "2-3 easy, small-range reps";
  const connected = planDay.session.connected;
  if (connected) return connected.targets[exercise.id] ?? exercise.reps;
  const week = coachingWeek(planDay);
  if (isRampWarmup(exercise)) return rampWarmupTarget(planDay, exercise);
  if (exercise.family === "warmup") return warmupTarget(planDay, exercise);
  if (exercise.family === "cardio") return cardioTarget(planDay, exercise);
  if (exercise.id === "dead-bug") {
    return `${week <= 4 ? "8 each side" : week <= 8 ? "8-10 each side" : "10-12 each side"} · ${rirTargetForWeek(week)}`;
  }
  if (planDay.session.title === "Strength C" && exercise.id === "leg-press") {
    return `${rangedTarget("10-15", week)} · ${rirTargetForWeek(week)}`;
  }
  return `${rangedTarget(exercise.reps, week)} · ${rirTargetForWeek(week)}`;
}

function progressionForExercise(planDay: PlanDay, exercise: Exercise) {
  if (planDay.session.code === "ROOM") return exercise.progression;
  const week = coachingWeek(planDay);
  if (planDay.session.connected?.strengthStage) {
    if (exercise.id === "glute-bridge") return "Build to 15 controlled reps, then pause a little longer at the top. Keep this one bodyweight only.";
    if (exercise.family === "warmup" || isRampWarmup(exercise) || !tracksWeight(exercise)) return exercise.progression;
    return `Aim for ${targetForExercise(planDay, exercise)}. Keep the same setup. Reach the top on every set twice with good form and about two reps left, then check the next weight suggestion.`;
  }
  if (exercise.family === "warmup") return warmupProgressionForExercise(planDay, exercise);
  if (exercise.family === "core") {
    return `${exercise.progression} Core training builds the abdominal muscles; nutrition and overall fat loss determine how visible they become. This app does not claim spot reduction.`;
  }
  if (isConsolidationWeek(week)) {
    return "Consolidation week: repeat or slightly reduce load, stop well before form breaks, and keep the next block fresh.";
  }
  if (week >= 5) {
    return `${exercise.progression} Use the double-progression rule: confirm all planned sets at the top of the rep range with reserve in two comparable sessions. Follow the Smart Load recommendation before increasing; elapsed weeks alone are not a trigger.`;
  }
  return `${exercise.progression} Month 1 is about learning the movement while keeping ${rirTargetForWeek(week)}.`;
}

// Only true strength/ramp rows ask for pounds. Warm-ups, cardio, and bodyweight moves become clean
// done buttons so the UI does not show unusable input placeholders.
function tracksWeight(exercise: Exercise) {
  return exercise.logType === undefined || exercise.logType === "weight";
}

function tracksPerformance(exercise: Exercise) {
  return tracksWeight(exercise) || exercise.logType === "reps" || exercise.logType === "seconds" ||
    (exercise.logType === "done" && ["legs", "push", "core", "hinge"].includes(exercise.family));
}

function performanceUnit(exercise: Exercise) {
  return exercise.logType === "seconds" || (!tracksWeight(exercise) && /sec/i.test(exercise.reps)) ? "hold seconds" : "reps";
}

// Swaps are resolved at render time. The original exercise stays in the schedule, while the saved
// log says which replacement should currently be shown.
function activeExerciseFor(originalExercise: Exercise, log: DayLog) {
  // Bodyweight preparation is its own short, easy movement, not an equipment
  // setup for the working lift. Keep it independent: changing the quad swap
  // must not silently change its technique, video, or seconds/reps field.
  // Keep a ramp slot's stable ID, but teach the movement actually selected for
  // its corresponding main lift. A row swap must not keep teaching dumbbell setup.
  if (isRampWarmup(originalExercise) && !bodyweightQuadPrepIds.includes(originalExercise.id)) {
    const homeRamp = { "warmup-ramp-home-wall-sit": "wall-sit", "warmup-ramp-home-reverse-nordic": "reverse-nordic", "warmup-ramp-home-cable-extension": "mi6-leg-extension", "warmup-ramp-home-leg-extension": "seated-leg-extension", "warmup-ramp-home-machine-press": "machine-chest-press" };
    const mainId = homeRamp[originalExercise.id as keyof typeof homeRamp] ?? originalExercise.id.replace("warmup-ramp-", "");
    const main = exerciseMap[mainId];
    const swapId = log.swaps?.[mainId];
    const swap = swapId && main?.swapIds?.includes(swapId) ? exerciseMap[swapId] : null;
    if (swap) return {
      ...originalExercise,
      name: `Warm-Up: ${swap.name}`,
      shortName: `${swap.shortName} ramp`,
      equipment: swap.equipment,
      trainingLocation: swap.trainingLocation,
      locationNote: swap.locationNote,
      loadNote: swap.loadNote,
      logType: swap.logType,
      loadLabel: swap.loadLabel,
      youtubeId: swap.youtubeId,
      motionDemo: swap.motionDemo,
      cues: ["Use clearly lighter resistance than your working sets. Rehearse today's selected swap without fatigue; bodyweight swaps use an easier version.", ...swap.cues],
      avoid: swap.avoid,
      resources: swap.resources,
    };
  }
  const selectedSwapId = log.swaps?.[originalExercise.id];
  if (!selectedSwapId || !originalExercise.swapIds?.includes(selectedSwapId)) return originalExercise;
  const replacement = exerciseMap[selectedSwapId] ?? originalExercise;
  return log.sessionSnapshot?.code === "ROOM" ? roomExercise(replacement) : replacement;
}

function swapOptionsFor(exercise: Exercise) {
  return (exercise.swapIds ?? []).filter(id => id !== "mi6-seated-row").flatMap((id) => (exerciseMap[id] ? [exerciseMap[id]] : []));
}

function isSwappedExercise(originalExercise: Exercise, log: DayLog) {
  return activeExerciseFor(originalExercise, log).id !== originalExercise.id;
}

// Load parsing accepts simple entries like "45", "45 lb", or "45.5". This keeps logging relaxed
// while still letting the app calculate best loads and kg trends.
function parseLoadValue(value: string) {
  const match = value.replace(",", ".").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function formatLoadValue(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}

function formatLoggedWeightText(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /[a-z]/i.test(trimmed) ? trimmed : `${trimmed} lb`;
}

// Progress stats estimate cardio minutes from completed sessions. The values match the phase-scaled
// targets rather than simply trusting the static session labels.
function estimatedCardioMinutes(planDay: PlanDay) {
  return scheduledExercisesForDay(planDay).reduce((sum, exercise) => {
    const range = cardioMinutesRange(planDay, exercise);
    return range ? sum + Math.round((range[0] + range[1]) / 2) : sum;
  }, 0);
}

// Runtime guards are needed because localStorage and Supabase return unknown JSON. TypeScript can
// verify our code, but it cannot guarantee that saved browser data still has the expected shape.
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function nowIso() {
  return new Date().toISOString();
}

function formatClock(iso?: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// normalizeStore is the main compatibility layer. It lets the app open older saves gracefully after
// new features are added, which matters for a PWA that users may keep installed for months.
function normalizeStore(value: unknown): TrackerStore | null {
  if (!isRecord(value)) return null;
  const days = isRecord(value.days)
    ? Object.entries(value.days).reduce<Record<string, DayLog>>((merged, [date, log]) => {
        merged[date] = normalizeDayLog(log as DayLog | undefined);
        return merged;
      }, {})
    : {};
  const dietDays = isRecord(value.dietDays)
    ? Object.entries(value.dietDays).reduce<Record<string, DietDayLog>>((merged, [date, log]) => {
        merged[date] = normalizeDietDayLog(log as DietDayLog | undefined);
        return merged;
      }, {})
    : {};
  const metrics = isRecord(value.metrics)
    ? Object.entries(value.metrics).reduce<Record<string, MetricLog>>((merged, [date, metric]) => {
        merged[date] = normalizeMetricLogShape(metric as MetricLog | undefined);
        return merged;
      }, {})
    : {};

  return {
    program: normalizeProgram(value.program, LEGACY_START_DATE),
    days,
    dietDays,
    metrics,
    settings: normalizeSettings(value.settings),
    // Old calendars stay historical. The first batch begins on the day the
    // updated app is opened, without resetting any workout or diet record.
    mealPrep: normalizeMealPrep(value.mealPrep, isoFromDate(new Date())),
    nutrition: normalizeNutrition(value.nutrition),
    coaching: normalizeCoaching(value.coaching),
  };
}

// Local save is the first persistence layer. The app remains useful offline and then syncs when a
// Supabase session is available.
function loadStore(): TrackerStore {
  if (typeof window === "undefined") return emptyStore();
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return emptyStore();
    return normalizeStore(JSON.parse(saved)) ?? emptyStore();
  } catch {
    return emptyStore();
  }
}

// Metadata is separated from the actual workout/diet data so sync timestamps can change without
// touching the user's visible progress.
function loadStoreMeta(): StoreMeta {
  if (typeof window === "undefined") return {};
  try {
    const saved = window.localStorage.getItem(STORAGE_META_KEY);
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    return isRecord(parsed) ? (parsed as StoreMeta) : {};
  } catch {
    return {};
  }
}

function saveStoreMeta(meta: StoreMeta) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_META_KEY, JSON.stringify(meta));
  } catch {
    // The local save effect reports storage failures without crashing the tracker.
  }
}

function readStoredProgress(key: string) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? normalizeStore(JSON.parse(value)) : null;
  } catch {
    return null;
  }
}

function accountProgressKey(userId: string) { return `${STORAGE_KEY}:account:${userId}`; }
function syncBaseKey(userId: string) { return `${STORAGE_KEY}:baseline:${userId}`; }

function hasStoreData(store: TrackerStore) {
  return (
    store.program.resetAt !== null || store.coaching.homeFrom !== null ||
    Object.keys(store.days).length > 0 ||
    Object.keys(store.dietDays).length > 0 ||
    Object.keys(store.metrics).length > 0 ||
    store.settings.calorieMode !== "calculated" ||
    Object.keys(store.nutrition.profiles).length > 0 ||
    Object.keys(store.mealPrep.blocks).length > 0 ||
    Object.keys(store.mealPrep.checked).length > 0 ||
    Object.keys(store.mealPrep.schedules).length > 1
  );
}

// Merge helpers prefer user-visible progress over blank or older data. This is intentionally
// conservative: a checked box or typed note should survive signing in on another device.
function mergeChecks(
  cloudChecks: Record<string, boolean> = {},
  localChecks: Record<string, boolean> = {},
) {
  const ids = new Set([...Object.keys(cloudChecks), ...Object.keys(localChecks)]);
  return [...ids].reduce<Record<string, boolean>>((merged, id) => {
    merged[id] = Boolean(localChecks[id] ?? cloudChecks[id]);
    return merged;
  }, {});
}

function mergeSwaps(
  cloudSwaps: Record<string, string> = {},
  localSwaps: Record<string, string> = {},
) {
  return {
    ...cloudSwaps,
    ...localSwaps,
  };
}

function mergeSkips(
  cloudSkips: Record<string, SkipReason> = {},
  localSkips: Record<string, SkipReason> = {},
) {
  return {
    ...cloudSkips,
    ...localSkips,
  };
}

function preferFilled(localValue = "", cloudValue = "") {
  return localValue.trim() ? localValue : cloudValue;
}

// Set rows merge by index because each row represents "set 1", "set 2", and so on. We preserve
// typed weights and checked states independently.
function mergeSetRows(cloudRows: SetLog[] = [], localRows: SetLog[] = []) {
  const rowCount = Math.max(cloudRows.length, localRows.length);
  return Array.from({ length: rowCount }, (_, index) => {
    const cloudRow = normalizeSetLogShape(cloudRows[index]);
    const localRow = normalizeSetLogShape(localRows[index]);
    return {
      weight: preferFilled(localRow.weight, cloudRow.weight),
      reps: preferFilled(localRow.reps, cloudRow.reps),
      effort: localRow.effort ?? cloudRow.effort,
      done: localRow.done || cloudRow.done,
    };
  });
}

function mergeDayLog(cloudLog: DayLog | undefined, localLog: DayLog | undefined) {
  if (!cloudLog) return normalizeDayLog(localLog);
  if (!localLog) return normalizeDayLog(cloudLog);

  const normalizedCloudLog = normalizeDayLog(cloudLog);
  const normalizedLocalLog = normalizeDayLog(localLog);

  const cloudExercises = normalizedCloudLog.exercises;
  const localExercises = normalizedLocalLog.exercises;
  const exerciseIds = new Set([
    ...Object.keys(cloudExercises),
    ...Object.keys(localExercises),
  ]);

  const completed = normalizedLocalLog.completed || normalizedCloudLog.completed;
  return {
    completed,
    daySkipReason: completed
      ? undefined
      : normalizedLocalLog.daySkipReason ?? normalizedCloudLog.daySkipReason,
    warmup: mergeChecks(normalizedCloudLog.warmup, normalizedLocalLog.warmup),
    tasks: mergeChecks(normalizedCloudLog.tasks, normalizedLocalLog.tasks),
    swaps: mergeSwaps(normalizedCloudLog.swaps, normalizedLocalLog.swaps),
    skips: completed ? {} : mergeSkips(normalizedCloudLog.skips, normalizedLocalLog.skips),
    readiness: {
      ...normalizedCloudLog.readiness,
      ...normalizedLocalLog.readiness,
    },
    monthlyRecovery: normalizedLocalLog.monthlyRecovery ?? normalizedCloudLog.monthlyRecovery,
    trainingWeek: normalizedLocalLog.trainingWeek ?? normalizedCloudLog.trainingWeek,
    exercises: [...exerciseIds].reduce<Record<string, SetLog[]>>((merged, id) => {
      merged[id] = mergeSetRows(cloudExercises[id], localExercises[id]);
      return merged;
    }, {}),
    notes: preferFilled(normalizedLocalLog.notes, normalizedCloudLog.notes),
  };
}

function mergeDietDayLog(cloudLog: DietDayLog | undefined, localLog: DietDayLog | undefined) {
  if (!cloudLog) return normalizeDietDayLog(localLog);
  if (!localLog) return normalizeDietDayLog(cloudLog);

  const normalizedCloudLog = normalizeDietDayLog(cloudLog);
  const normalizedLocalLog = normalizeDietDayLog(localLog);

  return withAutomaticDietCompletion({
    completed: normalizedLocalLog.completed || normalizedCloudLog.completed,
    meals: dietMealSlots.reduce<Record<DietMealSlot, boolean>>((merged, slot) => {
      merged[slot.id] = normalizedLocalLog.meals[slot.id] || normalizedCloudLog.meals[slot.id];
      return merged;
    }, createEmptyDietDay().meals),
    swaps: {
      ...normalizedCloudLog.swaps,
      ...normalizedLocalLog.swaps,
    },
    notes: preferFilled(normalizedLocalLog.notes, normalizedCloudLog.notes),
    recipes: { ...normalizedCloudLog.recipes, ...normalizedLocalLog.recipes },
    portions: { ...normalizedCloudLog.portions, ...normalizedLocalLog.portions },
  });
}

function mergeMetricLog(metric: MetricLog | undefined, localMetric: MetricLog | undefined) {
  const normalizedCloudMetric = normalizeMetricLogShape(metric);
  const normalizedLocalMetric = normalizeMetricLogShape(localMetric);

  if (!metric) return normalizedLocalMetric;
  if (!localMetric) return normalizedCloudMetric;

  const mergedMetric = {
    weight: preferFilled(normalizedLocalMetric.weight, normalizedCloudMetric.weight),
    weightKg: preferFilled(normalizedLocalMetric.weightKg, normalizedCloudMetric.weightKg),
    weightForgotten: normalizedLocalMetric.weightForgotten || normalizedCloudMetric.weightForgotten,
    photoReminderDone:
      normalizedLocalMetric.photoReminderDone || normalizedCloudMetric.photoReminderDone,
    note: preferFilled(normalizedLocalMetric.note, normalizedCloudMetric.note),
  };
  return {
    ...mergedMetric,
    weightForgotten: weightKgFromMetric(mergedMetric) === null && mergedMetric.weightForgotten,
  };
}

// Store merging happens once when an account loads. After that, normal autosave writes the unified
// result back to Supabase.
function mergeStores(localStore: TrackerStore, cloudStore: TrackerStore) {
  const resetWinner = resolveResetConflict(undefined, localStore, cloudStore);
  if (resetWinner) return resetWinner;
  const dayIds = new Set([...Object.keys(cloudStore.days), ...Object.keys(localStore.days)]);
  const dietDayIds = new Set([
    ...Object.keys(cloudStore.dietDays),
    ...Object.keys(localStore.dietDays),
  ]);
  const metricIds = new Set([
    ...Object.keys(cloudStore.metrics),
    ...Object.keys(localStore.metrics),
  ]);

  return {
    program: hasStoreData(cloudStore) ? cloudStore.program : localStore.program,
    days: [...dayIds].reduce<Record<string, DayLog>>((merged, id) => {
      merged[id] = mergeDayLog(cloudStore.days[id], localStore.days[id]);
      return merged;
    }, {}),
    dietDays: [...dietDayIds].reduce<Record<string, DietDayLog>>((merged, id) => {
      merged[id] = mergeDietDayLog(cloudStore.dietDays[id], localStore.dietDays[id]);
      return merged;
    }, {}),
    metrics: [...metricIds].reduce<Record<string, MetricLog>>((merged, id) => {
      merged[id] = mergeMetricLog(cloudStore.metrics[id], localStore.metrics[id]);
      return merged;
    }, {}),
    settings: {
      ...cloudStore.settings,
      ...localStore.settings,
    },
    mealPrep: hasStoreData(cloudStore)
      ? mergeProgressChanges(createMealPrep(cloudStore.mealPrep.startedOn), localStore.mealPrep, cloudStore.mealPrep)
      : localStore.mealPrep,
    nutrition: mergeProgressChanges(emptyNutrition(), localStore.nutrition, cloudStore.nutrition),
    coaching: mergeProgressChanges(emptyCoaching(), localStore.coaching, cloudStore.coaching),
  };
}

// This prevents old local data from overwriting a newer cloud account unless the local copy has
// unsynced changes.
function shouldMergeLocalWithCloud(localStore: TrackerStore, cloudStore: TrackerStore, meta: StoreMeta) {
  if (!hasStoreData(localStore)) return false;
  if (!hasStoreData(cloudStore)) return true;
  if (!meta.lastCloudSyncedAt) return true;
  return Boolean(meta.localUpdatedAt && meta.localUpdatedAt > meta.lastCloudSyncedAt);
}

function chooseInitialSyncedStore(localStore: TrackerStore, cloudStore: TrackerStore, meta: StoreMeta) {
  const resetWinner = resolveResetConflict(undefined, localStore, cloudStore);
  if (resetWinner) return resetWinner;
  return shouldMergeLocalWithCloud(localStore, cloudStore, meta)
    ? mergeStores(localStore, cloudStore)
    : cloudStore;
}

// Plans get harder across weeks, so saved exercises may suddenly need more rows. ensureSetRows adds
// the missing rows without deleting the pounds or checks already logged.
function ensureSetRows(existing: SetLog[] | undefined, count: number) {
  const rows = existing ? [...existing] : [];
  while (rows.length < count) rows.push(emptySet());
  return rows;
}

function youtubeUrl(id?: string) {
  return id ? `https://www.youtube.com/watch?v=${id}` : "";
}

// YouTube thumbnails play inline through the privacy-enhanced youtube-nocookie domain. The separate
// external YouTube button still exists for users who prefer opening the YouTube app.
function youtubeEmbedUrl(id?: string) {
  return id
    ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`
    : "";
}

// GIF URLs point at our own API route so the private WorkoutX key never appears in browser code.
function workoutXGifUrl(workoutXId?: string) {
  return workoutXId ? `/api/workoutx-gif?id=${encodeURIComponent(workoutXId)}` : "";
}

// Supabase stores one JSON document per user. That keeps the schema simple while Row Level Security
// still guarantees users can only access their own progress row.
async function fetchCloudStore(userId: string) {
  if (!supabase) return { store: emptyStore(), updatedAt: null };

  const { data, error } = await supabase
    .from("workout_progress")
    .select("data, updated_at")
    .eq("user_id", userId)
    .limit(1);

  if (error) throw error;

  const row = data?.[0] as { data: unknown; updated_at: string } | undefined;
  return {
    store: normalizeStore(row?.data) ?? emptyStore(),
    updatedAt: row?.updated_at ?? null,
  };
}

async function upsertCloudStore(userId: string, store: TrackerStore, expectedUpdatedAt: string | null) {
  if (!supabase) return null;

  // Conditional updates are atomic: if another device saved after our read, no
  // row matches and the caller fetches/merges again. Existing RLS still applies.
  const result = expectedUpdatedAt === null
    ? await supabase.from("workout_progress").insert({ user_id: userId, data: store }).select("updated_at").maybeSingle()
    : await supabase.from("workout_progress").update({ data: store })
        .eq("user_id", userId).eq("updated_at", expectedUpdatedAt).select("updated_at").maybeSingle();
  const { data, error } = result;

  if (error?.code === "23505") return null; // A second device created the account row first.
  if (error) throw error;
  return (data as { updated_at: string } | null)?.updated_at ?? null;
}

// The initial six-month calendar is a preview, not a deadline. Grow to include
// today and four more weeks when someone returns after a long break. Week rows
// contain seven dates, and the real weekday determines A/B/C/cardio/recovery.
function buildPlanDays(startedOn = isoFromDate(new Date()), through = startedOn): PlanDay[] {
  const start = isCalendarDate(startedOn) ? startedOn : isoFromDate(new Date());
  const horizon = isCalendarDate(through) ? through : start;
  const length = Math.ceil(Math.max(PROGRAM_DAYS, diffDays(start, horizon) + 29) / 7) * 7;
  return Array.from({ length }, (_, index) => {
    const iso = addDays(start, index);
    const actualName = dayName(iso);
    const planName = actualName as PlanWeekday;
    return {
      iso,
      index,
      week: Math.floor(index / 7) + 1,
      dayName: actualName,
      planDayName: planName,
      session: weeklySchedule[planName],
    };
  });
}

/** One private schedule supplies the date model in Today, Gym, Week and Nutrition.
 * Actual saved workouts keep their prescription. Unstarted days are projections,
 * so moving/removing a trial cannot leave behind a second "patched" calendar. */
function connectedPlanDays(days: PlanDay[], data: MomentumData | null, logs: Record<string, DayLog>, today: string): PlanDay[] {
  const journey = data ? momentumJourney(data) : null;
  if (!data || !journey || !isHomePlan(journey)) return days;
  const byDate = new Map(momentumSlots(journey).map(slot => [slot.date, slot]));
  return days.map(day => {
    const log = normalizeDayLog(logs[day.iso]);
    if (log.sessionSnapshot) return { ...day, session: log.sessionSnapshot };
    const slot = byDate.get(day.iso) ?? (day.iso >= journey.startedOn ? { id: `continuation-${day.iso}`, date: day.iso, day: diffDays(journey.startedOn, day.iso) + 1 } : undefined);
    if (!slot || slot.originalPlan || day.iso < (journey.homeFrom ?? journey.startedOn)) return day;
    if (log.completed || Object.values(log.exercises).some(rows => rows.some(set => set.done || set.weight || set.reps))) return day;
    const plan = momentumDay(data, slot, today), strength = plan.activity.startsWith("strength"), trial = plan.activity === "boxing";
    const targets = Object.fromEntries(plan.movementTargets.map(item => [item.id, item.id === "wall-sit" ? `${item.reps}; breathe normally and stop before strain` : `${item.reps} controlled reps; leave 3-4 comfortable reps available`]));
    const practiceIds = plan.exerciseIds.slice(0, 2).flatMap(id => id === "wall-sit" ? ["warmup-ramp-home-wall-sit"] : id === "reverse-nordic" ? ["warmup-ramp-home-reverse-nordic"] : id === "seated-leg-extension" ? ["warmup-ramp-home-leg-extension"] : id === "mi6-leg-extension" ? ["warmup-ramp-home-cable-extension"] : id === "machine-chest-press" ? ["warmup-ramp-home-machine-press"] : []);
    const ids = strength ? ["warmup-treadmill-walk", ...practiceIds, ...plan.exerciseIds]
      : trial ? ["muay-thai-trial"] : plan.activity === "walk" ? ["home-easy-walk"] : [];
    targets["warmup-treadmill-walk"] = "5-7 min easy walking";
    targets["warmup-ramp-home-leg-extension"] = targets["warmup-ramp-home-machine-press"] = targets["warmup-ramp-home-cable-extension"] = "5-8 easy reps; use a clearly lighter pin than working sets";
    targets["warmup-ramp-home-wall-sit"] = "5-10 sec shallow, easy rehearsal";
    targets["warmup-ramp-home-reverse-nordic"] = "2-3 very small, easy reps";
    targets["home-easy-walk"] = `${plan.minutes} min easy, conversational`;
    targets["muay-thai-trial"] = `${plan.minutes} active technique minutes, with breaks or observation`;
    return { ...day, session: {
      title: plan.title, type: strength ? "strength" : trial ? "cardio" : plan.activity === "walk" ? "movement" : "recovery",
      code: trial ? "TRIAL" : plan.activity === "strength-a" ? "HA" : plan.activity === "strength-b" ? "HB" : plan.activity === "walk" ? "EASY" : "REST",
      time: `${plan.minutes} minutes`, summary: [plan.enough, plan.modifiedReason].filter(Boolean).join(" "),
      accent: trial ? "cardio" : plan.activity === "strength-a" ? "strength-a" : plan.activity === "strength-b" ? "strength-b" : "recovery",
      exerciseIds: ids, tasks: strength ? ["Keep loads comfortable and use the documented machine setup", "No painful range or forced squats"] : trial ? ["Confirm the trial with Titan", "Use breaks; no extra home workout"] : [plan.task],
      connected: { kind: trial ? "trial" : strength ? "home" : "easy", sets: plan.setsPerExercise, targets },
    } };
  });
}

/** The shared store is the only live attendance source. Legacy private planning
 * supplies history during migration, never a second counter for new sessions. */
function coachPlanDays(days: PlanDay[], schedule: CoachSchedule, logs: Record<string, DayLog>, today: string, start = days[0]?.iso): PlanDay[] {
  const homeFrom = homeProjectionStart(schedule);
  if (!homeFrom || !start) return days;
  const completedWalkDates = Object.entries(logs).filter(([date, log]) => date <= today && log.exercises?.["home-easy-walk"]?.some(set => set.done)
    && readinessStatusFor(log.readiness) === "green" && !log.daySkipReason).map(([date]) => date).sort();
  // A midweek class change must count strength work already performed. Without
  // this budget, the new fit could add A/B after an earlier completed home lift.
  const usedLifts = new Map<number, number>();
  const actualLiftDates: string[] = [];
  for (const day of days) {
    const log = normalizeDayLog(logs[day.iso]);
    const session = log.sessionSnapshot ?? day.session;
    if (day.iso <= today && session.type === "strength" && (log.completed || Object.values(log.exercises).some(rows => rows.some(set => set.done)))) {
      usedLifts.set(day.week, (usedLifts.get(day.week) ?? 0) + 1);
      actualLiftDates.push(day.iso);
    }
  }
  // Count only completed, documented sessions in this cadence. Calendar time
  // and the older program's attendance remain visible, but do not skip this ramp.
  let blockStart = "", lastQualified = "", qualifying = 0;
  return days.map(day => {
    const log = normalizeDayLog(logs[day.iso]);
    const threeStart = threeDayStart(schedule, day.iso);
    const rhythm = threeStart ? { effectiveOn: threeStart } : alternatingChoice(schedule, day.iso);
    if (rhythm && blockStart !== rhythm.effectiveOn) {
      blockStart = rhythm.effectiveOn;
      lastQualified = "";
      qualifying = 0;
    }
    const evidenceDate = day.iso > today ? today : day.iso;
    if (lastQualified && diffDays(lastQualified, evidenceDate) > 21) {
      lastQualified = "";
      qualifying = 0;
    }
    const observe = (planned: PlanDay) => {
      if (rhythm && day.iso <= today && Boolean(threeStart) === Boolean(planned.session.connected?.strengthStage) && qualifiesForStage(planned, log)) {
        lastQualified = day.iso;
        qualifying += 1;
      }
      return planned;
    };
    if (log.sessionSnapshot) return observe({ ...day, session: log.sessionSnapshot });
    if (day.iso < homeFrom || log.completed || Object.values(log.exercises).some(rows => rows.some(set => set.done || (!rhythm && (set.weight || set.reps))))) return day;
    let plan = coachActivity(schedule, start, day.iso);
    if ((rhythm || day.iso >= today) && plan.activity.startsWith("strength-")) {
      const used = usedLifts.get(day.week) ?? 0;
      const tooClose = actualLiftDates.some(date => date !== day.iso && (!rhythm || date < day.iso) && Math.abs(diffDays(date, day.iso)) < 2);
      if (tooClose) plan = { activity: "recovery", title: "Recovery after recorded training", minutes: 0, class: null };
      else if (!rhythm && used >= 2) plan = { activity: "walk", title: "Easy home walk", minutes: 10, class: null };
      else usedLifts.set(day.week, used + 1);
    }
    if (threeStart && plan.activity.startsWith("strength-")) {
      const slot = plan.activity as FullBodyDay;
      const level = strengthStage(qualifying);
      const session = fullBodySession(slot, level);
      return observe({ ...day, session: {
        title: plan.title, code: slot.slice(-1).toUpperCase(), type: "strength",
        time: level < 2 ? "40-50 min" : level < 4 ? "45-55 min" : "50-60 min",
        summary: session.summary, accent: slot, exerciseIds: session.ids, tasks: [],
        connected: { kind: "home", sets: 2, targets: session.targets, strengthStage: level },
      } });
    }
    const strength = plan.activity === "strength-a" || plan.activity === "strength-b";
    const stage = strength && rhythm ? alternatingStageFor(qualifying) : undefined;
    const minutes = plan.activity === "walk" ? walkingMinutes(completedWalkDates, day.iso) : plan.minutes;
    const activity = plan.activity as "strength-a" | "strength-b";
    const moves = strength ? stage ? alternatingTargets(activity, stage) : coachTargets(activity) : [];
    const targets = Object.fromEntries(moves.map(move => [move.id, move.id === "wall-sit" ? move.reps : `${move.reps} controlled; leave 3–4 comfortable reps available`]));
    const warmups = moves.slice(0, 2).flatMap(move => move.id === "wall-sit" ? ["warmup-ramp-home-wall-sit"] : move.id === "reverse-nordic" ? ["warmup-ramp-home-reverse-nordic"] : move.id === "machine-chest-press" ? ["warmup-ramp-home-machine-press"] : []);
    if (moves.some(move => move.id === "db-rdl")) warmups.push("hip-hinge-drill");
    const isClass = plan.activity === "class", classId = plan.class?.mode === "trial" ? "muay-thai-trial" : "muay-thai-class";
    targets["warmup-treadmill-walk"] = "5–7 minutes easy walking";
    targets["warmup-ramp-home-wall-sit"] = "5–10 seconds shallow, easy rehearsal";
    targets["warmup-ramp-home-reverse-nordic"] = "2–3 very small, easy reps";
    targets["warmup-ramp-home-machine-press"] = "5–8 easy reps; clearly lighter than your working weight";
    targets["hip-hinge-drill"] = "5-8 easy unloaded reps";
    targets["home-easy-walk"] = `${minutes} minutes easy and conversational`;
    targets[classId] = `${plan.class?.time ? `${plan.class.time} · ` : ""}${plan.minutes}-minute class slot; take breaks, shorten or observe as needed`;
    return observe({ ...day, session: {
      title: plan.title, code: isClass ? plan.class?.mode === "trial" ? "TRIAL" : "MT" : strength ? plan.activity === "strength-a" ? "HA" : "HB" : plan.activity === "walk" ? "EASY" : "REST",
      type: strength ? "strength" : isClass ? "cardio" : plan.activity === "walk" ? "movement" : "recovery",
      time: minutes ? `${minutes} minutes` : "Rest day",
      summary: isClass ? "Your coached class replaces home training. Keep the intensity manageable and take breaks." : plan.activity === "recovery" ? rhythm ? "Rest or take an optional 10-20 minute easy walk at a conversational pace. No check-in or make-up lifting." : "Rest is already part of the plan. No completion button or make-up workout is needed." : stage ? alternatingStages[stage].detail : strength ? "Two manageable home sessions when recovery spacing allows. Follow the movements in order." : "Easy movement, not a hard workout.",
      accent: isClass ? "cardio" : plan.activity === "strength-a" ? "strength-a" : plan.activity === "strength-b" ? "strength-b" : "recovery",
      exerciseIds: strength ? ["warmup-treadmill-walk", ...warmups, ...moves.map(move => move.id)] : isClass ? [classId] : plan.activity === "walk" ? ["home-easy-walk"] : [],
      tasks: [], connected: { kind: strength ? "home" : isClass ? plan.class?.mode === "trial" ? "trial" : "class" : "easy", sets: stage ? 1 : 2, targets, ...(stage ? { alternatingStage: stage } : {}) },
    } });
  });
}

/** One-time, non-destructive import from the retired private screen. Existing
 * shared entries win conflicts. Old private documents remain as an archive;
 * future tracking is written only to the normal workout/diet account row. */
function importCoachHistory(store: TrackerStore, data: MomentumData, today: string): TrackerStore {
  if (store.coaching.legacyImported) return store;
  const journey = momentumJourney(data);
  const schedule = { ...store.coaching, legacyImported: true,
    homeFrom: store.coaching.homeFrom ?? (journey && isHomePlan(journey) ? journey.homeFrom ?? journey.startedOn : null) };
  const trial = journey?.trial;
  if (!Object.keys(schedule.choices).length && trial?.date && trial.date >= today && isCalendarDate(trial.date)) {
    const id = `legacy-${trial.id}`;
    schedule.choices = { ...schedule.choices, [id]: { id, updatedAt: trial.updatedAt, effectiveOn: today > store.program.startedOn ? today : store.program.startedOn,
      mode: "trial", date: trial.date, time: trial.time, weekdays: [], minutes: 60, stage: "introduction" } };
  }
  let days = { ...store.days }, dietDays = { ...store.dietDays };
  const legacyDays = connectedPlanDays(buildPlanDays(store.program.startedOn, today), data, {}, today);
  if (journey) for (const slot of momentumSlots(journey)) {
    const old = journey.logs[slot.id], date = old?.performedOn ?? slot.date;
    if (!old || date < store.program.startedOn || date > today) continue;
    const current = normalizeDayLog(days[date]);
    if (current.completed || Object.values(current.exercises).some(rows => rows.some(set => set.done || set.weight || set.reps))) continue;
    const source = legacyDays.find(day => day.iso === slot.date);
    if (!source) continue;
    const exercises: Record<string, SetLog[]> = { ...current.exercises };
    for (const [key, entry] of Object.entries(old.sets)) {
      const second = key.endsWith("-2"), exerciseId = second ? key.slice(0, -2) : key;
      if (!exerciseMap[exerciseId]) continue;
      const rows = ensureSetRows(exercises[exerciseId], second ? 2 : 1);
      rows[second ? 1 : 0] = { weight: entry.weight ?? "", reps: entry.reps ?? "", done: Boolean(entry.done) };
      exercises[exerciseId] = rows;
    }
    const didWork = Object.values(exercises).some(rows => rows.some(set => set.done || set.weight || set.reps));
    const classAttended = old.plannedActivity === "boxing" && ["planned", "modified"].includes(old.outcome ?? "") && (Number(old.minutes) > 0 || old.observed);
    const walkRecorded = old.plannedActivity === "walk" && ["planned", "modified"].includes(old.outcome ?? "") && Number(old.minutes) > 0;
    if (classAttended) exercises["muay-thai-trial"] = [{ ...emptySet(), done: true }];
    if (walkRecorded) exercises["home-easy-walk"] = [{ ...emptySet(), done: true }];
    if (!didWork && !classAttended && !walkRecorded && old.outcome !== "missed") continue;
    // Copy only documented working sets, not imaginary completed warm-ups.
    const prescribed = old.plannedExerciseIds ?? source.session.exerciseIds.filter(id => exerciseMap[id]?.family !== "warmup");
    const snapshot = { ...source.session, exerciseIds: classAttended ? ["muay-thai-trial"] : walkRecorded ? ["home-easy-walk"] : [...new Set([...prescribed, ...Object.keys(exercises)])] };
    let next: DayLog = { ...current, notes: current.notes || [old.note, Number(old.minutes) > 0 ? `Recorded activity: ${old.minutes} minutes` : ""].filter(Boolean).join("\n"), exercises,
      daySkipReason: old.outcome === "missed" ? "forgotten" : undefined, completed: false, sessionSnapshot: snapshot };
    if (old.outcome === "planned" || classAttended || walkRecorded) next = withAutomaticDayCompletion({ ...source, iso: date, session: snapshot }, next);
    days[date] = next;
  }
  for (const [date, meal] of Object.entries(data.meals)) {
    if (date < store.program.startedOn) continue;
    const current = normalizeDietDayLog(dietDays[date]);
    const next = { ...current, meals: { ...current.meals }, swaps: { ...current.swaps }, recipes: { ...current.recipes }, portions: { ...current.portions } };
    for (const { id } of dietMealSlots) if (meal.eaten[id] && !current.meals[id]) {
      next.meals[id] = true;
      const swap = meal.swaps[id];
      if (swap && dietRecipeMap[swap]?.slot === id) next.swaps[id] = swap;
      if (meal.recipes?.[id]) next.recipes[id] = meal.recipes[id];
      if (meal.portions?.[id]) next.portions[id] = meal.portions[id];
    }
    next.completed = dietMealSlots.every(({ id }) => next.meals[id]);
    dietDays[date] = next;
  }
  return { ...store, coaching: normalizeCoaching(schedule), days, dietDays };
}

function qualifiesForTrainingCredit(planDay: PlanDay, log: DayLog) {
  return planDay.session.type === "strength" && planDay.session.code !== "ROOM" &&
    readinessStatusFor(log.readiness) !== "red" && isPlanDayComplete(planDay, log);
}

function progressive(session: SessionTemplate) {
  return Boolean(session.connected?.alternatingStage || session.connected?.strengthStage);
}

// Calendar adherence, earned volume and strength changes answer different
// questions. Completing a day need not imply that every rep was measured.
function blockSummary(days: PlanDay[], logs: Record<string, DayLog>, start: string, today: string) {
  const week = Math.floor(Math.max(0, diffDays(start, today)) / 7);
  const weekStart = addDays(start, week * 7);
  const lifts = days.filter(d => d.iso >= start && (d.session.connected?.strengthStage || d.session.code === "ROOM"));
  const thisWeek = lifts.filter(d => d.iso >= weekStart && d.iso < addDays(weekStart, 7));
  const history = lifts.filter(d => d.iso <= today && logs[d.iso]);
  const completed = history.filter(d => qualifiesForTrainingCredit(d, normalizeDayLog(logs[d.iso])));
  const qualified = completed.filter(d => qualifiesForStage(d, normalizeDayLog(logs[d.iso])));
  let last = today;
  let count = 0;
  for (const d of qualified.reverse()) {
    if (diffDays(d.iso, last) > 21) break;
    last = d.iso;
    count++;
  }
  const comparisons = ["machine-chest-press", "single-arm-row", "db-rdl"].map(id => ({
    name: exerciseMap[id].shortName,
    result: repChange(history.flatMap(d => {
      const log = normalizeDayLog(logs[d.iso]);
      const first = log.exercises[id]?.[0];
      if (!first?.done || !scheduledExercisesForDay(d, log).some(m => activeExerciseFor(m, log).id === id)) return [];
      const weight = Number(first.weight.replace(",", "."));
      const reps = Number(first.reps);
      return Number.isFinite(weight) && weight > 0 && Number.isInteger(reps) && reps > 0 ? [{ weight, reps }] : [];
    })),
  }));
  const roomWins = thisWeek.filter(d => d.iso <= today && d.session.code === "ROOM" &&
    readinessStatusFor(normalizeDayLog(logs[d.iso]).readiness) !== "red" && isPlanDayComplete(d, normalizeDayLog(logs[d.iso]))).length;
  return { week: week + 1, completed: completed.length, qualified: count, scheduled: thisWeek.length, roomWins,
    weekly: completed.filter(d => d.iso >= weekStart).length, comparisons };
}

// Count performed working sets, not "complete" days (which include automatic
// rest days). Ignore hidden alternatives after a swap, drafts and future dates.
function weeklyWins(days: PlanDay[], store: TrackerStore, today: string) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    const day = days.find(d => d.iso === date);
    const log = normalizeDayLog(store.days[date]);
    const sets = day?.session.type === "strength" ? scheduledExercisesForDay(day, log).reduce((total, original) => {
      const move = activeExerciseFor(original, log);
      if (["warmup", "cardio"].includes(move.family)) return total;
      return total + completedRows(log.exercises[move.id] ?? []);
    }, 0) : 0;
    const meals = day ? dietMealSlots.filter(slot => store.dietDays[date]?.meals?.[slot.id]).length : 0;
    return { date, sets, meals };
  });
}

// Rest protects a run but never earns a training day. Keep the best run for
// the achievement so a missed session doesn't take a past win away.
function trainingStreak(days: PlanDay[], completed: Set<string>, today: string) {
  let current = 0, best = 0;
  for (const day of days) {
    if (day.iso > today) break;
    if (isRestDay(day)) continue;
    if (completed.has(day.iso)) best = Math.max(best, ++current);
    else if (day.iso < today) current = 0;
  }
  return { current, best };
}

function qualifiesForStage(day: PlanDay, log: DayLog) {
  if (!progressive(day.session) || readinessStatusFor(log.readiness) !== "green" || !qualifiesForTrainingCredit(day, log)) return false;
  if (Object.values(log.exercises).some(rows => rows.some(row => row.done && row.effort === "very-hard"))) return false;
  return scheduledExercisesForDay(day, log).every((original, index) => {
    const exercise = activeExerciseFor(original, log);
    if (exercise.family === "warmup" || exercise.family === "cardio" || exercisePriorityFor(original, day) === "optional") return true;
    const count = recommendedSets(day, exercise, index, "green", original);
    const rows = log.exercises[exercise.id] ?? [];
    const minimum = Number(targetForExercise(day, exercise).match(/^\d+/)?.[0] ?? 1);
    return rows.length >= count && rows.slice(0, count).every(row => row.done && /^\d+$/.test(row.reps.trim())
      && Number(row.reps) >= minimum && (row.effort === "about-right" || row.effort === "too-easy")
      && (!tracksWeight(exercise) || (/^\d+(?:[.,]\d+)?$/.test(row.weight.trim()) && Number(row.weight.replace(",", ".")) > 0)));
  });
}

function fuelForProjectedDay(day: PlanDay, saved: DayLog | undefined, privateActual = false) {
  const log = normalizeDayLog(saved);
  const session = log.sessionSnapshot ?? day.session;
  const strengthOrClass = session.type === "strength" || ["trial", "class"].includes(session.connected?.kind ?? "");
  const alternating = progressive(session) || session.code === "ROOM";
  const actual = strengthOrClass && Object.entries(log.exercises).some(([id, sets]) =>
    (!alternating || Boolean(exerciseMap[id] && !["warmup", "cardio"].includes(exerciseMap[id].family))) && sets.some(set => set.done));
  const skipped = Boolean(log.daySkipReason || (alternating && (readinessStatusFor(log.readiness) === "red" ||
    (!actual && dayStatusForDay(day, log) === "finished-with-skips"))));
  return trainingFuelDay(strengthOrClass, actual || privateActual, skipped);
}

/** After adoption, reopening a Diet meal must invalidate its intake evidence.
 * An archived, still-checked copy must never silently undo that correction. */
function sharedFoodEvidence(store: TrackerStore, legacy: MomentumData | null, date: string) {
  const log = normalizeDietDayLog(store.dietDays[date]);
  const main = foodEvidence({ eaten: log.meals, recipes: log.recipes, portions: log.portions }, "Nutrition");
  if (store.coaching.legacyImported || main.complete) return main;
  const old = foodEvidence(legacy?.meals[date], "Momentum");
  return old.complete ? old : main;
}

// One forward pass supplies stable historical levels and avoids repeatedly
// scanning years of history for every day rendered. Credits are full lifts only:
// the routine's completed-session quota earns a level; missed calendar weeks earn none.
function coachedDaysForStore(planDays: PlanDay[], store: TrackerStore): PlanDay[] {
  let credits = 0;
  const sessions = milestoneSessionQuota(planDays);
  return planDays.map((day) => {
    const log = normalizeDayLog(store.days[day.iso]);
    const earned = Math.min(TRAINING_WEEKS, Math.floor(credits / sessions) + 1);
    const coached = withTrainingWeek(day, log.trainingWeek ?? earned);
    if (qualifiesForTrainingCredit(coached, log)) credits += 1;
    return coached;
  });
}

function earnedTrainingWeekForDay(planDays: PlanDay[], store: TrackerStore, selectedDay: PlanDay) {
  return coachingWeek(coachedDaysForStore(planDays.slice(0, selectedDay.index + 1), store)[selectedDay.index] ?? withTrainingWeek(selectedDay, 1));
}

function trainingWeekForEdit(planDays: PlanDay[], store: TrackerStore, day: PlanDay, today: string) {
  const saved = normalizeDayLog(store.days[day.iso]).trainingWeek;
  // Planning a future swap or note must not lock that workout to today's level.
  // Once its date arrives, the first edit freezes its actually earned targets.
  return saved ?? (day.iso <= today ? earnedTrainingWeekForDay(planDays, store, day) : undefined);
}

function trainingProgressFor(planDays: PlanDay[], store: TrackerStore, through: string) {
  const creditedDays = coachedDaysForStore(planDays, store).filter((day) =>
    day.iso <= through && qualifiesForTrainingCredit(day, normalizeDayLog(store.days[day.iso])));
  const credits = creditedDays.length;
  const sessions = milestoneSessionQuota(planDays);
  const target = TRAINING_WEEKS * sessions;
  return {
    credits, sessions, target,
    trainingWeek: Math.min(TRAINING_WEEKS, Math.floor(credits / sessions) + 1),
    completedWeeks: Math.min(TRAINING_WEEKS, Math.floor(credits / sessions)),
    inWeek: credits >= target ? sessions : credits % sessions,
    percent: Math.min(100, Math.round(credits / target * 100)),
    isComplete: credits >= target,
    lastCompletedOn: creditedDays.at(-1)?.iso ?? null,
    creditedDays,
  };
}

function milestoneSessionQuota(planDays: PlanDay[]) {
  // A future alternating switch must not rescore a legacy program. The new
  // cadence has its own earned stages, separate from long-term milestones.
  return planDays.some(day => day.session.connected?.kind === "home" && day.session.code !== "ROOM" && !progressive(day.session))
    ? 2 : STRENGTH_SESSIONS_PER_WEEK;
}

function trainingLevelCopy(_calendarWeek: number, trainingWeek: number, sessions = 3) {
  return `Training Week ${trainingWeek} of ${TRAINING_WEEKS}. ${sessions === 2 ? "Two" : "Three"} completed lifting sessions earn the next week. Missed days never increase your targets; load increases need performance evidence.`;
}

function resetProgress(store: TrackerStore, startedOn: string, now = new Date()): TrackerStore {
  const weights = Object.entries(store.metrics).flatMap(([date, metric]) => { const kg = weightKgFromMetric(metric); return kg === null ? [] : [{ date, kg }]; });
  return { ...emptyStore(startedOn), program: restartedProgram(store.program, startedOn, now),
    nutrition: restartNutrition(store.nutrition, startedOn, weights, now.toISOString()),
    coaching: { ...emptyCoaching(), homeFrom: startedOn, legacyImported: true } };
}

function monthlyCheckInForDay(planDays: PlanDay[], store: TrackerStore, selectedDay: PlanDay) {
  const month = trainingMonthForWeek(earnedTrainingWeekForDay(planDays, store, selectedDay));
  const progress = trainingProgressFor(planDays, store, selectedDay.iso);
  const firstCredit = (month - 1) * progress.sessions * 4;
  const totalStrength = progress.sessions * (month === 7 ? 2 : 4);
  const blockSessions = progress.creditedDays.slice(firstCredit, firstCredit + totalStrength);
  const previousCheckpoint = progress.creditedDays[firstCredit - 1];
  const checkpointDay = blockSessions.length === totalStrength ? blockSessions.at(-1)! : selectedDay;
  const window = { month, startIndex: previousCheckpoint ? previousCheckpoint.index + 1 : 0, endIndex: checkpointDay.index };
  const days = planDays.slice(window.startIndex, window.endIndex + 1);
  const cardioDays = days.filter((day) => day.session.type === "cardio");
  const completedStrength = blockSessions.length;
  const completedCardio = cardioDays.filter((day) =>
    normalizeDayLog(store.days[day.iso]).completed,
  ).length;
  const checkpointMetric = normalizeMetricLogShape(store.metrics[checkpointDay.iso]);
  const firstWeek = weightWeekSummary(planDays, store.metrics, Math.floor(window.startIndex / 7));
  const lastWeek = weightWeekSummary(planDays, store.metrics, Math.floor(window.endIndex / 7));
  const recovery = normalizeDayLog(store.days[checkpointDay.iso]).monthlyRecovery;
  const completionRate = Math.round(completedStrength / totalStrength * 100);
  const isUnlocked = completedStrength === totalStrength;
  const recoveryAnswered = Boolean(recovery);
  const shouldProgress =
    recoveryAnswered && recovery !== "very-hard" && isUnlocked;

  return {
    ...window,
    checkpointDay,
    checkpointMetric,
    completedStrength,
    totalStrength,
    completedCardio,
    totalCardio: cardioDays.length,
    completionRate,
    firstWeek,
    lastWeek,
    recovery,
    recoveryAnswered,
    isUnlocked,
    shouldProgress,
  };
}

function bestLoadForExerciseBetween(
  planDays: PlanDay[],
  store: TrackerStore,
  exerciseId: string,
  startIndex: number,
  endIndex: number,
) {
  const loads = planDays
    .slice(startIndex, endIndex + 1)
    .flatMap((day) => normalizeDayLog(store.days[day.iso]).exercises[exerciseId] ?? [])
    .filter((row) => row.done)
    .map((row) => parseLoadValue(row.weight))
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  return loads.length ? Math.max(...loads) : null;
}

function longestCompletedCardioBetween(
  planDays: PlanDay[],
  store: TrackerStore,
  startIndex: number,
  endIndex: number,
) {
  const durations = planDays
    .slice(startIndex, endIndex + 1)
    .filter((day) => ["cardio", "movement"].includes(day.session.type))
    .filter((day) => normalizeDayLog(store.days[day.iso]).completed)
    .map((day) => estimatedCardioMinutes(withTrainingWeek(day, earnedTrainingWeekForDay(planDays, store, day))));

  return durations.length ? Math.max(...durations) : null;
}

// Before an explicitly future start show Day 1. There is no upper calendar bound.
function closestProgramDate(now = new Date(), startedOn = isoFromDate(now)) {
  const today = isoFromDate(now);
  return today < startedOn ? startedOn : today;
}

// Gym's date is independent of calendar browsing. Never fall back to a selected
// preview day, which could give Gym a different log from the date on its header.
function resolveGymDay(planDays: PlanDay[], actualProgramDate: string) {
  return planDays.find((day) => day.iso === actualProgramDate) ?? planDays[0];
}

function familyLabel(family: Exercise["family"]) {
  return {
    legs: "Legs",
    push: "Push",
    pull: "Pull",
    hinge: "Hinge",
    core: "Core",
    arms: "Arms",
    warmup: "Warm-up",
    cardio: "Cardio",
  }[family];
}

// Location labels support the home-gym split. They teach which prep can happen upstairs and which
// work should happen downstairs near the equipment.
const locationLabels: Record<TrainingLocation, { label: string; detail: string }> = {
  titan: {
    label: "Titan class",
    detail: "Your confirmed visit at Titan Training Centre; check the room with the coach.",
  },
  upstairs: {
    label: "Upstairs OK",
    detail: "Good to do in your unit if you have clear floor space and head downstairs soon after.",
  },
  downstairs: {
    label: "Downstairs",
    detail: "Keep this in the home gym because it needs equipment or should happen right before lifting.",
  },
  "downstairs-outside": {
    label: "Downstairs/outside",
    detail: "Use the downstairs treadmill or an outdoor route for the planned cardio pace.",
  },
  either: {
    label: "Either",
    detail: "Can be done upstairs or downstairs; choose the option that keeps the session flowing.",
  },
};

function trainingLocationForExercise(exercise: Exercise): TrainingLocation {
  // Rehearsing a machine lift still needs that machine, regardless of family.
  if (isRampWarmup(exercise) && tracksWeight(exercise)) return "downstairs";
  if (exercise.trainingLocation) return exercise.trainingLocation;
  if (exercise.family === "warmup") return "upstairs";
  if (exercise.family === "cardio") return "downstairs-outside";
  return "downstairs";
}

function locationGuideForExercise(exercise: Exercise) {
  const type = trainingLocationForExercise(exercise);
  return {
    type,
    label: locationLabels[type].label,
    detail: exercise.locationNote ?? locationLabels[type].detail,
  };
}

function locationFlowNoteForDay(planDay: PlanDay) {
  if (planDay.session.code === "ROOM") return "Stay upstairs. Stop for pain or dizziness. Resume your usual schedule on the next training day.";
  if (planDay.session.connected?.kind === "trial") return "Your one confirmed visit is at Titan. It replaces today's home workout; do not add lifting or a hard finisher.";
  if (planDay.session.connected?.kind === "class") return "Your class is at Titan. Follow the coach and take breaks. This replaces today's home training; no catch-up lift or hard finisher is needed.";
  if (planDay.session.connected?.kind === "home") return "Do the comfortable bodyweight quad practice and quad sets upstairs first. Then head downstairs for easy walking, lighter machine practice sets and equipment work. Finish the floor exercises downstairs or upstairs, with no need to return for equipment.";
  if (planDay.session.type === "strength") {
    return "Do the gentle Upstairs OK prep first, then head straight downstairs for the treadmill warm-up, ramp sets, lifting, cable work, and treadmill finisher. Finish the Either floor exercises upstairs or downstairs. If you take a long break, warm up again before lifting.";
  }

  if (planDay.session.type === "movement") {
    return "Walk downstairs or outside first. Then finish the easy mobility and bodyweight practice upstairs, with no need to return to the gym.";
  }

  if (planDay.session.type === "cardio") {
    return "Use the downstairs treadmill or an outdoor route for the walking work.";
  }

  return "Recovery work can happen upstairs unless you choose an optional walk.";
}

function repRangeFromTarget(target: string) {
  if (/sec|min/i.test(target) && !/reps/i.test(target)) return null;
  const match = target.match(/(\d+)(?:-(\d+))?\s*(?:reps?|each|clean)?/i);
  if (!match) return null;
  const low = Number(match[1]);
  const high = Number(match[2] ?? match[1]);
  return {
    low,
    high,
  };
}

function formatPreviousSetSummary(rows: SetLog[]) {
  const firstWeight = rows.map((row) => row.weight.trim()).find(Boolean);
  const reps = rows.map((row) => row.reps.trim()).filter(Boolean);
  if (firstWeight && reps.length) return `${formatLoggedWeightText(firstWeight)} x ${reps.join(", ")}`;
  if (firstWeight) return formatLoggedWeightText(firstWeight);
  if (reps.length) return `${reps.join(", ")} reps`;
  return "logged work";
}

// Previous-load lookup powers the "what should I lift today?" hints. It scans backward from the
// selected day so each exercise can reference the user's own most recent log.
function lastExerciseLoad(planDays: PlanDay[], store: TrackerStore, selectedDay: PlanDay, exerciseId: string) {
  for (let index = selectedDay.index - 1; index >= 0; index -= 1) {
    const day = planDays[index];
    const previousRows = normalizeDayLog(store.days[day.iso]).exercises[exerciseId] ?? [];
    const weights = previousRows
      .map((row) => row.weight.trim())
      .filter(Boolean);

    if (weights.length > 0 || previousRows.some((row) => row.reps.trim() || row.done || row.effort)) {
      const numericLoads = weights
        .map(parseLoadValue)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
      return {
        date: formatDate(day.iso, "short"),
        rows: previousRows,
        weights: weights.join(", "),
        summary: formatPreviousSetSummary(previousRows),
        maxLoad: numericLoads.length ? Math.max(...numericLoads) : null,
        allDone: previousRows.length > 0 && previousRows.every((row) => row.done),
      };
    }
  }

  return null;
}

/** Only this exact movement's past logs belong in its history. A machine swap
 * cannot inherit dumbbell records or future drafts. Incomplete attempts remain
 * visible and labeled rather than being presented as completed sessions. */
function exerciseHistoryFor(planDays: PlanDay[], store: TrackerStore, beforeDate: string, exerciseId: string) {
  return planDays.filter((day) => day.iso < beforeDate).flatMap((day) => {
    const rows = normalizeDayLog(store.days[day.iso]).exercises[exerciseId] ?? [];
    return rows.some((row) => row.done || row.weight.trim() || row.reps.trim())
      ? [{ date: day.iso, done: completedRows(rows), total: rows.length, summary: formatPreviousSetSummary(rows) }] : [];
  }).slice(-12).reverse();
}

function smartLoadSuggestion(
  planDays: PlanDay[],
  store: TrackerStore,
  selectedDay: PlanDay,
  exercise: Exercise,
  exerciseIndex: number,
  originalExercise: Exercise = exercise,
): LoadRecommendation {
  const readiness = readinessStatusFor(normalizeDayLog(store.days[selectedDay.iso]).readiness);
  const setCount = recommendedSets(selectedDay, exercise, exerciseIndex, readiness, originalExercise);
  const target = targetForExercise(selectedDay, exercise);
  const repRange = repRangeFromTarget(target);

  if (["muay-thai-trial", "muay-thai-class"].includes(exercise.id)) return {
    label: "One coached visit",
    detail: "Check this only after attending. Breaks or observation are fine; no extra home workout is owed.",
    tone: "steady",
  };

  if (!tracksWeight(exercise)) {
    return {
      label: "Complete clean",
      detail: `Do ${setCount} ${setCount === 1 ? "round" : "rounds"} at ${target}. Mark it done when form and pace stay controlled.`,
      tone: "steady",
    };
  }

  // Never recommend heavier warm-up sets or treat less assistance as more load.
  if (isRampWarmup(exercise) || exercise.id === "assisted-pull-up") {
    return { label: "Practice, not a max", detail: isRampWarmup(exercise)
      ? "Use the planned light warm-up load. Practice the selected working movement without fatigue; do not chase weight increases in ramp sets."
      : "Use enough assistance for controlled pull-ups. More assistance makes the move easier, so the usual heavier-load rule does not apply.", tone: "steady" };
  }
  if (readiness !== "green") {
    return { label: "No increase today", detail: "Your readiness calls for easier work. Follow the recovery or reduced session; do not chase heavier pounds through pain, dizziness, or fatigue.", tone: "deload" };
  }
  // Look at consecutive attempts of this actual exercise, including skips and
  // partial sessions. A newer failed attempt must not be bypassed to find old wins.
  const attempts: Array<{ day: PlanDay; log: DayLog; rows: SetLog[]; requiredSets: number; top: number; skipped: boolean }> = [];
  for (let i = selectedDay.index - 1; i >= 0 && attempts.length < 3; i -= 1) {
    // Most calendar days have no log. Skip them before computing earned volume.
    if (!store.days[planDays[i].iso]) continue;
    const day = withTrainingWeek(planDays[i], earnedTrainingWeekForDay(planDays, store, planDays[i]));
    const log = normalizeDayLog(store.days[day.iso]);
    // Read the normal slots so a recovery replacement or skipped day can block
    // an increase instead of disappearing from the comparable-attempt history.
    const exercises = scheduledExercisesForDay(day, { ...log, readiness: {} });
    const index = exercises.findIndex((item) => activeExerciseFor(item, log).id === exercise.id);
    if (index < 0) continue;
    const rows = log.exercises[exercise.id] ?? [];
    const skipped = Boolean(skipReasonForExercise(log, exercises[index].id));
    if (!skipped && readinessStatusFor(log.readiness) === "green" && !rows.some((row) => row.done || row.weight || row.reps || row.effort)) continue;
    attempts.push({ day, log, rows, skipped,
      requiredSets: recommendedSets(day, exercise, index, readinessStatusFor(log.readiness), exercises[index]),
      top: repRangeFromTarget(targetForExercise(day, exercise))?.high ?? 0,
    });
  }
  const previous = attempts[0];
  if (!previous) {
    if (selectedDay.session.connected?.strengthStage && readiness === "green" && repRange) return {
      label: "Find your working weight",
      detail: `Use light practice to choose a load for ${target} with about two good reps left. Log the actual reps and feel. If you can't reach the low end cleanly, go lighter.`,
      tone: "start",
    };
    return {
      label: "Start conservative",
      detail: `Choose pounds you can control for ${setCount} sets of ${target}. Log completed reps and set feel. New exercises and Mi6 swaps build their own history; do not copy another machine's load.`,
      tone: "start",
    };
  }
  const lastSummary = `Last attempt: ${formatPreviousSetSummary(previous.rows)} on ${formatDate(previous.day.iso, "short")}.`;
  if (diffDays(previous.day.iso, selectedDay.iso) > 21) {
    return { label: "Return gently", detail: `${lastSummary} More than three weeks have passed. Start lighter if needed and rebuild two recent controlled sessions before increasing.`, tone: "deload" };
  }
  if (!progressive(selectedDay.session) && isConsolidationWeek(coachingWeek(selectedDay))) {
    return { label: "Consolidate", detail: `${lastSummary} Keep the planned easier week. Repeat a comfortable load or reduce it; do not increase load while consolidating.`, tone: "deload" };
  }
  if (previous.rows.some((row) => row.effort === "very-hard") || readinessStatusFor(previous.log.readiness) !== "green") {
    return { label: "Recover before increasing", detail: `${lastSummary} The last session was very hard or had reduced readiness. Repeat or use a lighter comfortable load; stop symptoms rather than pushing through.`, tone: "deload" };
  }
  if (previous.skipped || previous.rows.some((row) => !row.done)) {
    return { label: "Finish the current load first", detail: `${lastSummary} This attempt was skipped or incomplete. There is no earned increase yet; resume at a comfortable load and complete the planned work.`, tone: "steady" };
  }
  if (previous.rows.length < setCount) {
    return { label: "Earn the new set", detail: `${lastSummary} Establish today's full ${setCount} sets before adding weight. More sets and more pounds should not arrive together.`, tone: "steady",
      action: { kind: "new-set", instruction: `Keep a comfortable load and establish all ${setCount} planned sets before increasing pounds.` } };
  }
  // Strict numeric logs avoid interpreting "20 + 5", "2x25", or draft text as
  // comparable pounds. Missing reps/effort are unknown, never automatic success.
  const numeric = (value: string) => /^\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(",", ".")) : NaN;
  const qualifies = (attempt: typeof previous | undefined) => {
    if (!attempt || !repRange || attempt.skipped || !attempt.top ||
        diffDays(attempt.day.iso, selectedDay.iso) > 21 ||
        readinessStatusFor(attempt.log.readiness) !== "green" ||
        (!progressive(attempt.day.session) && isConsolidationWeek(coachingWeek(attempt.day)))) return false;
    const load = numeric(attempt.rows[0]?.weight ?? "");
    if (selectedDay.session.connected?.strengthStage && !attempt.day.session.connected?.strengthStage) return false;
    return load > 0 && (!selectedDay.session.connected?.alternatingStage || Boolean(attempt.day.session.connected?.alternatingStage))
      && attempt.rows.length >= Math.max(setCount, attempt.requiredSets) &&
      attempt.rows.every((row) => row.done && numeric(row.weight) === load &&
        Number.isInteger(numeric(row.reps)) && numeric(row.reps) >= Math.max(repRange.high, attempt.top) &&
        (row.effort === "about-right" || row.effort === "too-easy"));
  };
  const firstWin = qualifies(previous);
  const secondWin = qualifies(attempts[1]) && numeric(previous.rows[0]?.weight ?? "") === numeric(attempts[1]?.rows[0]?.weight ?? "");
  if (firstWin && secondWin) {
    const load = numeric(previous.rows[0].weight);
    return {
      label: "Try the next jump",
      detail: `2/2 qualifying sessions at ${formatLoadValue(load)} lb: all sets reached the top reps with reserve reported. On the SAME setup, consider the smallest available increase around 2.5-5% (about ${formatLoadValue(load * 1.025)}-${formatLoadValue(load * 1.05)} lb). If the next dumbbell or pin is a larger jump, keep this load. Only try it if warm-ups and form feel good; return to ${repRange?.low} reps and keep reserve. This is advice, not an automatic weight change.`,
      tone: "build",
      action: { kind: "increase", instruction: `On the same setup, consider ${formatLoadValue(load * 1.025)}–${formatLoadValue(load * 1.05)} lb instead of ${formatLoadValue(load)} lb, only if a small increment is available. Start at ${repRange!.low} reps. If the equipment jump is larger or form changes, keep ${formatLoadValue(load)} lb.` },
    };
  }
  return {
    label: firstWin ? "One more confirming session" : "Build reps before pounds",
    detail: `${lastSummary} ${firstWin ? "1/2 qualifying sessions at this load." : "0/2 qualifying sessions at this load."} Aim for every planned set at ${repRange?.high ?? "the top target"} clean reps, with the planned reserve, twice in a row. Record reps and feel for each set. Time at the same weight alone does not justify increasing.`,
    tone: "steady",
    action: { kind: firstWin ? "confirm" : "reps", instruction: firstWin
      ? `Repeat this load for every planned set at ${repRange?.high ?? "the top target"} clean reps once more, with comfortable reserve. Log pounds, reps and set feel.`
      : `Keep a manageable load and build toward ${repRange?.high ?? "the top target"} clean reps on every planned set. Log pounds, reps and set feel; a Done check alone cannot earn heavier weights.` },
  };
}

/** Finished sets can qualify the NEXT attempt, never authorize raising pounds
 * midway through this workout. Resolve an actual future occurrence and its
 * earned volume; a newly unlocked third set must take priority over more load.
 * Future performance entries are excluded from the evidence, and a different
 * swap/setup must not inherit this exercise's recommendation. */
function moveLoadGuidance(
  planDays: PlanDay[], store: TrackerStore, day: PlanDay, exercise: Exercise,
  exerciseIndex: number, original: Exercise, today: string,
): MoveLoadGuidance {
  const current = { recommendation: smartLoadSuggestion(planDays, store, day, exercise, exerciseIndex, original), nextWorkout: false, date: day.iso };
  if (day.iso !== today || !tracksWeight(exercise) || isRampWarmup(exercise) || exercise.id === "assisted-pull-up") return current;
  const log = normalizeDayLog(store.days[day.iso]);
  const count = recommendedSets(day, exercise, exerciseIndex, readinessStatusFor(log.readiness), original);
  if (skipReasonForExercise(log, original.id) || !ensureSetRows(log.exercises[exercise.id], count).every(row => row.done)) return current;
  const evidence = { ...store, days: Object.fromEntries(Object.entries(store.days).filter(([date]) => date <= today)) };
  for (const raw of planDays.slice(day.index + 1)) {
    const futureLog = normalizeDayLog(store.days[raw.iso]);
    if (raw.session.type !== "strength" || futureLog.daySkipReason || skipReasonForExercise(futureLog, original.id)) continue;
    if (!raw.session.exerciseIds.includes(original.id) || activeExerciseFor(original, futureLog).id !== exercise.id) continue;
    const next = withTrainingWeek(raw, earnedTrainingWeekForDay(planDays, evidence, raw));
    const moves = scheduledExercisesForDay(next, futureLog);
    const index = moves.findIndex(move => move.id === original.id && activeExerciseFor(move, futureLog).id === exercise.id);
    if (index < 0) continue;
    const preview = { ...evidence, days: { ...evidence.days, [raw.iso]: { ...futureLog, exercises: {}, completed: false } } };
    return { recommendation: smartLoadSuggestion(planDays, preview, next, exercise, index, moves[index]), nextWorkout: true, date: raw.iso };
  }
  return current;
}

function beginnerTeachingForExercise(planDay: PlanDay, exercise: Exercise, suggestionLabel: string) {
  if (coachingWeek(planDay) > 4) return null;
  if (suggestionLabel === "Try the next jump") {
    return "You earned the first weight increase by completing the target reps with control. Increase by the smallest available jump only if the warm-up feels smooth.";
  }
  if (exercise.id === "leg-press") {
    return "Today is about learning the machine. Set the seat so your hips stay down, use your natural foot angle, and stop the set with 3-4 clean reps still available.";
  }
  if (exercise.id === "db-rdl" || exercise.id === "barbell-rdl") {
    return "The goal is learning the hip hinge, not proving strength. Keep the weight light enough that your back position and hamstring tension stay consistent.";
  }
  if (isRampWarmup(exercise)) {
    return "This is a practice set. Use lighter pounds than the working sets, rehearse the exact movement, and do not count this toward your working-set total.";
  }
  if (exercise.family === "warmup") {
    return "This should make the first working set feel better. Keep it easy, controlled, and pain-free.";
  }
  if (exercise.family === "core") {
    return "Treat core work like skill practice: controlled breathing, steady ribs and pelvis, and no rushing through the reps.";
  }
  if (tracksWeight(exercise)) {
    return `Use a conservative load. Month 1 is successful when you can repeat the movement with clean form and ${rirTargetForWeek(
      coachingWeek(planDay),
    )}.`;
  }
  return null;
}

function completedRows(rows: SetLog[]) {
  return rows.filter((row) => row.done).length;
}

function skipReasonForExercise(log: DayLog, originalExerciseId: string) {
  return log.skips[originalExerciseId] ?? log.daySkipReason ?? null;
}

/** Close only this workout day. Preserve completed sets, loads, notes, and swaps. */
function skipPlanDay(planDay: PlanDay, log: DayLog, reason: SkipReason): DayLog {
  const normalized = normalizeDayLog(log);
  if (isRestDay(planDay)) return withAutomaticDayCompletion(planDay, normalized);
  if (isPlanDayComplete(planDay, normalized)) return normalized;
  return { ...normalized, completed: false, daySkipReason: reason };
}

/** Skip only the unfinished portion of a move; earlier sets still happened. */
function skipPlanMove(planDay: PlanDay, log: DayLog, originalExerciseId: string, reason: SkipReason): DayLog {
  const exercises = scheduledExercisesForDay(planDay, log);
  const index = exercises.findIndex((exercise) => exercise.id === originalExerciseId);
  if (index < 0 || moveStatusForExercise(planDay, log, exercises[index], index) === "done") return log;
  return withAutomaticDayCompletion(planDay, {
    ...log,
    completed: false,
    skips: { ...log.skips, [originalExerciseId]: reason },
  });
}

function reopenPlanDay(planDay: PlanDay, log: DayLog): DayLog {
  return withAutomaticDayCompletion(planDay, { ...normalizeDayLog(log), daySkipReason: undefined, completed: false });
}

/** Reopening one move should not silently reopen the rest of a skipped day. */
function reopenPlanMove(planDay: PlanDay, log: DayLog, originalExerciseId: string): DayLog {
  const skips = { ...log.skips };
  if (log.daySkipReason) {
    scheduledExercisesForDay(planDay, log).forEach((exercise, index) => {
      if (exercise.id !== originalExerciseId && moveStatusForExercise(planDay, log, exercise, index) !== "done") {
        skips[exercise.id] ??= log.daySkipReason!;
      }
    });
  }
  delete skips[originalExerciseId];
  return { ...log, daySkipReason: undefined, completed: false, skips };
}

// Move status is derived, not manually stored. That lets Today, Gym Mode, and Progress agree when
// a user completes all sets, skips a move, reopens it, or swaps it.
function moveStatusForExercise(
  planDay: PlanDay,
  log: DayLog,
  originalExercise: Exercise,
  exerciseIndex: number,
): MoveStatus {
  const activeExercise = activeExerciseFor(originalExercise, log);
  const setCount = recommendedSets(planDay, activeExercise, exerciseIndex, readinessStatusFor(log.readiness), originalExercise);
  const rows = ensureSetRows(log.exercises[activeExercise.id], setCount);
  if (rows.length > 0 && completedRows(rows) >= rows.length) return "done";
  if (skipReasonForExercise(log, originalExercise.id)) return "skipped";
  return "pending";
}

function areDayExercisesComplete(planDay: PlanDay, log: DayLog) {
  const exercises = scheduledExercisesForDay(planDay, log);
  const requiredExercises = exercises.filter(
    (exercise) => exercisePriorityFor(exercise, planDay) !== "optional",
  );
  if (!requiredExercises.length) return false;

  return requiredExercises.every((originalExercise) => {
    const exerciseIndex = exercises.indexOf(originalExercise);
    return moveStatusForExercise(planDay, log, originalExercise, exerciseIndex) === "done";
  });
}

function dayStatusForDay(planDay: PlanDay, log: DayLog): DayStatus {
  if (isRestDay(planDay)) return planDay.iso <= isoFromDate(new Date()) ? "complete" : "incomplete";
  if (log.daySkipReason) return "skipped";
  const exercises = scheduledExercisesForDay(planDay, log);
  if (!exercises.length) return log.completed ? "complete" : "incomplete";

  const statuses = exercises.map((exercise, index) =>
    ({
      priority: exercisePriorityFor(exercise, planDay),
      status: moveStatusForExercise(planDay, log, exercise, index),
    }),
  );
  const requiredStatuses = statuses.filter((item) => item.priority !== "optional");
  const hasSkipped = requiredStatuses.some((item) => item.status === "skipped");
  const hasPending = requiredStatuses.some((item) => item.status === "pending");
  const everyDone = requiredStatuses.length > 0 && requiredStatuses.every((item) => item.status === "done");

  if (everyDone || (log.completed && !hasSkipped)) return "complete";
  if (hasSkipped && !hasPending) return "finished-with-skips";
  return "incomplete";
}

function withAutomaticDayCompletion(planDay: PlanDay, log: DayLog) {
  if (isRestDay(planDay)) return { ...log, completed: planDay.iso <= isoFromDate(new Date()), daySkipReason: undefined };
  if (log.daySkipReason) return { ...log, completed: false };
  if (!planDay.session.exerciseIds.length) {
    const allTasksDone =
      planDay.session.tasks.length > 0 &&
      planDay.session.tasks.every((task) => Boolean(log.tasks[task]));
    return {
      ...log,
      completed: planDay.session.tasks.length > 0 ? allTasksDone : log.completed,
    };
  }
  return {
    ...log,
    completed: areDayExercisesComplete(planDay, log),
  };
}

function isPlanDayComplete(planDay: PlanDay, log: DayLog) {
  return dayStatusForDay(planDay, log) === "complete";
}

function isRestDay(planDay: PlanDay) {
  return planDay.session.type === "recovery" && planDay.session.exerciseIds.length === 0;
}

/** Future dated classes and alternating lifts may be planned, not attended early. */
function completionIsFuture(planDay: PlanDay, today: string) {
  return planDay.iso > today && (progressive(planDay.session) || planDay.session.code === "ROOM" || ["trial", "class"].includes(planDay.session.connected?.kind ?? ""));
}

function allowsDayEdit(planDay: PlanDay | undefined, log: DayLog, today: string) {
  return !planDay || !completionIsFuture(planDay, today)
    || (!log.completed && !Object.values(log.exercises).some(rows => rows.some(set => set.done)));
}

/**
 * Close tracking gaps only after their calendar day has ended.
 *
 * The routine is deliberately idempotent: opening the app many times returns the same store after
 * the first reconciliation. Completed sets and deliberate skip reasons remain untouched. If a
 * workout was partly completed, only its unresolved moves become skipped; if nothing was recorded,
 * the whole day becomes skipped. Missing weights are recorded as forgotten and remain excluded from
 * every average instead of being converted to zero or copied from a nearby date.
 */
function reconcilePastTracking(
  planDays: PlanDay[],
  store: TrackerStore,
  currentDate: string,
): TrackerStore {
  const currentIndex = planDays.findIndex((day) => day.iso === currentDate);
  const pastDayCount =
    currentIndex >= 0
      ? currentIndex
      : currentDate > (planDays.at(-1)?.iso ?? currentDate)
        ? planDays.length
        : 0;
  if (pastDayCount <= 0) return store;

  let nextDays = store.days;
  let nextMetrics = store.metrics;
  let daysChanged = false;
  let metricsChanged = false;

  const coachedDays = coachedDaysForStore(planDays, store);
  for (const rawDay of planDays.slice(0, pastDayCount)) {
    const metric = normalizeMetricLogShape(nextMetrics[rawDay.iso]);
    if (weightKgFromMetric(metric) === null && !metric.weightForgotten) {
      if (!metricsChanged) nextMetrics = { ...nextMetrics };
      metricsChanged = true;
      nextMetrics[rawDay.iso] = { ...metric, weightForgotten: true };
    }

    const planDay = coachedDays[rawDay.index];
    const log = normalizeDayLog(nextDays[rawDay.iso]);
    if (isRestDay(planDay)) {
      const next = { ...log, completed: true, daySkipReason: undefined, sessionSnapshot: log.sessionSnapshot ?? planDay.session };
      if (!sameData(next, log)) {
        if (!daysChanged) nextDays = { ...nextDays };
        daysChanged = true;
        nextDays[rawDay.iso] = next;
      }
      continue;
    }
    if (log.daySkipReason) continue;

    const exercises = scheduledExercisesForDay(planDay, log);
    let nextLog = log;

    if (exercises.length > 0) {
      const statuses = exercises.map((exercise, index) =>
        moveStatusForExercise(planDay, log, exercise, index),
      );
      const pendingExercises = exercises.filter((_exercise, index) => statuses[index] === "pending");
      if (pendingExercises.length === 0) continue;

      const hasRecordedWork =
        statuses.some((status) => status !== "pending") ||
        Object.values(log.tasks).some(Boolean);
      nextLog = hasRecordedWork
        ? pendingExercises.reduce(
            (currentLog, exercise) => skipPlanMove(planDay, currentLog, exercise.id, "forgotten"),
            log,
          )
        : skipPlanDay(planDay, log, "forgotten");
    } else if (dayStatusForDay(planDay, log) === "incomplete") {
      nextLog = skipPlanDay(planDay, log, "forgotten");
    }

    if (!sameData(nextLog, log)) {
      if (!daysChanged) nextDays = { ...nextDays };
      daysChanged = true;
      nextDays[rawDay.iso] = { ...nextLog, trainingWeek: coachingWeek(planDay),
        ...(progressive(planDay.session) ? { sessionSnapshot: log.sessionSnapshot ?? planDay.session } : {}) };
    }
  }

  return daysChanged || metricsChanged
    ? { ...store, days: nextDays, metrics: nextMetrics }
    : store;
}

// "Mark Complete" intentionally fills every move and task for that day. This keeps the top-level
// day status and per-move checkmarks synchronized in both Today and Gym Mode.
function completePlanDay(planDay: PlanDay, log: DayLog) {
  const normalizedLog = normalizeDayLog(log);
  const exercises = scheduledExercisesForDay(planDay, normalizedLog);
  const nextExercises = { ...normalizedLog.exercises };
  const nextSkips = { ...normalizedLog.skips };
  const nextTasks = planDay.session.tasks.reduce<Record<string, boolean>>(
    (tasks, task) => ({
      ...tasks,
      [task]: true,
    }),
    { ...normalizedLog.tasks },
  );

  exercises.forEach((originalExercise, exerciseIndex) => {
    const activeExercise = activeExerciseFor(originalExercise, normalizedLog);
    const setCount = Math.max(
      recommendedSets(planDay, activeExercise, exerciseIndex, readinessStatusFor(normalizedLog.readiness), originalExercise),
      normalizedLog.exercises[activeExercise.id]?.length ?? 0,
    );
    nextExercises[activeExercise.id] = ensureSetRows(
      normalizedLog.exercises[activeExercise.id],
      setCount,
    ).map((row) => ({
      ...row,
      done: true,
    }));
    delete nextSkips[originalExercise.id];
  });

  return {
    ...normalizedLog,
    daySkipReason: undefined,
    completed: true,
    tasks: nextTasks,
    skips: nextSkips,
    exercises: nextExercises,
  };
}

function dayStatusLabel(status: DayStatus) {
  return {
    incomplete: "Incomplete",
    complete: "Complete",
    "finished-with-skips": "Finished with skips",
    skipped: "Day skipped",
  }[status];
}

// Gym Mode should begin where the user actually needs attention, not always at exercise one.
function firstUnfinishedMoveIndex(moves: Array<{ isComplete: boolean; isSkipped: boolean }>) {
  const firstOpenIndex = moves.findIndex((move) => !move.isComplete && !move.isSkipped);
  return firstOpenIndex >= 0 ? firstOpenIndex : 0;
}

function nextUnfinishedMoveIndex(
  moves: Array<{ isComplete: boolean; isSkipped: boolean }>,
  currentIndex: number,
  direction: "previous" | "next",
) {
  const step = direction === "next" ? 1 : -1;

  for (
    let index = currentIndex + step;
    index >= 0 && index < moves.length;
    index += step
  ) {
    if (!moves[index].isComplete && !moves[index].isSkipped) return index;
  }

  return currentIndex;
}

// These first-party guides also cover rehearsals that share a movement.
const localGuides: Record<string, string> = {
  "warmup-ramp-home-wall-sit": "wall-sit", "warmup-ramp-home-seated-quad": "seated-quad-extension",
  "seated-knee-extension-warmup": "seated-quad-extension",
  "seated-quad-extension": "seated-quad-extension", "wall-sit": "wall-sit",
  "push-up": "push-up", "glute-bridge": "glute-bridge", "dead-bug": "dead-bug",
};

function ExerciseMedia({
  exercise,
  variant,
}: {
  exercise: Exercise;
  variant: "gym" | "thumb" | "library";
}) {
  // Media starts with inline YouTube because it is the most reliable free demo source. GIFs are
  // user-triggered so the page does not waste mobile data loading every animation at once.
  const [showGif, setShowGif] = useState(false);
  const [gifFailed, setGifFailed] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  useEffect(() => {
    setShowGif(false);
    setGifFailed(false);
    setVideoPlaying(false);
  }, [exercise.id, exercise.youtubeId, exercise.motionDemo?.workoutXId]);
  const guide = localGuides[exercise.id];
  const demo = guide ? { label: "Side view", match: "illustrated", workoutXId: "" } : exercise.motionDemo;
  const canShowGif = Boolean(demo && !gifFailed);
  const isShowingGif = Boolean(canShowGif && showGif);
  // A missing video is not a media frame. GIF-only exercises start with just
  // their button; exercises with neither usable source render nothing here.
  if (!exercise.youtubeId && !canShowGif) return null;
  const className = `exercise-media exercise-media-${variant} ${
    isShowingGif ? "has-gif" : "has-video"
  }`;

  return (
    <div
      className={`exercise-media-shell exercise-media-shell-${variant} ${
        isShowingGif ? "showing-gif" : exercise.youtubeId ? "showing-video" : "controls-only"
      }`}
    >
      {isShowingGif && demo ? (
        <div className={className}>
          <img
            className="exercise-gif"
            src={guide ? `/guides/${guide}.gif` : workoutXGifUrl(demo.workoutXId)}
            alt={`${exercise.name}: ${demo.label} animated demonstration`}
            loading={variant === "gym" ? "eager" : "lazy"}
            decoding="async"
            onError={() => {
              setGifFailed(true);
              setShowGif(false);
            }}
          />
        </div>
      ) : exercise.youtubeId ? (
        <div className={className}>
          {videoPlaying ? <iframe
            key={`${exercise.id}-${exercise.youtubeId}`}
            title={`${exercise.name} YouTube demo`}
            src={`${youtubeEmbedUrl(exercise.youtubeId)}&autoplay=1`}
            loading={variant === "gym" ? "eager" : "lazy"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          /> : (
            <button className="video-poster" type="button"
              aria-label={`Play ${exercise.name} video here`}
              onClick={() => setVideoPlaying(true)}>
              <img key={exercise.youtubeId} src={`https://i.ytimg.com/vi/${exercise.youtubeId}/hqdefault.jpg`}
                onError={event => {
                  const img = event.currentTarget;
                  if (guide && !img.src.endsWith("/guides/" + guide + ".png")) img.src = "/guides/" + guide + ".png";
                  else img.hidden = true;
                }} alt="" loading="lazy" decoding="async" />
              <span className="video-play-icon"><Icon name="play" size={28} /></span>
            </button>
          )}
        </div>
      ) : null}

      {canShowGif && demo && (
        <div className="gif-controls">
          <button
            className={`gif-toggle-button ${isShowingGif ? "active" : ""}`}
            type="button"
            onClick={() => setShowGif((current) => !current)}
            aria-pressed={isShowingGif}
          >
            <Icon name={isShowingGif ? "video" : "activity"} size={14} />
            {isShowingGif ? (exercise.youtubeId ? "Show YouTube" : "Hide GIF") : "Show GIF"}
          </button>
          <span>{guide ? "Form guide" : demo.match === "exact" ? "Exact demo" : "Reference demo"}</span>
        </div>
      )}
    </div>
  );
}

function ExerciseMediaLinks({
  exercise,
  compact = false,
}: {
  exercise: Exercise;
  compact?: boolean;
}) {
  if (!exercise.youtubeId) return null;

  return (
    <div className={`media-actions ${compact ? "compact-media-actions" : ""}`}>
      <a href={youtubeUrl(exercise.youtubeId)} target="_blank" rel="noreferrer">
        <Icon name="video" size={14} /> YouTube
      </a>
    </div>
  );
}

// The same labeled fields serve Gym and exercise details. On phones CSS places
// them below the target, avoiding a desktop-width table or unlabeled inputs.
function SetLoadFields({ exercise, set, setIndex, onChange, previous }: {
  exercise: Exercise;
  set: SetLog;
  setIndex: number;
  onChange: (id: string, index: number, field: keyof SetLog, value: string | boolean | undefined) => void;
  previous?: SetLog;
}) {
  // A label may own the input, not the separate copy command. Unique IDs also
  // keep the Today, Gym and detail-sheet fields associated correctly.
  const weightInputId = useId();
  return <div className="set-inputs">
    {tracksWeight(exercise) && <div className="set-field set-weight">
      <label className="set-field-label" htmlFor={weightInputId}>{exercise.id.startsWith("mi6-") ? "Stack (lbs)" : "Weight (lbs)"}</label>
      <input id={weightInputId} inputMode="decimal" value={set.weight} placeholder="lbs"
        onChange={(event) => onChange(exercise.id, setIndex, "weight", event.target.value)}
        aria-label={`${exercise.name} set ${setIndex + 1} weight in pounds`} />
      {previous?.done && Number.isFinite(Number(previous.weight.replace(",", "."))) && Number(previous.weight.replace(",", ".")) > 0 && (
        <button className="copy-previous-load" type="button" title="Copy this previous set's weight only"
          onClick={() => onChange(exercise.id, setIndex, "weight", previous.weight)}
          aria-label={`Copy ${previous.weight} pounds to ${exercise.name} set ${setIndex + 1}`}>
          Last: {previous.weight} lb
        </button>
      )}
    </div>}
    <label className="set-field set-reps">
      <span className="set-field-label">{performanceUnit(exercise) === "hold seconds" ? "Hold (seconds)" : "Reps"}</span>
      <input inputMode="numeric" value={set.reps} placeholder={performanceUnit(exercise) === "hold seconds" ? "sec" : "reps"}
        onChange={(event) => onChange(exercise.id, setIndex, "reps", event.target.value)}
        aria-label={`${exercise.name} set ${setIndex + 1} ${performanceUnit(exercise)}`} />
    </label>
    <label className="set-field set-effort">
      <span className="set-field-label">Feel</span>
      <select className={`effort-select effort-${set.effort ?? "unset"}`} value={set.effort ?? ""}
        onChange={(event) => onChange(exercise.id, setIndex, "effort", event.target.value || undefined)}
        aria-label={`${exercise.name} set ${setIndex + 1} feel`}>
        <option value="">Feel</option>
        {effortOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
  </div>;
}

// Modern browsers can cross-fade substantial screen changes without a routing library. The
// feature is progressive: older browsers and people who request reduced motion get the immediate
// state update they already expect.
function runViewTransition(update: () => void) {
  const transitionDocument = document as Document & {
    startViewTransition?: (callback: () => void) => unknown;
  };
  if (
    !transitionDocument.startViewTransition ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  transitionDocument.startViewTransition(update);
}

// The test suite uses the same calculations as the interface, exercising complete
// 26-week plans and saved progress without duplicating the coaching logic.
export {
  buildPlanDays, emptyStore, normalizeDayLog, normalizeStore, completePlanDay, roomSession, canChooseRoom, weeklyWins, trainingStreak,
  connectedPlanDays, coachPlanDays, importCoachHistory, isRestDay, allowsDayEdit, sharedFoodEvidence,
  withTrainingWeek, earnedTrainingWeekForDay, scheduledExercisesForDay,
  recommendedSets, targetForExercise, dayStatusForDay, firstUnfinishedMoveIndex,
  nextUnfinishedMoveIndex, proteinReferenceFromMetrics, weightTrendSignalFor,
  adaptiveDietCoachForDay, recentTrainingAdherenceFor, weightChartModel,
  weightKgFromMetric, isWeightForgotten, weightWeekSummary, reconcilePastTracking,
  smartPortionAdviceForMeal, baseDietRecipeFor, smartLoadSuggestion,
  closestProgramDate, resolveGymDay, skipPlanDay, skipPlanMove, reopenPlanDay, reopenPlanMove,
  moveStatusForExercise, withAutomaticDayCompletion, isPlanDayComplete,
  activeExerciseFor, locationGuideForExercise, swapOptionsFor, ExerciseMedia, exerciseMap, exerciseHistoryFor,
  resetProgress, trainingProgressFor, trainingWeekForEdit, coachedDaysForStore, monthlyCheckInForDay, chooseInitialSyncedStore,
  dietRecipes, weeklyDietMealMap,
  savedMealOverrides, normalizeDietDayLog, moveLoadGuidance, fuelForProjectedDay, blockSummary,
};

export default function Home() {
  // There are four day concepts on purpose:
  // calendarDate is the device's unclamped date used to close yesterday (including after Week 26),
  // currentProgramDate is today (or the first date of a future start),
  // selectedDate is the browsable workout day in Today/Week/Progress/Library,
  // selectedDietDate is the browsable diet day.
  const [calendarDate, setCalendarDate] = useState(() => isoFromDate(new Date()));
  const [store, setStore] = useState<TrackerStore>(() => loadStore());
  const currentProgramDate = closestProgramDate(dateFromIso(calendarDate), store.program.startedOn);
  const basePlanDays = useMemo(() => buildPlanDays(store.program.startedOn, calendarDate), [store.program.startedOn, calendarDate]);
  const [selectedDate, setSelectedDate] = useState(() => currentProgramDate);
  const [resetError, setResetError] = useState("");
  const [openResetRequested, setOpenResetRequested] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [localSaveError, setLocalSaveError] = useState("");
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [syncRevision, setSyncRevision] = useState(0);
  const [session, setSession] = useState<Session | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>(
    supabaseConfigError ? "error" : isSupabaseConfigured ? "signed-out" : "local-only",
  );
  const [cloudError, setCloudError] = useState(supabaseConfigError);
  const [cloudReadyForUser, setCloudReadyForUser] = useState<string | null>(null);
  const [authResolved, setAuthResolved] = useState(!isSupabaseConfigured);
  const [lastCloudSyncedAt, setLastCloudSyncedAt] = useState<string | null>(
    () => formatClock(loadStoreMeta().lastCloudSyncedAt),
  );
  // Coach Hub is the product home so the first screen gives a balanced workout, nutrition,
  // weigh-in, and sync overview. Today remains the primary workspace after entering Workout.
  const [appMode, setAppMode] = useState<AppMode>("hub");
  const [activeSection, setActiveSection] = useState<AppSection>("today");
  const viewScrollPositions = useRef<Record<string, number>>({});
  const [selectedDietDate, setSelectedDietDate] = useState(() => currentProgramDate);
  const [openDietSwapSlot, setOpenDietSwapSlot] = useState<DietMealSlot | null>(null);
  const [openDietHowToSlot, setOpenDietHowToSlot] = useState<DietMealSlot | null>(null);
  const [gymExerciseIndex, setGymExerciseIndex] = useState(0);
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [librarySearch, setLibrarySearch] = useState("");
  const [detailExerciseId, setDetailExerciseId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"log" | "technique" | "swap" | "history">("log");
  const [accountRequested, setAccountRequested] = useState(false);
  useEffect(() => {
    if (appMode === "hub" && accountRequested) {
      document.getElementById("coach-account")?.scrollIntoView({ block: "start", behavior: "instant" });
      setAccountRequested(false);
    }
  }, [appMode, accountRequested]);
  const [mealTab, setMealTab] = useState<"ingredients" | "cook" | "portion">("cook");
  const [expandedTodayMoveId, setExpandedTodayMoveId] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [undoAction, setUndoAction] = useState<({
    date: string; label: string; resetId: string; owner: string | null;
  } & ({ kind: "workout"; before: DayLog; after: DayLog } | {
    kind: "meal"; before: DietDayLog; after: DietDayLog;
  })) | null>(null);
  const [skipRequest, setSkipRequest] = useState<SkipRequest | null>(null);
  const [gymStartedAt, setGymStartedAt] = useState<number | null>(null);
  const [timerNow, setTimerNow] = useState(() => Date.now());
  const [restTimer, setRestTimer] = useState<{
    endAt: number;
    totalSeconds: number;
    label: string;
  } | null>(null);
  const [achievementMoment, setAchievementMoment] = useState<string | null>(null);
  const [initialSyncBaseline] = useState(() => {
    const userId = loadStoreMeta().lastUserId;
    return { userId, store: userId ? readStoredProgress(syncBaseKey(userId)) : null };
  });
  const latestStoreRef = useRef(store);
  // Each open tab retains its own last accepted baseline. Reading a shared
  // localStorage baseline on every save could mistake another tab's work for
  // deletions made by this tab.
  const syncBaselineRef = useRef(initialSyncBaseline);
  const lastAutoAlignedDateRef = useRef(currentProgramDate);
  const firstLocalSaveRef = useRef(true);
  const suppressLocalChangeMetaRef = useRef(false);
  const activeUserIdRef = useRef<string | null>(null);
  const cloudQueueRef = useRef<Promise<void>>(Promise.resolve());
  const earnedAchievementSnapshotRef = useRef<string | null>(null);
  const ownerProgramReady = Boolean(session && cloudReadyForUser === session.user.id);
  const sharedProgramSynced = ownerProgramReady &&
    syncBaselineRef.current.userId === session?.user.id &&
    sameData(syncBaselineRef.current.store?.program, store.program);
  const momentum = useMomentum(session?.user.id ?? null, ownerProgramReady ? store.program : null, sharedProgramSynced, calendarDate);
  const migrationReady = ownerProgramReady && momentum.access === "allowed" && Boolean(momentum.data);
  const migratedStore = useMemo(() => migrationReady && momentum.data
    ? importCoachHistory(store, momentum.data, calendarDate) : store,
    [store, migrationReady, momentum.data, calendarDate]);
  const preCoachDays = useMemo(() => connectedPlanDays(basePlanDays, momentum.access === "allowed" ? momentum.data : null, migratedStore.days, calendarDate),
    [basePlanDays, momentum.data, momentum.access, migratedStore.days, calendarDate]);
  const scheduledDays = useMemo(() => coachPlanDays(preCoachDays, migratedStore.coaching, migratedStore.days, calendarDate),
    [preCoachDays, migratedStore.coaching, migratedStore.days, calendarDate]);
  // Preview on this device until the first entry. Don't freeze an untouched
  // schedule or carry the choice across a reset, midnight or account switch.
  const [roomPreview, setRoomPreview] = useState("");
  const roomKey = [session?.user.id, store.program.resetId, calendarDate].join(":");
  const scheduledToday = scheduledDays.find(day => day.iso === calendarDate);
  const roomAvailable = scheduledToday && canChooseRoom(scheduledToday, normalizeDayLog(migratedStore.days[calendarDate]), calendarDate);
  const previewRoom = roomAvailable && roomPreview === roomKey;
  const planDays = useMemo(() => previewRoom ? scheduledDays.map(day =>
    day.iso === calendarDate ? { ...day, session: roomSession } : day) : scheduledDays,
    [scheduledDays, previewRoom, calendarDate]);
  useEffect(() => {
    if (migrationReady && momentum.data) setStore(current => importCoachHistory(current, momentum.data!, calendarDate));
  }, [migrationReady, momentum.data, calendarDate]);

  useEffect(() => {
    // Each app tab keeps its own scroll position. Entering Gym after browsing a
    // long Today list starts at Gym's header, while returning to Today restores
    // the user's place without mixing the two screens' scroll offsets.
    const view = appMode === "workout" ? `workout:${activeSection}` : appMode;
    window.scrollTo({ top: viewScrollPositions.current[view] ?? 0, behavior: "instant" });
    const rememberScroll = () => { viewScrollPositions.current[view] = window.scrollY; };
    window.addEventListener("scroll", rememberScroll, { passive: true });
    return () => window.removeEventListener("scroll", rememberScroll);
  }, [appMode, activeSection]);

  useEffect(() => {
    // On iPhone Home Screen apps, the app may stay suspended overnight. When it wakes or regains
    // focus, this effect realigns the landing day to the current program date.
    setIsHydrated(true);

    const alignWithCurrentProgramDate = () => {
      setCalendarDate(isoFromDate(new Date()));
      const nextProgramDate = closestProgramDate(new Date(), latestStoreRef.current.program.startedOn);
      if (lastAutoAlignedDateRef.current === nextProgramDate) return;

      lastAutoAlignedDateRef.current = nextProgramDate;
      setSelectedDate(nextProgramDate);
      setSelectedDietDate(nextProgramDate);
      setActiveSection("today");
    };

    const alignWhenVisible = () => {
      if (document.visibilityState === "visible") alignWithCurrentProgramDate();
    };

    window.addEventListener("focus", alignWithCurrentProgramDate);
    document.addEventListener("visibilitychange", alignWhenVisible);
    const dayTimer = window.setInterval(alignWithCurrentProgramDate, 60_000);

    return () => {
      window.removeEventListener("focus", alignWithCurrentProgramDate);
      document.removeEventListener("visibilitychange", alignWhenVisible);
      window.clearInterval(dayTimer);
    };
  }, []);

  useEffect(() => {
    // Account restoration or a reset on another device can replace the start
    // date without changing today's date. Re-align both calendars in that case.
    lastAutoAlignedDateRef.current = currentProgramDate;
    setSelectedDate(currentProgramDate);
    setSelectedDietDate(currentProgramDate);
    setDetailExerciseId(null);
    setSkipRequest(null);
    setGymExerciseIndex(0);
    setGymStartedAt(null);
    setRestTimer(null);
    viewScrollPositions.current = {};
    earnedAchievementSnapshotRef.current = null;
  }, [store.program.resetId, store.program.startedOn]);

  useEffect(() => {
    // Changing the browsed workout day should close detail UI from the previous day so the user
    // never edits the wrong set by accident.
    setDetailExerciseId(null);
    setSkipRequest(null);
    setExpandedTodayMoveId(null);
    setUndoAction(null);
  }, [selectedDate]);

  useEffect(() => { setUndoAction(null); }, [session?.user.id, store.program.resetId]);

  useEffect(() => {
    // Safari's visual viewport shrinks above the software keyboard. Remove the
    // fixed dock/action chrome while typing so it cannot cover the input or Done.
    const viewport = window.visualViewport;
    let fullHeight = window.innerHeight;
    const update = () => {
      const element = document.activeElement;
      const editing = element instanceof HTMLElement && element.matches("input, textarea, select");
      if (!editing) fullHeight = window.innerHeight;
      setKeyboardOpen(Boolean(editing && viewport && fullHeight - viewport.height > 140));
    };
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);

  useEffect(() => {
    // Diet panels are day-specific. Closing them on day change avoids showing a swap panel for the
    // previous day's recipe.
    setOpenDietSwapSlot(null);
    setOpenDietHowToSlot(null);
    setUndoAction(null);
  }, [selectedDietDate]);

  useEffect(() => {
    // Modal sheets lock background scrolling and support Escape on desktop. Mobile users get the
    // same close behavior through visible close buttons.
    if ((!detailExerciseId && !skipRequest) || typeof window === "undefined") return undefined;

    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.querySelector<HTMLElement>(skipRequest ? ".skip-sheet" : ".exercise-detail-sheet");
    const focusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, iframe, [tabindex="0"]',
    ) ?? []).filter((element) => element.getClientRects().length > 0);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        const items = focusable();
        const first = items[0];
        const last = items.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
          event.preventDefault(); first.focus();
        }
        return;
      }
      if (event.key !== "Escape") return;
      setDetailExerciseId(null);
      setSkipRequest(null);
    };

    document.body.style.overflow = "hidden";
    focusable()[0]?.focus({ preventScroll: true });
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [detailExerciseId, skipRequest]);

  useEffect(() => {
    // Keep a ref pointing at the newest store so delayed async callbacks save the latest state,
    // not the state that existed when the timeout or request was created.
    latestStoreRef.current = store;
  }, [store]);

  useEffect(() => {
    // Other tabs share localStorage. Adopt a newer reset immediately, rather
    // than letting a stale tab overwrite the fresh device copy before cloud sync.
    const acceptTabReset = (event: StorageEvent) => {
      const userId = session?.user.id;
      const accountKey = userId ? accountProgressKey(userId) : STORAGE_KEY;
      if (event.key !== accountKey && event.key !== STORAGE_KEY) return;
      if (event.key === STORAGE_KEY && (loadStoreMeta().lastUserId ?? null) !== (userId ?? null)) return;
      if (!event.newValue) return;
      try {
        const incoming = normalizeStore(JSON.parse(event.newValue));
        if (!incoming) return;
        const current = latestStoreRef.current;
        const winner = resolveResetConflict(undefined, current, incoming);
        if (winner?.program.resetId !== incoming.program.resetId || incoming.program.resetId === current.program.resetId) return;
        latestStoreRef.current = incoming;
        setStore(incoming);
      } catch { /* Ignore malformed storage events; keep the last valid copy. */ }
    };
    window.addEventListener("storage", acceptTabReset);
    return () => window.removeEventListener("storage", acceptTabReset);
  }, [session?.user.id]);

  useEffect(() => {
    // Every change saves to localStorage first. This makes the app resilient in gyms with spotty
    // reception and lets Supabase sync happen as an enhancement rather than a hard dependency.
    if (!isHydrated) return;
    const savedAt = nowIso();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      const owner = loadStoreMeta().lastUserId;
      if (owner) window.localStorage.setItem(accountProgressKey(owner), JSON.stringify(store));
      setLocalSaveError("");
    } catch {
      setLocalSaveError("Device saving is unavailable. Keep this screen open until cloud sync succeeds, and check your browser storage.");
      return;
    }

    if (firstLocalSaveRef.current) {
      firstLocalSaveRef.current = false;
    } else if (suppressLocalChangeMetaRef.current) {
      suppressLocalChangeMetaRef.current = false;
    } else {
      const nextMeta = { ...loadStoreMeta(), localUpdatedAt: savedAt };
      saveStoreMeta(nextMeta);
    }

    setLastSavedAt(formatClock(savedAt));
  }, [isHydrated, store]);

  useEffect(() => {
    // This effect owns Supabase auth session discovery. The app can render without Supabase, but if
    // config is present it listens for sign-in/sign-out and lets the sync effects react.
    if (supabaseConfigError) {
      setCloudStatus("error");
      setCloudError(supabaseConfigError);
      return;
    }

    if (!supabase) return;

    let isMounted = true;
    let receivedAuthEvent = false;

    const acceptSession = (nextSession: Session | null) => {
      if (!isMounted) return;
      setAuthResolved(true);
      const nextId = nextSession?.user.id ?? null;
      const changedAccount = activeUserIdRef.current !== nextId;
      activeUserIdRef.current = nextId;
      if (nextId && changedAccount) {
        const meta = loadStoreMeta();
        if (syncBaselineRef.current.userId !== nextId) {
          syncBaselineRef.current = { userId: nextId, store: readStoredProgress(syncBaseKey(nextId)) };
        }
        if (!canClaimLocalProgress(meta.lastUserId, nextId)) {
          try {
            // Preserve a pre-upgrade account copy before replacing the shared
            // display store. A failed backup must not upload it to another user.
            window.localStorage.setItem(accountProgressKey(meta.lastUserId!), JSON.stringify(latestStoreRef.current));
          } catch {
            activeUserIdRef.current = null;
            setCloudStatus("error");
            setCloudError("Could not preserve the previous account's device copy. Check browser storage before switching accounts.");
            return;
          }
          const accountStore = readStoredProgress(accountProgressKey(nextId)) ?? emptyStore();
          latestStoreRef.current = accountStore;
          setStore(accountStore);
        }
        saveStoreMeta(canClaimLocalProgress(meta.lastUserId, nextId)
          ? { ...meta, lastUserId: nextId } : { lastUserId: nextId });
      }
      setSession(nextSession);
      // TOKEN_REFRESHED is the same account: resetting cloud readiness here used
      // to disable autosave until a full reload.
      if (changedAccount) {
        setCloudReadyForUser(null);
        setCloudError("");
        setCloudStatus(nextSession ? "loading" : "signed-out");
      }
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (!isMounted || receivedAuthEvent) return;
      if (error) {
        setAuthResolved(true);
        setCloudStatus("error");
        setCloudError(error.message);
        return;
      }
      acceptSession(data.session);
    }).catch((error: unknown) => {
      if (!isMounted) return;
      setAuthResolved(true);
      setCloudStatus("error");
      setCloudError(error instanceof Error ? error.message : "Could not restore sign-in. Try signing in again.");
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedAuthEvent = true;
      acceptSession(nextSession);
    });

    return () => {
      isMounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    // Debounce typing, then serialize reads and writes. Every save checks the
    // server revision and merges against the last synced baseline for this user.
    if (!supabase || !session?.user.id || !isHydrated) return;
    const userId = session.user.id;
    if (navigator.onLine) setCloudStatus(cloudReadyForUser === userId ? "saving" : "loading");
    let isCancelled = false;
    const isCurrent = () => !isCancelled && activeUserIdRef.current === userId;
    const timer = window.setTimeout(() => {
      cloudQueueRef.current = cloudQueueRef.current.then(async () => {
      if (!isCurrent() || !navigator.onLine) return;
      setCloudStatus(cloudReadyForUser === userId ? "saving" : "loading");
      setCloudError("");
      try {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const { store: cloudStore, updatedAt } = await fetchCloudStore(userId);
          if (!isCurrent()) return;
          const localStore = latestStoreRef.current;
          const baseline = syncBaselineRef.current.userId === userId ? syncBaselineRef.current.store : null;
          const nextStore = baseline
            ? mergeProgressChanges(baseline, localStore, cloudStore)
            : chooseInitialSyncedStore(localStore, cloudStore, loadStoreMeta());
          const cloudUpdatedAt = sameData(nextStore, cloudStore) && updatedAt
            ? updatedAt : await upsertCloudStore(userId, nextStore, updatedAt);
          if (activeUserIdRef.current !== userId) return;
          if (!cloudUpdatedAt) continue;

          // A user may clear or change a field while this write is in flight.
          // Record what actually reached the server, then rebase those newer
          // edits onto it. Discarding the response would resurrect cleared data
          // on the next read because the old baseline would still look unchanged.
          const withPendingEdits = mergeProgressChanges(localStore, latestStoreRef.current, nextStore);
          const hasPendingEdits = !sameData(withPendingEdits, nextStore);
          syncBaselineRef.current = { userId, store: nextStore };
          if (!sameData(latestStoreRef.current, withPendingEdits)) {
            suppressLocalChangeMetaRef.current = true;
            latestStoreRef.current = withPendingEdits;
            setStore(withPendingEdits);
          }
          window.localStorage.setItem(syncBaseKey(userId), JSON.stringify(nextStore));
          const syncedAt = nowIso();
          saveStoreMeta({ ...loadStoreMeta(), cloudUpdatedAt, lastCloudSyncedAt: syncedAt, lastUserId: userId });
          setLastCloudSyncedAt(formatClock(syncedAt));
          setCloudReadyForUser(userId);
          setCloudStatus(hasPendingEdits ? "saving" : "synced");
          return;
        }
        throw new Error("Another device is saving. Your changes are kept locally; retry sync in a moment.");
      } catch (error) {
        if (!isCurrent()) return;
        setCloudStatus("error");
        setCloudError(error instanceof Error ? error.message : "Cloud sync failed.");
      }
      });
    }, 700);
    return () => {
      isCancelled = true;
      window.clearTimeout(timer);
    };
  }, [isHydrated, session?.user.id, store, syncRevision]);

  useEffect(() => {
    // Rollover runs only after account restoration is settled. On a new device this prevents an
    // empty local store from auto-skipping old dates before the real Supabase history arrives.
    if (!isHydrated || !authResolved || (session && !store.coaching.legacyImported && ["checking", "unavailable"].includes(momentum.access))) return;
    const userId = session?.user.id ?? null;
    const hasAccountSnapshot =
      !userId ||
      cloudReadyForUser === userId ||
      (syncBaselineRef.current.userId === userId && Boolean(syncBaselineRef.current.store));
    if (!hasAccountSnapshot) return;

    setStore((current) => reconcilePastTracking(planDays,
      migrationReady && momentum.data ? importCoachHistory(current, momentum.data, calendarDate) : current, calendarDate));
  }, [authResolved, calendarDate, cloudReadyForUser, isHydrated, planDays, session?.user.id, momentum.access]);

  useEffect(() => {
    const refresh = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine && document.visibilityState === "visible") setSyncRevision((value) => value + 1);
    };
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    // Refresh while visible to pick up progress saved on a second device.
    const interval = window.setInterval(refresh, 30_000);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    // The custom service worker makes the installed PWA refresh itself after deploys. Without this,
    // iPhone Home Screen apps can keep serving an old bundle and look broken after an update.
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      let shouldReloadForUpdate = true;

      const reloadOnceForUpdate = (version: string) => {
        if (!shouldReloadForUpdate) return;
        const key = "recomp-gym-console-sw-refresh";
        try {
          if (window.sessionStorage.getItem(key) === version) return;
          window.sessionStorage.setItem(key, version);
        } catch {
          return; // Avoid an automatic reload loop when browser storage is blocked.
        }
        shouldReloadForUpdate = false;
        window.location.reload();
      };
      const reloadForController = () => reloadOnceForUpdate("controller");
      const reloadForVersion = (event: MessageEvent) => {
        if (event.data?.type === "APP_UPDATED" && typeof event.data.version === "string") {
          reloadOnceForUpdate(event.data.version);
        }
      };

      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          // First activation may reload WebKit while this update is in flight.
          // Offline/cancelled checks must not become unhandled rejections.
          void registration.update().catch(() => undefined);

          if (registration.waiting) {
            registration.waiting.postMessage({ type: "SKIP_WAITING" });
          }

          registration.addEventListener("updatefound", () => {
            const installingWorker = registration.installing;
            if (!installingWorker) return;

            installingWorker.addEventListener("statechange", () => {
              if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                installingWorker.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => undefined);

      navigator.serviceWorker.addEventListener("controllerchange", reloadForController);
      navigator.serviceWorker.addEventListener("message", reloadForVersion);

      return () => {
        shouldReloadForUpdate = false;
        navigator.serviceWorker.removeEventListener("controllerchange", reloadForController);
        navigator.serviceWorker.removeEventListener("message", reloadForVersion);
      };
    }

    return undefined;
  }, []);

  useEffect(() => {
    // Timers are intentionally React-only UI state. They should feel live in Gym Mode, but there is
    // no value in syncing a countdown to Supabase.
    if (!gymStartedAt && !restTimer) return undefined;
    const timerId = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [gymStartedAt, restTimer]);

  // Derived state turns raw saves into the exact view model the UI needs. The render below can stay
  // declarative because all date selection, active swaps, phase targets, and progress percentages
  // are prepared here first.
  const selectedDay =
    planDays.find((day) => day.iso === selectedDate) ?? planDays[0];
  const gymDay = resolveGymDay(planDays, currentProgramDate);
  const threeStart = threeDayStart(store.coaching, currentProgramDate);
  const block = useMemo(() => threeStart ? blockSummary(planDays, store.days, threeStart, currentProgramDate) : null,
    [planDays, store.days, threeStart, currentProgramDate]);
  const railStart = threeStart ?? store.program.startedOn;
  const railIndex = Math.max(0, gymDay.index - (diffDays(railStart, currentProgramDate) % 7));
  const upcomingAlternatingStage = alternatingChoice(store.coaching, currentProgramDate)
    ? planDays.slice(gymDay.index).find(day => day.session.connected?.alternatingStage)?.session.connected?.alternatingStage : undefined;
  const selectedDietDay =
    planDays.find((day) => day.iso === selectedDietDate) ?? gymDay;
  const selectedLog = normalizeDayLog(store.days[selectedDay.iso]);
  const gymLog = normalizeDayLog(store.days[gymDay.iso]);
  const selectedDietLog = normalizeDietDayLog(store.dietDays[selectedDietDay.iso]);
  const currentProgramMetric = normalizeMetricLogShape(store.metrics[currentProgramDate]);
  const coachedPlanDays = useMemo(() => coachedDaysForStore(planDays, store), [planDays, store.days]);
  const trainingProgress = useMemo(() => trainingProgressFor(planDays, store, calendarDate), [planDays, store.days, calendarDate]);
  const coachedPlanDayFor = useCallback((day: PlanDay) => coachedPlanDays[day.index], [coachedPlanDays]);
  const selectedTrainingWeek = coachingWeek(coachedPlanDayFor(selectedDay));
  const gymTrainingWeek = coachingWeek(coachedPlanDayFor(gymDay));
  const selectedCoachDay = withTrainingWeek(selectedDay, selectedTrainingWeek);
  const gymCoachDay = withTrainingWeek(gymDay, gymTrainingWeek);
  const selectedReadinessStatus = readinessStatusFor(selectedLog.readiness);
  const gymReadinessStatus = readinessStatusFor(gymLog.readiness);
  const selectedReadinessCopy = readinessCopy(selectedReadinessStatus);
  const gymReadinessCopy = readinessCopy(gymReadinessStatus);
  const phase = phaseForWeek(selectedTrainingWeek);
  const gymPhase = phaseForWeek(gymTrainingWeek);
  const selectedSessionTime = sessionTimeForDay(selectedCoachDay, selectedLog);
  const selectedSessionTimeDetail = sessionTimeDetailForDay(selectedCoachDay, selectedLog);
  const selectedSessionSummary = sessionSummaryForDay(selectedCoachDay);
  const selectedLocationNote = locationFlowNoteForDay(selectedCoachDay);
  const selectedDietType = (progressive(selectedDietDay.session) || selectedDietDay.session.code === "ROOM") && !fuelForProjectedDay(selectedDietDay, store.days[selectedDietDay.iso]) ? "recovery" : dietDayTypeForPlanDay(selectedDietDay);
  const proteinReference = useMemo(() => proteinReferenceFromMetrics(planDays, store.metrics, gymDay.index),
    [planDays, store.metrics, gymDay.index]);
  // Archived private logs remain food evidence during migration; the shared
  // calendar, not a separate private attendance counter, now supplies fuel days.
  const prepJourney = momentum.data ? momentumJourney(momentum.data) : null;
  const prepSlots = prepJourney ? momentumSlots(prepJourney) : [];
  const nutritionWeights: WeightEvidence[] = Object.entries(store.metrics).flatMap(([date, metric]) => {
    const kg = weightKgFromMetric(normalizeMetricLogShape(metric));
    return kg === null ? [] : [{ date, kg }];
  });
  const currentNutritionPlan = nutritionPlanFor(store.nutrition, calendarDate);
  const currentNutritionProfile = nutritionProfileFor(store.nutrition, calendarDate);
  const nutritionReference = nutritionReferenceFor(nutritionWeights, calendarDate, currentNutritionPlan?.referenceWeightKg ?? currentNutritionProfile?.startWeightKg ?? 0);
  const prepContextForDate = (date: string): PrepContext => {
    const slots = prepSlots.filter((slot) => slot.date === date && !slot.legacy);
    const workout = store.days[date];
    const privateActual = Boolean(!store.coaching.legacyImported && prepJourney && slots.some(slot => {
      const log = prepJourney.logs[slot.id];
      return log && (log.plannedActivity?.startsWith("strength") || log.plannedActivity === "boxing")
        && (log.outcome === "planned" || log.outcome === "modified" || Object.values(log.sets).some(set => set.done) || Number(log.minutes) > 0);
    }));
    const planned = planDays.find(day => day.iso === date);
    const homeFrom = !planned && homeProjectionStart(store.coaching);
    const outsideCalendarTraining = !planned && Boolean(homeFrom && date >= homeFrom &&
      ["class", "strength-a", "strength-b", "strength-c"].includes(coachActivity(store.coaching, store.program.startedOn, date).activity));
    const training = planned ? fuelForProjectedDay(planned, workout, privateActual)
      : trainingFuelDay(outsideCalendarTraining, privateActual, Boolean(workout?.daySkipReason));
    return {
      training,
      weightKg: proteinReference.weight,
      // Only uncooked live contexts receive the practical recipe revision.
      // Prepared batches carry their own older/newer context snapshots.
      portionVersion: 2,
      nutrition: nutritionBudgetFor(store.nutrition, date, training, date >= calendarDate && nutritionReference > 0 ? nutritionReference : undefined),
    };
  };
  const nutritionFoodForDate = (date: string) => sharedFoodEvidence(store, momentum.data, date);
  const nutritionEvidence: ReviewEvidence = {
    weights: nutritionWeights,
    food: Object.fromEntries(Array.from({ length: 21 }, (_, i) => { const date = addDays(calendarDate, i - 21); return [date, nutritionFoodForDate(date)]; })),
    trainingForDate: date => prepContextForDate(date).training,
    recoveryConcern: Object.entries(store.days).some(([date, log]) => date >= addDays(calendarDate, -6) && date <= calendarDate && readinessStatusFor(normalizeDayLog(log).readiness) === "red")
      || Boolean(prepJourney && momentumSlots(prepJourney).some(slot => slot.date >= addDays(calendarDate, -6) && slot.date <= calendarDate && prepJourney.logs[slot.id]?.readiness?.dizzy)),
  };
  const todayFood = nutritionFoodForDate(calendarDate);
  const nutritionMenu = todayFood.complete ? { calories: todayFood.calories!, protein: todayFood.protein! }
    : prepBatch(store.mealPrep, calendarDate < store.mealPrep.startedOn ? store.mealPrep.startedOn : calendarDate, prepContextForDate).servings
      .filter(row => row.date === (calendarDate < store.mealPrep.startedOn ? store.mealPrep.startedOn : calendarDate))
      .reduce((sum, row) => {
        const log = normalizeDietDayLog(store.dietDays[row.date]);
        const saved = log.meals[row.slot] ? log.portions?.[row.slot] : undefined;
        return { calories: sum.calories + (saved?.calories ?? row.serving.calories), protein: sum.protein + (saved?.protein ?? row.serving.protein) };
      }, { calories: 0, protein: 0 });
  const prepOverridesForDiet = (date: string, log: DietDayLog) => savedMealOverrides(
    date, store.mealPrep, { ...log, eaten: log.meals }, weeklyDietMealMap[dayName(date) as PlanWeekday],
  );
  const selectedPrepBatch = prepBatch(store.mealPrep, selectedDietDay.iso < store.mealPrep.startedOn ? store.mealPrep.startedOn : selectedDietDay.iso, prepContextForDate);
  const plannedPrepServings = selectedPrepBatch.servings.filter((row) => row.date === selectedDietDay.iso);
  const selectedPrepTotals = plannedPrepServings.reduce((total, row) => {
    const recorded = selectedDietLog.meals[row.slot] && selectedDietLog.portions?.[row.slot];
    const plate = recorded || row.serving;
    return {
      calories: total.calories + plate.calories, protein: total.protein + plate.protein,
      loggedEnergy: total.loggedEnergy + (recorded ? recorded.calories : 0),
      loggedProtein: total.loggedProtein + (recorded ? recorded.protein : 0),
      missing: total.missing || Boolean(selectedDietLog.meals[row.slot] && !recorded),
    };
  }, { calories: 0, protein: 0, loggedEnergy: 0, loggedProtein: 0, missing: false });
  const usesBatchMenu = selectedDietDay.iso >= store.mealPrep.startedOn;
  const selectedDietTarget = personalizedDietTarget(
    selectedDietType,
    store.settings,
    proteinReference.weight,
  );
  const gymDietType = (progressive(gymDay.session) || gymDay.session.code === "ROOM") && !fuelForProjectedDay(gymDay, store.days[gymDay.iso]) ? "recovery" : dietDayTypeForPlanDay(gymDay);
  const gymDietTarget = personalizedDietTarget(
    gymDietType,
    store.settings,
    proteinReference.weight,
  );
  const selectedMealContext = prepContextForDate(selectedDietDay.iso);
  const selectedDietCoachNote = !usesBatchMenu ? dietCoachNoteForDay(selectedDietDay)
    : !selectedMealContext.training
      ? "Keep regular meals and protein on recovery days. No extra food cuts for missed training."
      : classFuel(store.coaching, selectedDietDay.iso)?.detail
        ?? "For an evening lift, eat lunch as planned, have the snack 1-3 hours before training, then dinner afterwards.";
  const selectedDietAccent = selectedDietDay.session.accent;
  const selectedDietWorkoutLog = normalizeDayLog(store.days[selectedDietDay.iso]);
  const selectedDietReadinessStatus = readinessStatusFor(selectedDietWorkoutLog.readiness);
  const dietAnalysisIndex = Math.min(selectedDietDay.index, gymDay.index);
  const adaptiveDietCoach = useMemo(() => adaptiveDietCoachForDay({
    planDays,
    store,
    planDay: selectedDietDay,
    proteinReference,
    readinessStatus: selectedDietReadinessStatus,
    analysisIndex: dietAnalysisIndex,
  }), [planDays, store.days, store.metrics, store.settings, selectedDietDay, proteinReference, selectedDietReadinessStatus, dietAnalysisIndex]);
  const selectedExercises = scheduledExercisesForDay(selectedCoachDay, selectedLog);
  const gymExercises = scheduledExercisesForDay(gymCoachDay, gymLog);
  const selectedDayStatus = dayStatusForDay(selectedCoachDay, selectedLog);
  const gymDayStatus = dayStatusForDay(gymCoachDay, gymLog);
  const selectedDayComplete = selectedDayStatus === "complete";
  const selectedDayStatusText = dayStatusLabel(selectedDayStatus);
  const selectedCompletionButtonLabel =
    selectedDayStatus === "complete" ? "Completed" : "Mark Complete";
  const gymSessionSummary = sessionSummaryForDay(gymCoachDay);
  const gymSessionTime = sessionTimeForDay(gymCoachDay, gymLog);
  const gymSessionTimeDetail = sessionTimeDetailForDay(gymCoachDay, gymLog);
  const gymElapsedSeconds = gymStartedAt ? Math.round((timerNow - gymStartedAt) / 1000) : 0;
  const restSecondsLeft = restTimer
    ? Math.max(0, Math.ceil((restTimer.endAt - timerNow) / 1000))
    : 0;
  const restProgressPercent = restTimer
    ? Math.max(0, Math.min(100, Math.round((restSecondsLeft / restTimer.totalSeconds) * 100)))
    : 0;
  const currentWeekStartIndex = Math.floor(selectedDay.index / 7) * 7;
  const currentWeekDays = planDays.slice(currentWeekStartIndex, currentWeekStartIndex + 7);
  const selectedWeekStart = planDays[currentWeekStartIndex]?.iso ?? selectedDay.iso;
  const dietWeekStartIndex = Math.floor(selectedDietDay.index / 7) * 7;
  const currentDietWeekDays = useMemo(() => planDays.slice(dietWeekStartIndex, dietWeekStartIndex + 7),
    [planDays, dietWeekStartIndex]);
  const selectedDietWeekStart = planDays[dietWeekStartIndex]?.iso ?? selectedDietDay.iso;
  const weekOptions = useMemo(
    () =>
      Array.from({ length: Math.ceil(planDays.length / 7) }, (_, weekIndex) => {
        const firstDay = planDays[weekIndex * 7];
        const lastDay = planDays[Math.min(weekIndex * 7 + 6, planDays.length - 1)];
        return {
          value: firstDay.iso,
          label: `Week ${weekIndex + 1}`,
          detail: `${formatDate(firstDay.iso, "short")} - ${formatDate(lastDay.iso, "short")}`,
        };
      }),
    [planDays],
  );
  const dietMealRows = dietMealSlots.map((slot) => {
    const baseRecipe = baseDietRecipeFor(selectedDietDay, slot.id);
    const activeRecipe = activeDietRecipeFor(selectedDietDay, selectedDietLog, slot.id);
    return {
      slot: slot.id,
      label: slot.label,
      timing: dietTimingForSlot(selectedDietDay, slot.id),
      baseRecipe,
      recipe: activeRecipe,
      portionAdvice: smartPortionAdviceForMeal(
        selectedDietDay,
        slot.id,
        activeRecipe,
        adaptiveDietCoach,
        proteinReference,
      ),
      howTo: detailedRecipeHowTo(activeRecipe),
      isComplete: Boolean(selectedDietLog.meals[slot.id]),
      isSwapped: activeRecipe.id !== baseRecipe.id,
      swaps: dietSwapOptionsFor(slot.id, activeRecipe.id),
    };
  });
  const selectedDietSnack =
    dietMealRows.find((meal) => meal.slot === "snack")?.recipe ?? baseDietRecipeFor(selectedDietDay, "snack");
  const afterWorkGymFuel = afterWorkGymFuelForDay(selectedDietDay, selectedDietSnack);
  const dietCompletedMealCount = dietMealRows.filter((meal) => meal.isComplete).length;
  const dietCompletionPercent = Math.round((dietCompletedMealCount / dietMealRows.length) * 100);
  const dietDayComplete = dietCompletedMealCount === dietMealRows.length;
  const dietShoppingGroups = useMemo(() => {
    const activeWeekRecipes = currentDietWeekDays.flatMap((day) => {
      const log = normalizeDietDayLog(store.dietDays[day.iso]);
      return dietMealSlots.map((slot) => activeDietRecipeFor(day, log, slot.id));
    });
    return shoppingItemsForRecipes(activeWeekRecipes);
  }, [currentDietWeekDays, store.dietDays]);
  const weightWeekSummaries = useMemo(
    () =>
      weekOptions.map((_week, weekIndex) =>
        weightWeekSummary(planDays, store.metrics, weekIndex),
      ),
    [planDays, store.metrics, weekOptions],
  );
  const currentWeightWeek = weightWeekSummaries[gymDay.week - 1] ?? null;
  const previousWeightWeek = weightWeekSummaries[gymDay.week - 2] ?? null;
  const completedWeightWeeks = weightWeekSummaries.filter((_summary, index) => index * 7 + 6 < gymDay.index);
  const comparableWeightWeeks = completedWeightWeeks.slice(-2);
  const weightCoachInsight = weightComparisonInsight(
    comparableWeightWeeks[0] ?? null,
    comparableWeightWeeks[1] ?? null,
  );
  const weightEntries = useMemo(
    () =>
      planDays
        .slice(0, gymDay.index + 1)
        .map((day) => {
          const metric = normalizeMetricLogShape(store.metrics[day.iso]);
          const weight = weightKgFromMetric(metric);
          return weight === null
            ? null
            : {
                date: day.iso,
                dayNumber: day.index + 1,
                note: metric.note,
                weight,
              };
        })
        .filter((entry): entry is WeightEntry => Boolean(entry)),
    [planDays, store.metrics, gymDay.index],
  );
  const weightMomentum = weightMomentumCoach(
    weightEntries,
    comparableWeightWeeks[0] ?? null,
    comparableWeightWeeks[1] ?? null,
  );
  const hubWeightDays = planDays.slice(Math.max(0, gymDay.index - 13), gymDay.index + 1);
  const visibleWeightWeeks = weightWeekSummaries.slice(Math.max(0, gymDay.week - 8), gymDay.week);
  const selectedMonthlyCheckIn = monthlyCheckInForDay(planDays, store, selectedDay);
  const selectedMonthlyCheckpointLog = normalizeDayLog(
    store.days[selectedMonthlyCheckIn.checkpointDay.iso],
  );
  const selectedMonthlyCheckpointMetric = normalizeMetricLogShape(
    store.metrics[selectedMonthlyCheckIn.checkpointDay.iso],
  );
  const selectedMonthlyTitle =
    selectedMonthlyCheckIn.month === 7
      ? "Final Comparison"
      : `Month ${selectedMonthlyCheckIn.month} Check-In`;
  const selectedMonthlyCoachLine = !selectedMonthlyCheckIn.isUnlocked
    ? `Unlocks after ${selectedMonthlyCheckIn.totalStrength} completed lifting sessions in this training block. ${selectedMonthlyCheckIn.completedStrength} earned so far; there is no calendar deadline.`
    : !selectedMonthlyCheckIn.recoveryAnswered
      ? "Record how this block felt. Your next session's readiness check can reduce volume when needed."
      : selectedMonthlyCheckIn.shouldProgress
        ? "Progress normally next block. You completed enough strength practice and recovery was manageable."
        : "Recovery felt difficult. Use the readiness check before your next session, keep loads manageable, and avoid adding weight until performance confirms you are ready.";
  const checkInLiftIds = ["leg-press", "incline-db-press", "lat-pulldown", "db-rdl"];
  const monthlyLiftComparisons = checkInLiftIds.map((exerciseId) => {
    const exercise = exerciseMap[exerciseId];
    return {
      id: exerciseId,
      name: exercise?.shortName ?? exerciseId,
      start: bestLoadForExerciseBetween(planDays, store, exerciseId, 0, 27),
      current: bestLoadForExerciseBetween(
        planDays,
        store,
        exerciseId,
        selectedMonthlyCheckIn.startIndex,
        selectedMonthlyCheckIn.endIndex,
      ),
    };
  });
  const firstMonthLongestCardio = longestCompletedCardioBetween(planDays, store, 0, 27);
  const currentMonthLongestCardio = longestCompletedCardioBetween(
    planDays,
    store,
    selectedMonthlyCheckIn.startIndex,
    selectedMonthlyCheckIn.endIndex,
  );

  const stats = useMemo(() => {
    // Progress stats are recomputed from saved logs instead of stored separately. Derived stats are
    // harder to corrupt because fixing a log automatically fixes the dashboard.
    const skippedDates = new Set(
      planDays
        .filter((day) => ["finished-with-skips", "skipped"].includes(dayStatusForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))))
        .map((day) => day.iso),
    );
    const completedDates = new Set(
      planDays
        .filter((day) => day.iso <= calendarDate && !isRestDay(day) && isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])))
        .map((day) => day.iso),
    );

    const completedDays = completedDates.size;
    const strengthSessions = trainingProgress.credits;

    const cardioMinutes = planDays.reduce(
      (sum, day) => (completedDates.has(day.iso) ? sum + estimatedCardioMinutes(coachedPlanDayFor(day)) : sum),
      0,
    );

    const completedSets = Object.values(store.days).reduce(
      (daySum, log) =>
        daySum +
        Object.values(normalizeDayLog(log).exercises).reduce(
          (exerciseSum, sets) => exerciseSum + sets.filter((set) => set.done).length,
          0,
        ),
      0,
    );
    const normalizedMetrics = Object.values(store.metrics).map(normalizeMetricLogShape);
    const weightLogs = normalizedMetrics.filter(
      (metric) => metric.weightKg.trim() || metric.weight.trim() || metric.note.trim(),
    ).length;
    const weighIns = normalizedMetrics.filter((metric) => weightKgFromMetric(metric) !== null).length;
    const completedDietDays = Object.values(store.dietDays).filter(
      (log) => normalizeDietDayLog(log).completed,
    ).length;
    const completedDietMeals = Object.values(store.dietDays).reduce((sum, log) => {
      const normalizedLog = normalizeDietDayLog(log);
      return sum + dietMealSlots.filter((slot) => normalizedLog.meals[slot.id]).length;
    }, 0);
    const strengthLoadHistory = new Map<string, Array<{ load: number; reps: number | null }>>();

    planDays.forEach((day) => {
      const normalizedLog = normalizeDayLog(store.days[day.iso]);
      Object.entries(normalizedLog.exercises).forEach(([exerciseId, rows]) => {
        rows.forEach((row) => {
          const load = parseLoadValue(row.weight);
          if (load === null || !row.done) return;
          const history = strengthLoadHistory.get(exerciseId) ?? [];
          history.push({
            load,
            reps: parseLoadValue(row.reps),
          });
          strengthLoadHistory.set(exerciseId, history);
        });
      });
    });

    const loadImproved = [...strengthLoadHistory.values()].some((history) => {
      if (history.length < 2) return false;
      return Math.max(...history.map((entry) => entry.load)) > Math.min(...history.map((entry) => entry.load));
    });
    const doubledStartingLoad = [...strengthLoadHistory.values()].some((history) => {
      if (history.length < 2) return false;
      const firstLoad = history[0].load;
      if (firstLoad < 10) return false;
      return Math.max(...history.map((entry) => entry.load)) >= firstLoad * 2;
    });
    const repsImprovedSameWeight = [...strengthLoadHistory.values()].some((history) => {
      const repsByLoad = new Map<number, number[]>();
      history.forEach((entry) => {
        if (entry.reps === null) return;
        repsByLoad.set(entry.load, [...(repsByLoad.get(entry.load) ?? []), entry.reps]);
      });
      return [...repsByLoad.values()].some((reps) => reps.length > 1 && Math.max(...reps) > Math.min(...reps));
    });
    const firstThirtyCardio = planDays.some(
      (day) =>
        completedDates.has(day.iso) &&
        ["cardio", "movement"].includes(day.session.type) &&
        estimatedCardioMinutes(coachedPlanDayFor(day)) >= 30,
    );
    const monthAdherence90 = Array.from({ length: Math.floor((gymDay.index + 1) / 28) }, (_item, monthIndex) => {
      const startIndex = monthIndex * 28;
      const endIndex = startIndex + 27;
      const days = planDays.slice(startIndex, endIndex + 1).filter(day => !isRestDay(day));
      const completed = days.filter((day) => completedDates.has(day.iso)).length;
      return days.length > 0 && completed / days.length >= 0.9;
    }).some(Boolean);
    const { current: streak, best: bestStreak } = trainingStreak(planDays, completedDates, calendarDate);

    return {
      completedDays,
      skippedDays: skippedDates.size,
      strengthSessions,
      cardioMinutes,
      completedSets,
      weightLogs,
      weighIns,
      completedDietDays,
      completedDietMeals,
      loadImproved,
      doubledStartingLoad,
      repsImprovedSameWeight,
      firstThirtyCardio,
      monthAdherence90,
      streak,
      bestStreak,
      percent: trainingProgress.percent,
    };
  }, [calendarDate, coachedPlanDayFor, gymDay.index, planDays, store.days, store.dietDays, store.metrics, trainingProgress.percent, trainingProgress.credits]);

  const wins = useMemo(() => weeklyWins(coachedPlanDays, store, calendarDate), [coachedPlanDays, store.days, store.dietDays, calendarDate]);
  const achievements = [
    {
      label: "First gym day",
      earned: stats.strengthSessions >= 1,
      detail: "Complete a full strength session.",
    },
    {
      label: "Meals in rhythm",
      earned: stats.completedDietDays >= 3,
      detail: "Log all four meals on three days. They don't have to be consecutive.",
    },
    {
      label: "Made room for training",
      earned: coachedPlanDays.some(day => day.session.code === "ROOM" && day.iso <= calendarDate &&
        store.days[day.iso]?.completed && readinessStatusFor(normalizeDayLog(store.days[day.iso]).readiness) !== "red"),
      detail: "Finish a room workout on a busy day.",
    },
    {
      label: "Three in a row",
      earned: stats.bestStreak >= 3,
      detail: "Finish three scheduled sessions in a row. Rest days keep your streak intact.",
    },
    {
      label: "Strength rhythm",
      earned: stats.strengthSessions >= 3,
      detail: "Complete 3 strength sessions.",
    },
    {
      label: "First 4 weeks",
      earned: trainingProgress.completedWeeks >= 4,
      detail: "Earn four training weeks with 12 completed lifts.",
    },
    {
      label: "12 strength sessions",
      earned: stats.strengthSessions >= 12,
      detail: "Earn the full Month 1 strength base.",
    },
    {
      label: "First weight increase",
      earned: stats.loadImproved,
      detail: "Log a higher load than a previous session.",
    },
    {
      label: "Same weight, more reps",
      earned: stats.repsImprovedSameWeight,
      detail: "Improve reps at a load you used before.",
    },
    {
      label: "First 30-min cardio",
      earned: stats.firstThirtyCardio,
      detail: "Complete a walk that reaches at least 30 minutes.",
    },
    {
      label: "Cardio floor",
      earned: stats.cardioMinutes >= 150,
      detail: "Log 150 cardio minutes.",
    },
    {
      label: "Data-minded",
      earned: stats.weighIns >= 2,
      detail: "Log 2 weigh-ins.",
    },
    {
      label: "First training week",
      earned: trainingProgress.completedWeeks >= 1,
      detail: "Earn one training week with 3 completed lifts.",
    },
    {
      label: "90% month adherence",
      earned: stats.monthAdherence90,
      detail: "Finish at least 90% of scheduled sessions in a four-week block.",
    },
    {
      label: "Three months trained",
      earned: trainingProgress.completedWeeks >= 12,
      detail: "Earn twelve training weeks with 36 completed lifts.",
    },
    {
      label: "Doubled a starting load",
      earned: stats.doubledStartingLoad,
      detail: "Double a reasonable starting load on one exercise.",
    },
    {
      label: "Six-month finish",
      earned: trainingProgress.isComplete,
      detail: `Earn all 26 training weeks with ${trainingProgress.target} completed lifts.`,
    },
  ];
  const earnedAchievementSignature = achievements
    .filter((achievement) => achievement.earned)
    .map((achievement) => achievement.label)
    .join("|");
  const nextAchievement = achievements.find((achievement) => !achievement.earned) ?? null;

  useEffect(() => {
    // The first render establishes a baseline so returning users are not congratulated for every
    // old milestone at once. Later changes reveal only the achievement that was just unlocked.
    if (earnedAchievementSnapshotRef.current === null) {
      earnedAchievementSnapshotRef.current = earnedAchievementSignature;
      return;
    }

    const previousLabels = new Set(
      earnedAchievementSnapshotRef.current.split("|").filter(Boolean),
    );
    const newlyEarned = achievements.find(
      (achievement) => achievement.earned && !previousLabels.has(achievement.label),
    );
    earnedAchievementSnapshotRef.current = earnedAchievementSignature;
    if (!newlyEarned) {
      setAchievementMoment((current) => current && !achievements.some((item) => item.label === current && item.earned) ? null : current);
      return;
    }

    setAchievementMoment(newlyEarned.label);
  }, [earnedAchievementSignature]);

  useEffect(() => {
    // The timer belongs to the visible celebration, not to changing statistics.
    // Undo can remove an achievement and must also remove its stale popup.
    if (!achievementMoment) return;
    const dismissTimer = window.setTimeout(() => setAchievementMoment(null), 4200);
    return () => window.clearTimeout(dismissTimer);
  }, [achievementMoment]);

  // These small updater wrappers keep all edits immutable. React notices the changed objects, and
  // the autosave effects above persist the updated store.
  const updateDay = (date: string, updater: (log: DayLog) => DayLog, undoLabel?: string) => {
    const planDay = planDays.find(day => day.iso === date);
    const safeUpdate = (log: DayLog) => {
      const next = updater(log);
      if (planDay?.session.code === "ROOM" && !log.sessionSnapshot && scheduledToday && date === calendarDate) {
        if (!canChooseRoom(scheduledToday, log, calendarDate)) return log;
        if (next.completed || next.daySkipReason || Object.keys(next.exercises).length || Object.keys(next.skips).length || Object.keys(next.swaps).length)
          return { ...next, sessionSnapshot: roomSession };
      }
      return allowsDayEdit(planDay, next, calendarDate) ? next : log;
    };
    if (undoLabel) {
      const current = latestStoreRef.current;
      const before = normalizeDayLog(current.days[date]);
      const after = safeUpdate(before);
      if (sameData(before, after)) return;
      setUndoAction({ kind: "workout", date, before, after, label: undoLabel,
        resetId: current.program.resetId, owner: session?.user.id ?? null });
    }
    setStore((current) => {
      const rawDay = planDays.find((day) => day.iso === date);
      const log = normalizeDayLog(current.days[date]);
      const frozenLevel = rawDay ? trainingWeekForEdit(planDays, current, rawDay, calendarDate) : log.trainingWeek;
      const updated = safeUpdate({ ...log, trainingWeek: frozenLevel });
      const actualWork = updated.completed || Object.values(updated.exercises).some(rows => rows.some(set => set.done || set.weight || set.reps));
      const nextLog = { ...updated, trainingWeek: frozenLevel,
        ...(rawDay?.session.connected && date <= calendarDate && actualWork ? { sessionSnapshot: log.sessionSnapshot ?? rawDay.session } : {}) };
      return {
        ...current,
        days: {
          ...current.days,
          [date]: nextLog,
        },
      };
    });
  };

  const undoLastDayAction = () => {
    if (!undoAction) return;
    const action = undoAction;
    setUndoAction(null);
    setAchievementMoment(null);
    // A reset or account switch invalidates an old action, even if its date exists.
    if (action.resetId !== latestStoreRef.current.program.resetId || action.owner !== (session?.user.id ?? null)) return;
    if (action.kind === "meal") {
      updateDietDay(action.date, (current) => normalizeDietDayLog(undoUnchangedFields(action.before, action.after, current)));
      return;
    }
    const day = planDays.find((item) => item.iso === action.date);
    if (!day) return;
    updateDay(action.date, (current) => withAutomaticDayCompletion(coachedPlanDayFor(day), normalizeDayLog({
      ...undoUnchangedFields(action.before, action.after, current), trainingWeek: current.trainingWeek,
    })));
    setExpandedTodayMoveId(null);
  };

  const updateReadiness = <K extends keyof ReadinessLog>(
    planDay: PlanDay,
    key: K,
    value: NonNullable<ReadinessLog[K]>,
  ) => {
    updateDay(planDay.iso, (log) =>
      withAutomaticDayCompletion(planDay, {
        ...log,
        readiness: {
          ...log.readiness,
          [key]: value,
        },
      }),
    );
  };

  const updateMonthlyRecovery = (planDay: PlanDay, value: MonthlyRecovery) => {
    updateDay(planDay.iso, (log) => ({
      ...log,
      monthlyRecovery: value,
    }));
  };

  const updateMetric = (date: string, updater: (log: MetricLog) => MetricLog) => {
    setStore((current) => {
      const nextLog = updater(normalizeMetricLogShape(current.metrics[date]));
      return {
        ...current,
        metrics: {
          ...current.metrics,
          [date]: nextLog,
        },
      };
    });
  };

  const markWeightForgotten = (date: string) => {
    updateMetric(date, (metric) => ({
      ...metric,
      // Clear both the current kg field and the legacy pounds field so a forgotten day can never
      // leak an old value into an average.
      weight: "",
      weightKg: "",
      weightForgotten: true,
    }));
  };

  const reopenWeightEntry = (date: string) => {
    updateMetric(date, (metric) => ({ ...metric, weightForgotten: false }));
  };

  const updateDietDay = (date: string, updater: (log: DietDayLog) => DietDayLog, undoLabel?: string) => {
    if (undoLabel) {
      const current = latestStoreRef.current;
      const before = normalizeDietDayLog(current.dietDays[date]);
      setUndoAction({ kind: "meal", date, before, after: withAutomaticDietCompletion(updater(before)),
        label: undoLabel, resetId: current.program.resetId, owner: session?.user.id ?? null });
    }
    setStore((current) => {
      const nextLog = updater(normalizeDietDayLog(current.dietDays[date]));
      return {
        ...current,
        dietDays: {
          ...current.dietDays,
          [date]: withAutomaticDietCompletion(nextLog),
        },
      };
    });
  };

  const updateSettings = (updater: (settings: UserSettings) => UserSettings) => {
    setStore((current) => ({
      ...current,
      settings: updater(normalizeSettings(current.settings)),
    }));
  };

  const toggleDietMeal = (slot: DietMealSlot) => {
    if (selectedDietDay.iso > calendarDate) return;
    updateDietDay(selectedDietDay.iso, (log) => {
      const block = prepBlockFor(store.mealPrep, selectedDietDay.iso < store.mealPrep.startedOn ? store.mealPrep.startedOn : selectedDietDay.iso);
      const recipeId = prepOverridesForDiet(selectedDietDay.iso, log)[slot] ?? recipeForPrepSlot(block, slot).id;
      const recipe = prepRecipeMap[recipeId];
      const serving = recipe ? selectedPrepBatch.servings.find((row) => row.date === selectedDietDay.iso && row.slot === slot && row.serving.recipe.id === recipeId)?.serving
        ?? prepServing(recipe, prepContextForDate(selectedDietDay.iso)) : null;
      return {
        ...log,
        recipes: { ...log.recipes, [slot]: recipeId },
        portions: serving ? { ...log.portions, [slot]: {
          plate: serving.plate, calories: serving.calories, protein: serving.protein,
          ...(serving.portionVersion === 2 ? { portionVersion: 2 as const } : {}),
        } } : log.portions,
        meals: { ...log.meals, [slot]: !log.meals[slot] },
      };
    }, selectedDietLog.meals[slot] ? "Meal reopened" : "Meal marked eaten");
  };

  const setDietSwap = (slot: DietMealSlot, recipeId: string) => {
    updateDietDay(selectedDietDay.iso, (log) => {
      const nextSwaps = { ...log.swaps };
      const baseRecipe = baseDietRecipeFor(selectedDietDay, slot);
      if (recipeId === baseRecipe.id) {
        delete nextSwaps[slot];
      } else {
        nextSwaps[slot] = recipeId;
      }

      return {
        ...log,
        swaps: nextSwaps,
        recipes: { ...log.recipes, [slot]: recipeId },
        meals: {
          ...log.meals,
          [slot]: false,
        },
      };
    });
    setOpenDietSwapSlot(null);
    setOpenDietHowToSlot(null);
  };

  const updateSetForDay = (
    planDay: PlanDay,
    exercises: Exercise[],
    exerciseId: string,
    setIndex: number,
    field: keyof SetLog,
    value: string | boolean | EffortFeedback | undefined,
  ) => {
    // Typing edits a draft. Completion is explicit so Gym Mode cannot advance
    // after the first digit of a weight or record a set that was only planned.
    updateDay(planDay.iso, (log) => {
      const exercise = exerciseMap[exerciseId];
      if (!exercise || setIndex < 0) return log;

      const originalExercise = exercises.find(
        (item) => item.id === exerciseId || activeExerciseFor(item, log).id === exerciseId,
      );
      const exerciseIndex = originalExercise ? exercises.indexOf(originalExercise) : -1;
      const originalExerciseId = originalExercise?.id ?? exerciseId;
      const count = Math.max(
        recommendedSets(
          planDay,
          exercise,
          Math.max(exerciseIndex, 0),
          readinessStatusFor(log.readiness),
          originalExercise ?? exercise,
        ),
        log.exercises[exerciseId]?.length ?? 0,
      );
      const rows = ensureSetRows(log.exercises[exerciseId], count);
      const nextRow = { ...rows[setIndex] };
      if (field === "weight" && typeof value === "string") nextRow.weight = value;
      if (field === "reps" && typeof value === "string") nextRow.reps = value;
      if (field === "done" && typeof value === "boolean") nextRow.done = value;
      if (field === "effort") nextRow.effort = isEffortFeedback(value) ? value : undefined;
      rows[setIndex] = nextRow;
      const resumesMove = (
        (field === "done" && value === true) ||
        ((field === "weight" || field === "reps") && typeof value === "string" && value.trim())
      );
      const resumedLog = resumesMove ? reopenPlanMove(planDay, log, originalExerciseId) : log;
      const nextLog = {
        ...resumedLog,
        exercises: {
          ...log.exercises,
          [exerciseId]: rows,
        },
      };

      return withAutomaticDayCompletion(planDay, nextLog);
    }, field === "done" ? (value ? "Set completed" : "Set reopened") : undefined);
    if (field === "done" && value === true) {
      const move = buildWorkoutMoveRows(planDay, normalizeDayLog(latestStoreRef.current.days[planDay.iso]), exercises)
        .find((item) => item.activeExercise.id === exerciseId);
      if (move?.rows.every((row, index) => index === setIndex || row.done)) setExpandedTodayMoveId(null);
    }
  };

  const updateSet = (
    exerciseId: string,
    setIndex: number,
    field: keyof SetLog,
    value: string | boolean | EffortFeedback | undefined,
  ) => {
    updateSetForDay(selectedCoachDay, selectedExercises, exerciseId, setIndex, field, value);
  };

  const updateGymSet = (
    exerciseId: string,
    setIndex: number,
    field: keyof SetLog,
    value: string | boolean | EffortFeedback | undefined,
  ) => {
    updateSetForDay(gymCoachDay, gymExercises, exerciseId, setIndex, field, value);
  };

  const setExerciseSwapForDay = (
    planDay: PlanDay,
    originalExerciseId: string,
    nextExerciseId: string,
  ) => {
    // Switching a movement also clears a skip for the original movement, because choosing a valid
    // replacement means the user is attempting the training slot again.
    updateDay(planDay.iso, (log) => {
      const nextSwaps = { ...(log.swaps ?? {}) };
      if (nextExerciseId === originalExerciseId) {
        delete nextSwaps[originalExerciseId];
      } else {
        nextSwaps[originalExerciseId] = nextExerciseId;
      }
      const nextLog = {
        ...reopenPlanMove(planDay, log, originalExerciseId),
        swaps: nextSwaps,
      };

      return withAutomaticDayCompletion(planDay, nextLog);
    });
  };

  const setExerciseSwap = (originalExerciseId: string, nextExerciseId: string) => {
    setExerciseSwapForDay(selectedCoachDay, originalExerciseId, nextExerciseId);
  };

  const setGymExerciseSwap = (originalExerciseId: string, nextExerciseId: string) => {
    setExerciseSwapForDay(gymCoachDay, originalExerciseId, nextExerciseId);
  };

  const skipExerciseForDay = (
    planDay: PlanDay,
    originalExerciseId: string,
    reason: SkipReason,
  ) => {
    updateDay(planDay.iso, (log) => skipPlanMove(planDay, log, originalExerciseId, reason), "Movement skipped");
    setExpandedTodayMoveId(null);
  };

  const reopenSkippedExerciseForDay = (planDay: PlanDay, originalExerciseId: string) => {
    updateDay(planDay.iso, (log) => withAutomaticDayCompletion(
      planDay, reopenPlanMove(planDay, log, originalExerciseId),
    ));
  };

  const requestSkipReason = (
    planDay: PlanDay,
    originalExerciseId: string | null,
    source: SkipRequest["source"],
  ) => {
    setSkipRequest({ date: planDay.iso, originalExerciseId, source });
  };

  const submitSkipReason = (reason: SkipReason) => {
    if (!skipRequest) return;
    const planDay = planDays.find((day) => day.iso === skipRequest.date);
    if (!planDay) return;
    // The dialog captures its date when opened. Browsing or midnight must never
    // redirect this write into another day's log.
    if (skipRequest.originalExerciseId === null) {
      updateDay(planDay.iso, (log) => skipPlanDay(coachedPlanDayFor(planDay), log, reason), "Remaining workout skipped");
      if (planDay.iso === gymDay.iso) {
        setRestTimer(null);
        setGymStartedAt(null);
      }
    } else {
      skipExerciseForDay(coachedPlanDayFor(planDay), skipRequest.originalExerciseId, reason);
    }
    setSkipRequest(null);
  };

  const toggleExerciseDoneForDay = (
    planDay: PlanDay,
    exerciseId: string,
    setCount: number,
    isComplete: boolean,
  ) => {
    updateDay(planDay.iso, (log) => {
      const rows = ensureSetRows(log.exercises[exerciseId], setCount).map((row) => ({
        ...row,
        done: !isComplete,
      }));
      const originalExercise = scheduledExercisesForDay(planDay, log).find(
        (item) => item.id === exerciseId || activeExerciseFor(item, log).id === exerciseId,
      );
      const nextLog = {
        ...reopenPlanMove(planDay, log, originalExercise?.id ?? exerciseId),
        exercises: {
          ...log.exercises,
          [exerciseId]: rows,
        },
      };

      return withAutomaticDayCompletion(planDay, nextLog);
    }, isComplete ? "Movement reopened" : "Movement completed");
    setExpandedTodayMoveId(null);
  };

  const toggleExerciseDone = (exerciseId: string, setCount: number, isComplete: boolean) => {
    toggleExerciseDoneForDay(selectedCoachDay, exerciseId, setCount, isComplete);
  };

  const toggleTask = (taskId: string) => {
    updateDay(selectedDay.iso, (log) => {
      const nextLog = {
        ...log,
        daySkipReason: undefined,
        tasks: {
          ...log.tasks,
          [taskId]: !log.tasks[taskId],
        },
      };

      return withAutomaticDayCompletion(selectedCoachDay, nextLog);
    });
  };

  const getAuthCredentials = () => {
    // Email is normalized before auth so Ali@example.com and ali@example.com behave like the same
    // account. Password is left exactly as typed.
    const email = authEmail.trim().toLowerCase();
    const password = authPassword;
    setCloudError("");

    if (!email) {
      setAuthMessage("Enter your email first.");
      return null;
    }
    if (password.length < 8) {
      setAuthMessage("Use a password with at least 8 characters.");
      return null;
    }

    return { email, password };
  };

  const handleSignInWithPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;

    const credentials = getAuthCredentials();
    if (!credentials) return;

    setAuthMessage("Signing in...");
    setCloudError("");

    const { error } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });

    if (error) {
      setAuthMessage("");
      setCloudStatus("error");
      setCloudError(error.message);
      return;
    }

    setAuthPassword("");
    setAuthMessage("Signed in. Cloud sync is loading your progress now.");
  };

  const handleCreateAccount = async () => {
    if (!supabase) return;

    const credentials = getAuthCredentials();
    if (!credentials) return;

    setAuthMessage("Creating your account...");
    setCloudError("");

    const { data, error } = await supabase.auth.signUp({
      email: credentials.email,
      password: credentials.password,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) {
      setAuthMessage("");
      setCloudStatus("error");
      setCloudError(error.message);
      return;
    }

    setAuthPassword("");
    setAuthMessage(
      data.session
        ? "Account created and signed in. Cloud sync is loading your progress now."
        : "Account created. Supabase is asking for email confirmation first. Confirm the email once, then return here and sign in with your password.",
    );
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      setCloudStatus("error");
      setCloudError(error.message);
      return;
    }

    setCloudReadyForUser(null);
    setCloudStatus("signed-out");
    setAuthMessage("Signed out. Your local copy stays on this device.");
  };

  // Library filtering is intentionally local and instant. A gym app should keep search responsive
  // even when the network is weak.
  const filteredLibrary = libraryOrder
    .map((id) => exerciseMap[id])
    .filter((exercise) => {
      const matchesFilter = libraryFilter === "all" || exercise.family === libraryFilter;
      const query = librarySearch.trim().toLowerCase();
      const matchesSearch =
        !query ||
        exercise.name.toLowerCase().includes(query) ||
        exercise.target.toLowerCase().includes(query) ||
        exercise.equipment.toLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });

  const nextDay = planDays[Math.min(selectedDay.index + 1, planDays.length - 1)];
  const previousDay = planDays[Math.max(selectedDay.index - 1, 0)];
  const nextDietDay = planDays[Math.min(selectedDietDay.index + 1, planDays.length - 1)];
  const previousDietDay = planDays[Math.max(selectedDietDay.index - 1, 0)];
  const syncHeadline = supabaseConfigError
    ? "Check Supabase settings"
    : !isSupabaseConfigured
    ? "Connect Supabase to sync"
    : !isOnline
      ? "Offline · saved on this device"
    : session
      ? cloudStatus === "loading"
        ? "Loading cloud progress"
        : cloudStatus === "saving"
          ? "Saving to cloud"
          : cloudStatus === "error"
            ? "Sync needs attention"
            : "Synced across devices"
      : "Sign in to sync";
  const syncCopy = supabaseConfigError
    ? "Your workouts still save locally. The production sync settings need correction in Vercel, then a redeploy."
    : !isSupabaseConfigured
    ? "Local saving still works. Add your Supabase URL and publishable key to unlock the same data on your MacBook and iPhone."
    : session
      ? "You are signed in, so every workout check, diet meal, swap, kg weigh-in, and note saves locally and to your cloud account."
      : "Sign in or create an account with email and password. This works inside the iPhone Home Screen app without magic links or custom SMTP.";

  // Weekly completion feeds the planner bars. It reads the same derived day-completion rules as
  // Today, so skipped days do not accidentally count as fully complete.
  const weeklyCompletion = useMemo(
    () =>
      weekOptions.map((week, weekIndex) => {
        const days = planDays.slice(weekIndex * 7, weekIndex * 7 + 7);
        const completed = days.filter((day) =>
          isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])),
        ).length;
        return {
          ...week,
          completed,
          total: days.length,
          percent: Math.round((completed / days.length) * 100),
        };
      }),
    [coachedPlanDayFor, planDays, store.days, weekOptions],
  );
  const recentCompletedDays = planDays
    .filter((day) => isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])))
    .slice(-6)
    .reverse();
  // This row builder is shared by Today and Gym Mode. Sharing it is what keeps both tabs in sync
  // after a set is completed, a move is skipped, or a swap is chosen.
  const buildWorkoutMoveRows = (planDay: PlanDay, dayLog: DayLog, exercises: Exercise[]) =>
    exercises.map((originalExercise, exerciseIndex) => {
      const activeExercise = activeExerciseFor(originalExercise, dayLog);
      const readinessStatus = readinessStatusFor(dayLog.readiness);
      const priority = exercisePriorityFor(originalExercise, planDay);
      const setCount = recommendedSets(planDay, activeExercise, exerciseIndex, readinessStatus, originalExercise);
      const rows = ensureSetRows(dayLog.exercises[activeExercise.id], setCount);
      const doneCount = completedRows(rows);
      const isComplete = rows.length > 0 && doneCount >= rows.length;
      const skipReason = skipReasonForExercise(dayLog, originalExercise.id);
      const isSkipped = Boolean(skipReason && !isComplete);
      const status: MoveStatus = isComplete ? "done" : isSkipped ? "skipped" : "pending";
      const suggestion = smartLoadSuggestion(planDays, store, planDay, activeExercise, exerciseIndex, originalExercise);
      const loadGuidance = tracksWeight(activeExercise) && !isRampWarmup(activeExercise) && activeExercise.id !== "assisted-pull-up"
        ? moveLoadGuidance(planDays, store, planDay, activeExercise, exerciseIndex, originalExercise, calendarDate) : null;
      const statusLabel =
        status === "done"
          ? "Done"
          : status === "skipped" && skipReason
            ? `Skipped: ${skipReasonLabel(skipReason)}`
            : doneCount > 0
              ? "In progress"
              : "Not started";

      return {
        originalExercise,
        activeExercise,
        exerciseIndex,
        setCount,
        rows,
        doneCount,
        isComplete,
        isSkipped,
        skipReason,
        status,
        statusLabel,
        priority,
        priorityLabel: exercisePriorityLabel(priority),
        target: targetForExercise(planDay, activeExercise),
        rest: restForExercise(planDay, activeExercise),
        timing: exerciseTimingFor(planDay, activeExercise),
        location: locationGuideForExercise(activeExercise),
        progression: progressionForExercise(planDay, activeExercise),
        suggestion,
        loadGuidance,
        beginnerTeaching: beginnerTeachingForExercise(planDay, activeExercise, suggestion.label),
        swaps: swapOptionsFor(originalExercise).map(move => planDay.session.code === "ROOM" ? roomExercise(move) : move),
        isSwapped: isSwappedExercise(originalExercise, dayLog),
      };
    });
  const workoutMoveRows = buildWorkoutMoveRows(selectedCoachDay, selectedLog, selectedExercises);
  const gymMoveRows = buildWorkoutMoveRows(gymCoachDay, gymLog, gymExercises);
  // Gym automatically advances after a movement is finished. Keep earned advice
  // outside that changing movement so it survives navigation and the final set.
  const gymEarnedLoads = gymMoveRows.filter(move => move.isComplete && move.loadGuidance?.nextWorkout
    && move.loadGuidance.recommendation.action?.kind === "increase");
  const gymCompletionSignature = gymMoveRows.map((move) => move.status).join("");
  const gymSessionResolved = Boolean(gymLog.daySkipReason) || (gymMoveRows.length
    ? gymMoveRows.every((move) => move.isComplete || move.isSkipped)
    : gymDayStatus === "complete");
  const gymCompletedMoves = gymMoveRows.filter((move) => move.isComplete).length;
  const gymSkippedMoves = gymMoveRows.filter((move) => move.isSkipped).length;
  const gymResolvedMoves = gymMoveRows.filter((move) => move.isComplete || move.isSkipped).length;
  const gymSessionProgressPercent = gymMoveRows.length
    ? Math.round((gymResolvedMoves / gymMoveRows.length) * 100)
    : gymSessionResolved
      ? 100
      : 0;
  const completedMoveCount = workoutMoveRows.filter((move) => move.isComplete).length;
  const skippedMoveCount = workoutMoveRows.filter((move) => move.isSkipped).length;
  const moveCompletionPercent = workoutMoveRows.length
    ? Math.round((completedMoveCount / workoutMoveRows.length) * 100)
    : selectedDayComplete
      ? 100
      : 0;
  const completedTaskCount = selectedDay.session.tasks.filter((task) => selectedLog.tasks[task]).length;
  const taskCompletionPercent = selectedDay.session.tasks.length
    ? Math.round((completedTaskCount / selectedDay.session.tasks.length) * 100)
    : 0;
  const nextOpenMove =
    workoutMoveRows.find((move) => !move.isComplete && !move.isSkipped) ?? null;
  const todayCoachPrompt = selectedDay.iso !== currentProgramDate
    ? {
        label: "Reviewing another day",
        headline: `${formatDate(selectedDay.iso, "short")} is open for review.`,
        detail: "The Today dock returns to the current workout whenever you are ready.",
      }
    : selectedDayStatus !== "incomplete"
      ? {
          label: "Session recorded",
          headline: selectedDayStatusText,
          detail: `${completedMoveCount} movements completed${skippedMoveCount ? ` and ${skippedMoveCount} skipped` : ""}.`,
        }
      : nextOpenMove
        ? {
            label: "Up next",
            headline: nextOpenMove.activeExercise.name,
            detail: `${nextOpenMove.target} · ${nextOpenMove.location.label}`,
          }
        : {
            label: "Recovery focus",
            headline: selectedDay.session.title,
            detail: selectedSessionSummary,
          };
  const currentGymMove = gymMoveRows[gymExerciseIndex] ?? null;
  const currentGymExercise = currentGymMove?.activeExercise ?? null;
  const currentGymOriginalExercise = currentGymMove?.originalExercise ?? null;
  const currentGymRows = currentGymMove?.rows ?? null;
  const currentGymPreviousLoad = currentGymExercise
    ? lastExerciseLoad(planDays, store, gymDay, currentGymExercise.id)
    : null;
  const currentGymTarget = currentGymMove?.target ?? "";
  const currentGymRest = currentGymMove?.rest ?? "";
  const currentGymLocation = currentGymMove?.location ?? null;
  const currentGymSuggestion = currentGymMove?.suggestion ?? null;
  const currentGymTracksWeight = currentGymExercise ? tracksWeight(currentGymExercise) : false;
  const currentGymNextSetIndex = currentGymRows?.findIndex((row) => !row.done) ?? -1;
  const currentGymNextSetNumber = currentGymNextSetIndex >= 0 ? currentGymNextSetIndex + 1 : null;
  const previousUnfinishedGymIndex = nextUnfinishedMoveIndex(
    gymMoveRows,
    gymExerciseIndex,
    "previous",
  );
  const nextUnfinishedGymIndex = nextUnfinishedMoveIndex(gymMoveRows, gymExerciseIndex, "next");
  const upcomingGymMove = nextUnfinishedGymIndex !== gymExerciseIndex
    ? gymMoveRows[nextUnfinishedGymIndex] ?? null
    : null;
  const hasPreviousUnfinishedGymMove = previousUnfinishedGymIndex !== gymExerciseIndex;
  const hasNextUnfinishedGymMove = nextUnfinishedGymIndex !== gymExerciseIndex;
  const gymPrimaryIsResolved = Boolean(currentGymMove?.isComplete || currentGymMove?.isSkipped);
  const gymPrimaryFullLabel = gymPrimaryIsResolved
    ? hasNextUnfinishedGymMove
      ? "Next Open Move"
      : "All Done"
    : `Complete Set${currentGymNextSetNumber ? ` ${currentGymNextSetNumber}` : ""}`;
  const gymPrimaryShortLabel = gymPrimaryIsResolved
    ? hasNextUnfinishedGymMove
      ? "Next"
      : "Done"
    : "Complete";
  const gymPriorityBuckets = {
    main: gymMoveRows.filter((move) => move.priority === "main" && !move.isComplete && !move.isSkipped),
    accessory: gymMoveRows.filter((move) => move.priority === "accessory" && !move.isComplete && !move.isSkipped),
    optional: gymMoveRows.filter((move) => move.priority === "optional" && !move.isComplete && !move.isSkipped),
  };
  const detailMove = detailExerciseId
    ? workoutMoveRows.find((move) => move.originalExercise.id === detailExerciseId) ?? null
    : null;
  const detailExercise = detailMove?.activeExercise ?? null;
  const detailRows = detailMove?.rows ?? null;
  const detailPreviousLoad = detailExercise
    ? lastExerciseLoad(planDays, store, selectedDay, detailExercise.id)
    : null;
  const detailLocation = detailMove?.location ?? null;
  const skipRequestDay = skipRequest
    ? planDays.find((day) => day.iso === skipRequest.date) ?? null
    : null;
  const skipRequestOriginalExercise = skipRequest?.originalExerciseId
    ? exerciseMap[skipRequest.originalExerciseId] ?? null
    : null;
  const skipRequestLog = skipRequestDay ? normalizeDayLog(store.days[skipRequestDay.iso]) : null;
  const skipRequestExercise =
    skipRequestOriginalExercise && skipRequestLog
      ? activeExerciseFor(skipRequestOriginalExercise, skipRequestLog)
      : skipRequestOriginalExercise;
  const skipRequestContext = skipRequest
    ? {
        today: "Today",
        gym: "Gym Mode",
        detail: "Exercise Detail",
      }[skipRequest.source]
    : "";
  const bestLiftRows = useMemo(() => libraryOrder
    .map((id) => {
      const exercise = exerciseMap[id];
      if (!exercise || !tracksWeight(exercise) || exercise.family === "warmup") return null;

      const allLoads = Object.values(store.days).flatMap((log) =>
        (normalizeDayLog(log).exercises[id] ?? [])
          .filter((row) => row.done)
          .map((row) => parseLoadValue(row.weight))
          .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
      );

      if (!allLoads.length) return null;

      return {
        id,
        name: exercise.shortName,
        load: Math.max(...allLoads),
        family: exercise.family,
      };
    })
    .filter((item) => item !== null)
    .sort((a, b) => b.load - a.load)
    .slice(0, 5), [store.days]);
  const weightTrend = useMemo(() => {
    const entries = Object.entries(store.metrics)
      .map(([date, metric]) => {
        const normalizedMetric = normalizeMetricLogShape(metric);
        return {
          date,
          weight: weightKgFromMetric(normalizedMetric),
        };
      })
      .filter((entry) => entry.weight !== null)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (entries.length < 2) return null;

    const first = entries[0];
    const last = entries[entries.length - 1];
    const weightDelta =
      first.weight !== null && last.weight !== null ? last.weight - first.weight : null;

    return {
      from: formatDate(first.date, "short"),
      to: formatDate(last.date, "short"),
      weightDelta,
    };
  }, [store.metrics]);

  useEffect(() => {
    // Gym Mode watches completion changes and jumps to the first unfinished, unskipped move. This
    // is why it can continue smoothly after the user logs some sets in Today first.
    if (activeSection !== "gym") return;

    setGymExerciseIndex((index) => {
      const boundedIndex = Math.min(index, Math.max(gymMoveRows.length - 1, 0));
      const currentMove = gymMoveRows[boundedIndex];
      if (currentMove && !currentMove.isComplete && !currentMove.isSkipped) return boundedIndex;
      return firstUnfinishedMoveIndex(gymMoveRows);
    });
  }, [activeSection, gymCompletionSignature, gymDay.iso, gymMoveRows.length]);

  const activeSectionLabel = {
    today: "Today",
    gym: "Gym Mode",
    week: "Week",
    progress: "Progress",
    library: "Library",
  }[activeSection];
  const navItems = [
    { id: "today" as const, label: "Today", icon: "activity" as const },
    { id: "gym" as const, label: "Gym", icon: "dumbbell" as const },
    { id: "week" as const, label: "Week", icon: "calendar" as const },
    { id: "progress" as const, label: "Progress", icon: "progress" as const },
    { id: "library" as const, label: "Library", icon: "library" as const },
  ];

  const goToCurrentProgramDay = () => {
    const nextProgramDate = closestProgramDate(new Date(), store.program.startedOn);
    setCalendarDate(isoFromDate(new Date()));
    setSelectedDate(nextProgramDate);
  };

  const activateWorkoutSection = (section: AppSection) => {
    // Gym Mode always uses actual today, even if the user has browsed a different date in Today.
    if (section === "gym") {
      const nextProgramDate = closestProgramDate(new Date(), store.program.startedOn);
      const nextGymDay = resolveGymDay(planDays, nextProgramDate);
      const nextGymCoachDay = withTrainingWeek(
        nextGymDay,
        earnedTrainingWeekForDay(planDays, store, nextGymDay),
      );
      const nextGymLog = normalizeDayLog(store.days[nextGymDay.iso]);
      const nextGymExercises = scheduledExercisesForDay(nextGymCoachDay, nextGymLog);
      const nextGymRows = buildWorkoutMoveRows(nextGymCoachDay, nextGymLog, nextGymExercises);

      setCalendarDate(isoFromDate(new Date()));
      setSelectedDate(nextProgramDate);
      setGymExerciseIndex(firstUnfinishedMoveIndex(nextGymRows));
      setGymStartedAt((startedAt) => startedAt ?? Date.now());
    }

    if (section === "today") goToCurrentProgramDay();
    setActiveSection(section);
  };

  const switchSection = (section: AppSection) => {
    runViewTransition(() => activateWorkoutSection(section));
  };

  const focusNextTodayMove = () => {
    if (!nextOpenMove) return;
    setExpandedTodayMoveId(nextOpenMove.originalExercise.id);
    const move = document.getElementById(`today-move-${nextOpenMove.originalExercise.id}`);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    move?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    window.setTimeout(
      () => move?.querySelector<HTMLButtonElement>(".move-main-button")?.focus({ preventScroll: true }),
      reducedMotion ? 0 : 360,
    );
  };

  const completeNextGymSet = () => {
    if (!currentGymExercise || !currentGymRows) return;
    if (currentGymMove?.isComplete || currentGymMove?.isSkipped) {
      goToNextGymMove();
      return;
    }

    const nextSetIndex = currentGymRows.findIndex((row) => !row.done);
    const restSeconds = restTimerSecondsFor(gymCoachDay, currentGymExercise);
    updateGymSet(currentGymExercise.id, nextSetIndex >= 0 ? nextSetIndex : 0, "done", true);
    if (restSeconds > 0) {
      setRestTimer({
        endAt: Date.now() + restSeconds * 1000,
        totalSeconds: restSeconds,
        label: `${currentGymExercise.shortName} rest`,
      });
    }
  };

  const goToNextGymMove = () => {
    setGymExerciseIndex((index) => nextUnfinishedMoveIndex(gymMoveRows, index, "next"));
  };

  const goToPreviousGymMove = () => {
    setGymExerciseIndex((index) => nextUnfinishedMoveIndex(gymMoveRows, index, "previous"));
  };

  const headerDay = activeSection === "gym" ? gymDay : selectedDay;
  const productStatusTone = localSaveError || cloudStatus === "error"
    ? "attention"
    : cloudStatus === "loading" || cloudStatus === "saving"
      ? "working"
      : "calm";
  const switchProductMode = (mode: ProductMode) => {
    runViewTransition(() => {
      if (mode === "workout") {
        activateWorkoutSection("today");
      }
      if (mode === "diet") setSelectedDietDate(closestProgramDate(new Date(), store.program.startedOn));
      setAppMode(mode);
    });
  };
  const primaryDestination: PrimaryDestination = appMode === "hub"
    ? "coach"
    : appMode === "diet"
      ? "diet"
      : activeSection === "gym"
        ? "gym"
        : activeSection === "progress"
          ? "progress"
          : "today";
  const switchPrimaryDestination = (destination: PrimaryDestination) => {
    runViewTransition(() => {
      if (destination === "coach") {
        setAppMode("hub");
        return;
      }
      if (destination === "diet") {
        setSelectedDietDate(closestProgramDate(new Date(), store.program.startedOn));
        setAppMode("diet");
        return;
      }

      setAppMode("workout");
      activateWorkoutSection(destination);
    });
  };
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning.";
    if (hour < 18) return "Good afternoon.";
    return "Good evening.";
  })();

  const resetDisabled = !isHydrated || !authResolved || Boolean(isSupabaseConfigured && (
    (!session && loadStoreMeta().lastUserId) ||
    (session && cloudReadyForUser !== session.user.id &&
      (syncBaselineRef.current.userId !== session.user.id || !syncBaselineRef.current.store))
  ));
  const handleStartFresh = (startedOn: string) => {
    if (resetDisabled || !isCalendarDate(startedOn) || startedOn < calendarDate) return false;
    const next = resetProgress(latestStoreRef.current, startedOn);
    try {
      // Commit the device copy before dismissing the destructive confirmation.
      // Keep the old sync baseline: it tells the merge that this is a new reset.
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      setResetError("Couldn't save the fresh start. Your current progress is unchanged. Check browser storage and try again.");
      return false;
    }
    saveStoreMeta({ ...loadStoreMeta(), localUpdatedAt: nowIso() });
    latestStoreRef.current = next;
    setStore(next);
    setResetError("");
    setAchievementMoment(null);
    setActiveSection("today");
    setSyncRevision((value) => value + 1);
    if (session) setCloudStatus("saving");
    return true;
  };

  const deviceSave = savePresentation({ localError: localSaveError, online: isOnline,
    signedIn: Boolean(session), status: cloudStatus, saved: Boolean(lastSavedAt) });
  const undoNotice = undoAction ? <UndoNotice label={undoAction.label} onUndo={undoLastDayAction}
    onDismiss={() => setUndoAction(null)} /> : null;
  const coachRecentDays = planDays.filter((day) => day.iso <= calendarDate && diffDays(day.iso, calendarDate) < 7);
  const todayMealLog = normalizeDietDayLog(store.dietDays[currentProgramDate]);
  const nextMealSlot = dietMealSlots.find((slot) => !todayMealLog.meals[slot.id]);
  const todayMealId = nextMealSlot ? prepOverridesForDiet(currentProgramDate, todayMealLog)[nextMealSlot.id]
    ?? recipeForPrepSlot(prepBlockFor(store.mealPrep, currentProgramDate < store.mealPrep.startedOn ? store.mealPrep.startedOn : currentProgramDate), nextMealSlot.id).id : null;
  const nextMealRecipe = todayMealId ? prepRecipeMap[todayMealId] ?? dietRecipeMap[todayMealId] : null;

  const updateMealPrep = (next: MealPrepState) => setStore((current) => ({ ...current, mealPrep: next }));
  const prepLockedKinds = (date: string) => {
    const block = prepBlockFor(store.mealPrep, date < store.mealPrep.startedOn ? store.mealPrep.startedOn : date);
    const locks: Partial<Record<"main" | "breakfast" | "snack", boolean>> = {};
    for (let day = block.start; day <= block.end; day = addDays(day, 1)) {
      const diet = normalizeDietDayLog(store.dietDays[day]);
      const privateMeal = store.coaching.legacyImported ? undefined : momentum.data?.meals[day];
      for (const { id: slot } of dietMealSlots) {
        // Existing legacy checkmarks do not lock a batch that was never cooked.
        const prepEaten = (diet.meals[slot] && Boolean(prepRecipeMap[diet.recipes?.[slot] ?? ""])) ||
          (privateMeal?.eaten[slot] && Boolean(prepRecipeMap[privateMeal.recipes?.[slot] ?? ""]));
        if (prepEaten) locks[slot === "lunch" || slot === "dinner" ? "main" : slot] = true;
      }
    }
    return locks;
  };
  const renderSharedPrep = (date: string) => {
    const dietLog = normalizeDietDayLog(store.dietDays[date]);
    const log = { ...dietLog, eaten: dietLog.meals };
    const overrides = savedMealOverrides(date, store.mealPrep, log, weeklyDietMealMap[dayName(date) as PlanWeekday]);
    const batch = prepBatch(store.mealPrep, date < store.mealPrep.startedOn ? store.mealPrep.startedOn : date, prepContextForDate);
    const toggle = (slot: DietMealSlot) => {
      if (date > calendarDate) return;
      toggleDietMeal(slot);
    };
    return <MealPrepPlanner state={store.mealPrep} date={date} today={calendarDate}
      sessionGuidance={prepContextForDate(date).training ? classFuel(store.coaching, date) ?? (selectedDietDay.session.connected?.strengthStage || selectedDietDay.session.code === "ROOM" ? homeFuel : null) : null}
      contextForDate={prepContextForDate} onChange={updateMealPrep}
      mealLog={{ eaten: log.eaten, overrides, portions: log.portions }}
      onToggleMeal={toggle} history={date < store.mealPrep.startedOn}
      batchLocked={Object.values(prepLockedKinds(date)).some(Boolean)} lockedKinds={prepLockedKinds(date)}
      onStartNewBatch={() => updateMealPrep(startPrepSchedule(store.mealPrep, date, batch.block.days))}
      renderLegacyMeal={(slot) => {
        const recipe = dietRecipeMap[overrides[slot] ?? ""];
        return recipe ? <LegacyMeal recipe={recipe} slot={slot} eaten={Boolean(log.eaten[slot])} disabled={date > calendarDate} onToggle={() => toggle(slot)} /> : null;
      }} />;
  };

  if (session && !store.coaching.legacyImported && ["workout", "diet"].includes(appMode) && ["checking", "unavailable"].includes(momentum.access)) {
    return <main className="app-shell"><h1>Loading your connected plan</h1><p>Your workouts and meals are unchanged while private planning loads.</p><button type="button" onClick={momentum.retry}>Retry plan sync</button><button type="button" onClick={() => setAppMode("hub")}>Back to Coach</button></main>;
  }

  if (appMode === "hub") {
    return (
      <MotionConfig reducedMotion="user">
      <main className={`app-shell coach-hub-shell ${keyboardOpen ? "keyboard-open" : ""}`}>
        <ProductNavigation
          activeMode="hub"
          onAccount={() => { setAppMode("hub"); setAccountRequested(true); }}
          statusLabel={localSaveError ? "Save needs attention" : syncHeadline}
          statusTone={productStatusTone}
          onSelect={switchProductMode}
        />
        <DeviceSaveStatus status={deviceSave} />
        <section className="coach-hub-hero" aria-labelledby="coach-hub-heading">
          <div className="brand-lockup hub-brand">
            <div>
              <p className="eyebrow">{formatDate(currentProgramDate)}</p>
              <h1 id="coach-hub-heading">{greeting}</h1>
              <p className="hero-text">{block ? "Full body · Three days a week" : upcomingAlternatingStage ? `Every other day · ${alternatingStages[upcomingAlternatingStage].label}` : `Training Week ${trainingProgress.trainingWeek} · ${phaseForWeek(trainingProgress.trainingWeek).title}`}</p>
            </div>
          </div>
          <a className={`hub-save-status ${localSaveError ? "error" : ""}`} href="#coach-account">
            <Icon name="cloud" size={16} /> {localSaveError ? "Check device saving" : syncHeadline}
          </a>

          <WeekRail today={currentProgramDate} days={coachedPlanDays.slice(railIndex, railIndex + 7).map(d => {
            const log = normalizeDayLog(store.days[d.iso]);
            return { date: d.iso, title: d.session.title, lift: d.session.type === "strength", rest: isRestDay(d),
              done: d.iso <= calendarDate && !isRestDay(d) && isPlanDayComplete(d, log), skipped: !isRestDay(d) && Boolean(log.daySkipReason) };
          })} open={date => { setSelectedDate(date); setActiveSection("today"); setAppMode("workout"); }} />
          <div className="hub-choice-grid">
            <button
              className="hub-choice-card workout"
              type="button"
              onClick={() => switchProductMode("workout")}
            >
              <div className="hub-choice-content">
                <span><Icon name="dumbbell" size={20} /> Training <Icon name="chevronRight" size={18} /></span>
                <strong>{gymDay.session.title}</strong>
                <small>{isRestDay(gymCoachDay) ? "Rest is part of your plan. No check-in needed." : gymMoveRows.find((move) => !move.isComplete && !move.isSkipped)?.activeExercise.name ?? (gymSessionResolved ? "Session recorded" : "Recovery day")}</small>
                <span className="hub-next-label">{isRestDay(gymCoachDay) ? "View rest day" : gymSessionResolved ? "Review workout" : completedMoveCount && selectedDay.iso === gymDay.iso ? "Continue training" : "View workout"}</span>
              </div>
              <div className="hub-destination-progress">{isRestDay(gymCoachDay) ? <span>Planned rest</span> : <><progress aria-label="Today's workout progress" value={gymMoveRows.filter(move => move.isComplete).length} max={Math.max(1,gymMoveRows.length)} /><span>{gymMoveRows.filter(move => move.isComplete).length}/{gymMoveRows.length} complete</span></>}</div>
            </button>
            <button
              className="hub-choice-card diet"
              type="button"
              onClick={() => switchProductMode("diet")}
            >
              {nextMealRecipe?.photo && <img key={nextMealRecipe.photo} className="meal-cover" alt="" src={nextMealRecipe.photo} onError={e => { e.currentTarget.hidden = true; }} />}
              <div className="hub-choice-content">
                <span><Icon name="cart" size={20} /> Meals <Icon name="chevronRight" size={18} /></span>
                <strong>{nextMealRecipe?.shortTitle ?? "Meals complete"}</strong>
                <small>{nextMealSlot ? `${nextMealSlot.label} · ${gymDietTarget.label}` : "All meals recorded"}</small>
                <span className="hub-next-label">{dietMealSlots.some((slot) => !normalizeDietDayLog(store.dietDays[currentProgramDate]).meals[slot.id]) ? "Plan your next meal" : "Review nutrition"}</span>
              </div>
              <div className="hub-destination-progress"><progress aria-label="Today's meal progress" value={Object.values(todayMealLog.meals).filter(Boolean).length} max={4} /><span>{Object.values(todayMealLog.meals).filter(Boolean).length}/4 eaten</span></div>
            </button>
          </div>
        </section>
        <WeeklyWins days={wins} />
        {block && <BlockProgress summary={block} />}
        <CoachPlan key={`${session?.user.id ?? "guest"}:${store.program.resetId}`} state={store.coaching} start={store.program.startedOn} today={calendarDate}
          disabled={!isHydrated || !authResolved || Boolean(session && (!ownerProgramReady || (!store.coaching.legacyImported && ["checking", "unavailable"].includes(momentum.access))))}
          completedLifts={trainingProgress.credits}
          completedClasses={planDays.filter(day => day.iso <= calendarDate && ["trial", "class"].includes(day.session.connected?.kind ?? "") && isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))).length}
          days={planDays.filter(day => day.iso >= (calendarDate > store.program.startedOn ? calendarDate : store.program.startedOn)).slice(0, 7).map(day => ({ date: day.iso, title: day.session.title, kind: day.session.type, complete: isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])), skipped: Boolean(store.days[day.iso]?.daySkipReason) }))}
          previewFor={(candidate, from) => {
            const source = (preCoachDays.at(-1)?.iso ?? "") >= addDays(from, 6) ? preCoachDays
              : connectedPlanDays(buildPlanDays(store.program.startedOn, from), momentum.access === "allowed" ? momentum.data : null, store.days, calendarDate);
            return coachPlanDays(source, candidate, store.days, calendarDate)
              .filter(day => day.iso >= from).slice(0, 7).map(day => ({ date: day.iso, title: day.session.title }));
          }}
          onSave={coaching => {
            for (const [date, log] of Object.entries(store.days)) {
              if (date < calendarDate || coachActivity(coaching, store.program.startedOn, date).activity !== "class") continue;
              const existing = log.sessionSnapshot ?? planDays.find(day => day.iso === date)?.session;
              if (!["trial", "class"].includes(existing?.connected?.kind ?? "") && Object.values(log.exercises).some(rows => rows.some(set => set.done || set.weight || set.reps)))
                throw new Error(`A workout is already recorded on ${formatDate(date, "short")}. Choose another class date or a later regular-class start so training is not stacked.`);
            }
            setStore(current => {
              const days = { ...current.days };
              // An old record may predate snapshots. Keep today's original
              // prescription if logging already started before this change.
              const existing = current.days[calendarDate];
              const planned = planDays.find(day => day.iso === calendarDate);
              const changesToday = !sameData(coachActivity(current.coaching, current.program.startedOn, calendarDate), coachActivity(coaching, current.program.startedOn, calendarDate))
                || !sameData(alternatingChoice(current.coaching, calendarDate), alternatingChoice(coaching, calendarDate))
                || threeDayStart(current.coaching, calendarDate) !== threeDayStart(coaching, calendarDate);
              if (changesToday && existing && !existing.sessionSnapshot && planned && (existing.completed || Object.values(existing.exercises).some(rows => rows.some(set => set.done || set.weight || set.reps))))
                days[calendarDate] = { ...existing, sessionSnapshot: planned.session };
              return { ...current, coaching, days };
            });
          }}
          onOpenDay={date => { setSelectedDate(date); setActiveSection("today"); setAppMode("workout"); }} />
        {localSaveError && <p className="save-alert" role="alert">{localSaveError}</p>}

        <section className="hub-dashboard-grid" aria-label="Daily coach overview">
          <div className="morning-weighin-card hub-body-check-card">
            <div>
              <p className="eyebrow">Morning weigh-in</p>
              <h2>{formatDate(currentProgramDate, "short")}</h2>
              <p>Same scale, after the bathroom, before food or drink.</p>
            </div>
            <div className="hub-checkin-fields">
              <label>
                Morning weight (kg)
                <input
                  inputMode="decimal"
                  value={currentProgramMetric.weightKg}
                  placeholder={isWeightForgotten(currentProgramMetric) ? "Not logged" : "kg"}
                  onChange={(event) =>
                    updateMetric(currentProgramDate, (metric) => ({
                      ...metric,
                      weightKg: event.target.value,
                      weightForgotten: false,
                    }))
                  }
                />
              </label>
            </div>
            <div className={`weighin-state-row ${isWeightForgotten(currentProgramMetric) ? "forgotten" : weightKgFromMetric(currentProgramMetric) !== null ? "logged" : "open"}`}>
              <span>
                {isWeightForgotten(currentProgramMetric)
                  ? "This morning is marked as forgotten and excluded from averages."
                  : weightKgFromMetric(currentProgramMetric) !== null
                    ? "Today's weight is logged."
                    : "No weight has been logged yet."}
              </span>
              {weightKgFromMetric(currentProgramMetric) === null && (
                <button
                  className="forgot-weight-button"
                  type="button"
                  onClick={() =>
                    isWeightForgotten(currentProgramMetric)
                      ? reopenWeightEntry(currentProgramDate)
                      : markWeightForgotten(currentProgramDate)
                  }
                >
                  {isWeightForgotten(currentProgramMetric) ? "Enter weight instead" : "Forgot to input weight"}
                </button>
              )}
            </div>
            <label className="notes-field hub-checkin-note">
              Check-in note
              <textarea
                value={currentProgramMetric.note}
                placeholder="Sleep, soreness, photos, hunger, or anything that explains today's number..."
                onChange={(event) =>
                  updateMetric(currentProgramDate, (metric) => ({
                    ...metric,
                    note: event.target.value,
                  }))
                }
              />
            </label>
          </div>

          <div className="hub-mini-grid">
            <div>
              <span>Workouts · last 7 days</span>
              <strong>{coachRecentDays.filter((day) => !isRestDay(day) && isPlanDayComplete(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))).length}</strong>
            </div>
            <div>
              <span>Meals · last 7 days</span>
              <strong>{coachRecentDays.reduce((count, day) => count + Object.values(normalizeDietDayLog(store.dietDays[day.iso]).meals).filter(Boolean).length, 0)}</strong>
            </div>
            <div>
              <span>Weigh-ins · last 7 days</span>
              <strong>{coachRecentDays.filter((day) => weightKgFromMetric(normalizeMetricLogShape(store.metrics[day.iso])) !== null).length}</strong>
            </div>
          </div>
        </section>

        <NutritionCoach state={store.nutrition} today={calendarDate}
          training={prepContextForDate(calendarDate).training} referenceWeight={nutritionReference > 0 ? nutritionReference : null}
          weightHandled={weightKgFromMetric(normalizeMetricLogShape(store.metrics[calendarDate])) !== null || isWeightForgotten(normalizeMetricLogShape(store.metrics[calendarDate]))}
          menu={nutritionMenu} evidence={nutritionEvidence} foodFor={nutritionFoodForDate}
          onUpdate={fn => setStore(current => ({ ...current, nutrition: normalizeNutrition(fn(current.nutrition)) }))}
          onWeight={() => { const field = document.querySelector<HTMLInputElement>(".hub-checkin-fields input"); field?.scrollIntoView({ block: "center", behavior: "smooth" }); field?.focus({ preventScroll: true }); }}
          onMeals={() => switchProductMode("diet")} />

        <details className="diet-settings-card coach-disclosure">
          <summary>{currentNutritionPlan ? "Earlier nutrition settings" : "Nutrition planning"} <span>{proteinReference.label}</span></summary>
          <div>
            <p className="eyebrow">Nutrition settings</p>
            <h2 id="diet-settings-heading">Your meal portions</h2>
            <p>
              Protein amounts use your logged weight, preferably a recent average. Training days
              include a little more starch and a pre-workout snack. Cooked batches keep their saved
              amounts; a new weigh-in changes future uncooked batches, not food already prepared.
            </p>
          </div>
          <div className="diet-settings-grid">
            <div className="protein-reference-card">
              <span>Protein basis</span>
              <strong>{proteinReference.label}</strong>
              <small>{proteinReference.detail}</small>
            </div>
            <details className="calorie-mode-control">
              <summary>Earlier single-day plan settings</summary>
              <p>These settings apply only to the earlier meal history, not the batch planner.</p>
              <strong>Calorie mode</strong>
              <div>
                {[
                  ["calculated", "Base plan"],
                  ["lower", "-150 kcal"],
                  ["higher", "+150 kcal"],
                ].map(([mode, label]) => (
                  <button
                    key={mode}
                    className={store.settings.calorieMode === mode ? "selected" : ""}
                    aria-pressed={store.settings.calorieMode === mode}
                    type="button"
                    onClick={() =>
                      updateSettings((settings) => ({
                        ...settings,
                        calorieMode: mode as CalorieMode,
                      }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </details>
            <div className="diet-target-preview">
              <span>Planning approach</span>
              <strong>
                Regular meals. Practical portions.
              </strong>
              <small>Food estimates are not measured energy needs. No automatic food cuts for a missed workout.</small>
            </div>
          </div>
        </details>

        <section className={`hub-weight-panel weight-insight-${weightCoachInsight.tone}`} aria-label="Weight tracker">
          <div className="section-heading compact">
            <div>
              <p className="eyebrow">
                <Icon name="scale" size={14} /> Weight coach
              </p>
              <h2>Weekly averages</h2>
            </div>
          </div>
          <div className="weight-summary-grid">
            <div>
              <span>This week</span>
              <strong>{currentWeightWeek?.average === null || !currentWeightWeek ? "No data" : `${formatLoadValue(currentWeightWeek.average)} kg`}</strong>
              <small>{currentWeightWeek ? weightCoverageLabel(currentWeightWeek) : "Start logging today"}</small>
            </div>
            <div>
              <span>Previous week</span>
              <strong>{previousWeightWeek?.average === null || !previousWeightWeek ? "No data" : `${formatLoadValue(previousWeightWeek.average)} kg`}</strong>
              <small>{previousWeightWeek ? weightCoverageLabel(previousWeightWeek) : "Unlocks after Week 1"}</small>
            </div>
            <div className="weight-coach-note">
              <span>Coach read</span>
              <strong>{weightCoachInsight.headline}</strong>
              <small>{weightCoachInsight.detail}</small>
            </div>
          </div>

          <div className="weight-visual-grid">
            <WeightTrendChart entries={weightEntries} weeks={weightWeekSummaries} today={calendarDate} />

            <section className="weight-motivation-card" aria-label="Weight motivation">
              <p className="eyebrow">
                <Icon name="spark" size={14} /> Weight trend
              </p>
              <h3>{weightMomentum.headline}</h3>
              <p>{weightMomentum.detail}</p>
              <div className="weight-habit-row">
                <span>{stats.weighIns} weigh-ins</span>
                <span>{weightEntries.length >= 14 ? "Trend ready" : "Build 2-week signal"}</span>
              </div>
            </section>
          </div>

          <details className="daily-weight-log compact-weight-log">
            <summary>
              <strong>Daily Weight Log</strong>
              <span>Last {hubWeightDays.length} mornings · tap to edit</span>
            </summary>
            <div className="daily-weight-grid">
              {hubWeightDays.map((day) => {
                const metric = normalizeMetricLogShape(store.metrics[day.iso]);
                const hasWeight = weightKgFromMetric(metric) !== null;
                const wasForgotten = isWeightForgotten(metric);

                return (
                  <div key={day.iso} className={`daily-weight-cell ${hasWeight ? "logged" : wasForgotten ? "forgotten" : "open"}`}>
                    <span>{formatDate(day.iso, "short")}</span>
                    <small>Day {day.index + 1}</small>
                    <input
                      inputMode="decimal"
                      value={metric.weightKg}
                      placeholder={wasForgotten ? "Forgotten" : "kg"}
                      aria-label={`${formatDate(day.iso)} morning weight in kilograms`}
                      onChange={(event) =>
                        updateMetric(day.iso, (currentMetric) => ({
                          ...currentMetric,
                          weightKg: event.target.value,
                          weightForgotten: false,
                        }))
                      }
                    />
                    {!hasWeight && (
                      <button
                        className="daily-forgot-button"
                        type="button"
                        onClick={() => wasForgotten ? reopenWeightEntry(day.iso) : markWeightForgotten(day.iso)}
                      >
                        {wasForgotten ? "Enter instead" : "Mark forgotten"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </details>

          <details className="weekly-weight-history">
            <summary>
              <strong>Weekly Average History</strong>
              <span>Last {visibleWeightWeeks.length} weeks shown · expand for detail</span>
            </summary>
            <div className="weekly-weight-list">
              {visibleWeightWeeks.map((summary) => (
                <div key={summary.week} className={`${summary.loggedDays > 0 ? "logged" : ""} ${summary.forgottenDays > 0 ? "has-forgotten" : ""}`}>
                  <span>Week {summary.week}</span>
                  <strong>{summary.average === null ? "No data" : `${formatLoadValue(summary.average)} kg`}</strong>
                  <small>
                    {formatDate(summary.startIso, "short")} - {formatDate(summary.endIso, "short")} · {weightCoverageLabel(summary)}
                  </small>
                </div>
              ))}
              {gymDay.week > visibleWeightWeeks.length && (
                <div className="weight-history-note">
                  <span>Earlier weeks</span>
                  <strong>{gymDay.week - visibleWeightWeeks.length}</strong>
                  <small>Hidden to keep Coach Hub fast and clean.</small>
                </div>
              )}
            </div>
          </details>
        </section>

        {!block && <TrainingJourney week={trainingProgress.trainingWeek} credits={trainingProgress.credits}
          inWeek={trainingProgress.inWeek} sessions={trainingProgress.sessions} complete={trainingProgress.isComplete}
          startedOn={formatDate(store.program.startedOn, "short")} onContinue={() => switchProductMode("workout")} />}
        {trainingProgress.lastCompletedOn && diffDays(trainingProgress.lastCompletedOn, calendarDate) > 21 && (
          <p className="returning-coach-note"><strong>Welcome back.</strong> Your earned progress is still here. Start with comfortable loads, check your readiness, and rebuild consistency before increasing weight.</p>
        )}
        <section id="coach-account" className={`metric-panel sync-panel account-card hub-sync ${cloudStatus}`}>
          <div className="sync-heading">
            <div>
              <p className="eyebrow">
                <Icon name="cloud" size={14} /> Cloud sync
              </p>
              <h2>{syncHeadline}</h2>
            </div>
            <span>{cloudStatus}</span>
          </div>
          <p className="side-copy">{syncCopy}</p>

          {isSupabaseConfigured && session && (
            <div className="account-row">
              <span>{session.user.email ?? "Signed in"}</span>
              <button type="button" onClick={handleSignOut}>
                Sign out
              </button>
              <button type="button" onClick={() => setSyncRevision((value) => value + 1)} disabled={!isOnline || cloudStatus === "saving" || cloudStatus === "loading"}>
                <Icon name="cloud" size={16} /> Sync now
              </button>
            </div>
          )}

          {isSupabaseConfigured && !session && (
            <div className="auth-stack">
              <form className="auth-form password-auth-form" onSubmit={handleSignInWithPassword}>
                <label>
                  Email
                  <input
                    type="email"
                    value={authEmail}
                    placeholder="you@example.com"
                    autoComplete="email"
                    onChange={(event) => setAuthEmail(event.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    value={authPassword}
                    placeholder="At least 8 characters"
                    autoComplete="current-password"
                    minLength={8}
                    onChange={(event) => setAuthPassword(event.target.value)}
                  />
                </label>
                <div className="auth-button-row">
                  <button type="submit">
                    <Icon name="user" size={17} /> Sign in
                  </button>
                  <button className="secondary" type="button" onClick={handleCreateAccount}>
                    <Icon name="check" size={17} /> Create account
                  </button>
                </div>
                <p>
                  Use the same email and password on your iPhone Home Screen app, MacBook, and
                  any other device.
                </p>
              </form>
            </div>
          )}

          {!isSupabaseConfigured && (
            <code className="env-hint">VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY</code>
          )}

          {lastCloudSyncedAt && session && (
            <p className="sync-message">Last cloud sync: {lastCloudSyncedAt}</p>
          )}
          {authMessage && <p className="sync-message">{authMessage}</p>}
          {cloudError && <p className="sync-message error" role="alert">{cloudError}</p>}
        </section>
        <ProgramControls today={calendarDate} disabled={resetDisabled} signedIn={Boolean(session)}
          pending={Boolean(session && store.program.resetAt && (!sharedProgramSynced ||
            (momentum.access === "allowed" && !momentum.sharedStartSynced)))}
          requestOpen={openResetRequested} onOpenHandled={() => setOpenResetRequested(false)}
          error={resetError} onReset={handleStartFresh} />
        {resetDisabled && <p className="reset-availability-note">Sign in and load your account before resetting synced progress.</p>}
        <AchievementMoment label={achievementMoment} />
        <PrimaryAppDock active={primaryDestination} onSelect={switchPrimaryDestination} notice={undoNotice} />
      </main>
      </MotionConfig>
    );
  }

  if (appMode === "diet") {
    return (
      <MotionConfig reducedMotion="user">
      <main className={`app-shell diet-shell diet-${selectedDietType} ${selectedDietAccent} ${keyboardOpen ? "keyboard-open" : ""}`}>
        <ProductNavigation
          activeMode="diet"
          onAccount={() => { setAppMode("hub"); setAccountRequested(true); }}
          statusLabel={localSaveError ? "Save needs attention" : syncHeadline}
          statusTone={productStatusTone}
          onSelect={switchProductMode}
        />
        <DeviceSaveStatus status={deviceSave} />
        <header className="app-header diet-app-header" aria-label="Recomp Diet Console">
          <div className="brand-lockup">
            <span className="brand-mark diet-mark">N</span>
            <div>
              <p className="eyebrow">{usesBatchMenu ? "Batch meals · Less daily cooking" : "Earlier meal history"}</p>
              <h1>Nutrition</h1>
            </div>
          </div>

          <div className="header-status-grid" aria-label="Diet status">
            <div className="header-status-card">
              <span>Selected day</span>
              <strong>{selectedDietDay.session.title}</strong>
              <small>
                {formatDate(selectedDietDay.iso)} · Calendar week {selectedDietDay.week}
              </small>
            </div>
            <div className={`header-status-card sync-mini ${cloudStatus}`}>
              <span>Save</span>
              <strong>{localSaveError ? "Save needs attention" : lastSavedAt ?? "Ready"}</strong>
              <small>{syncHeadline}</small>
            </div>
          </div>

        </header>

        <section className="diet-summary-panel" aria-labelledby="diet-heading">
          <div>
            <p className="eyebrow">{usesBatchMenu ? selectedMealContext.training ? "Training fuel" : "Recovery fuel" : "Nutrition history"}</p>
            <h2 id="diet-heading">
              {usesBatchMenu ? "Meal plan" : selectedDietTarget.label}
            </h2>
            <p className="diet-summary-date">{formatDate(selectedDietDay.iso)}</p>
            <details className="diet-coach-note">
              <summary>Today&apos;s coaching</summary>
              <p>{selectedDietCoachNote}</p>
            </details>
          </div>
          {usesBatchMenu ? <div className="fuel-budget">
            <div className="block-line"><strong>{dietCompletedMealCount}/4 meals eaten</strong><span>{selectedPrepBatch.block.days}-day batch</span></div>
            {selectedPrepTotals.missing ? <p>Earlier meals lack portion data. Totals unavailable.</p> :
              <div className="fuel-meters">{[
                { name: "Energy", unit: "kcal", used: selectedPrepTotals.loggedEnergy, total: selectedPrepTotals.calories },
                { name: "Protein", unit: "g", used: selectedPrepTotals.loggedProtein, total: selectedPrepTotals.protein },
              ].map(m => <div key={m.name}>
                <small>{m.name} · logged / planned</small>
                <div><strong>{Math.round(m.used).toLocaleString()}</strong> / {Math.round(m.total).toLocaleString()} {m.unit}</div>
                <progress aria-label={m.name + " logged"} value={m.used} max={m.total || 1} />
              </div>)}</div>}
            {selectedMealContext.nutrition && <p className="fuel-target">
              Target: {selectedMealContext.nutrition.calories.toLocaleString()} kcal · {selectedMealContext.nutrition.protein} g protein
            </p>}
          </div> : <div className="diet-target-grid">
            <div>
              <span>Calorie target</span>
              <strong>{selectedDietTarget.calories}</strong>
            </div>
            <div>
              <span>Protein</span>
              <strong>{selectedDietTarget.protein}</strong>
            </div>
            <div>
              <span>Carbs</span>
              <strong>{selectedDietTarget.carbs}</strong>
            </div>
            <div>
              <span>Fat</span>
              <strong>{selectedDietTarget.fat}</strong>
            </div>
          </div>}
          {!usesBatchMenu && <details className={`adaptive-diet-panel ${adaptiveDietCoach.tone}`}>
            <summary>
              <span className="eyebrow"><Icon name="spark" size={14} /> Today&apos;s portion coach · {adaptiveDietCoach.label}</span>
              <strong>{adaptiveDietCoach.headline}</strong>
            </summary>
            <p>{adaptiveDietCoach.detail}</p>
            <div className="adaptive-signal-grid" aria-label="Signals used for today's portion guidance">
              <span>
                <strong>{adaptiveDietCoach.label}</strong>
                Coach mode
              </span>
              <span>
                <strong>{adaptiveDietCoach.trend.label}</strong>
                Weight trend
              </span>
              <span>
                <strong>{adaptiveDietCoach.adherence.label}</strong>
                Workout follow-through
              </span>
              <span>
                <strong>{proteinReference.label}</strong>
                Protein basis
              </span>
            </div>
          </details>}
        </section>

        <section className="diet-control-panel" aria-label="Diet day controls">
          <label className="week-jump">
            <span>Jump to week</span>
            <select
              value={selectedDietWeekStart}
              onChange={(event) => setSelectedDietDate(event.target.value)}
              aria-label="Jump to diet week"
            >
              {weekOptions.map((week) => (
                <option key={week.value} value={week.value}>
                  Week of {dateFromIso(week.value).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "2-digit" })}
                </option>
              ))}
            </select>
          </label>
          <nav className="diet-week-strip" aria-label="Choose diet day">
            {currentDietWeekDays.map((day) => {
              const log = normalizeDietDayLog(store.dietDays[day.iso]);
              const batchDay = day.iso >= store.mealPrep.startedOn;
              const servings = batchDay ? prepBatch(store.mealPrep, day.iso, prepContextForDate).servings
                .filter(row => row.date === day.iso) : [];
              const missingPortion = servings.some(row => log.meals[row.slot] && !log.portions?.[row.slot]);
              const foodCalories = servings.reduce((sum, row) =>
                sum + (log.meals[row.slot] ? log.portions?.[row.slot]?.calories ?? 0 : row.serving.calories), 0);
              return (
                <button
                  key={day.iso}
                  className={`diet-day-button ${day.iso === selectedDietDay.iso ? "active" : ""} ${
                    log.completed ? "complete" : ""
                  } ${dietDayTypeForPlanDay(day)} ${day.session.accent}`}
                  onClick={() => setSelectedDietDate(day.iso)}
                  type="button"
                >
                  <span>{day.dayName.slice(0, 3)}</span>
                  <strong>{dateFromIso(day.iso).getDate()}</strong>
                  <small>
                    {log.completed ? <Check aria-label="Completed" size={16} /> : missingPortion ? "N/A" : batchDay ? <>{foodCalories}<br />kcal</> : personalizedDietTarget(
                      dietDayTypeForPlanDay(day),
                      store.settings,
                      proteinReference.weight,
                    ).calories}
                  </small>
                </button>
              );
            })}
          </nav>
          <div className="strip-actions diet-date-actions">
            <button type="button" aria-label="Previous diet day" onClick={() => setSelectedDietDate(previousDietDay.iso)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setSelectedDietDate(closestProgramDate(new Date(), store.program.startedOn))}>
              Today
            </button>
            <button type="button" aria-label="Next diet day" onClick={() => setSelectedDietDate(nextDietDay.iso)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </section>

        {!usesBatchMenu && <section className="diet-progress-panel" aria-label="Diet progress">
          <div className="progress-meter">
            <div>
              <span>Meal progress</span>
              <strong>
                {dietCompletedMealCount}/{dietMealRows.length}
              </strong>
            </div>
            <div className="progress-track">
              <span style={{ width: `${dietCompletionPercent}%` }} />
            </div>
          </div>
          <span className={`diet-status-chip ${dietDayComplete ? "complete" : "open"}`}>
            {dietDayComplete ? "Diet day complete" : "Meals open"}
          </span>
        </section>}

        {usesBatchMenu ? <>
          {renderSharedPrep(selectedDietDay.iso)}
          <details className="diet-coach-note prep-fuel-disclosure">
            <summary>Training fuel & daily notes</summary>
            <p>{selectedMealContext.training
              ? "Keep lunch complete. Have your planned snack 1-3 hours before an evening workout, then dinner afterwards. No extra shake is required."
              : "Keep regular meals and protein on easier days, too. No meals are removed to make up for missed training."}</p>
            <p>Bring water. If you feel faint, stop and sit or lie down; food cannot guarantee this will not happen.</p>
            <label className="notes-field">Today&apos;s note<textarea value={selectedDietLog.notes}
              placeholder="Meal prep, appetite, or anything to remember..."
              onChange={(event) => updateDietDay(selectedDietDay.iso, (log) => ({ ...log, notes: event.target.value }))} /></label>
          </details>
        </> : <div className="diet-layout">
          <section className="diet-meal-stack" aria-label="Meals for selected day">
            {dietMealRows.map((meal, mealIndex) => (
              <article
                key={meal.slot}
                data-meal-order={mealIndex + 1}
                className={`diet-meal-card slot-${meal.slot} ${meal.isComplete ? "complete" : ""} ${
                  meal.isSwapped ? "swapped" : ""
                }`}
              >
                <div className="diet-meal-header">
                  <img src={meal.recipe.photo} alt={`${meal.recipe.title} plate`} loading="lazy" />
                  <div className="diet-meal-content">
                    <div className="diet-meal-topline">
                      <span className="diet-slot-chip">{meal.label}</span>
                      <span className="diet-timing-chip">{meal.timing}</span>
                      {meal.isSwapped && <span className="diet-swap-chip">Swap version</span>}
                    </div>
                    <h3>{meal.recipe.title}</h3>
                    <div className="diet-macro-row">
                      <span>Base: {meal.recipe.calories}</span>
                      <span>{meal.recipe.protein}</span>
                    </div>
                    <div className="diet-tag-row">
                      {meal.recipe.tags.slice(0, 4).map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                  </div>
                </div>

                {meal.isSwapped && (
                  <div className="swap-alert diet-swap-alert">
                    <div>
                      <span className="swap-alert-label">
                        <Icon name="swap" size={15} /> Swap version
                      </span>
                      <strong>{meal.recipe.title}</strong>
                      <small>Original plan: {meal.baseRecipe.title}</small>
                    </div>
                    <button
                      className="swap-revert-button"
                      type="button"
                      onClick={() => setDietSwap(meal.slot, meal.baseRecipe.id)}
                    >
                      Revert to original
                    </button>
                  </div>
                )}

                <div className="meal-portion-preview"><span>Recipe amounts</span><p>{meal.recipe.ingredients.slice(0, 2).join(" · ")}</p>
                  <button className="portion-details-link" type="button" onClick={() => {
                    setMealTab("portion"); setOpenDietHowToSlot(meal.slot); setOpenDietSwapSlot(null);
                  }}>{meal.portionAdvice.status} · View portion</button>
                </div>

                <div className="diet-meal-actions">
                  <button
                    className={`diet-complete-button ${meal.isComplete ? "complete" : ""}`}
                    type="button"
                    disabled={selectedDietDay.iso > calendarDate}
                    onClick={() => toggleDietMeal(meal.slot)}
                  >
                    <Icon name={meal.isComplete ? "check" : "activity"} size={16} />
                    {meal.isComplete ? "Done" : "Mark eaten"}
                  </button>
                  <button
                    className="diet-howto-button"
                    type="button"
                    aria-expanded={openDietHowToSlot === meal.slot}
                    onClick={() => {
                      setOpenDietSwapSlot(null);
                      setMealTab("cook");
                      setOpenDietHowToSlot((slot) => (slot === meal.slot ? null : meal.slot));
                    }}
                  >
                    <Icon name="library" size={16} />
                    Make It
                  </button>
                  <button
                    className="diet-swap-button"
                    type="button"
                    onClick={() => {
                      setOpenDietHowToSlot(null);
                      setOpenDietSwapSlot((slot) => (slot === meal.slot ? null : meal.slot));
                    }}
                  >
                    <Icon name="swap" size={16} />
                    Swap
                  </button>
                  {meal.isSwapped && (
                    <button
                      className="diet-original-button"
                      type="button"
                      onClick={() => setDietSwap(meal.slot, meal.baseRecipe.id)}
                    >
                      Revert to original
                    </button>
                  )}
                </div>

                {openDietHowToSlot === meal.slot && (
                  <div
                    className="diet-howto-panel"
                  >
                    <SectionTabs id={`meal-${meal.slot}`} label={`${meal.label} recipe sections`} value={mealTab} onChange={setMealTab}
                      tabs={[{ id: "ingredients", label: "Ingredients" }, { id: "cook", label: "Cook" }, { id: "portion", label: "Portion" }]} />
                    <div role="tabpanel" id={`meal-${meal.slot}-panel-${mealTab}`} aria-labelledby={`meal-${meal.slot}-tab-${mealTab}`}>
                    {meal.isSwapped && (
                      <p className="swap-note">
                        Swap version. Original plan: {meal.baseRecipe.title}. Use the revert button above if you want the main plan meal back.
                      </p>
                    )}
                    {mealTab === "ingredients" && <div className="diet-basics-grid"><h4>Ingredients</h4><ul>{meal.recipe.ingredients.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                    {mealTab === "cook" && <><h4>How To: {meal.recipe.title}</h4><ol className="diet-howto-steps">
                      {meal.howTo.map((step, stepIndex) => (
                        <li key={`${meal.recipe.id}-how-to-${stepIndex}`}>{step}</li>
                      ))}
                    </ol></>}
                    {mealTab === "portion" && <div className={`smart-portion-card ${meal.portionAdvice.tone}`}>
                      <h4>Plate your serving</h4><ul>{meal.recipe.plate.map((item) => <li key={item}>{item}</li>)}</ul>
                      <h4>{meal.portionAdvice.title}</h4><p>{meal.portionAdvice.detail}</p>
                      <ul>{meal.portionAdvice.items.map((item) => <li key={item}>{item}</li>)}</ul>
                    </div>}
                    </div>
                  </div>
                )}

                {openDietSwapSlot === meal.slot && (
                  <div
                    className="diet-swap-panel"
                  >
                    <div className="flow-heading">
                      <h4>Swap {meal.label}</h4>
                      <span>Same meal category</span>
                    </div>
                    <div className="diet-swap-grid">
                      {meal.swaps.map((recipe) => (
                        <button
                          key={recipe.id}
                          type="button"
                          onClick={() => setDietSwap(meal.slot, recipe.id)}
                        >
                          <strong>{recipe.shortTitle}</strong>
                          <span>{recipe.calories} · {recipe.protein}</span>
                          <small>{recipe.tags.slice(0, 3).join(" / ")}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </section>

          <aside className="diet-side-panel" aria-label="Diet notes and tracking">
            <section className="diet-side-card preworkout-fuel-card">
              <p className="eyebrow">
                <Icon name="activity" size={14} /> Fuel timing
              </p>
              <div className="flow-heading">
                <h2>{afterWorkGymFuel.title}</h2>
                <span>{afterWorkGymFuel.label}</span>
              </div>
              <div className="fuel-step-list">
                {afterWorkGymFuel.steps.map((step) => (
                  <div key={step.label}>
                    <strong>{step.label}</strong>
                    <span>{step.detail}</span>
                  </div>
                ))}
              </div>
              <p className="fuel-caution">{afterWorkGymFuel.caution}</p>
            </section>

            <section className="diet-side-card shopping-list-card">
              <p className="eyebrow">
                <Icon name="cart" size={14} /> To buy
              </p>
              <h2>This week</h2>
              <p>Use this as the weekly ingredient list for the recipes currently showing, including your swaps.</p>
              <div className="shopping-list-groups">
                {dietShoppingGroups.map((group) => (
                  <details key={group.category} className="shopping-group">
                    <summary>
                      <h3>{group.category}</h3>
                      <span>{group.items.length} items</span>
                    </summary>
                    {group.items.slice(0, 8).map((item) => (
                      <div key={`${group.category}-${item.name}`} className="shopping-item">
                        <strong>{item.name}</strong>
                        <span>{item.recipeNames.length} meal{item.recipeNames.length === 1 ? "" : "s"}</span>
                        <small>{item.portions.slice(0, 2).join(" · ")}</small>
                      </div>
                    ))}
                  </details>
                ))}
              </div>
            </section>

            <section className="diet-side-card">
              <p className="eyebrow">Scenario help</p>
              <h2>Smart swaps</h2>
              <div className="scenario-list">
                <div>
                  <strong>Need lifting fuel</strong>
                  <span>Use cottage banana, yogurt banana toast, yogurt oats, or shake meal.</span>
                </div>
                <div>
                  <strong>No cooked protein</strong>
                  <span>Use a yogurt bowl, cottage bowl, tuna plate, or emergency shake.</span>
                </div>
                <div>
                  <strong>Sensitive stomach</strong>
                  <span>Choose banana, toast, yogurt, or lower-fibre meals near training.</span>
                </div>
              </div>
            </section>

            <section className="diet-side-card">
              <p className="eyebrow">Diet notes</p>
              <h2>Today</h2>
              <label className="notes-field">
                Note
                <textarea
                  value={selectedDietLog.notes}
                  placeholder="Hunger, digestion, swaps, meal prep, or anything to remember..."
                  onChange={(event) =>
                    updateDietDay(selectedDietDay.iso, (log) => ({
                      ...log,
                      notes: event.target.value,
                    }))
                  }
                />
              </label>
            </section>
          </aside>
        </div>}

        <AchievementMoment label={achievementMoment} />
        <PrimaryAppDock active={primaryDestination} onSelect={switchPrimaryDestination} notice={undoNotice} />
      </main>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <main className={`app-shell workout-shell section-${activeSection} ${keyboardOpen ? "keyboard-open" : ""}`}>
      <ProductNavigation
        activeMode="workout"
        onAccount={() => { setAppMode("hub"); setAccountRequested(true); }}
        statusLabel={localSaveError ? "Save needs attention" : syncHeadline}
        statusTone={productStatusTone}
        onSelect={switchProductMode}
      />
      <DeviceSaveStatus status={deviceSave} />
      <header className={`app-header ${headerDay.session.accent}`} aria-label="Recomp Gym Console">
        <div className="brand-lockup">
          <span className="brand-mark">W</span>
          <div>
            <p className="eyebrow">Training · {activeSectionLabel}</p>
            <h1>{activeSection === "progress" ? "Progress" : activeSection === "week" ? "Schedule" : activeSection === "library" ? "Exercises" : "Workout"}</h1>
          </div>
        </div>

        <div className="header-status-grid" aria-label="Current status">
          <div className="header-status-card">
            <span>{headerDay.iso === currentProgramDate ? "Today" : "Selected day"}</span>
            <strong>{headerDay.session.title}</strong>
            <small>
              {formatDate(headerDay.iso)} · Calendar week {headerDay.week}
            </small>
          </div>
          <div className={`header-status-card sync-mini ${cloudStatus}`}>
            <span>Save</span>
            <strong>{localSaveError ? "Save needs attention" : lastSavedAt ?? "Ready"}</strong>
            <small>{syncHeadline}</small>
          </div>
        </div>
      </header>

      <nav className="section-tabs" aria-label="Main app sections">
        {navItems.map(({ id, label, icon }) => (
          <button
            key={id}
            className={activeSection === id ? "active" : ""}
            type="button"
            onClick={() => switchSection(id)}
            aria-current={activeSection === id ? "page" : undefined}
          >
            <Icon name={icon} size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <nav className="workout-context-nav" aria-label="Workout planning tools">
        <button
          className={activeSection === "week" ? "active" : ""}
          type="button"
          onClick={() => switchSection("week")}
          aria-current={activeSection === "week" ? "page" : undefined}
        >
          <CalendarDays aria-hidden="true" size={17} />
          Week plan
        </button>
        <button
          className={activeSection === "library" ? "active" : ""}
          type="button"
          onClick={() => switchSection("library")}
          aria-current={activeSection === "library" ? "page" : undefined}
        >
          <LibraryBig aria-hidden="true" size={17} />
          Exercise library
        </button>
      </nav>

      <section className="week-planner" aria-label="Program week">
        <div className="week-planner-top">
          <div>
            <p className="eyebrow">Calendar week {selectedDay.week}</p>
            <h2>{selectedDay.session.title}</h2>
          </div>
          <label className="week-jump">
            <span>Jump to week</span>
            <select
              value={selectedWeekStart}
              onChange={(event) => setSelectedDate(event.target.value)}
              aria-label="Jump to week"
            >
              {weekOptions.map((week) => (
                <option key={week.value} value={week.value}>
                  {week.label} · {week.detail}
                </option>
              ))}
            </select>
          </label>
        </div>

        <nav className="week-grid" aria-label="Days in selected week">
          {currentWeekDays.map((day) => (
            <button
              key={day.iso}
              className={`week-day-card ${day.iso === selectedDay.iso ? "active" : ""} ${
                dayStatusForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))
              } ${day.session.type}`}
              onClick={() => setSelectedDate(day.iso)}
              type="button"
              aria-label={`${formatDate(day.iso)} ${day.session.title}, ${dayStatusLabel(dayStatusForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])))}`}
            >
              <span>{day.dayName.slice(0, 3)}</span>
              <strong>{day.session.code}</strong>
              <small>{day.session.title}</small>
            </button>
          ))}
        </nav>
      </section>

      <section className="progress-strip" aria-label="Program progress">
        <div className="progress-meter">
          <div>
            <span>Program progress</span>
            <strong>{stats.percent}%</strong>
          </div>
          <div className="progress-track">
            <span style={{ width: `${stats.percent}%` }} />
          </div>
        </div>
        <div className="quick-stat">
          <span>Streak</span>
          <strong>{stats.streak}</strong>
        </div>
        <div className="quick-stat">
          <span>Completed</span>
          <strong>
            {Math.min(trainingProgress.credits, trainingProgress.target)}/{trainingProgress.target} lifts
          </strong>
        </div>
        <div className="strip-actions">
          <button type="button" onClick={() => setSelectedDate(previousDay.iso)}>
            Prev
          </button>
          <button type="button" onClick={goToCurrentProgramDay}>
            Today
          </button>
          <button type="button" onClick={() => setSelectedDate(nextDay.iso)}>
            Next
          </button>
        </div>
      </section>

      <div className="mobile-save-status" aria-live="polite">
        <span>Local save</span>
        <strong>{localSaveError ? "Save needs attention" : isHydrated ? lastSavedAt ?? "Ready" : "Loading"}</strong>
      </div>

      <details className="today-calendar" open={calendarOpen} onToggle={(event) => setCalendarOpen(event.currentTarget.open)}>
        <summary><CalendarDays size={18} aria-hidden="true" /><span>{formatDate(selectedDay.iso)}<small>{selectedDay.iso === currentProgramDate ? "Today" : "Viewing another day"} · Change day</small></span><ChevronRight size={18} aria-hidden="true" /></summary>
      <section className="today-day-switcher" aria-label="Choose workout day">
        <div>
          <p className="eyebrow">Selected workout day</p>
          <h2>{selectedDay.session.title}</h2>
          <p>
            {formatDate(selectedDay.iso)} · Calendar week {selectedDay.week}
          </p>
        </div>
        <label className="week-jump">
          <span>Jump to week</span>
          <select
            value={selectedWeekStart}
            onChange={(event) => setSelectedDate(event.target.value)}
            aria-label="Jump to week"
          >
            {weekOptions.map((week) => (
              <option key={week.value} value={week.value}>
                {week.label} · {week.detail}
              </option>
            ))}
          </select>
        </label>
        <nav className="today-week-strip" aria-label="Choose day in selected week">
          {currentWeekDays.map((day) => (
            <button
              key={day.iso}
              className={`today-day-button ${day.iso === selectedDay.iso ? "active" : ""} ${
                dayStatusForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))
              } ${day.session.type}`}
              onClick={() => { setSelectedDate(day.iso); setCalendarOpen(false); }}
              type="button"
              aria-label={`${formatDate(day.iso)} ${day.session.title}, ${dayStatusLabel(dayStatusForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso])))}`}
            >
              <span>{day.dayName.slice(0, 3)}</span>
              <strong>{day.session.code}</strong>
              <small>{day.index + 1}</small>
            </button>
          ))}
        </nav>
        <button className="back-to-today" type="button" onClick={() => { goToCurrentProgramDay(); setCalendarOpen(false); }}>Back to Today</button>
      </section>
      </details>

      <section className="gym-mode-shell" aria-label="Gym mode">
        <div className="gym-day-context">
          <div>
            <p className="eyebrow">Gym Mode · Today</p>
            <h2>{formatDate(gymDay.iso)}</h2>
            <p>{gymDay.session.title}</p>
          </div>
          {!gymSessionResolved && gymDayStatus !== "complete" && (
            <button className="day-skip-button" type="button"
              aria-label={`Skip today's workout, ${formatDate(gymDay.iso)}`}
              onClick={() => requestSkipReason(gymCoachDay, null, "gym")}>
              <Icon name="x" size={18} /> Skip Today
            </button>
          )}
        </div>
        {gymEarnedLoads.length > 0 && <section className="session-load-recap" aria-label="Earned next workout recommendations">
          <h3><Sparkles size={18} aria-hidden="true" /> Next workout</h3>
          <p role="status">{gymEarnedLoads.length} {gymEarnedLoads.length === 1 ? "movement has" : "movements have"} earned a weight recommendation. No need to add weight or extra sets now.</p>
          {gymEarnedLoads.map(move => <div key={move.originalExercise.id}>
            <strong>{move.activeExercise.name} · {formatDate(move.loadGuidance!.date, "short")}</strong>
            <p>{move.loadGuidance!.recommendation.action!.instruction}</p>
          </div>)}
        </section>}
        {gymSessionResolved ? (
          <section className="empty-gym-card gym-session-summary" aria-live="polite">
            <span className={`day-status-chip ${gymDayStatus}`}>{dayStatusLabel(gymDayStatus)}</span>
            <h2>{gymLog.daySkipReason ? "Day skipped" : gymDayStatus === "complete" ? "Workout complete" : "Finished with skips"}</h2>
            {gymLog.daySkipReason && <p>Reason: {skipReasonLabel(gymLog.daySkipReason)}. Your logged sets and weights are saved.</p>}
            {gymMoveRows.length > 0 && <p>{gymCompletedMoves} moves completed · {gymSkippedMoves} skipped</p>}
            <div className="day-summary-actions">
              {gymLog.daySkipReason && (
                <button type="button" onClick={() => {
                  updateDay(gymDay.iso, (log) => reopenPlanDay(gymCoachDay, log));
                  setGymStartedAt(Date.now());
                }}>
                  Resume Day
                </button>
              )}
              <button type="button" onClick={() => { goToCurrentProgramDay(); setActiveSection("today"); }}>
                Review Today
              </button>
            </div>
          </section>
        ) : currentGymMove && currentGymExercise && currentGymRows ? (
          <article
            key={`${gymDay.iso}:${currentGymExercise.id}`}
            className={`gym-card ${currentGymExercise.family} ${currentGymMove.isSkipped ? "skipped" : ""}`}
          >
            <div className="gym-topbar">
              <button
                type="button"
                onClick={goToPreviousGymMove}
                disabled={!hasPreviousUnfinishedGymMove}
                aria-label="Previous move"
              >
                <Icon name="chevronLeft" size={18} />
              </button>
              <span>
                Move {gymExerciseIndex + 1} of {gymExercises.length} · Elapsed {formatDuration(gymElapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={goToNextGymMove}
                disabled={!hasNextUnfinishedGymMove}
                aria-label="Next move"
              >
                <Icon name="chevronRight" size={18} />
              </button>
            </div>
            <div className="gym-live-progress" aria-label={`${gymSessionProgressPercent}% of today's workout resolved`}>
              <span style={{ width: `${gymSessionProgressPercent}%` }} />
            </div>

            <div className={`gym-main ${currentGymExercise.youtubeId ? "" : "no-video"}`}>
              <div>
                <div className="exercise-labels">
                  <span className="family-chip">{familyLabel(currentGymExercise.family)}</span>
                  <span className={`priority-chip priority-${currentGymMove.priority}`}>
                    {currentGymMove.priorityLabel}
                  </span>
                  <span className={`move-status-chip ${currentGymMove.status}`}>
                    {currentGymMove.statusLabel}
                  </span>
                  {currentGymLocation && (
                    <span className={`location-chip ${currentGymLocation.type}`}>
                      {currentGymLocation.label}
                    </span>
                  )}
                  <span className="order-chip">
                    {completedRows(currentGymRows)}/{currentGymRows.length} sets
                  </span>
                  {currentGymMove.isSwapped && currentGymOriginalExercise && (
                    <span className="swap-chip">Swap version</span>
                  )}
                </div>
                <h2>{currentGymExercise.name}</h2>
                <p>{currentGymTarget}</p>
              </div>
              {(currentGymExercise.youtubeId || currentGymExercise.motionDemo) && (
                <div className="gym-media-stack">
                  <ExerciseMedia key={currentGymExercise.id} exercise={currentGymExercise} variant="gym" />
                  <ExerciseMediaLinks exercise={currentGymExercise} />
                </div>
              )}
            </div>

            {!["trial", "class"].includes(gymDay.session.connected?.kind ?? "") && <details className="gym-session-guidance">
              <summary>
                <span>Session guidance</span>
                <strong>{gymReadinessCopy.label} · {gymDay.session.code === "ROOM" ? "Room strength" : gymDay.session.connected?.strengthStage ? "Full body" : gymDay.session.connected?.kind === "home" ? "Comfortable effort" : gymPhase.rir}</strong>
              </summary>
              <div className={`gym-coach-strip readiness-${gymReadinessStatus}`}>
                <div>
                  <span>Today</span>
                  <strong>{gymDay.session.code === "ROOM" ? "Room strength" : gymDay.session.connected?.strengthStage ? phases[gymDay.session.connected.strengthStage].name : gymDay.session.connected?.alternatingStage ? alternatingStages[gymDay.session.connected.alternatingStage].label : gymDay.session.connected?.kind === "home" ? "Home A/B" : gymPhase.title}</strong>
                  <small>{block && gymDay.session.connected?.strengthStage ? `Full body · Week ${block.week}` : `Training Week ${gymTrainingWeek}`} · {gymDay.session.connected?.kind === "home" ? gymSessionTime : `${gymPhase.timeCap} · ${gymSessionTime}`}</small>
                </div>
                <div>
                  <span>Working effort</span>
                  <strong>{gymDay.session.code === "ROOM" || gymDay.session.connected?.strengthStage ? gymReadinessStatus === "green" ? "About 2 clean reps left" : "Easy effort" : gymDay.session.connected?.kind === "home" ? "3–4 clean reps available" : gymPhase.rir}</strong>
                  <small>{gymDay.session.connected?.kind === "home" ? "Keep warm-ups easy and stop before form breaks. Never hold your breath." : rirExplanationForWeek(gymTrainingWeek)}</small>
                </div>
                <div>
                  <span>Readiness</span>
                  <strong>{gymReadinessCopy.label}</strong>
                  <small>{gymReadinessCopy.detail}</small>
                </div>
              </div>

              <div className="gym-priority-panel" aria-label="Gym priority plan">
                <div>
                  <span>Must complete</span>
                  <strong>
                    {gymPriorityBuckets.main.map((move) => move.activeExercise.shortName).join(" · ") || "Done"}
                  </strong>
                </div>
                <div>
                  <span>Next priority</span>
                  <strong>
                    {gymPriorityBuckets.accessory.map((move) => move.activeExercise.shortName).join(" · ") || "Done"}
                  </strong>
                </div>
                <div>
                  <span>Optional if time</span>
                  <strong>
                    {gymPriorityBuckets.optional.map((move) => move.activeExercise.shortName).join(" · ") || "None today"}
                  </strong>
                </div>
              </div>
            </details>}

            {restTimer && (
              <div className={`rest-timer-card ${restSecondsLeft === 0 ? "ready" : ""}`}>
                <div>
                  <span>{restSecondsLeft === 0 ? "Rest complete" : restTimer.label}</span>
                  <strong>{formatDuration(restSecondsLeft)}</strong>
                  <small>Use the full rest for better next-set quality.</small>
                </div>
                <div className="rest-timer-track">
                  <span style={{ width: `${restProgressPercent}%` }} />
                </div>
                <div className="rest-timer-actions">
                  <button type="button" onClick={() => setRestTimer(null)}>
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRestTimer((timer) =>
                        timer
                          ? {
                              ...timer,
                              endAt: Math.max(timer.endAt, Date.now()) + 30_000,
                              totalSeconds: timer.totalSeconds + 30,
                            }
                          : timer,
                      )
                    }
                  >
                    +30 sec
                  </button>
                </div>
              </div>
            )}

            {currentGymMove.isSwapped && currentGymOriginalExercise && (
              <div className="swap-alert workout-swap-alert">
                <div>
                  <span className="swap-alert-label">
                    <Icon name="swap" size={15} /> Swap version
                  </span>
                  <strong>{currentGymExercise.name}</strong>
                  <small>Original plan: {currentGymOriginalExercise.name}</small>
                </div>
                <button
                  className="swap-revert-button"
                  type="button"
                  onClick={() =>
                    setGymExerciseSwap(currentGymOriginalExercise.id, currentGymOriginalExercise.id)
                  }
                >
                  Revert to original
                </button>
              </div>
            )}

            <div className="gym-target-grid">
              <div>
                <span>Target</span>
                <strong>{currentGymTarget}</strong>
              </div>
              <div>
                <span>Rest</span>
                <strong>{currentGymRest}</strong>
              </div>
              <div>
                <span>Equipment</span>
                <strong>{currentGymExercise.equipment}</strong>
              </div>
              {currentGymLocation && (
                <div className={`location-fact ${currentGymLocation.type}`}>
                  <span>Where</span>
                  <strong>{currentGymLocation.label}</strong>
                  <small>{currentGymLocation.detail}</small>
                </div>
              )}
              <div>
                <span>Last load</span>
                <strong>
                  {currentGymPreviousLoad ? formatLoggedWeightText(currentGymPreviousLoad.weights) : "New"}
                </strong>
              </div>
            </div>

            {currentGymOriginalExercise && currentGymMove.swaps.length > 0 && (
              <div className="swap-control-strip" aria-label={`${currentGymOriginalExercise.name} swap options`}>
                <span>
                  <Icon name="swap" size={15} /> Swap
                </span>
                <button
                  className={!currentGymMove.isSwapped ? "selected" : ""}
                  aria-pressed={!currentGymMove.isSwapped}
                  type="button"
                  onClick={() => setGymExerciseSwap(currentGymOriginalExercise.id, currentGymOriginalExercise.id)}
                >
                  Original
                </button>
                {currentGymMove.swaps.map((swap) => (
                  <button
                    key={swap.id}
                    className={currentGymExercise.id === swap.id ? "selected" : ""}
                    aria-pressed={currentGymExercise.id === swap.id}
                    type="button"
                    onClick={() => setGymExerciseSwap(currentGymOriginalExercise.id, swap.id)}
                  >
                    {swap.shortName}
                  </button>
                ))}
              </div>
            )}

            {currentGymMove.loadGuidance ? <LoadGuidance guidance={currentGymMove.loadGuidance}
              dateLabel={formatDate(currentGymMove.loadGuidance.date, "short")} /> : currentGymSuggestion && (
              <div className={`load-suggestion smart-load ${currentGymSuggestion.tone}`}>
                <Icon name="spark" size={16} />
                <span>
                  <strong>{currentGymSuggestion.label}</strong>
                  <small>{currentGymSuggestion.detail}</small>
                </span>
              </div>
            )}
            {currentGymExercise.loadNote && <p className="equipment-load-note">{currentGymExercise.loadNote}</p>}

            {currentGymMove.beginnerTeaching && (
              <div className="beginner-teaching-card">
                <span>Month 1 coach</span>
                <p>{currentGymMove.beginnerTeaching}</p>
              </div>
            )}

            <div className="instant-cue-card">
              <span>Three cues now</span>
              <ul>
                {currentGymExercise.cues.slice(0, 3).map((cue) => (
                  <li key={cue}>{cue}</li>
                ))}
              </ul>
            </div>

            {currentGymOriginalExercise && (
              <div className={`skip-control-strip ${currentGymMove.isSkipped ? "is-skipped" : ""}`}>
                <span>
                  {currentGymMove.isSkipped
                    ? `Skipped because of ${skipReasonLabel(currentGymMove.skipReason ?? "other")}`
                    : "Need to skip this move?"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    currentGymMove.isSkipped
                      ? reopenSkippedExerciseForDay(gymCoachDay, currentGymOriginalExercise.id)
                      : requestSkipReason(gymCoachDay, currentGymOriginalExercise.id, "gym")
                  }
                >
                  {currentGymMove.isSkipped ? "Reopen Move" : "Skip Move"}
                </button>
              </div>
            )}

            <div
              className={`set-table gym-set-table ${tracksPerformance(currentGymExercise) ? "" : "no-load"}`}
              aria-label={`${currentGymExercise.name} gym set log`}
            >
              <div className="set-head">
                <span>Set</span>
                <span>Target</span>
                {currentGymTracksWeight && <span>Weight (lbs)</span>}
                {currentGymTracksWeight && <span>Reps</span>}
                {currentGymTracksWeight && <span>Feel</span>}
                <span>Done</span>
              </div>
              {currentGymRows.map((set, setIndex) => (
                <div className="set-row" key={`${currentGymExercise.id}-gym-${setIndex}`}>
                  <span>{setIndex + 1}</span>
                  <strong className="target-pill">{currentGymTarget.split(";")[0]}</strong>
                  {tracksPerformance(currentGymExercise) && <SetLoadFields exercise={currentGymExercise} set={set} setIndex={setIndex} onChange={updateGymSet} previous={currentGymPreviousLoad?.rows[setIndex]} />}
                  <label className="mini-check">
                    <input
                      type="checkbox"
                      checked={set.done}
                      aria-label={`${currentGymExercise.name} set ${setIndex + 1} complete`}
                      onChange={(event) =>
                        updateGymSet(currentGymExercise.id, setIndex, "done", event.target.checked)
                      }
                    />
                    <span />
                  </label>
                </div>
              ))}
            </div>

            <div className="gym-details-grid">
              <details className="form-details">
                <summary>How to do it</summary>
                <ul>
                  {currentGymExercise.cues.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
              </details>
              <details className="form-details">
                <summary>Common mistakes</summary>
                <ul>
                  {currentGymExercise.avoid.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
              </details>
            </div>

            {upcomingGymMove && (
              <button
                className="gym-next-preview"
                type="button"
                onClick={goToNextGymMove}
              >
                <span>Next open movement</span>
                <strong>{upcomingGymMove.activeExercise.name}</strong>
                <small>{upcomingGymMove.target}</small>
                <ChevronRight aria-hidden="true" size={20} />
              </button>
            )}

            <div className="gym-action-bar">
              <button
                type="button"
                onClick={goToPreviousGymMove}
                disabled={!hasPreviousUnfinishedGymMove}
                aria-label="Previous move"
              >
                <Icon name="chevronLeft" size={18} />
                <span className="gym-action-label optional">Previous</span>
              </button>
              <button
                className={`primary ${
                  gymPrimaryIsResolved
                    ? currentGymMove?.isSkipped
                      ? "is-skipped"
                      : "is-complete"
                    : "is-pending"
                }`}
                type="button"
                onClick={completeNextGymSet}
                aria-label={gymPrimaryFullLabel}
              >
                <Icon name={gymPrimaryIsResolved ? "check" : "activity"} size={18} />
                <span className="gym-action-label gym-action-full">{gymPrimaryFullLabel}</span>
                <span className="gym-action-label gym-action-short">{gymPrimaryShortLabel}</span>
              </button>
              <button
                type="button"
                onClick={goToNextGymMove}
                disabled={!hasNextUnfinishedGymMove}
                aria-label="Next move"
              >
                <span className="gym-action-label optional">Next</span>
                <Icon name="chevronRight" size={18} />
              </button>
            </div>
          </article>
        ) : (
          <section className="empty-gym-card">
            <p className="eyebrow">{gymDay.session.title}</p>
            <h2>No gym moves today</h2>
            <p>{gymSessionSummary}</p>
            <button type="button" onClick={() => { goToCurrentProgramDay(); setActiveSection("today"); }}>
              Back to Today
            </button>
          </section>
        )}
      </section>

      <div className="layout-grid">
        <section className={`workout-panel today-command-panel ${selectedDay.session.accent}`} aria-labelledby="today-heading">
          <div className={`today-command-header${selectedDay.session.code === "ROOM" || selectedDay.session.connected?.strengthStage ? " full-body-heading" : ""}`}>
            <div>
              <p className="eyebrow">{selectedDay.session.connected?.strengthStage ? focus[selectedDay.session.accent as FullBodyDay] : sessionTypeLabels[selectedDay.session.type]}</p>
              <h2 id="today-heading">{selectedDay.session.title}</h2>
              <p className="today-command-date">
                {selectedDay.session.code === "ROOM" || selectedDay.session.connected?.strengthStage ? selectedSessionTime : `${formatDate(selectedDay.iso)} · Training Week ${selectedTrainingWeek}`}
              </p>
              <p className="today-session-count">{isRestDay(selectedCoachDay) ? "Rest is planned. No tasks or completion check needed." : workoutMoveRows.length
                ? `${completedMoveCount} of ${workoutMoveRows.length} movements complete`
                : `${completedTaskCount} of ${selectedDay.session.tasks.length} recovery steps complete`}</p>
              {!isRestDay(selectedCoachDay) && <progress className="today-header-progress" aria-label="Workout progress"
                max={workoutMoveRows.length || selectedDay.session.tasks.length || 1}
                value={workoutMoveRows.length ? completedMoveCount : completedTaskCount} />}
              {selectedDay.iso !== currentProgramDate && <button className="back-to-today" type="button" onClick={goToCurrentProgramDay}>Back to Today</button>}
              {((!selectedDay.session.connected?.strengthStage && selectedDay.session.code !== "ROOM") || selectedDayStatus !== "incomplete") && <span className={`day-status-chip ${selectedDayStatus}`}>
                {selectedDayStatusText}
              </span>}
            </div>
            {roomAvailable && selectedDay.iso === calendarDate && <div role="group" aria-label="Today's session" className="session-choice">
              <button type="button" aria-pressed={!previewRoom} onClick={() => { setRoomPreview(""); setExpandedTodayMoveId(null); }}>
                <Dumbbell size={18} aria-hidden="true" />Full gym<small>{scheduledToday.session.time}</small>
              </button>
              <button type="button" aria-pressed={previewRoom} onClick={() => { setRoomPreview(roomKey); setExpandedTodayMoveId(null); }}>
                <Activity size={18} aria-hidden="true" />Room only<small>{roomSession.time}</small>
              </button>
            </div>}
            <div className="today-actions">
              {nextOpenMove && (
                <button
                  className="today-continue-button"
                  type="button"
                  onClick={focusNextTodayMove}
                >
                  <Icon name="activity" size={18} /> {(selectedDay.session.code === "ROOM" || selectedDay.session.connected?.strengthStage) && !completedMoveCount ? "Start workout" : "Continue Today"}
                </button>
              )}
              {selectedExercises.length > 0 && (
                <button className="gym-launch-button" type="button" onClick={() => switchSection("gym")}
                  aria-label={`Open Gym Mode for today, ${formatDate(gymDay.iso)}`}>
                  <Icon name="play" size={18} /> {selectedDay.iso === currentProgramDate ? "Gym Mode" : "Gym Mode · Today"}
                </button>
              )}
              {!isRestDay(selectedCoachDay) && <button className="day-skip-button" type="button" disabled={selectedDayComplete}
                aria-label={`${selectedLog.daySkipReason ? "Resume" : "Skip"} workout for ${formatDate(selectedDay.iso)}`}
                onClick={() => selectedLog.daySkipReason
                  ? updateDay(selectedDay.iso, (log) => reopenPlanDay(selectedCoachDay, log))
                  : requestSkipReason(selectedCoachDay, null, "today")}>
                <Icon name={selectedLog.daySkipReason ? "play" : "x"} size={18} />
                {selectedLog.daySkipReason ? "Resume Day" : selectedDay.iso === currentProgramDate ? "Skip Today" : "Skip Day"}
              </button>}
              {!isRestDay(selectedCoachDay) && <button
                className={`complete-button ${selectedDayComplete ? "is-complete" : ""} ${
                  selectedDayStatus === "finished-with-skips" || selectedDayStatus === "skipped" ? "is-skipped" : ""
                }`}
                type="button"
                disabled={selectedDayComplete || completionIsFuture(selectedDay, calendarDate)}
                onClick={() =>
                  updateDay(selectedDay.iso, (log) => completePlanDay(selectedCoachDay, log), "Workout completed")
                }
              >
                {selectedCompletionButtonLabel}
              </button>}
              {isRestDay(selectedCoachDay) && <span className="rest-day-note">Rest day · no check-in needed</span>}
            </div>
          </div>

          {selectedDay.session.code === "ROOM" && <div className="strength-cue" role="status">
            <Activity size={19} aria-hidden="true" /><div>
              <strong>{selectedDayComplete ? "Room session logged" : selectedReadinessStatus !== "green" ? selectedReadinessCopy.label : "Four moves, no weights"}</strong>
              <p>{selectedDayComplete ? "Back to your regular schedule next time. No catch-up session needed." :
                selectedReadinessStatus !== "green" ? selectedReadinessCopy.detail : roomSession.summary}</p>
              <p>Counts toward consistency, not full lifts.{previewRoom && " Your first entry locks today's choice."}</p>
            </div></div>}
          {selectedDay.session.connected?.strengthStage && <div className="strength-cue">
            <Dumbbell size={19} aria-hidden="true" /><div>
            <strong>{selectedReadinessStatus === "green" ? phases[selectedDay.session.connected.strengthStage].name : selectedReadinessCopy.label}</strong>
            <p>{selectedReadinessStatus !== "green" ? selectedReadinessCopy.detail : selectedDayComplete
              ? qualifiesForStage(selectedCoachDay, selectedLog) ? "This session counts toward your next training stage." : "Session recorded. No extra sets needed. Check reps, pounds and feel to track progression."
              : "Keep warm-ups easy. For 8-12 reps, finish with about two good reps left. If 12 feels effortless, log Too easy to build toward a heavier load. If 8 is shaky, go lighter."}</p>
            </div></div>}
          {isRestDay(selectedCoachDay) && threeDayStart(store.coaching, selectedDay.iso) && <div className="strength-cue"><Activity size={19} aria-hidden="true" /><div>
            <strong>Recovery, not a missed workout</strong>
            <p>Start with a 10-minute walk after lunch. When that feels easy, add another after work or walk on the treadmill. Full rest is fine.</p></div></div>}
          <div className={`today-coach-prompt ${selectedDayStatus}`} aria-live="polite">
            <span className="today-coach-icon"><Sparkles aria-hidden="true" size={19} /></span>
            <div>
              <small>{todayCoachPrompt.label}</small>
              <strong>{todayCoachPrompt.headline}</strong>
              <p>{todayCoachPrompt.detail}</p>
            </div>
            {nextOpenMove && (
              <button type="button" onClick={focusNextTodayMove} aria-label="Go to the next open movement">
                <ChevronRight aria-hidden="true" size={20} />
              </button>
            )}
          </div>

          {selectedDayComplete && (
            <motion.div
              className="today-completion-moment"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <span><Check aria-hidden="true" size={22} /></span>
              <div>
                <strong>Workout complete</strong>
                <small>{completedMoveCount} movements recorded for {formatDate(selectedDay.iso, "short")}.</small>
              </div>
            </motion.div>
          )}

          {!isRestDay(selectedCoachDay) && selectedLog.daySkipReason && (
            <p className="day-skipped-notice" role="status">
              <strong>{formatDate(selectedDay.iso, "short")} skipped:</strong> {skipReasonLabel(selectedLog.daySkipReason)}.
              {" "}Logged sets and weights are saved. Resume Day reopens the remaining work.
            </p>
          )}
          {!isRestDay(selectedCoachDay) && <div className="command-progress-grid">
            <div className="command-progress-card primary">
              <span>Move progress</span>
              <strong>
                {completedMoveCount}/{workoutMoveRows.length || selectedDay.session.tasks.length}
              </strong>
              <div className="progress-track compact">
                <span style={{ width: `${moveCompletionPercent}%` }} />
              </div>
            </div>
            <button
              className="command-progress-card today-next-card"
              type="button"
              onClick={focusNextTodayMove}
              disabled={!nextOpenMove}
            >
              <span>Next</span>
              <strong>{nextOpenMove?.activeExercise.shortName ?? (selectedLog.daySkipReason ? "Day skipped" : selectedDayStatus !== "incomplete" ? "Nothing remaining" : "Recovery")}</strong>
              <small>{nextOpenMove?.target ?? (selectedDayStatus !== "incomplete" ? selectedDayStatusText : selectedSessionSummary)}</small>
            </button>
            <div className="command-progress-card">
              <span>Session</span>
              <strong>{selectedSessionTime}</strong>
              <small>{selectedSessionTimeDetail}</small>
            </div>
            <div className="command-progress-card">
              <span>Training level</span>
              <strong>Week {selectedTrainingWeek}</strong>
              <small>{trainingLevelCopy(selectedDay.week, selectedTrainingWeek, trainingProgress.sessions)}</small>
            </div>
          </div>}

          {!isRestDay(selectedCoachDay) && <details className="readiness-disclosure">
          <summary><Activity size={17} aria-hidden="true" /><span>Readiness check<small>{Object.values(selectedLog.readiness).filter(Boolean).length}/4 answered · {selectedReadinessCopy.label}</small></span></summary>
          <section className={`readiness-card readiness-${selectedReadinessStatus}`} aria-labelledby="readiness-heading">
            <div className="flow-heading">
              <div>
                <p className="eyebrow">Readiness check</p>
                <h3 id="readiness-heading">{selectedReadinessCopy.label}</h3>
              </div>
              <span>{selectedReadinessStatus}</span>
            </div>
            <p>{selectedReadinessCopy.detail}</p>
            <div className="readiness-grid">
              <div>
                <strong>Energy</strong>
                <div className="readiness-options">
                  {readinessQuestions.energy.map((option) => (
                    <button
                      key={option.id}
                      className={selectedLog.readiness.energy === option.id ? "selected" : ""}
                      aria-pressed={selectedLog.readiness.energy === option.id}
                      type="button"
                      onClick={() => updateReadiness(selectedCoachDay, "energy", option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <strong>Soreness</strong>
                <div className="readiness-options">
                  {readinessQuestions.soreness.map((option) => (
                    <button
                      key={option.id}
                      className={selectedLog.readiness.soreness === option.id ? "selected" : ""}
                      aria-pressed={selectedLog.readiness.soreness === option.id}
                      type="button"
                      onClick={() => updateReadiness(selectedCoachDay, "soreness", option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <strong>Joint pain</strong>
                <div className="readiness-options">
                  {readinessQuestions.jointPain.map((option) => (
                    <button
                      key={option.id}
                      className={selectedLog.readiness.jointPain === option.id ? "selected" : ""}
                      aria-pressed={selectedLog.readiness.jointPain === option.id}
                      type="button"
                      onClick={() => updateReadiness(selectedCoachDay, "jointPain", option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <strong>Sleep</strong>
                <div className="readiness-options">
                  {readinessQuestions.sleep.map((option) => (
                    <button
                      key={option.id}
                      className={selectedLog.readiness.sleep === option.id ? "selected" : ""}
                      aria-pressed={selectedLog.readiness.sleep === option.id}
                      type="button"
                      onClick={() => updateReadiness(selectedCoachDay, "sleep", option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          </details>}
          {workoutMoveRows.length > 0 ? (
            <section className="exercise-stack compact-flow" aria-labelledby="exercise-heading">
              <div className="flow-heading">
                <h3 id="exercise-heading">Workout Flow</h3>
                <span>
                  {completedMoveCount}/{workoutMoveRows.length} done
                  {skippedMoveCount > 0 ? ` · ${skippedMoveCount} skipped` : ""}
                </span>
              </div>
              <div className="move-list">
                {workoutMoveRows.map((move, rowIndex) => {
                  const expanded = expandedTodayMoveId === move.originalExercise.id;
                  const previous = lastExerciseLoad(planDays, store, selectedDay, move.activeExercise.id);
                  // Keep interactive rows untransformed as other logs expand or
                  // collapse: their touch targets should not travel during a tap.
                  return (
                  <Fragment key={move.originalExercise.id}>
                  {(rowIndex === 0 || workoutMoveRows[rowIndex - 1].location.type !== move.location.type) &&
                    <div className="session-stage"><span>{move.location.type === "upstairs" ? "At home" : move.location.type === "either" ? "Finish · Your choice" : move.location.type === "titan" ? "Your class" : "Home gym"}</span><small>{move.location.type === "upstairs" ? "Bodyweight & preparation" : move.location.type === "either" ? "Floor work" : "Equipment & training"}</small></div>}
                  <WorkoutMove id={move.originalExercise.id}
                    family={move.activeExercise.family} index={move.exerciseIndex} name={move.activeExercise.name}
                    target={move.target} location={move.location.label} done={move.doneCount} total={move.setCount}
                    expanded={expanded} complete={move.isComplete} skipped={move.isSkipped}
                    next={nextOpenMove?.originalExercise.id === move.originalExercise.id}
                    thumbnail={localGuides[move.activeExercise.id] ? `/guides/${localGuides[move.activeExercise.id]}.png` :
                      move.activeExercise.youtubeId ? `https://i.ytimg.com/vi/${move.activeExercise.youtubeId}/mqdefault.jpg` : undefined}
                    disabled={completionIsFuture(selectedDay, calendarDate)}
                    original={move.isSwapped ? move.originalExercise.name : undefined} canSwap={move.swaps.length > 0}
                    onExpand={() => setExpandedTodayMoveId(expanded ? "" : move.originalExercise.id)}
                    onComplete={() => toggleExerciseDone(move.activeExercise.id, move.setCount, move.isComplete)}
                    onSkip={() => move.isSkipped ? reopenSkippedExerciseForDay(selectedCoachDay, move.originalExercise.id) : requestSkipReason(selectedCoachDay, move.originalExercise.id, "today")}
                    onDetails={() => { setDetailTab("technique"); setDetailExerciseId(move.originalExercise.id); }}
                    onSwap={() => { setDetailTab("swap"); setDetailExerciseId(move.originalExercise.id); }}
                    onRevert={() => setExerciseSwap(move.originalExercise.id, move.originalExercise.id)}
                    guidance={move.loadGuidance && (expanded || (!move.isSkipped && move.loadGuidance.recommendation.tone === "build"))
                      ? <LoadGuidance guidance={move.loadGuidance} dateLabel={formatDate(move.loadGuidance.date, "short")} /> : undefined}>
                    {expanded && <div className="today-inline-log" id={`inline-log-${move.originalExercise.id}`}
                      role="region" aria-label={`${move.activeExercise.name} inline set log`}>
                      <div className="inline-log-heading"><strong>{move.isSkipped ? "Skipped - resume to continue" : "Your sets"}</strong>
                        <button type="button" onClick={() => { setDetailTab("technique"); setDetailExerciseId(move.originalExercise.id); }}>
                          <Video size={16} aria-hidden="true" /> Technique
                        </button>
                      </div>
                      {move.isSwapped && <p className="swap-note">Swap version of {move.originalExercise.name}. Revert to original is above.</p>}
                      {move.target.includes(";") && <p className="inline-target-note">{move.target.split(";").slice(1).join(";").trim()}</p>}
                      <div className={`set-table inline-set-table ${tracksPerformance(move.activeExercise) ? "" : "no-load"}`}>
                        {move.rows.map((set, setIndex) => <div className={`set-row ${set.done ? "set-done" : ""}`} key={setIndex}>
                          <span className="inline-set-number">Set {setIndex + 1}</span>
                          <strong className="target-pill">{move.target.split(";")[0]}</strong>
                          {tracksPerformance(move.activeExercise) && <SetLoadFields exercise={move.activeExercise} set={set} setIndex={setIndex}
                            onChange={updateSet} previous={previous?.rows[setIndex]} />}
                          <label className="mini-check"><input type="checkbox" checked={set.done}
                            disabled={completionIsFuture(selectedDay, calendarDate)}
                            aria-label={`${move.activeExercise.name} set ${setIndex + 1} complete`}
                            onChange={(event) => updateSet(move.activeExercise.id, setIndex, "done", event.target.checked)} /><span /></label>
                        </div>)}
                      </div>
                      {!move.loadGuidance && <details className={`inline-progression smart-load-mini ${move.suggestion.tone}`}>
                        <summary><Sparkles size={14} aria-hidden="true" />{move.suggestion.label}</summary>
                        <p>{move.suggestion.detail}</p>
                      </details>}
                    </div>}
                  </WorkoutMove>
                  </Fragment>
                ); })}
              </div>
            </section>
          ) : (
            <section className="recovery-flow" aria-label="Recovery day">
              <h3>Recovery Day</h3>
              <p>{selectedSessionSummary}</p>
            </section>
          )}

          {!isRestDay(selectedCoachDay) && !["trial", "class"].includes(selectedDay.session.connected?.kind ?? "") && <details className="today-session-guidance">
            <summary><span>Session guidance</span><strong>{selectedDay.session.code === "ROOM" ? "Room strength" : selectedDay.session.connected?.strengthStage ? "Full body · 3 days" : selectedDay.session.connected?.kind === "home" ? "Home A/B · earned progression" : `${phase.title} · ${phase.rir}`}</strong></summary>
            <div><p className="plan-note">{selectedSessionSummary}</p>
              {selectedDay.session.code === "ROOM" ? <p className="phase-note">Stop if you feel dizzy or in pain. Keep the holds shallow and breathe throughout. No extra lifting today.</p> : selectedDay.session.connected?.strengthStage ? <p className="phase-note">Stay shallow on wall sits. Switch to seated knee extensions without weight if needed. Stop for pain or dizziness. Don't try to finish a set through symptoms.</p> : selectedDay.session.connected?.alternatingStage ? <p className="phase-note"><strong>{alternatingStages[selectedDay.session.connected.alternatingStage].label}:</strong> {alternatingStages[selectedDay.session.connected.alternatingStage].detail} Log set feel and actual reps or hold time to earn the next stage.</p> : selectedDay.session.connected?.kind === "home" ? <p className="phase-note">Follow the set counts shown on each movement. Two completed home lifts earn one training week. From Training Week 5, press and row receive one extra set; other movements keep their planned set counts. Keep familiar exercises and build clean reps before pounds. Record weight, reps and set feel for guidance. Skipped days do not advance your training level.</p> : <>
              <p className="phase-note">{phase.note}</p>
              <p className="phase-note"><strong>{phase.title}:</strong> {phase.sets} · {phase.timeCap} target · {phase.rir}.</p></>}
              <p className="location-flow-note"><strong>Home/gym split:</strong> {selectedLocationNote}</p>
            </div>
          </details>}
          {!isRestDay(selectedCoachDay) && selectedDay.session.tasks.length > 0 && <details className="today-targets-disclosure" open={workoutMoveRows.length === 0}>
            <summary>Daily targets <small>{completedTaskCount}/{selectedDay.session.tasks.length}</small></summary>
            <section className="checklist-block compact-targets" aria-labelledby="tasks-heading">
              <div className="flow-heading"><h3 id="tasks-heading">Today&apos;s Targets</h3><span>{completedTaskCount}/{selectedDay.session.tasks.length}</span></div>
              <div className="progress-track compact task-track"><span style={{width: `${taskCompletionPercent}%`}} /></div>
              <div className="check-grid compact">{selectedDay.session.tasks.map(task => <label key={task} className="check-row">
                <input type="checkbox" checked={Boolean(selectedLog.tasks[task])} onChange={() => toggleTask(task)} /><span><strong>{task}</strong></span>
              </label>)}</div>
            </section>
          </details>}
          <section className="notes-block" aria-labelledby="notes-heading">
            <h3 id="notes-heading">Workout Notes</h3>
            <label className="notes-field">
              Notes
              <textarea
                value={selectedLog.notes}
                placeholder="Machine settings, weights that felt right, soreness, or what to improve next time..."
                onChange={(event) =>
                  updateDay(selectedDay.iso, (log) => ({
                    ...log,
                    notes: event.target.value,
                  }))
                }
              />
            </label>
          </section>

          <section className="monthly-checkin-panel" aria-labelledby="monthly-checkin-heading">
            <div className="flow-heading">
              <div>
                <p className="eyebrow">Monthly coach check-in</p>
                <h3 id="monthly-checkin-heading">{selectedMonthlyTitle}</h3>
              </div>
              <span>{selectedMonthlyCheckIn.isUnlocked ? "Open" : "Locked"}</span>
            </div>
            <p>{selectedMonthlyCoachLine}</p>

            <div className="checkin-grid">
              <div>
                <span>Strength</span>
                <strong>
                  {selectedMonthlyCheckIn.completedStrength}/{selectedMonthlyCheckIn.totalStrength}
                </strong>
                <small>{selectedMonthlyCheckIn.completionRate}% of this earned block</small>
              </div>
              <div>
                <span>Cardio</span>
                <strong>
                  {selectedMonthlyCheckIn.completedCardio}/{selectedMonthlyCheckIn.totalCardio}
                </strong>
                <small>
                  Longest walk:{" "}
                  {currentMonthLongestCardio ? `${currentMonthLongestCardio} min` : "waiting"}
                </small>
              </div>
              <div>
                <span>Body weight</span>
                <strong>
                  {selectedMonthlyCheckIn.lastWeek.average === null
                    ? "No average"
                    : `${formatLoadValue(selectedMonthlyCheckIn.lastWeek.average)} kg`}
                </strong>
                <small>
                  Week {selectedMonthlyCheckIn.lastWeek.week} ·{" "}
                  {selectedMonthlyCheckIn.lastWeek.loggedDays}/7 mornings
                </small>
              </div>
              <div>
                <span>Photo reminder</span>
                <strong>
                  {selectedMonthlyCheckpointMetric.photoReminderDone ? "Done" : "Optional"}
                </strong>
                <small>Same lighting, same place, same relaxed posture.</small>
              </div>
            </div>

            <div className="checkin-comparison-grid">
              <div className="lift-comparison-list">
                <h4>Strength comparison</h4>
                {monthlyLiftComparisons.map((lift) => (
                  <div key={lift.id}>
                    <span>{lift.name}</span>
                    <strong>
                      {lift.start === null ? "Start pending" : `${formatLoadValue(lift.start)} lb`}{" "}
                      to{" "}
                      {lift.current === null ? "Current pending" : `${formatLoadValue(lift.current)} lb`}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="body-checkin-fields">
                <label className="photo-check">
                  <input
                    type="checkbox"
                    checked={selectedMonthlyCheckpointMetric.photoReminderDone}
                    disabled={!selectedMonthlyCheckIn.isUnlocked}
                    onChange={(event) =>
                      updateMetric(selectedMonthlyCheckIn.checkpointDay.iso, (metric) => ({
                        ...metric,
                        photoReminderDone: event.target.checked,
                      }))
                    }
                  />
                  <span>Monthly progress photos today</span>
                </label>
              </div>
            </div>

            <div className="monthly-recovery-row" aria-label="Monthly recovery rating">
              <strong>How was recovery this month?</strong>
              <div>
                {monthlyRecoveryOptions.map((option) => (
                  <button
                    key={option.id}
                    className={
                      selectedMonthlyCheckpointLog.monthlyRecovery === option.id ? "selected" : ""
                    }
                    type="button"
                    disabled={!selectedMonthlyCheckIn.isUnlocked}
                    onClick={() =>
                      updateMonthlyRecovery(
                        coachedPlanDayFor(selectedMonthlyCheckIn.checkpointDay),
                        option.id,
                      )
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="checkin-footnote">
              First month longest walk:{" "}
              {firstMonthLongestCardio ? `${firstMonthLongestCardio} min` : "waiting"} · Body
              success is judged by consistency, strength, fitness, weight trend, and skill.
              Visible abs depend on body-fat level and cannot be guaranteed.
            </p>
          </section>
        </section>

        <aside className="side-panel" aria-label="Progress and check-ins">
          <WeeklyWins days={wins} />
          {block && <BlockProgress summary={block} expanded />}
          <section className="metric-panel progress-card progress-story-card">
            <div className="progress-story-heading">
              <div>
                <p className="eyebrow"><Sparkles aria-hidden="true" size={14} /> {block ? "All training history" : "Your journey"}</p>
                <h2>Training Week {trainingProgress.trainingWeek} of 26</h2>
                <p>{phaseForWeek(trainingProgress.trainingWeek).title} · {stats.percent}% of your training journey earned</p>
              </div>
              <ProgressRing value={Math.min(trainingProgress.credits, trainingProgress.target)} max={trainingProgress.target} label="Earned training program completion" />
            </div>
            <div className="program-map" aria-label="26-week program map">
              {Array.from({ length: TRAINING_WEEKS }, (_, weekIndex) => {
                const quota = trainingProgress.sessions;
                const completed = Math.max(0, Math.min(quota, trainingProgress.credits - weekIndex * quota));
                const percent = Math.round(completed / quota * 100);
                const linkedDay = trainingProgress.creditedDays[weekIndex * quota];
                return (
                <button
                  key={weekIndex}
                  className={`${completed === quota ? "complete" : completed > 0 ? "started" : ""} ${weekIndex + 1 === trainingProgress.trainingWeek ? "current" : ""}`}
                  type="button"
                  disabled={weekIndex + 1 > trainingProgress.trainingWeek}
                  title={`Training Week ${weekIndex + 1}: ${completed} of ${quota} lifts earned`}
                  aria-label={`Training Week ${weekIndex + 1}, ${percent}% earned`}
                  onClick={() => {
                    setSelectedDate(linkedDay?.iso ?? currentProgramDate);
                    setActiveSection("week");
                  }}
                >
                  <span>{weekIndex + 1}</span>
                  {completed > 0 && completed < quota && <i style={{ width: percent + "%", height: 5 }} />}
                </button>
              ); })}
            </div>
            <div className="program-map-legend">
              <span><i className="complete" /> Complete</span>
              <span><i className="current" /> Current week</span>
              <span><i /> Upcoming</span>
            </div>
            {nextAchievement && (
              <div className="next-achievement-card">
                <span><Trophy aria-hidden="true" size={18} /></span>
                <div>
                  <small>Next achievement</small>
                  <strong>{nextAchievement.label}</strong>
                  <p>{nextAchievement.detail}</p>
                </div>
              </div>
            )}
          </section>

          <section className="metric-panel progress-card">
            <div className="section-heading compact">
              <div>
                <p className="eyebrow">
                  <Icon name="trophy" size={14} /> Achievements
                </p>
                <h2>Scoreboard</h2>
              </div>
            </div>
            <div className="stat-grid">
              <div>
                <span>Streak</span>
                <strong>{stats.streak}</strong>
              </div>
              <div>
                <span>Done</span>
                <strong>{stats.completedDays}</strong>
              </div>
              <div>
                <span>Strength</span>
                <strong>{stats.strengthSessions}</strong>
              </div>
              <div>
                <span>Sets</span>
                <strong>{stats.completedSets}</strong>
              </div>
            </div>
            <div className="achievement-list">
              {achievements.map((achievement) => (
                <div
                  key={achievement.label}
                  className={`achievement ${achievement.earned ? "earned" : ""}`}
                >
                  <span>{achievement.earned ? "Done" : "Open"}</span>
                  <strong>{achievement.label}</strong>
                  <small>{achievement.detail}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="metric-panel progress-card dashboard-card">
            <div className="section-heading compact">
              <div>
                <p className="eyebrow">
                  <Icon name="progress" size={14} /> Progress Dashboard
                </p>
                <h2>Training picture</h2>
              </div>
            </div>
            <div className="dashboard-stat-grid">
              <div className="dashboard-stat strength">
                <span>Program</span>
                <strong>{stats.percent}%</strong>
                <small>{Math.min(trainingProgress.credits, trainingProgress.target)} of {trainingProgress.target} lifts earned</small>
              </div>
              <div className="dashboard-stat skipped">
                <span>With skips</span>
                <strong>{stats.skippedDays}</strong>
                <small>finished but not perfect</small>
              </div>
              <div className="dashboard-stat cardio">
                <span>Cardio</span>
                <strong>{stats.cardioMinutes}</strong>
                <small>estimated minutes</small>
              </div>
              <div className="dashboard-stat sets">
                <span>Sets</span>
                <strong>{stats.completedSets}</strong>
                <small>completed rows</small>
              </div>
              <div className="dashboard-stat body">
                <span>Weight logs</span>
                <strong>{stats.weightLogs}</strong>
                <small>logged mornings/notes</small>
              </div>
            </div>

            <div className="dashboard-split">
              <div className="best-load-panel">
                <h3>Best logged loads</h3>
                {bestLiftRows.length > 0 ? (
                  <div className="best-load-list">
                    {bestLiftRows.map((lift) => (
                      <div key={lift.id} className={`best-load-row ${lift.family}`}>
                        <span>{lift.name}</span>
                        <strong>{formatLoadValue(lift.load)} lb</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="side-copy">Weights appear here after your first logged sets.</p>
                )}
              </div>
              <div className="body-trend-panel">
                <h3>Weight trend</h3>
                {weightTrend ? (
                  <div className="trend-list">
                    <span>{weightTrend.from} to {weightTrend.to}</span>
                    <strong>
                      Weight {weightTrend.weightDelta === null ? "n/a" : `${formatLoadValue(weightTrend.weightDelta)} kg`}
                    </strong>
                  </div>
                ) : (
                  <p className="side-copy">Two weigh-ins unlock the trend.</p>
                )}
              </div>
            </div>
          </section>

          <section className="metric-panel progress-card">
            <p className="eyebrow">Completion trend</p>
            <h2>Weekly consistency</h2>
            <div className="week-chart">
              {weeklyCompletion.slice(0, selectedDay.week).map((week) => (
                <div key={week.value} className="week-bar-row">
                  <span>{week.label.replace("Week ", "W")}</span>
                  <div>
                    <i style={{ width: `${week.percent}%` }} />
                  </div>
                  <strong>
                    {week.completed}/{week.total}
                  </strong>
                </div>
              ))}
            </div>
          </section>

          <section className="metric-panel progress-card">
            <p className="eyebrow">History</p>
            <h2>Recent workouts</h2>
            <div className="history-list">
              {recentCompletedDays.length > 0 ? (
                recentCompletedDays.map((day) => (
                  <div key={day.iso} className="history-row">
                    <span>{formatDate(day.iso, "short")}</span>
                    <strong>{day.session.title}</strong>
                    <small>{sessionTimeForDay(coachedPlanDayFor(day), normalizeDayLog(store.days[day.iso]))}</small>
                  </div>
                ))
              ) : (
                <p className="side-copy">Completed workouts will appear here.</p>
              )}
            </div>
          </section>
        </aside>
      </div>

      <section className="library-section" aria-labelledby="library-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Move library</p>
            <h2 id="library-heading">Videos, cues, and resources</h2>
          </div>
          <div className="library-tools">
            <select value={libraryFilter} onChange={(event) => setLibraryFilter(event.target.value)}>
              <option value="all">All</option>
              <option value="legs">Legs</option>
              <option value="push">Push</option>
              <option value="pull">Pull</option>
              <option value="hinge">Hinge</option>
              <option value="core">Core</option>
              <option value="arms">Arms</option>
              <option value="warmup">Warm-up</option>
              <option value="cardio">Cardio</option>
            </select>
            <label className="library-search">
              <Icon name="search" size={16} />
              <input
                className="library-search-input"
                value={librarySearch}
                placeholder="Search moves"
                onChange={(event) => setLibrarySearch(event.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="library-grid">
          {filteredLibrary.map((exercise) => {
            const location = locationGuideForExercise(exercise);

            return (
              <article key={exercise.id} className={`library-card ${exercise.family} ${exercise.youtubeId ? "" : "no-video"}`}>
                {(exercise.youtubeId || exercise.motionDemo) && (
                  <div className="library-media">
                    <ExerciseMedia exercise={exercise} variant="library" />
                  </div>
                )}
                <ExerciseMediaLinks exercise={exercise} compact />
                <div className="library-chip-row">
                  <span className="family-chip">{familyLabel(exercise.family)}</span>
                  <span className={`location-chip ${location.type}`}>{location.label}</span>
                </div>
                <h3>{exercise.name}</h3>
                <p>{exercise.target}</p>
                <small>{exercise.equipment}</small>
                <div className="resource-links compact-links">
                  {exercise.resources.slice(0, 3).map((resource) => (
                    <a key={resource.url} href={resource.url} target="_blank" rel="noreferrer">
                      {resource.label}
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="fallback-section" aria-labelledby="fallback-heading">
        <div>
          <p className="eyebrow">No-gym fallback</p>
          <h2 id="fallback-heading">25-35 minute emergency session</h2>
          <p>
            Do 3 rounds in a pain-free range. Rest 60-90 seconds between exercises as needed. This
            protects the habit on days when going downstairs is not happening.
          </p>
        </div>
        <div className="swap-grid">
          {[
            ["Leg press", "Glute bridge plus seated knee extension"],
            ["Incline dumbbell press", "Incline push-up on counter, desk, or bench"],
            ["Lat pulldown or row", "One-arm backpack row with a sturdy chair"],
            ["Romanian deadlift", "Backpack or dumbbell Romanian deadlift"],
            ["Cable fly", "Push-up"],
            ["Plank", "Same plank"],
          ].map(([gym, home]) => (
            <div key={gym} className="swap-row">
              <strong>{gym}</strong>
              <span>{home}</span>
            </div>
          ))}
        </div>
      </section>

      {detailMove && detailExercise && detailRows && (
        <div
          className="detail-sheet-backdrop"
          role="presentation"
          onClick={() => setDetailExerciseId(null)}
        >
          <section
            className={`exercise-detail-sheet ${detailExercise.family}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="detail-sheet-header">
              <div>
                <p className="eyebrow">Exercise Detail</p>
                <h2 id="detail-heading">{detailExercise.name}</h2>
                <span className={`move-status-chip ${detailMove.status}`}>
                  {detailMove.statusLabel}
                </span>
              </div>
              <button
                className="sheet-close-button"
                type="button"
                onClick={() => setDetailExerciseId(null)}
                aria-label="Close exercise details"
              >
                <Icon name="x" size={20} />
              </button>
            </div>

            <SectionTabs id="exercise-detail" label="Exercise sections" value={detailTab} onChange={setDetailTab}
              tabs={[{ id: "log", label: "Log" }, { id: "technique", label: "Technique" }, ...(detailMove.swaps.length ? [{ id: "swap" as const, label: "Swap" }] : []), { id: "history", label: "History" }]} />
            <div className="exercise-tab-panel" role="tabpanel" id={`exercise-detail-panel-${detailTab}`}
              aria-labelledby={`exercise-detail-tab-${detailTab}`}>
            {detailMove.isSwapped && (
              <div className="swap-alert detail-swap-alert">
                <div>
                  <span className="swap-alert-label">
                    <Icon name="swap" size={15} /> Swap version
                  </span>
                  <strong>{detailExercise.name}</strong>
                  <small>Original plan: {detailMove.originalExercise.name}</small>
                </div>
                <button
                  className="swap-revert-button"
                  type="button"
                  onClick={() =>
                    setExerciseSwap(detailMove.originalExercise.id, detailMove.originalExercise.id)
                  }
                >
                  Revert to original
                </button>
              </div>
            )}

            {detailTab === "technique" && <div className="detail-media-grid">
              <div className="detail-media-panel">
                <ExerciseMedia key={detailExercise.id} exercise={detailExercise} variant="gym" />
                <ExerciseMediaLinks exercise={detailExercise} />
                <div className="resource-links detail-resources">
                  {detailExercise.resources.map((resource) => (
                    <a key={resource.url} href={resource.url} target="_blank" rel="noreferrer">
                      {resource.label}
                    </a>
                  ))}
                </div>
              </div>

              <div className="detail-fact-grid">
                <div>
                  <span>Target</span>
                  <strong>{detailMove.target}</strong>
                </div>
                <div>
                  <span>Rest</span>
                  <strong>{detailMove.rest}</strong>
                </div>
                <div>
                  <span>Equipment</span>
                  <strong>{detailExercise.equipment}</strong>
                </div>
                {detailLocation && (
                  <div className={`location-fact ${detailLocation.type}`}>
                    <span>Where</span>
                    <strong>{detailLocation.label}</strong>
                    <small>{detailLocation.detail}</small>
                  </div>
                )}
                <div>
                  <span>Last load</span>
                  <strong>
                    {detailPreviousLoad ? formatLoggedWeightText(detailPreviousLoad.weights) : "New"}
                  </strong>
                </div>
              </div>
            </div>}

            {detailTab === "swap" && detailMove.swaps.length > 0 && (
              <section className="swap-panel" aria-labelledby="swap-heading">
                <div className="flow-heading">
                  <h3 id="swap-heading">Swap Options</h3>
                  <span>{detailMove.swaps.length} legit</span>
                </div>
                <div className="swap-option-grid">
                  <button
                    className={!detailMove.isSwapped ? "selected" : ""}
                    aria-pressed={!detailMove.isSwapped}
                    type="button"
                    onClick={() =>
                      setExerciseSwap(detailMove.originalExercise.id, detailMove.originalExercise.id)
                    }
                  >
                    <strong>Original</strong>
                    <small>{detailMove.originalExercise.name}</small>
                    <span>{detailMove.originalExercise.equipment}</span>
                  </button>
                  {detailMove.swaps.map((swap) => (
                    <button
                      key={swap.id}
                      className={detailExercise.id === swap.id ? "selected" : ""}
                      aria-pressed={detailExercise.id === swap.id}
                      type="button"
                      onClick={() => setExerciseSwap(detailMove.originalExercise.id, swap.id)}
                    >
                      <strong>{swap.name}</strong>
                      <small>{swap.target}</small>
                      <span>{swap.equipment}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {detailTab === "log" && <>{detailMove.loadGuidance ? <LoadGuidance guidance={detailMove.loadGuidance}
              dateLabel={formatDate(detailMove.loadGuidance.date, "short")} /> : <div className={`load-suggestion smart-load ${detailMove.suggestion.tone}`}>
              <Icon name="spark" size={16} />
              <span>
                <strong>{detailMove.suggestion.label}</strong>
                <small>{detailMove.suggestion.detail}</small>
              </span>
            </div>}
            {detailExercise.loadNote && <p className="equipment-load-note">{detailExercise.loadNote}</p>}</>}

            {detailTab === "technique" && <div className="detail-details-grid">
              <details className="form-details" open>
                <summary>How to do it</summary>
                <ul>
                  {detailExercise.cues.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
              </details>
              <details className="form-details">
                <summary>Common mistakes</summary>
                <ul>
                  {detailExercise.avoid.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
              </details>
              <details className="form-details progression-details">
                <summary>Progression</summary>
                <p>{detailMove.progression}</p>
              </details>
            </div>}

            {detailTab === "log" && <div
              className={`set-table detail-set-table ${tracksPerformance(detailExercise) ? "" : "no-load"}`}
              aria-label={`${detailExercise.name} detail set log`}
            >
              <div className="set-head">
                <span>Set</span>
                <span>Target</span>
                {tracksWeight(detailExercise) && <span>Weight (lbs)</span>}
                {tracksWeight(detailExercise) && <span>Reps</span>}
                {tracksWeight(detailExercise) && <span>Feel</span>}
                <span>Done</span>
              </div>
              {detailRows.map((set, setIndex) => (
                <div className="set-row" key={`${detailExercise.id}-detail-${setIndex}`}>
                  <span>{setIndex + 1}</span>
                  <strong className="target-pill">{detailMove.target.split(";")[0]}</strong>
                  {tracksPerformance(detailExercise) && <SetLoadFields exercise={detailExercise} set={set} setIndex={setIndex} onChange={updateSet} previous={detailPreviousLoad?.rows[setIndex]} />}
                  <label className="mini-check">
                    <input
                      type="checkbox"
                      checked={set.done}
                      aria-label={`${detailExercise.name} set ${setIndex + 1} complete`}
                      onChange={(event) =>
                        updateSet(detailExercise.id, setIndex, "done", event.target.checked)
                      }
                    />
                    <span />
                  </label>
                </div>
              ))}
            </div>}

            {detailTab === "history" && <section className="exercise-history" aria-label="Previous exercise sessions">
              <h3>Your recent sessions</h3><p>Last 12 attempts before this date. {detailExercise.loadNote ?? "Only this exact exercise is included."}</p>
              {exerciseHistoryFor(planDays, store, selectedDay.iso, detailExercise.id).length ?
                <ol>{exerciseHistoryFor(planDays, store, selectedDay.iso, detailExercise.id).map((entry) => <li key={entry.date}>
                  <span>{formatDate(entry.date, "short")}</span><strong>{entry.summary}</strong>
                  <small>{entry.done}/{entry.total} sets completed{entry.done < entry.total ? " - partial attempt" : ""}</small>
                </li>)}</ol> : <p className="history-empty">No previous logs for this movement yet. Your first session starts its history.</p>}
            </section>}
            </div>

            <div className="sheet-action-row">
              <button
                type="button"
                onClick={() =>
                  toggleExerciseDone(detailExercise.id, detailMove.setCount, detailMove.isComplete)
                }
              >
                <Icon name="check" size={17} />
                {detailMove.isComplete ? "Reopen Move" : "Complete Move"}
              </button>
              <button
                className={`secondary skip-detail-button ${detailMove.isSkipped ? "is-skipped" : ""}`}
                type="button"
                onClick={() =>
                  detailMove.isSkipped
                    ? reopenSkippedExerciseForDay(selectedCoachDay, detailMove.originalExercise.id)
                    : requestSkipReason(selectedCoachDay, detailMove.originalExercise.id, "detail")
                }
              >
                {detailMove.isSkipped ? "Reopen Skipped Move" : "Skip Move"}
              </button>
              <button className="secondary" type="button" onClick={() => setDetailExerciseId(null)}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {skipRequest && skipRequestDay && (skipRequest.originalExerciseId === null || skipRequestExercise) && (
        <div
          className="detail-sheet-backdrop skip-sheet-backdrop"
          role="presentation"
          onClick={() => setSkipRequest(null)}
        >
          <section
            className="skip-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="skip-heading"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="skip-sheet-header">
              <div>
                <p className="eyebrow">Skip from {skipRequestContext}</p>
                <h2 id="skip-heading">{skipRequest.originalExerciseId === null ? "Skip this day?" : `Why skip ${skipRequestExercise?.shortName}?`}</h2>
                <p>{formatDate(skipRequestDay.iso)} · {skipRequestDay.session.title}</p>
                {skipRequestOriginalExercise && skipRequestExercise &&
                  skipRequestExercise.id !== skipRequestOriginalExercise.id && (
                    <p>Current swap for {skipRequestOriginalExercise.shortName}</p>
                  )}
              </div>
              <button
                className="sheet-close-button"
                type="button"
                onClick={() => setSkipRequest(null)}
                aria-label="Close skip reason"
              >
                <Icon name="x" size={20} />
              </button>
            </div>
            <p className="skip-sheet-copy">
              {skipRequest.originalExerciseId === null
                ? "Choose a reason to skip the remaining workout for this date. Logged sets, weights, and notes stay saved. Diet and other dates are unchanged."
                : "Choose the reason so your progress shows the truth: finished with skips is different from a fully completed day."}
            </p>
            <div className="skip-reason-grid">
              {skipReasonOptions.map((reason) => (
                <button key={reason.id} type="button" onClick={() => submitSkipReason(reason.id)}>
                  {reason.label}
                </button>
              ))}
            </div>
            <button className="skip-cancel-button" type="button" onClick={() => setSkipRequest(null)}>
              {skipRequest.originalExerciseId === null ? "Keep Day Open" : "Keep Move Open"}
            </button>
          </section>
        </div>
      )}

      <AchievementMoment label={achievementMoment} />
      <PrimaryAppDock active={primaryDestination} onSelect={switchPrimaryDestination} notice={undoNotice} />
    </main>
    </MotionConfig>
  );
}
