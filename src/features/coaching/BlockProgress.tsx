import { Check, Dumbbell, Footprints, Moon, TrendingUp, Utensils, Trophy } from "lucide-react";
import { phases, strengthStage, type repChange } from "./threeDay";

type Summary = {
  completed: number;
  qualified: number;
  weekly: number;
  scheduled: number;
  roomWins: number;
  week: number;
  comparisons: Array<{ name: string; result: ReturnType<typeof repChange> }>;
};

export function WeeklyWins({ days }: { days: { date: string; sets: number; meals: number }[] }) {
  const sets = days.reduce((sum, d) => sum + d.sets, 0);
  const meals = days.reduce((sum, d) => sum + d.meals, 0);
  const active = days.filter(d => d.sets || d.meals).length;
  const today = days.at(-1)!;
  const returning = (today.sets || today.meals) && active > 1 && !days.slice(-3, -1).some(d => d.sets || d.meals);
  const headline = returning ? "Welcome back" : active === 7 ? "A full week of check-ins" :
    active ? `${active} ${active === 1 ? "day" : "days"} showing up` : "Start with one check-in";
  return <section className="week-wins" aria-label="Last seven days of training and food">
    <header><h2><Trophy size={20} aria-hidden="true" />{headline}</h2><small>Last 7 days</small></header>
    <div className="wins-grid">
      {days.map((day, i) => <div key={day.date} aria-current={i === 6 ? "date" : undefined}>
        <small>{i === 6 ? "Today" : new Date(day.date + "T12:00:00").toLocaleDateString("en-CA", { weekday: "short" })}</small>
        <span data-filled={day.sets > 0}>{day.sets || "–"}</span>
        <span data-filled={day.meals > 0}>{day.meals || "–"}</span>
      </div>)}
    </div>
    <footer><span><Dumbbell size={17} aria-hidden="true" />{sets} working {sets === 1 ? "set" : "sets"}</span>
      <span><Utensils size={16} aria-hidden="true" />{meals} {meals === 1 ? "meal" : "meals"} logged</span></footer>
  </section>;
}

export function WeekRail({ days, today, open }: {
  days: Array<{ date: string; title: string; lift: boolean; rest: boolean; done: boolean; skipped: boolean }>;
  today: string;
  open: (date: string) => void;
}) {
  return <nav className="training-rail" aria-label="This week's training">
    {days.map(day => {
      const date = new Date(day.date + "T12:00:00");
      const Icon = day.done ? Check : day.rest ? Moon : day.lift ? Dumbbell : Footprints;
      return <button key={day.date} type="button" onClick={() => open(day.date)}
        aria-label={`${date.toLocaleDateString("en-CA", { weekday: "long", month: "short", day: "numeric" })}, ${day.title}${day.done ? ", completed" : day.skipped ? ", skipped" : ""}`}
        aria-current={day.date === today ? "date" : undefined}
        data-state={day.done ? "done" : day.skipped ? "missed" : day.lift ? "lift" : "rest"}>
        <small>{date.toLocaleDateString("en-CA", { weekday: "short" })}</small>
        <strong>{date.getDate()}</strong>
        {day.skipped && !day.done ? <span>Skip</span> : <Icon size={15} aria-hidden="true" />}
      </button>;
    })}
  </nav>;
}

export function BlockProgress({ summary, expanded = false }: { summary: Summary; expanded?: boolean }) {
  const phase = phases[strengthStage(summary.qualified)];
  const goal = summary.completed < 36 ? 36 : 48;
  return <section className="block-progress" aria-label="Three-day strength progress">
    <header><span><TrendingUp size={18} aria-hidden="true" /> Full body · Week {summary.week}</span>
      <strong>{summary.weekly}/{summary.scheduled} lifts this week</strong></header>
    <h2>{phase.name}</h2>
    {summary.roomWins > 0 && <p>Plus {summary.roomWins} room {summary.roomWins === 1 ? "workout" : "workouts"} this week. Only full lifts advance the block.</p>}
    <div className="block-track" aria-hidden="true">
      {Array.from({ length: goal / 3 }, (_, i) => (
        <i key={i}><b style={{ width: Math.max(0, Math.min(100, (summary.completed - i * 3) / 3 * 100)) + "%" }} /></i>
      ))}
    </div>
    <div className="block-line"><strong>{summary.completed} lifts</strong>
      <span>{goal === 36 ? "12-week" : "16-week"} target: {goal}</span></div>
    <p>{phase.next ? `${summary.qualified}/${phase.next} qualifying sessions for ${phase.change}.` :
      "All sets unlocked. Build clean reps, then increase weight in small steps."}</p>
    <details open={expanded || undefined}>
      <summary>Strength check</summary>
      <p>First working set compared with your first at the same weight in this block. Use the same setup each time.</p>
      <dl>{summary.comparisons.map(({ name, result }) => (
        <div key={name}><dt>{name}</dt><dd>{result
          ? <>{result.weight} lb × {result.reps}<small>{result.change === null ? "New baseline" : result.change === 0 ? "Matched" : `${result.change > 0 ? "+" : ""}${result.change} reps`}</small></>
          : "No set logged"}</dd></div>
      ))}</dl>
      <p>Finish the workout and log the target reps or seconds, weight where needed, and set feel. Reduced, very hard or incomplete sessions don't unlock extra sets.</p>
      <p>Example: for 8-12 reps, build from 8 toward 12 at the same weight. Hit 12 on all sets twice with good form and reserve before trying a small weight increase.</p>
      <p>Between sessions, break up desk time with short walks. Build gradually toward 150 minutes of moderate activity a week. This is separate from your lift count.</p>
      <p>Review strength and weekly weight averages at weeks 12 and 16. Missed lifts don't create debt. Keep going at the level you've earned.</p>
    </details>
  </section>;
}
