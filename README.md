<div align="center">

# Recomp

### A premium personal coach for workouts, nutrition, weigh-ins, and progress.

[![React](https://img.shields.io/badge/React-19-149eca?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Cloud%20Sync-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Vercel-Deploy-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

**Recomp** turns a complete body recomposition routine into a polished, phone-first Progressive Web App. It helps a user follow a 26-week training program, track every set, log daily nutrition, record morning body weight in kg, and sync progress across devices.

[Live app](https://ali-workout.vercel.app) - [Features](#features) - [Run locally](#quick-start) - [Deploy](#deploy-to-vercel) - [Supabase sync](#supabase-cloud-sync)

![Workout Tracker preview](public/og.png)

</div>

---

## Table of Contents

- [What This App Is](#what-this-app-is)
- [Product Philosophy](#product-philosophy)
- [Features](#features)
- [Session Experience](#session-experience)
- [App Sections](#app-sections)
- [Batch Cooking](#batch-cooking)
- [Connected Coach Plan](#connected-coach-plan)
- [How The Program Works](#how-the-program-works)
- [Knee And Hip Friendly Lower Body](#knee-and-hip-friendly-lower-body)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Code Comments And Walkthrough](#code-comments-and-walkthrough)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [Supabase Cloud Sync](#supabase-cloud-sync)
- [WorkoutX GIF Setup](#workoutx-gif-setup)
- [Install On iPhone](#install-on-iphone)
- [After-Work Training Fuel](#after-work-training-fuel)
- [Deploy To Vercel](#deploy-to-vercel)
- [GitHub Workflow](#github-workflow)
- [Useful Commands](#useful-commands)
- [Project Structure](#project-structure)
- [Customization Guide](#customization-guide)
- [Quality And Testing](#quality-and-testing)
- [Troubleshooting](#troubleshooting)
- [Safety Note](#safety-note)
- [Credits And References](#credits-and-references)

---

## What This App Is

Recomp is a personal coaching product for someone who wants a structured fitness routine without carrying a spreadsheet, notes app, printed plan, or messy document into the gym. Its interface uses a quiet native-system design language, progressive disclosure, meaningful training colors, and large touch targets without changing the program underneath.

The app ships with:

- A 26-week progressive workout program.
- A built-in fat-loss diet plan with 2-3-day cooking batches, repeated meals and quantified groceries.
- A Coach Hub for sign-in, morning weigh-ins, and weight trend review.
- A Gym Mode that shows the current exercise, current set, target, video, GIF option, and completion controls.
- Cloud sync through Supabase so the same account can be used on iPhone, MacBook, and any other device.
- A **connected Coach plan**: home training, a flexible Muay Thai trial or recurring weekly classes. Today and Gym share attendance; Diet and shopping follow the same schedule.

> [!NOTE]
> The original training and nutrition ideas were converted into app data. A new user does not need any external file to understand or use the project. The program, meals, recipes, cues, videos, swaps, and progression rules are already inside the app.

---

## Product Philosophy

This project is designed around one simple idea:

> The best plan is the one you can actually follow when you are tired, busy, and standing in the gym.

That means the interface favors:

- **Clarity:** every day has a clear order.
- **Progression:** the plan gets harder over time instead of repeating the same week forever.
- **Visibility:** workouts, meal slots, day types, and completion states are color-coded.
- **Honesty:** skipped movements are tracked separately from completed days.
- **Low friction:** progress saves automatically.
- **Mobile-first use:** the app works as an iPhone Home Screen app and as a desktop web app.

---

## Connected Coach Plan

> [!TIP]
> **Three full-body sessions a week:** Open **Coach → Start a 3-day plan**, choose the first lift
> and review the week before saving. Use **Strength check** to compare reps at the same load.
> **No reset required.** See the [12- to 16-week guide](docs/three-day.md) for the workouts,
> progression, meal prep, evidence and realistic expectations.

**Busy day?** On a three-day lifting date, open **Today → Room only** before
logging the first movement. It replaces the full session for that date. Use
**Technique → Show GIF** for local form guides. In **Diet → Eat today**, the
next-meal shortcut takes you to the first meal you haven't logged.

**Coach** and **Progress** show seven days of working sets and meal check-ins.
Partial work still shows up. Rest protects your session streak without adding
to it, and a room session never unlocks harder gym work.

> [!NOTE]
> **Rebuilt app interface:** One phone dock / desktop rail, a set-by-set Today workflow,
> direct exercise swaps, an account shortcut and updated home quad equipment.
> See the [interface and navigation guide](docs/app-interface.md) for where every feature lives,
> how to swap/revert exercises and how existing history is preserved.

> [!TIP]
> **Personal Nutrition Coach:** Coach can now estimate an initial calorie/protein target from a
> confirmed adult profile, ordinary activity and logged weights. Real recipe portions, cooking
> quantities and groceries follow the target in Diet. Daily food/energy check-ins
> support cautious weekly reviews; no weight-loss guarantee or automatic escalating food cuts.
> Read the [complete nutrition guide](docs/nutrition-coach.md) for setup, calculations, limitations,
> evidence requirements and what stays preserved. Existing accounts need **no new SQL or keys**.

**Plan in Coach. Train in Today or Gym. Eat from Diet.** There is no separate Momentum screen
or second set of attendance checkboxes. **Coach → Training & Muay Thai → Change training schedule**
is the single place to choose home training, one confirmed trial or regular classes.

| Boundary | How It Works |
| --- | --- |
| Shared record | Today and Gym update the same dated workout. Completing required sets updates Coach and Progress automatically. Classes count as attendance, not lifting credit. |
| Home first | Two manageable home lifts per seven-day program cycle, starting on any weekday. Bodyweight quads, machine press, supported dumbbell row, arms and floor work remain equipment-aware. |
| Three days a week | Optional A/B/C full-body block on days 1, 3 and 5. Two working sets from the first session, then earned changes after 6, 12 and 24 qualifying sessions. |
| One flexible trial | Choose a date, optional time and class-slot duration. The class replaces home training; adjacent days stay light. |
| Regular classes | Choose a start date, one or two non-consecutive weekdays, time and introduction/beginner level. Preview seven days before saving. No hardcoded dates, live timetable claims or automatic bookings. |
| Realistic workload | The two-day setup fits at most two well-spaced lifts. The three-day and alternating schedules keep their own spacing. Classes and their recovery days can replace lifts. There is no catch-up debt. |
| Earned progress | The two-day setup adds work after eight completed home lifts. The three-day and alternating setups have separate, performance-based stages. Logging attendance alone cannot increase the recommended load. |
| Automatic rest | Rest requires no completion button. Past rest days close automatically and old skipped-rest flags are repaired. Rest never earns a lifting credit. Easy walks are actual activities, not automatic attendance. |
| Connected meals | Planned classes/lifts use the training-day budget; rest uses the recovery-day budget. Skips and actual work are considered. Uncooked batch amounts and groceries update; cooked containers and eaten-meal snapshots stay fixed. |
| One start | Start Fresh resets the shared schedule to home-only, clears class choices and uses the chosen start date. It requires the existing destructive confirmation. Installing this update does not reset anything. |

> [!IMPORTANT]
> **No new SQL, keys or access grants are required for Coach planning.** New choices use the
> existing account-owned `workout_progress` JSON document and its row-level security. The old
> private table is retained for compatibility, not deleted. Existing authorized users get a
> one-time import of compatible activity/meal history; existing shared entries win conflicts.

Read the [connected Coach guide](docs/connected-coach.md) for scheduling, progression, migration,
sync, evidence and limitations. The [old Momentum documentation](docs/momentum.md) is an archive,
not current setup instructions. [Titan membership research](docs/titan-membership.md) is dated
research, not a live price/timetable feed. Confirm classes with the gym.

<details>
<summary><strong>Quick start: home gym now, one trial later</strong></summary>

1. Open **Coach settings → Start fresh** only when you actually want to clear the shared workout,
   meal and weight history. Choose your start date and read the confirmation. Momentum's former
   private journey is archived; this software update itself never performs a reset.
2. Open **Today** to follow the movements and log real sets. Coach and Progress use those same records.
3. Once Titan confirms a visit, open **Coach → Change training schedule → One Muay Thai trial**.
   Set its date and optional time, review the preview and press **Save schedule**.
4. The class replaces home training on that date. Nearby days stay light. Meal prep and shopping
   adapt only where food has not already been cooked or eaten.
5. To remove future classes from this planner, save a home schedule. To continue after the trial, explicitly save
   **Weekly Muay Thai classes** with the days you actually intend to attend. Record attendance in
   Today after going. Nothing is booked or purchased by this app.

</details>

---

## Session Experience

Recomp opens in **Coach**, with distinct Training and Nutrition destinations. **Today** is the
main workout workspace: the next unfinished exercise opens inline, while completed movements
collapse into readable checked rows. You do not have to switch to Gym to log sets.

| Improvement | How To Use It |
| --- | --- |
| Inline workout log | Tap an exercise in Today to open its sets. Check individual sets or the movement's completion control. |
| Compact date navigation | Tap the date to open the calendar. When reviewing another day, **Back to Today** returns to the current workout. Gym always follows the actual current day. |
| Previous performance | **Last: ... lb** beside a weight input copies only that previous completed set's weight. It never marks the new set done. |
| Coordinated controls | The iPhone dock is measured, including Undo and safe-area padding. Gym's action bar sits above it. Fixed controls hide while a software keyboard occupies the screen. |
| Meaningful color | Teal means training, coral means nutrition, violet means weight trends, green means completed, and amber means skipped/attention. Day accents remain secondary. |
| Exercise sections | Open **Details / Swap** for **Log**, **Technique**, and **History**. Technique contains inline YouTube, optional GIF, setup, and cues; History shows the last 12 attempts for that exact exercise before the selected date. |
| Batch meal sections | **Eat today**, **Cook batch**, and **To buy** separate eating from cooking and shopping. Recipes expand only when needed; whole-batch swaps are clearly labeled and reversible before preparation. |
| Readable depth | Content and inputs use solid surfaces. Restrained translucency is limited to navigation, with a reduced-transparency fallback. |
| Purposeful motion | Check states, inline fades, and navigation transitions explain changes without moving live form targets. Reduced-motion preferences are respected. |
| Weight story | Choose **7 days**, **28 days**, **90 days**, or **All**. Dots are actual daily readings; the prominent line shows weekly averages. Use **Inspect a reading** for exact values. Missing days never become zeros, missing weeks break the line, and current-week averages are provisional. |
| Useful Coach home | Training shows the next unfinished movement; Nutrition shows the next uneaten meal. A last-seven-days summary accompanies the shared weigh-in and weight review. |
| Trustworthy saving and Undo | The save indicator distinguishes the device copy, syncing, synced, offline, and errors. Undo reverses the latest explicit set/movement/day completion or skip, or meal completion, without reverting unrelated edits. |

> [!IMPORTANT]
> Undo is scoped to the action's workout or meal date and account/reset generation. It restores only fields
> still equal to that action's result; a subsequently edited weight or note is preserved. Changing
> the workout or meal date, changing accounts, or starting fresh clears the notification. It is not an
> account-wide rollback or a substitute for the fresh-start confirmation.

The session improvements do not change workout prescriptions or attendance-based progression.
The batch planner adds backward-compatible meal-prep fields to the existing synced JSON; it
needs no new Supabase schema, paid service or API key. Earlier recipes remain readable in history.
Read the [session experience implementation guide](docs/session-experience.md) for architecture,
accessibility, browser limitations, design references, and the verification matrix.

## Features

### Core Experience

| Area | What It Does |
| --- | --- |
| Coach Hub | Account, cloud sync, morning weight, and weekly weight averages, always one tap away. |
| Workout Today | The primary workout surface for reviewing the ordered plan, opening details, logging sets, skipping, and completing the workout. |
| Workout tools | Gym provides an immersive live-session view; Week and Library remain contextual planning and reference tools. |
| Diet | Repeat one main dish for lunch and dinner for 2-3 days; batch recipes, portioned containers and an added-up shopping list. |
| Cloud Sync | Saves the same progress to Supabase for use across multiple devices. |
| PWA | Can be installed on iPhone Home Screen and used like an app. |
| Premium interface | One iPhone dock for Today, Gym, Diet, Progress, and Coach; Lucide icons; Motion transitions; distinct product colors; responsive Gym controls; automatic light/dark appearance; reduced-motion support; safe-area-aware layout; and progressive view transitions. |

### Workout Features

| Feature | Details |
| --- | --- |
| Live calendar | Starts on your chosen date, previews six months, and keeps extending beyond it. Returning after a break still opens the actual current day. |
| Fresh start | Coach Hub can reset workout, nutrition, weight, notes, and preferences without deleting your account. A synced reset generation prevents old-device history from reappearing. |
| Smart Today behavior | Workout and Diet open to the current program week and day. |
| Continue Today | A state-aware coach prompt and primary action jump directly to the next unfinished movement without leaving Today. |
| Gym Mode | Always shows the actual current day and starts on the first unfinished movement. |
| Ordered move list | Warm-ups, ramp sets, lifting, accessories, cardio, and core are shown in the correct order. |
| One-trip home-gym flow | Gentle Upstairs OK prep comes first, downstairs lifting/cables stay together, the treadmill finisher happens before optional floor work, and Either movements finish the session. |
| Set logging | Strength sets track weight in pounds/lbs and completion. |
| Done-only moves | Warm-ups, cardio, and bodyweight targets do not show fake weight inputs. |
| Exercise detail sheet | Log, Technique, and History tabs organize set logging, swaps, cues, mistakes, progression, resources, inline YouTube, and optional GIFs. |
| Knee/hip-friendly lower body | Default lower-body work avoids forced deep squats and uses supported leg press ranges, quad/hamstring machines, glute bridges, and hip-control warm-ups. |
| Beginner-to-trained progression | Month 1 teaches the gym, then each 4-week block earns more volume, stronger loading, longer cardio, and more confident execution. |
| Earned training week | Active home plan: 2 fully completed lifts per earned week, 52 across 26 weeks. Original standalone plan: 3 per week, 78 total. Missed calendar months earn no credit. |
| RIR and set feel | Gym Mode explains Reps In Reserve and lets each set be marked Too easy, About right, or Very hard for smarter load suggestions. |
| Readiness check | Energy, soreness, joint pain, and sleep create Green, Yellow, or Red training guidance before each workout. |
| Rest timer | Completing a set starts a movement-specific rest timer with longer rest for main lifts and shorter rest for core/accessories. |
| Training-block check-ins | Every 4 earned weeks: 8 completed lifts for the home routine, 12 for the original. The final 2-week block uses 4 or 6 respectively. |
| Skip tracking | Skip a move or the remaining day with a Time, Pain, Equipment, Fatigue, or Other reason. Resume without losing logged sets. |
| Automatic day rollover | When a new calendar day starts, unresolved moves from earlier dates are marked Skipped. Partial workouts keep completed sets and skip only what remained open. |
| Day status | Separates Complete, Finished with skips, Day skipped, and Incomplete days. |
| Home/gym labels | Marks exercises as Upstairs OK, Downstairs, Downstairs/outside, or Either. |
| Home-equipment swaps | Includes carefully scoped options for selectorized press/leg stations and the HOIST Mi6 without silently adding extra sets. |
| Smart Load | Suggests a small increase only after two recent, comparable top-rep sessions; incomplete, skipped, hard, stale, recovery, and changed-volume attempts block the increase. |
| Exercise library | Searchable movement library with demos and coaching notes. |
| Meaningful feedback | Completing a day produces a visible completion moment, while newly earned milestones appear without interrupting the workout. |

### Diet Features

| Feature | Details |
| --- | --- |
| Daily meal plan | Breakfast, Lunch, Snack, and Dinner, with the same main dish throughout each 2-3-day batch. |
| Color-coded meals | Breakfast, lunch, snack, and dinner each have their own visual identity. |
| Training-day food | The same groceries with slightly more starch and toast on planned lifting/class days. Calories are food estimates, not measured energy requirements. |
| Recipe photos | Each meal has a visual recipe card. |
| Expandable cooking guide | Recipe-specific steps are available in Cook batch; the daily view focuses on eating a container, not cooking every meal. |
| Plate portions | Shows what to actually put on the plate after cooking. |
| Timing labels | Uses practical labels like Morning, Midday, Before workout, and After workout. |
| After-work gym fuel | Strength days explain what to eat 60-120 minutes before a typical 5pm+ workout. |
| Weight-informed portions | Bounded protein portions use the existing weight reference. Prepared batches and checked meal portions are frozen, not recalculated after each weigh-in. |
| Batch swaps | Change the whole upcoming main dish, breakfast or snack before cooking; no need to swap lunch and dinner separately. |
| Preference-aware defaults | Chicken breast, skinless thighs, lean beef, rice, potatoes, oats and yogurt reuse familiar groceries. No default beans, chickpeas, turkey, rice cakes or muesli. |
| To-buy list | Adds raw, dry and ready-to-use quantities for complete batches covering the next **2 or 3 weeks**. Check off items you already have or bought. |
| Completion tracking | Each meal can be marked eaten; full days show clearly when complete. |

### Progress Features

| Feature | Details |
| --- | --- |
| Morning weight in kg | Daily weigh-ins live in Coach Hub. |
| Forgotten weigh-ins | Mark a missing morning explicitly. Unresolved past mornings roll over to Forgotten automatically and are never treated as zero. |
| Weekly averages | Compares week-to-week averages once there is enough data. |
| 26-week journey map | Shows earned training weeks rather than elapsed calendar time. Earned weeks open their workout history; upcoming levels remain locked. |
| Weight trend chart | Shows the latest logged weights as a visual line chart with high, low, and window change. |
| Expandable history | Recent daily weight inputs and weekly average history sit behind expandable panels, even when the calendar extends beyond six months. |
| Missing data awareness | If some mornings are not logged, the app calculates from logged days and tells the user. |
| Workout achievements | Tracks consistency, completed sets, cardio minutes, strength days, skipped work, and best logged loads. |
| Automatic saving | Saves locally first, then syncs to Supabase when signed in. |

---

## App Sections

### Coach Hub

Coach Hub is the landing page. It keeps general account and body-weight tracking separate from the workout and diet pages.

Use Coach Hub to:

- Sign in or create an account.
- Check sync status.
- Log morning body weight in kg.
- Mark a missed weigh-in as **Forgot to input weight**, or replace that status later with a real entry.
- Review the weight trend chart.
- Expand recent daily weight entries only when editing older mornings.
- Compare weekly weight averages.
- Enter Workout or Diet mode.

### Workout

The Workout section is the training command center.

It includes:

- **Today:** the full ordered plan for the selected date.
- **Week:** a compact weekly planner.
- **Gym Mode:** a focused set-by-set view for the actual current day.
- **Progress:** training stats, completion history, streaks, best loads, and achievements.
- **Library:** all exercises, resources, videos, GIF controls, and swaps.

### Diet

The Diet section is a batch-first food tracker, not a different cooking assignment at every meal.

It includes:

- Four meals per day.
- Recipe photos.
- Four or six lunch/dinner containers from one recipe, for two or three days.
- Clear raw/dry shopping totals, with estimated cooked yields and per-date portions.
- Expandable recipe-specific cooking instructions.
- Estimated calories and protein from the actual planned food.
- Meal timing chips.
- After-work pre-workout fueling guidance.
- Whole-batch swaps and visible original/revert states.
- Two- or three-week shopping trips with combined ingredient totals.
- A notes field for hunger, digestion, swaps, or meal prep reminders.

---

## Batch Cooking

**One main recipe. Two meals a day. A few days covered.** Diet uses one rolling batch
calendar. The default is **2 days = 4 main portions**, with **3 days =
6 main portions** as an option. Breakfast jars and simple snacks repeat within each batch, too.
Variety comes between batches, not from buying ingredients for fourteen different main dishes.

| Step | What To Do |
| --- | --- |
| **To buy** | Choose **2 weeks** (default) or **3 weeks** for your shopping trip. Quantities include every complete batch intersecting that period, with already-prepared batches omitted. Raw meat, dry rice and ready-to-use yogurt are labeled separately. Check what you have/bought; keep cooking in 2-3 day batches. |
| **Cook batch** | Choose two or three days, optionally swap the main dish, then open **Prepare** to see ingredients for that recipe across the batch. **Cook step by step** shows one instruction at a time. Use **Portion by day** to fill dated containers. |
| **Batch prepared** | Record that you prepared it. Quantities freeze so tomorrow's weigh-in cannot change the food already in your fridge. This does not mark any meal eaten or certify freshness. |
| **Eat today** | Follow breakfast, lunch, snack and dinner. Reheat a container for lunch/dinner; mark each actual meal eaten. Training-day starch/snack differences are already included in the quantities. |

> [!TIP]
> The same main dish covers both lunch and dinner. Change it with the next batch. Before cooking,
> a swap changes the whole block and its shopping quantities; **Revert to original** restores the
> default recipe. Once a batch has been cooked or eaten from, it is locked against silent changes.
> If you need a new batch partway through, explicitly start one from the selected current day.

<details>
<summary><strong>How the quantities, shopping and saved history work</strong></summary>

- Each planned date has its own portions. The batch adds these together; it does not multiply
  today's training portion by every day and accidentally overbuy for rest days.
- Raw meat assumes roughly **75% cooked yield**, and dry rice roughly **3x cooked weight**.
  These are estimates, not promises. Weigh the actual cooked output and divide it in the dated
  proportions. Potatoes/vegetables are bought by raw weight and divided by their planned shares.
- Two-/three-week shopping buys **complete batches** that intersect that period. The displayed range
  names any extra boundary days rather than hiding them in the ingredient totals.
- A shopping check means **have/bought**, not eaten. New quantity/range keys prevent an old list
  from appearing purchased when the next batch needs different amounts.
- Prepared batches do not ask you to buy their ingredients again. Cook batch still shows their
  full original ingredient/yield record, even when you deliberately start another batch early.
  Freeze safely handled surplus; a new plan never marks leftover containers eaten automatically.
- If one device records cooking while another swaps an older uncooked copy, the cooking record
  wins as a whole. Two different cooking records are retained with a visible conflict warning.
- Diet stores the batch calendar, choices, preparation record, groceries and eaten checks through
  `workout_progress`. Old private eaten checks are imported once into the same account's Diet log;
  new checks save recipe and portion snapshots. An old eaten meal is never relabeled as
  a new recipe. Earlier individual-day meals and swaps remain available in history.
- The first batch starts when an older installation opens this update. It is not tied to a fixed
  month, a Monday, or the 26 earned workout weeks. No data reset or new SQL is needed.

</details>

> [!IMPORTANT]
> Refrigerate promptly in shallow containers within **2 hours**, at **4 C or colder**. Health
> Canada recommends eating refrigerated leftovers within **2-3 days** or freezing them. This app
> conservatively directs you to freeze the third day's hot-food portions on prep day. Reheat
> leftovers to **74 C**, including the centre. A prepared checkmark is not an expiry guarantee.
> [Health Canada: leftovers](https://www.canada.ca/en/health-canada/services/general-food-safety-tips/food-safety-tips-leftovers.html)

Read the [batch-planning implementation and nutrition guide](docs/meal-prep.md) for calculations,
validation, recipe sources, storage assumptions and tests. The approach follows
[Canada's Food Guide on batch cooking](https://www.canada.ca/en/health-canada/services/food-guide/explore/healthy-eating-recommendations/cook-more-often.html).

Developers can verify the isolated two-device meal flow with `npm run test:ui -- --batch-only`.
It covers offline meal/grocery edits, account reload, prepared quantities after a weight change,
one shared food log, legacy history and future-date guards. The default
UI command includes this test alongside the workout, Coach and contrast suites.

### Protein Powder And Chia

> [!NOTE]
> New uncooked meals use practical portions: oat breakfasts contain **150 g Greek yogurt +
> 125 ml plain 1% milk**, and the yogurt/fruit snack uses **175 g yogurt**. The app does not
> inflate yogurt to 350–400 g to hit a meal-specific protein number. Protein is balanced across
> the whole day, including main meals and an optional whey snack. The milk is counted, not free.
> Already-prepared batches and logged meals retain their original quantities and recipe revision.

Whole foods remain the default. These optional swaps make the existing four-meal plan more
convenient without automatically adding another shake or extra calories:

| Choice | Where to find it | How it fits |
| --- | --- | --- |
| **LEANFIT chocolate whey + banana** | Diet → Eat today → Snack → **Swap** | Replaces the yogurt snack for that batch. The verified label is **35 g powder = 140 kcal and 24 g protein**, not 35 g protein. Personal portions use roughly half, three-quarter or one label serving, rounded to whole grams, with banana and the dated bread amount. Mix fresh with water; milk and extra scoops are not included. |
| **Chia overnight oats** | Diet → Eat today → Breakfast → **Swap** | An optional fibre/variety choice with **10 g chia**. Its roughly 49 kcal are counted, and personalized oats/main-meal quantities make room for the selected menu. Hydrate in the wet mixture overnight; never swallow dry spoonfuls. |

Both choices work on training and rest days using the existing Coach target and recent weight
reference. Powder is a convenient protein source, not a fat burner; chia is not required for
weight loss or muscle gain. The app keeps the same four meals, labels swap versions and offers
**Revert to original**. Choices apply to the selected 2-/3-day batch, not every future batch.
Already-eaten meals and prepared quantities stay saved. The 2-/3-week shopping list includes
powder/chia only where selected; check off pantry supplies already owned.

See the [whey/chia rationale, preparation and sources](docs/meal-prep.md#whey-and-chia-choices).
The [practical-portion guide](docs/meal-prep.md#practical-portions) explains serving bounds,
the revised calculation, milk assumptions and historical preservation.
`npm run test:ui -- --nutrition-only` tests the meal-level Swap shortcut, both foods, synced
recipe choices, four-meal accounting, saved portions and reload in phone/desktop browsers.

---

## How The Program Works

The program is built for a true beginner who wants to train seriously for six months. The first month is deliberately smaller so the user can learn machines, setup, breathing, bracing, pain-free range of motion, logging, and recovery. After that, the app adds work gradually.

With a connected home routine, use the [Coach schedule](docs/connected-coach.md), with an optional
trial or chosen weekly classes. The table and training blocks below describe the **original
standalone routine**, retained for older accounts until they change setup and for historical records:

| Day | Focus |
| --- | --- |
| Monday | Strength A |
| Tuesday | Cardio Base |
| Wednesday | Strength B |
| Thursday | Easy Movement |
| Friday | Strength C |
| Saturday | Long Cardio |
| Sunday | Recovery |

### Six-Month Training Blocks

| Block | Goal | Strength Work | Cardio | Time Target |
| --- | --- | --- | --- | --- |
| Weeks 1-4: Foundation | Learn how to train and recover. | 5-6 meaningful exercises, mostly 2 working sets, 3-4 RIR. | Tue 20-30 min, Sat 35-45 min, optional finishers 5-10 min. | 45-60 min |
| Weeks 5-8: Build | Increase training capacity. | Main lifts can move to 3 sets, accessories stay mostly 2, 2-3 RIR. | Tue 25-35 min, Sat 40-50 min. | 50-65 min |
| Weeks 9-12: Progress | Start looking and performing like someone who trains. | Main lifts 3 sets, direct arms, progressive core, 2-3 RIR. | Tue 30-40 min, Sat 45-55 min. | 55-70 min |
| Weeks 13-16: Build Again | Add useful volume without making workouts huge. | Main lifts 3 sets, one main lift may use 4 if recovery is good. | Tue 35-45 min, Sat 50-60 min. | 60-75 min |
| Weeks 17-20: Stronger Training | Push performance with quality reps. | Most major lifts stay 3 sets, one or two may use 4, 1-3 RIR. | Tue 40-45 min, Sat 55-65 min. | 65-80 min |
| Weeks 21-24: Consolidate And Perform | Use the fitness already built. | Hold volume, improve weight, reps, control, and range. | Tue 40-50 min, Sat 60-75 min if recovery is good. | 65-85 min |
| Weeks 25-26: Final Comparison | Compare results without max testing. | Normal clean training plus progress review. | Compare duration, pace, and consistency. | 60-75 min |

### Earned Progression

The app separates **calendar week** from **earned training week**. Calendar Week 5 with no completed
lifts still uses Training Week 1. Two completed home lifts (three in the original standalone routine)
earn Week 2 for the next unstarted workout. No calendar deadline removes your chance to finish.

With a connected home routine, two fully completed strength sessions earn one week; 52 earn
26 training weeks. The original standalone routine uses three and 78 respectively. Cardio, recovery
replacements, skipped days and partial lifts remain visible but do not earn full strength credit.
Calendar dates still organize meals, weigh-ins and weekly averages. The home routine starts with
Strength A on the chosen date and Strength B three days later, not on hardcoded weekdays.

The app freezes a day's training level when you first edit it. Backfilling older history cannot add sets to a workout you already logged. Readiness can reduce today's work, and Smart Load still requires two recent comparable top-rep sessions with manageable effort before recommending heavier weights. Finishing a training week is not proof you should increase every weight.

**This is a conservative tracking rule, not a clinical measure of adaptation.** The [Physical Activity Guidelines](https://health.gov/paguidelines/second-edition/pdf/Physical_Activity_Guidelines_2nd_edition.pdf) support starting with manageable activity and increasing gradually. After an extended break, rebuild with comfortable loads; the app blocks stale-history load increases and shows a return-to-training reminder. Recovery feedback records how the block felt; the next session's readiness check controls reduced/recovery work. The app does not automatically diagnose recovery or guarantee results.

### Restart Without Losing Your Account

1. Open **Coach** and sign in to the account you want to reset. Wait until its progress loads.
2. Scroll to **Need a fresh start?** and select **Start fresh**.
3. Choose today or a future start date. Read the list of data that will be cleared.
4. Type `RESET`, then select **Reset & start fresh**. Canceling does not change anything.
5. Keep the app open until Coach shows **Synced across devices** and the fresh-start pending notice disappears. The schedule and tracking share one root reset. If a legacy private archive exists, its compatibility adapter also acknowledges the reset without importing old work into the new routine.
6. Open your other updated devices online so they receive the new program.

> [!WARNING]
> A reset removes this account's workout, diet, weigh-in, note, swap, skip, achievement, and preference history. It cannot be undone in the app. Your Supabase user, email/password, and signed-in session stay intact. This clears app data in the account's progress row; it does not erase backups retained by your hosting provider.

**Coach, Today, Gym and Diet use that exact date, even when it is not a Monday.** The calendar
restarts with home training and no assumed classes. Old class choices and old attendance are not
carried into the fresh routine. Previous private journeys remain archived, not deleted.

Every reset has its own generation ID. Updated clients choose the root reset document as a whole instead of merging old history into it, including when an old save was already in flight. The legacy archive adapter retains its reset-aware history; it is not a separate live schedule. If two devices restart offline, the later reset wins when synced. Ordinary edits within the same generation still merge normally. **Update/reopen all installed app copies before resetting; old code cannot honor a protocol it does not know.**

This Coach update requires no new SQL or credentials. The old private migrations remain archived
for installations that already use those tables; do not drop them or change access just to update
the interface. A deployment does not reset any records.

### Month 1 Strength Sessions

Month 1 is intentionally less crowded:

| Session | Main Flow |
| --- | --- |
| Strength A | Leg Press, Incline Dumbbell Press, Lat Pulldown, Dumbbell Romanian Deadlift, Front Plank, optional short treadmill finish. |
| Strength B | Leg Press, Single-Arm Dumbbell Row, Glute Bridge, Push-Up or incline variation, Seated Dumbbell Overhead Press, Dead Bug. |
| Strength C | Leg Press, Incline Dumbbell Press, Lat Pulldown, Romanian Deadlift, Seated Leg Curl, Plank or Dead Bug. |

Later blocks gradually introduce leg extensions, additional hamstring work, cable fly, reverse fly, biceps curls, triceps pressdowns, and a progressively loadable core movement such as cable crunch.

### Effort, Rest, And Load Progression

**Want to lift every other day?** In **Coach → Training & Muay Thai → Change training schedule**,
choose **Home gym every other day**, set **Switch to every other day on**, and preview before saving.
A future date keeps your current plan in place until then. You can reschedule or cancel in Coach.
This is a dated change, not **Start Fresh**. The [every-other-day guide](docs/connected-coach.md#every-other-day)
explains the beginner workload, 6/12/20 completed-session gates, class spacing, nutrition and history.

The app uses **RIR**, or Reps In Reserve, to explain how hard each set should feel:

| RIR | Meaning |
| --- | --- |
| 4 RIR | About 4 clean reps left. |
| 3 RIR | About 3 clean reps left. |
| 2 RIR | About 2 clean reps left. |
| 1 RIR | Maybe 1 clean rep left. |
| 0 RIR | No more reps possible. This plan does not require failure. |

Gym Mode asks how each set felt: **Too easy**, **About right**, or **Very hard**. Smart Load combines that feedback with a conservative double-progression rule. For an 8-12 rep target, keep the same pounds until every planned set reaches 12 clean reps with reserve in **two comparable sessions in a row**. Only then does the app suggest the smallest available increase around 2.5-5%. It never changes the saved weight automatically.

**Where the advice appears:** expand a weighted movement in **Today** to see a visible
**For this workout** recommendation above its set log. An earned increase remains visible even
when that log is closed. After completing today's movement, the banner evaluates its next actual
scheduled occurrence and changes to **Next workout**, with the date and a specific action.
**Gym** shows the same guidance and retains earned next-workout increases in a session recap even
after it advances to another movement. The exercise's **Log** details use the same advice.

Actions distinguish building reps, confirming one qualifying session, establishing a newly added
set, and considering a small weight increase. At 50 lb, a qualifying recommendation might suggest
about 51.25–52.5 lb, returning to the bottom of the rep range. If your equipment cannot make that
small jump, keep 50 lb; the app does not round up to an unsuitable pin or dumbbell.
Recording only **Done**, without actual reps and set feel, never earns a load increase.
**Why this recommendation** expands the evidence and safeguards without hiding the main action.
These are non-blocking inline notices, not automatic dialogs or browser push notifications.
Undo, changed effort or corrected logs recompute the recommendation; no stale notification or
heavier weight is saved. Existing records and cloud permissions remain unchanged.

The current home routine retains familiar A/B movements: two complete home lifts earn a training
week; after eight lifts, press/row can rise from two to three sets. It does **not** automatically
rotate exercises or add sets every calendar month. This is a manageable starting routine, not a
claim of maximal muscle growth or a fully individualized long-term coaching system. See the
[evidence and progression limits](docs/connected-coach.md#progression-notices-and-evidence).

`npm run test:ui -- --progression-only` checks visible advice, unchanged pounds, final-set
completion, corrections, Gym recap, synced reload, and contrast in WebKit/Chromium, light/dark.
`tests/load-guidance.test.mjs` verifies the shared next-attempt calculations and volume safeguards.

An increase is withheld when the latest comparable attempt was incomplete or skipped, any set was marked Very hard, weight/reps/effort are missing, loads differ within the attempt, readiness was reduced, a new set was just added, the week is a consolidation week, or the last attempt is more than 21 days old. New swaps create their own load history, because pounds from dumbbells, a commercial stack, and a cable machine are not interchangeable.

Rest timers start automatically when a set is completed:

| Movement Type | Rest |
| --- | --- |
| Main lifts | 90-120 seconds |
| Normal compounds | 75-90 seconds |
| Accessories | 60-75 seconds |
| Core | 45-60 seconds |
| Ramp warm-ups | 45-60 seconds |

The goal is not to shorten useful rest. If workouts become too long, the app trims optional work instead of rushing important sets.

### Home Gym Equipment

The base program remains recognizable on purpose. Repeating the same main movement slots lets the user improve technique and compare real performance; novelty by itself is not progression. Later blocks already change set counts, rep targets, cardio duration, effort targets, core work, and accessories. The home equipment is offered as a **swap for an existing slot**, not extra volume piled onto the day.

| Equipment | Supported use in the app | Important rule |
| --- | --- | --- |
| Selectorized multi-gym press arms | Machine Chest Press is the main press in the connected home routine and a swap in the original template. | Use the manufacturer's chest-press setup. Other press directions require their documented seat/backrest/arm adjustments, not just a different grip. |
| Bodyweight quad work | Upcoming Home A and B: shallow wall sit, recorded in seconds. Reverse Nordic and seated knee extension remain optional swaps. | The short wall-sit warm-up stays independent when the working exercise is swapped. No added weight is required. Use a comfortable shallow position; choose the seated alternative if necessary. Started sessions retain their saved prescription. |
| Home horizontal row | Supported single-arm dumbbell row replaces the unavailable Mi6 seated row. | Keep each side controlled and the supporting surface stable. Past Mi6 records remain readable. |
| HOIST Mi6 dual cable | Short-bar biceps curl, short-bar triceps pressdown and standing cable fly. | Lock every adjustment and follow the movement-specific setup. |
| HOIST Mi6 pull-up bar | Assisted pull-up only with the manufacturer-documented assistance setup and compatible strap. | Never improvise a loose foot/knee connection. Assistance is inverse: more assistance means an easier rep. |

The Mi6 manual specifies a **2:1 pulley ratio**, or about half of the selected stack weight at each handle before cable and attachment effects. The tracker deliberately asks for the visible pin pounds **per stack** because that is easy to reproduce. Do not add the two stack numbers together, and do not compare Mi6 pin pounds with a different cable machine. Keep the same attachment, pulley height, bench position, stance, and grip when evaluating Smart Load.

An exercise placard can cover multiple optional attachments. It is not confirmation that every
pictured movement is available on the installed machine. The current plan does not automatically
add leg extensions, leg curls, flyes or extra presses from a placard. A manufacturer-supported
press-arm mid-row could replace the dumbbell row once the actual station/setup is confirmed;
it is not the unavailable Mi6 seated cable row. See the [equipment rationale](docs/connected-coach.md#home-equipment-and-preparation).

> [!TIP]
> Use the exercise's Swap button to choose a home-machine version. It remains clearly marked as a swap and can be reverted. Its video, GIF/reference demo, setup instructions, and weight history stay attached to that specific version.

### Monthly Check-Ins

Every four **earned training weeks** (8 completed home lifts, or 12 in the original routine), the app
opens a coach-style review; the final two-week block needs 4 or 6 respectively. It does not unlock
merely because 28 days passed:

- Strength sessions completed.
- Cardio days completed.
- Weekly average body weight.
- Optional progress-photo reminder with same-lighting guidance.
- Leg press, press, pulldown/row, and RDL comparison.
- Recovery feedback: Easy, About right, or Very hard.

The app defines six-month success broadly: consistency, stronger lifts, better walking fitness, better skill, healthier nutrition habits, weight trend moving toward the goal, and more visible muscle definition. Visible abs may happen for some users, but the app does not guarantee them because body-fat level, genetics, sex, fat distribution, and adherence all matter.

### Nutrition

The current nutrition system is [batch-first](#batch-cooking). It uses bounded weight-informed
protein portions, a small planned training-day starch addition and a familiar pre-training snack.
The same ingredients repeat across meals. It does **not** silently tighten calories for a missed
workout, infer energy expenditure, or claim that a body-weight-only calculation determines your
personal calorie needs. Prepared batches and eaten portions are snapshots.

Protein uses the existing Coach weight reference: up to seven readings within the recent
14-calendar-day window when at least three are available; otherwise the latest reading is used,
with an old reading labeled. Missing weights never count as zero. Nutrition estimates use explicit
ingredient assumptions and exclude optional extras; brands, cooking losses and chosen extras vary.
The weekly weight chart remains a feedback tool, not an automatic restriction trigger.

The following describes the **older single-day recipe system**, kept only so recorded history,
older saved preferences and its safety tests remain understandable:

<details>
<summary><strong>Earlier meal-plan targets and portion advice (historical view only)</strong></summary>

Earlier nutrition used calorie cycling by day type, with configurable targets:

| Day Type | Target |
| --- | --- |
| Strength day | Higher-carb training day to support lifting performance. |
| Cardio day | Moderate-carb day for walking volume and recovery. |
| Recovery day | Slightly lower-starch day while keeping protein high. |

Coach Hub lets the user choose a calorie mode, while protein is calculated automatically from existing weigh-ins. Once the user has at least three recent morning logs, the app uses the recent average body weight; before that, it uses the latest logged weight. If no weight has been logged yet, it shows the general `1.6-2.0 g/kg` protein range instead of asking for another confusing input.

The Diet page includes a **Today's portion coach** panel. This is not another meal, plate, or diet plan. It answers one question: **Should I make this recipe using the listed amounts today, or change one portion?** Most days it says **Use the recipe amounts**, which means no change is recommended: cook and plate the quantities already shown under Ingredients & Plate. It only suggests a small change when the weight trend, workout follow-through, readiness, and selected calorie mode provide a good reason.

The coach does not randomly replace recipes when body weight changes. Instead, it keeps the plan stable and adjusts the portion guidance:

- Protein portions follow the latest useful body-weight signal, preferably a recent average.
- Calorie tightening waits for completed weekly-average evidence so one salty meal or one high-water day does not cause an overreaction.
- Workout adherence matters. If training consistency is low, the app keeps portions steady and asks the user to build the routine first.
- Training-day pre-workout snacks are protected, including swapped snacks. Readiness can trigger fuel guidance even before weight history is available.
- If weight is dropping too fast, readiness is poor, or the user manually chooses the higher-calorie mode, the app shifts to fuel mode instead of cutting food.
- Automatic tightening requires a sustained stall and consistent workouts. One higher week does not trigger a cut. The suggestion is limited to breakfast: choose one small carb adjustment OR an optional topping adjustment, never both. Lunch, the training snack, and dinner keep the amounts already listed in their recipes.

The confidence rule is **at least four logged mornings in each of the last two completed, consecutive weeks**. Missing weeks are not bridged, forgotten days are named and excluded rather than counted as zero, and today's unfinished workout is not counted as a missed session. Four readings is a conservative product rule, not a medical threshold. Protein uses up to seven entries from the last 14 calendar days when at least three are available; otherwise the latest weight is used, with older readings clearly labelled.

Recipe calories and protein are **base-recipe estimates**. Optional ingredients, brands, swaps, and portion advice change actual intake; the app does not calculate exact adjusted macros or measure calorie expenditure. The calorie setting is a planning target, not a guarantee that every combination of meals totals that number. A protein add-on is an option toward the daily target, not a promise that the target has been reached.

These choices draw on [CDC guidance on gradual weight loss](https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html), [Mayo Clinic's meal timing guidance](https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/exercise/art-20045506), and the [2026 ACSM resistance training position stand](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/). The app supports gradual training progression and consistent practice. It cannot determine the cause of dizziness or a knee/hip limitation; follow the in-app stop/assessment advice rather than using food or a replacement exercise to push through symptoms.

The default grocery pattern favors easy repeat purchases: Greek yogurt, cottage cheese, eggs, egg whites, chicken breast or skinless chicken thighs, lean beef, tuna, salmon, white fish, oats, rice, quinoa, potatoes, fruit, and vegetables. The main week now includes lean beef with pasta, lean beef with rice, and lean beef with potatoes, while still keeping fish and chicken in rotation for variety. Beans, chickpeas, turkey, rice cakes, muesli, tofu, and egg-only bowls remain in the recipe library as optional swap choices, but they are no longer default meals.

Each recipe has a compact card for quick gym-day scanning and an expandable Make It guide for cooking. The guide skips repeated generic setup text and explains the actual food steps for that recipe, such as mixing a yogurt bowl, toasting a pre-workout snack, warming chicken and grains, cooking eggs, or plating fish with potatoes and vegetables.

Lean beef meals are portioned around extra-lean beef, measured rice or potatoes, and a large vegetable serving. Oils, marinara, salsa, and avocado-style add-ons are marked optional where skipping or measuring them better supports fat loss.

</details>

Coach Hub keeps weight tracking compact. The main view shows weekly averages, a recent weight trend graph, a motivating coach note, and only expands the daily log when the user wants to edit recent mornings. Weekly history separates logged, forgotten, and still-open mornings throughout the live calendar. Weight averages use seven-day calendar windows from the chosen start date, independently of earned training weeks.

For users who train after work, strength-day snacks are treated as the pre-workout fuel window. The app recommends eating the planned snack about 60-120 minutes before lifting and keeping lunch complete earlier in the day so the gym session does not start under-fueled.

Workout and diet swaps are intentionally loud. When a movement or meal is using a swap, the app marks it as a Swap version, shows the original plan item, and gives a Revert to original button so the user never mistakes a replacement for the main plan.

---

## Knee And Hip Friendly Lower Body

The lower-body defaults prioritize supported, comfortable ranges when deep squatting is unsuitable. The app does not diagnose knee or hip shape or prescribe a medical substitute. Clinical restrictions always take priority over a template.

What changed:

| Area | App Behavior |
| --- | --- |
| Strength warm-up | Squat warm-ups are no longer default. The warm-up starts with seated knee extensions and supported standing hip abductions. |
| Strength B | Goblet squat is no longer the default first lift. Strength B now uses leg press, single-arm row, and glute bridge before upper-body accessories. |
| Leg press coaching | The cues now say to use a supported, pain-free range and a foot angle that matches the user's natural hip/knee line. The app no longer asks for a forced 90-degree knee bend. |
| Squat library items | Bodyweight squat and goblet squat remain available only as optional movements/swaps if they feel natural and pain-free. |
| Swap logic | Leg press can be swapped toward machine leg extension or glute bridge when a squat-like pattern is not appropriate that day. |

Practical rule inside the program:

> Do not force a deep squat or deep knee bend to match a video. Use the version where your feet, knees, and hips feel controlled, stable, and pain-free.

The added movements are intentionally conservative:

- **Seated Knee Extension Warm-Up:** warms the quads without loading a deep bend.
- **Standing Supported Hip Abduction:** trains side-hip control while holding a wall or counter.
- **Glute Bridge:** trains glutes and hamstrings from the floor without requiring a squat.
- **Leg Press:** stays in the plan, but only through a range that feels available and repeatable.

> [!WARNING]
> If you cannot bear weight, the knee gives way, locks, swells, becomes hot/red, cannot fully bend or straighten, or the leg shape is new or worsening, pause lower-body training and see a healthcare professional or physiotherapist. The app can adapt exercise selection, but it cannot assess bone alignment, hip anatomy, or knee pathology.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19 |
| Language | TypeScript |
| Build tool | Vite 8 |
| Styling | Plain CSS with responsive design tokens |
| Presentation | Lucide React icons, Motion for React, shared UI primitives, and a semantic premium CSS layer |
| Local persistence | Browser `localStorage` |
| Cloud auth | Supabase Auth |
| Cloud database | Supabase Postgres with Row Level Security |
| Optional GIF proxy | Vercel serverless function |
| Deployment | Vercel static deployment |
| PWA | Web App Manifest and versioned service worker |

---

## Architecture

```mermaid
flowchart TD
  User["User on iPhone, MacBook, or browser"] --> App["React PWA"]
  App --> Dock["Global iPhone dock"]
  Dock --> Today["Workout Today"]
  Dock --> Gym["Live Gym cockpit"]
  Dock --> Diet["Daily nutrition"]
  Dock --> Progress["26-week progress story"]
  Dock --> Coach["Account and weight coach"]
  App --> Local["localStorage autosave"]
  Today --> Workout["Workout tracker"]
  Coach --> Weight["Daily kg weigh-ins"]
  Workout --> Logs["Workout sets, skips, swaps, notes"]
  Diet --> Meals["Meals, recipe swaps, diet notes"]
  App --> SupabaseAuth["Supabase Auth"]
  SupabaseAuth --> SupabaseDB["Supabase Postgres workout_progress"]
  App --> YouTube["Inline YouTube demos"]
  App --> GifProxy["/api/workoutx-gif"]
  GifProxy --> WorkoutX["WorkoutX API"]
```

Data saves locally first. When signed in, the app compares the last synced copy with this device and the user's private cloud row. Independent changes are combined, including intentional unchecking, clearing fields, and reverting swaps. If both devices change exactly the same field, the saving device wins that field. A conditional database update retries if another device saves during the request.

The presentation architecture is deliberately separated from that data flow. `src/styles.css` keeps the original feature and mobile-layout contract, while `src/premium.css` supplies semantic surfaces, typography, the iPhone dock, responsive composition, dark appearance, motion, and accessibility polish. `lucide-react` provides a consistent icon language, and `motion` animates navigational context and meaningful state changes. Interactive workout and recipe rows do not use positional layout animations; their content entrances use a short CSS fade. Both honor the device's Reduced Motion preference. `src/components/PremiumUI.tsx` contains stateless shell primitives, so none of them can mutate a workout, meal, weigh-in, or cloud record.

On iPhone, **Coach Hub is the app home**, providing the first overview of today&apos;s workout, nutrition, weight, and sync status. Inside Workout, **Today remains the primary working surface**. The fixed dock keeps Today, Gym, Diet, Progress, and Coach in the same positions everywhere. Week Plan and Exercise Library appear as contextual Workout tools instead of competing with daily actions. On MacBook, the wider product and section navigation remains available for efficient browsing.

Cloud checks resume after reconnection, when the app becomes visible, and every 30 seconds while visible. Coach Hub also has **Sync now**. Sign-in token refreshes no longer interrupt autosave. Each account has a separate device copy; switching accounts does not upload the previous account's data into the new account. A signed-out device retains its last local copy, so signing out is not a device-data wipe.

Device storage and network operations can fail. The app reports saving errors; wait for **Synced across devices** before switching devices. The first upgrade of an older save uses the legacy merge once to establish a baseline. Subsequent merges can reliably distinguish a deletion from an unchanged field. No new Supabase tables, SQL migration, environment variables, or paid service are needed for this update.

---

## Code Comments And Walkthrough

This project is written to be readable for future contributors, not just functional for the original user.

- Important source files include tutorial-style comments explaining why each part exists.
- The largest file, `src/App.tsx`, has section comments for the data model, workout plan, diet plan, progression engine, local/cloud sync, PWA behavior, Gym Mode logic, and completion rules.
- `src/components/PremiumUI.tsx` explains the shared product navigation and accessible progress-ring primitives.
- `src/premium.css` is organized by semantic tokens and product area, with explicit tablet, phone, standalone-PWA, dark, and reduced-motion sections.
- JSON files cannot contain comments, so their purpose is explained in [`docs/code-walkthrough.md`](docs/code-walkthrough.md).

Read the walkthrough first if you are new to the repository:

> [!TIP]
> Start with [`docs/code-walkthrough.md`](docs/code-walkthrough.md), then open `src/App.tsx`. The walkthrough tells you which section to edit for start dates, exercises, swaps, recipes, grocery grouping, Supabase sync, and iPhone PWA behavior.

---

## Quick Start

### Requirements

- Node.js `>=22.13.0`
- npm
- A modern browser

### Run locally

```bash
cd /Users/alinikan/Documents/Codex/2026-08-24/i-w
npm install
npm run dev
```

Open:

```bash
open http://localhost:3000
```

If port `3000` is busy:

```bash
npm run dev -- --port 3001
open http://localhost:3001
```

### Test a production build locally

```bash
npm run build
npm run preview
```

Open:

```bash
open http://localhost:4173
```

---

## Environment Variables

Create `.env.local` from the example file when you want cloud sync or GIF support:

```bash
cp .env.example .env.local
```

| Variable | Required | Where Used | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Optional | Browser | Supabase project URL for account sync. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Optional | Browser | Supabase publishable key. Safe for browser use when RLS is enabled. |
| `WORKOUTX_API_KEY` | Optional | Server only | Private key for exercise GIFs through the Vercel API route. |

Example:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
WORKOUTX_API_KEY=YOUR_WORKOUTX_API_KEY
```

> [!IMPORTANT]
> Never put a Supabase service-role key in this project. Never rename `WORKOUTX_API_KEY` to `VITE_WORKOUTX_API_KEY`, because `VITE_` variables are exposed to browser code.

---

## Supabase Cloud Sync

The app works without Supabase, but then progress is local to one browser/device. Supabase unlocks true account-based sync across devices.

<details>
<summary><strong>Step-by-step Supabase setup</strong></summary>

### 1. Create a Supabase project

1. Go to [Supabase](https://supabase.com/).
2. Create a new project.
3. Name it `workout-tracker`, or any name you prefer.
4. Wait for the dashboard to finish provisioning.

### 2. Create the progress table

1. Open **SQL Editor** in Supabase.
2. Open this repository file: `supabase/schema.sql`.
3. Run the full SQL script.

The script creates a `workout_progress` table with Row Level Security. Each user can only read and write their own row.

### 3. Get the browser keys

In Supabase, open **Project Settings -> API** or the project **Connect** panel.

You need:

- Project URL
- Publishable key

The publishable key is safe for browser apps when Row Level Security is enabled.

### 4. Add local environment variables

```bash
cp .env.example .env.local
```

Then fill in:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Restart the local dev server after changing `.env.local`.

### 5. Configure email and password auth

In Supabase, open **Authentication -> Sign In / Providers -> Email**.

Recommended private-app settings:

- Keep the Email provider enabled.
- Keep new user signups enabled if you want accounts created from the app.
- Turn Confirm email off for the easiest Home Screen app login.

If Confirm email stays on, the user must confirm the email once before password login works.

### 6. Configure URL settings

In Supabase, open **Authentication -> URL Configuration**.

For local development, add:

```text
http://localhost:3000
http://localhost:4173
```

For production, add the deployed URL:

```text
https://ali-workout.vercel.app
```

### 7. Use sync

1. Open the app.
2. Go to Coach Hub.
3. Create an account with email and password.
4. Sign in with the same account on every device.
5. Wait for the Coach Hub sync card to show that cloud sync is active.

</details>

---

## WorkoutX GIF Setup

YouTube is the default movement guide. GIFs are optional. An exercise without a video does not
show an empty video preview: only its compact **Show GIF** button appears when a GIF is available.
The animation expands only after you press that button and disappears again with **Hide GIF**.
If neither source is available, the exercise goes straight to its written guidance and set log.

The app includes a Vercel API route at `api/workoutx-gif.js`. This route keeps the WorkoutX API key private and serves GIFs to the app from the same domain.

<details>
<summary><strong>Enable optional GIF demos</strong></summary>

### 1. Get a WorkoutX API key

1. Go to [WorkoutX](https://workoutxapp.com/).
2. Create a developer account.
3. Choose a plan that includes exercise GIF access.
4. Copy the API key from the developer dashboard.

### 2. Add it locally

In `.env.local`:

```bash
WORKOUTX_API_KEY=YOUR_WORKOUTX_API_KEY
```

### 3. Test locally with Vercel dev

Plain Vite dev does not run Vercel serverless functions. To test GIFs locally, run:

```bash
npx vercel dev
```

Then open the local URL printed by Vercel and tap **Show GIF** on an exercise.

### 4. Add it to Vercel

1. Open the Vercel project.
2. Go to **Settings -> Environment Variables**.
3. Add `WORKOUTX_API_KEY`.
4. Select Production.
5. Add Preview too if you use preview deployments.
6. Redeploy.

</details>

---

## Install On iPhone

The deployed site can be installed as a Home Screen app.

1. Open the production URL in Safari:

```text
https://ali-workout.vercel.app
```

2. Tap the Share button.
3. Tap **Add to Home Screen**.
4. Name it `Workout Tracker` or `Recomp Gym`.
5. Tap **Add**.
6. Open it from the Home Screen.
7. Sign in from Coach Hub with email and password.

> [!NOTE]
> Safari and Home Screen web apps can have separate login storage on iPhone. Sign in inside the Home Screen app itself if you want that installed app to sync.

---

## After-Work Training Fuel

The app assumes many users may lift after work, often after 5pm. On strength days, the snack card is used as the main pre-workout fuel reminder.

Recommended flow:

| When | What To Do |
| --- | --- |
| Midday | Eat the planned lunch 3-4 hours before training when possible. |
| 60-120 minutes pre-gym | Eat the planned snack, usually a carb-plus-protein option such as yogurt with banana and toast, cottage cheese with banana, yogurt oats, or a shake meal. |
| 2-3 hours pre-gym | Drink roughly 2-3 cups of water across this window. |
| During training | Sip water and stop if dizziness starts. |
| After training | Eat the planned dinner as the post-workout meal. |

The default pre-workout snacks avoid relying on rice cakes. Rice cakes remain available as a swap, but the main plan now favors easier grocery staples such as banana, oats, toast, yogurt, cottage cheese, and whey.

> [!WARNING]
> Feeling like you might faint during training is a stop signal. Sit or lie down, breathe slowly, sip water, and end hard sets for the day. If you actually faint, feel chest pain, notice a pounding or irregular heartbeat, have unusual shortness of breath, or this happens again, get medical care.

---

## Deploy To Vercel

This repository includes `vercel.json`, so Vercel can detect the app as a Vite project.

### Dashboard deploy

1. Push the repository to GitHub.
2. Go to [Vercel](https://vercel.com/).
3. Click **Add New Project**.
4. Import the GitHub repository.
5. Use these settings:

| Setting | Value |
| --- | --- |
| Framework Preset | Vite |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

6. Add environment variables:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY
WORKOUTX_API_KEY
```

7. Click **Deploy**.
8. Add the final production URL to Supabase **Authentication -> URL Configuration**.

### CLI deploy

```bash
npx vercel
npx vercel --prod
```

---

## GitHub Workflow

### First push

```bash
git init
git add .
git commit -m "Build workout tracker"
git branch -M main
git remote add origin git@github.com:YOUR_USERNAME/workout-tracker.git
git push -u origin main
```

For this project:

```bash
git remote add origin git@github.com:alinikan/workout-tracker.git
```

### Push updates

```bash
git status
git add .
git commit -m "Describe the update"
git push
```

Vercel automatically redeploys after a successful push to the connected GitHub repository.

---

## Useful Commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies. |
| `npm run dev` | Start local development server. |
| `npm run dev -- --port 3001` | Start local development on another port. |
| `npm run build` | Run the TypeScript compiler, then create the production build in `dist/`. |
| `npm run preview` | Preview the production build locally. |
| `npm test` | Typecheck, build, and run behavioral, rendering, and source smoke tests. |
| `npm run typecheck` | Run `tsc --noEmit` without building assets. |
| `npm run lint` | Alias for the TypeScript check; no separate ESLint rules are installed. |
| `npm audit --audit-level=high` | Check for high severity dependency issues. |

---

## Project Structure

```text
workout-tracker/
  api/
    workoutx-gif.js
  docs/
    code-walkthrough.md
    session-experience.md
  public/
    app-icon.svg
    favicon.svg
    icon-192.png
    icon-512.png
    manifest.json
    og.png
    sw.js
  src/
    components/
      AppErrorBoundary.tsx
      PremiumUI.tsx
      ProgramControls.tsx
      SessionUI.tsx
      WeightTrendChart.tsx
    lib/
      fetchWithTimeout.ts
      presentationState.ts
      programLifecycle.ts
      supabaseClient.ts
      syncMerge.ts
    App.tsx
    experience.css
    main.tsx
    premium.css
    styles.css
    vite-env.d.ts
  supabase/
    schema.sql
  tests/
    coach-behavior.test.mjs
    rendered-html.test.mjs
    service-worker.test.mjs
  .env.example
  index.html
  package.json
  tsconfig.json
  vercel.json
```

| File | Purpose |
| --- | --- |
| `src/App.tsx` | Main app, program data, recipes, exercise library, logging, sync, and UI state. |
| `src/lib/syncMerge.ts` | Merge edits against the last synced baseline without losing deliberate clearing or unchecking. |
| `src/lib/programLifecycle.ts` | Validates start dates, migrates old program metadata, creates reset generations, and prevents cross-reset history merging. |
| `src/components/ProgramControls.tsx` | Earned training overview and accessible, explicitly confirmed fresh-start dialog. |
| `src/lib/fetchWithTimeout.ts` | Bounds auth/sync requests to 20 seconds and forwards cancellation. |
| `src/components/AppErrorBoundary.tsx` | Recovery screen for unexpected rendering failures. |
| `src/components/PremiumUI.tsx` | Stateless level-one navigation and accessible progress-ring primitives. |
| `src/components/SessionUI.tsx` | Accessible section tabs, save states, and the dismissible Undo action. |
| `src/components/LoadGuidance.tsx` | Typed, visible current-/next-workout actions with optional evidence; never changes recorded weights. |
| `tests/load-guidance.test.mjs` | Completion-to-next-attempt advice, Undo/corrections, new-set priority, future data, swaps and historical review safeguards. |
| `scripts/progression-ui-check.mjs` | Phone/desktop logging, earned notices, Gym recap, synced reload, contrast and non-interrupting interactions. |
| `src/components/WeightTrendChart.tsx` | Calendar-based daily/weekly weight visualization and exact-value inspection. |
| `src/lib/presentationState.ts` | Pure conditional Undo and honest save-presentation helpers. |
| `src/experience.css` | Coordinated session layouts, semantic colors, measured mobile controls, and keyboard/motion fallbacks. |
| `docs/session-experience.md` | Detailed guide to the 12 interface improvements and their testing boundaries. |
| `src/features/coaching/` | Live Coach editor and date-effective home/trial/recurring-class planner using the shared account record. |
| `src/features/momentum/` | Legacy plan definitions, private archive and migration/sync compatibility. Its former UI is no longer routed or bundled. |
| `src/features/momentum/sharedStart.ts` | Projects a confirmed root reset into one dated private journey while archiving the previous journey and private food records. |
| `src/features/mealPrep/recipes.ts` | Structured batch recipes, shared grocery identities and explicit nutrition assumptions. |
| `src/features/mealPrep/plan.ts` | Rolling 2/3-day calendar, per-date portions, prepared snapshots and exact grocery aggregation. |
| `src/features/mealPrep/MealPrepPlanner.tsx` | Shared Eat today / Cook batch / To buy interface for both nutrition destinations. |
| `docs/meal-prep.md` | Batch cooking workflow, arithmetic, food safety sources and migration details. |
| `tests/meal-prep.test.mjs` | Deterministic date, quantity, recipe-selection, validation and prepared-batch tests. |
| `tests/whey-chia.test.mjs` | Product-label arithmetic, new menu combinations, one-serving cap, counted chia, shopping, sync and frozen batch regression tests. |
| `src/features/nutrition/practicalPortions.ts` | Version-2 real-world food bounds and whole-day calorie/protein fitting. |
| `tests/practical-portions.test.mjs` | Smaller yogurt portions, counted milk, recipe combinations, food bounds, saved revisions and historical container preservation. |
| `docs/connected-coach.md` | Current Coach scheduling, shared attendance, recovery rules, data migration and limitations. |
| `docs/momentum.md` | Archived documentation for the retired private screen and its existing database. |
| `supabase/migrations/20261023_momentum.sql` | Additive Momentum allowlist, RLS and restricted read/write functions. Does not change the original table. |
| `supabase/migrations/20261026_shared_start.sql` | Function-only update for any-weekday starts and account-verified shared reset metadata; preserves existing records, grants and RLS. |
| `tests/momentum.test.mjs` | Starter-plan behavior, clinical gates, real PostgreSQL RLS/CAS checks and private-cache tests. |
| `scripts/coaching-ui-check.mjs` | Shared attendance, legacy import, trial/regular planning, phone/desktop layout and offline/two-device checks. |
| `tests/coach-behavior.test.mjs` | Runs actual calendar, coaching, completion, weight, and merge functions using synthetic data. |
| `tests/service-worker.test.mjs` | Exercises offline recovery, failed responses, and cache cleanup using controlled fixtures. |
| `.github/workflows/quality.yml` | Runs checks on pushes to main and pull requests without production credentials. |
| `src/styles.css` | Responsive design system, workout UI, diet UI, Gym Mode, and PWA spacing. |
| `src/premium.css` | Semantic premium presentation layer: typography, hierarchy, navigation, surfaces, dark appearance, motion, and breakpoint polish. |
| `src/lib/supabaseClient.ts` | Supabase browser client and configuration validation. |
| `api/workoutx-gif.js` | Serverless proxy for private WorkoutX GIF requests. |
| `docs/code-walkthrough.md` | Tutorial-style file-by-file explanation for maintainers and learners. |
| `supabase/schema.sql` | Cloud database table, grants, RLS policies, and updated timestamp trigger. |
| `public/sw.js` | Versioned service worker for installable app assets and fresh deploy behavior. |
| `public/manifest.json` | PWA install metadata. |
| `tests/rendered-html.test.mjs` | Smoke tests that verify major app features are present. |
| `vercel.json` | Vercel build and output settings. |

---

## Customization Guide

Most program content currently lives in `src/App.tsx`.

| Change | Where To Look |
| --- | --- |
| User's start date | `store.program.startedOn`; choose a new date through Coach's fresh-start dialog |
| Initial calendar preview | `PROGRAM_DAYS` (not an expiry); `buildPlanDays()` extends through today plus four weeks |
| Earned program length | `TRAINING_WEEKS` and `STRENGTH_SESSIONS_PER_WEEK` |
| Weekly schedule | `weeklySchedule` |
| Exercise details | `exerciseMap` |
| Exercise order | `exerciseIds` inside each schedule day |
| Exercise swaps | `swapIds` inside an exercise |
| Set progression | `recommendedSets()` |
| Target progression | `targetForExercise()` |
| Training blocks | `phaseForWeek()` |
| Batch recipes and cooking steps | `src/features/mealPrep/recipes.ts` |
| Batch rotation, weights and quantities | `src/features/mealPrep/plan.ts` |
| Batch layout and meal/shopping controls | `src/features/mealPrep/MealPrepPlanner.tsx` and `meal-prep.css` |
| Earlier recipes and tutorials (history) | `dietRecipes` and `detailedRecipeHowTo()` in `App.tsx` |
| Earlier weekly menu (history) | `weeklyDietMealMap` |
| Base diet targets | `dietTargets` |
| Personalized calorie/protein display | `personalizedDietTarget()` |
| Automatic protein body-weight basis | `proteinReferenceFromMetrics()` |
| Adaptive diet coach mode | `adaptiveDietCoachForDay()` |
| Meal-level smart portions | `smartPortionAdviceForMeal()` |
| Weekly weight trend classification | `weightTrendSignalFor()` |
| Recent workout adherence check | `recentTrainingAdherenceFor()` |
| Earned training level | `earnedTrainingWeekForDay()` |
| Readiness rules | `readinessStatusFor()` |
| Rest timers | `restTimerSecondsFor()` |
| Monthly check-ins | `monthlyCheckInForDay()` |

Example calendar generation for a developer fixture (users choose their date in Coach):

```ts
const preview = buildPlanDays("2026-10-05", "2027-08-01");
// Includes Aug 1, 2027 and more upcoming dates, even after the original 182 days.
```

> [!TIP]
> Keep program edits conservative. If you add a new exercise or recipe, also add its resources, cues, swaps, and test coverage so the app stays complete.

---

## Quality And Testing

Before opening a pull request or pushing a production update, run:

```bash
npm test
npm run lint
npm audit --audit-level=high
git diff --check
```

### Browser Checks

Install the test browsers once, then run the phone/desktop checks:

```bash
npx playwright install chromium webkit
npm run test:ui
# Run all six configurations twice, as GitHub Actions does:
npm run test:ui -- --repeat=2
# Focused Coach scheduling, attendance and migration checks:
npm run test:ui -- --coaching-only
# Focused one-off trial editing and cross-device scheduling checks:
npm run test:ui -- --trial-only
# Run only the full-view color contrast audits (including sign-in and Coach).
npm run test:ui -- --contrast-only
```

This starts its own local Vite server with `.env` loading disabled, uses synthetic data and a mocked Supabase API, and closes the server afterward. It checks WebKit at 402 px and 375 px plus Chromium at MacBook dimensions, in light and dark appearance with both normal and reduced motion. It exercises Today logging, swap/revert, selected-control and caption contrast (4.5:1 minimum), Gym, Diet, the earned journey map, reset confirmation/cancellation, cross-tab resets, and two-device reset/reconnection through the actual sync client. External media requests are blocked for deterministic fixtures; these screenshots do not validate the remote videos or food photos. Screenshots go to the Git-ignored `outputs/ui-check/` folder. WebKit emulation is useful regression coverage, not a substitute for checking a real iPhone Home Screen app after deployment.

The test-only `@axe-core/playwright` engine additionally audits WCAG text contrast across authentication, filled inputs, live theme changes, expanded weight history, Today, Gym, Week, Library, Nutrition, shopping, completed meals, dialogs and Coach. Normal text needs at least **4.5:1** and qualifying large text **3:1**. The default UI command runs these audits in CI; `--contrast-only` is the faster focused command. `outputs/ui-check/contrast-report.json` records detected failures and cases needing manual review. Automated checks supplement visual inspection; they are not a claim of complete accessibility certification. Native iPhone password autofill still merits a device check.

The behavioral tests execute the actual app functions and a server-rendered Coach Hub, using synthetic data with environment loading disabled. They verify:

- Ordered movements, valid targets, and bounded set counts throughout all 182 days.
- Training progression based on real lifting completion, excluding recovery replacements.
- Completing a day fills its sets; Gym navigation follows unfinished moves in order.
- GIF-only exercises render compact controls instead of empty video frames; exercises without either source render no media section. Video posters keep inline playback. Browser fixtures additionally cover the two no-video treadmill moves, GIF expansion/collapse, unavailable GIFs, and phone-edge alignment, using a synthetic GIF rather than a real API key.
- Missing effort feedback does not recommend a load increase.
- Two qualifying same-load sessions are required before Smart Load suggests roughly 2.5-5% more; skips, partial rows, stale history, reduced readiness, new set counts, and consolidation weeks block it.
- Home-gym swaps keep their own logs, include setup/media guidance, and preserve the original movement for one-tap reversion.
- Strength-day travel order keeps upstairs prep first and floor work last without dropping or duplicating movements.
- Invalid weights, older readings, incomplete weeks, and missing mornings do not create misleading diet changes.
- Poor readiness protects fuel even while the coach is still learning.
- Independent device edits, unchecks, cleared weights, and swap reversions survive merges.
- Live dates after long absences, exact three-lift week boundaries, and a full 78-lift journey across more than 26 calendar weeks.
- Stable historical target levels without prematurely freezing future notes/swaps, attendance-based check-in unlocks, non-mutating resets, legacy migration, stale devices, in-flight writes, and competing offline resets.

The existing source smoke tests additionally verify:

- The app is not the default Vite starter.
- Workout resources and autosave controls exist.
- Diet tracker, meal swaps, kg weigh-ins, and to-buy list exist.
- The initial calendar previews 182 days; the earned journey retains 26 levels while actual dates continue growing.
- Supabase cloud sync is present.
- GIF support is wired through the API route.
- PWA assets and service worker behavior are present.
- Premium navigation, semantic design tokens, automatic dark appearance, reduced motion, safe areas, and all responsive breakpoints are present.
- Known mobile layout regressions are guarded.
- Weighted set rows collapse into labeled phone-width fields so Gym Mode cannot widen the iPhone PWA viewport.
- The code walkthrough and tutorial comments remain present.

`npm run build` now fails on TypeScript errors, including in Vercel. GitHub's **Quality checks** workflow runs the regression suite, browser UI checks, and dependency audit on main/pull requests. Failed runs attach UI screenshots and Playwright interaction traces as a downloadable `ui-check-screenshots` artifact. See the [diagnostic guide](docs/session-experience.md#verification) for trace-viewing instructions. This does not replace checking sign-in on a real device: automated tests do not use a live Supabase account, real iOS Safari, or assert pixel-perfect browser layout.

The Linux runner is pinned to `ubuntu-24.04`, rather than a floating `ubuntu-latest` image.
Browser installation has a six-minute timeout so a stalled operating-system package mirror does
not use the entire job budget. This does not skip browser tests or retry failed interactions.
See [GitHub's runner-image labels](https://github.com/actions/runner-images#available-images)
and [Playwright's CI setup](https://playwright.dev/docs/ci).

Momentum's database tests execute its actual SQL migration in test-only PGlite (PostgreSQL), rather
than inferring security from mocked API responses. They check anonymous and other-account denial,
guessed IDs, direct-write bypasses, the singleton grant, revocation, revision conflicts, activation
guards and preservation of the original table. Its browser fixtures cover the separate access UI,
honest partial sets, meal swaps, shared weight, encrypted offline drafts, account changes and
independent-device merging. No production credentials or personal measurements are used.

<details>
<summary><strong>What changed in the reliability and usability update?</strong></summary>

- Coach Hub now starts with compact, distinct Workout and Diet choices showing today's completion.
- Nutrition settings and repeated smart plate explanations expand on demand.
- YouTube loads when its thumbnail is pressed, then plays inline; the external YouTube link and optional GIF remain available.
- Entering weight edits a set. Use its Done control or Complete Set to record completion. Typing the first digit can no longer advance Gym Mode.
- Yesterday's earned streak remains visible while today's session is pending. Best-lift records count completed sets only.
- The weight graph spaces points by actual calendar days, including gaps.
- Keyboard focus is visible, reduced-motion preferences are respected, and mobile input text avoids iOS focus zoom.
- The service worker retains one previous app cache and rejects failed/HTML script responses. Unexpected render errors show a reload action instead of a blank screen.
- React/Supabase code is cached separately from the frequently updated workout and recipe code.

Deploy through the existing GitHub/Vercel connection. Commit the changed files, push to main, and wait for Vercel to finish. No `schema.sql` rerun or new setup is required.

</details>

---

## Troubleshooting

<details>
<summary><strong>Why does Gym Mode show a different day from the one I was browsing?</strong></summary>

**Today** lets you browse any program date. **Gym Mode** always opens the actual current day according to your device's local date, without an end-date clamp. Before a future start, it previews the first date. For example, previewing Saturday while it is still Friday does not start Saturday's workout. Gym opens Friday, including any skips logged on Friday. Entering Gym also aligns the workout calendar to that date, and its header shows the full date.

Skipped status belongs to one workout date, not to the exercise across the program. Friday's skipped exercise stays pending on Saturday unless you separately log Saturday. On a date change, reopening the iPhone Home Screen app realigns to the new day.

**Skip Today** skips the remaining workout for the current day. When browsing another date, the button is labeled **Skip Day** instead. The reason dialog always shows the exact date before you confirm.

- Completed sets, weights, notes, and swaps remain saved. Unfinished moves show the day's skip reason.
- Skipping an individual move also preserves its completed sets; only its unfinished portion is skipped.
- **Resume Day** removes the whole-day skip. Previously skipped individual moves retain their own reasons; reopen those separately if needed.
- Reopening just one move leaves the other skipped moves skipped.
- **Mark Complete** should only be used for work actually performed. It clears the day's skip and marks all scheduled sets complete in both views.
- At the first app open after midnight, an earlier untouched workout becomes **Day skipped**. If some sets were completed, those sets stay done and only unresolved moves receive the automatic **Not logged before the next day** skip reason.
- Skipped days do not earn completion credit, shift the calendar, or change diet and weigh-in logs.
- Once no moves remain open, Gym shows a summary instead of cycling back to a skipped exercise. **Review Today** lets you inspect or reopen individual moves.

Weight rollover follows the same honest-data rule. A past morning with no valid kg entry is marked **Forgotten**. Weekly averages continue to use only real weights, while coverage text reports how many mornings were logged, forgotten, or still open. On a newly signed-in device, rollover waits until Supabase history has loaded so a blank local store cannot replace cloud progress.

These changes use the existing local autosave and account sync. No new Supabase table, SQL migration, or environment variable is required.

</details>

<details>
<summary><strong>The live site is a white screen after deploy</strong></summary>

This usually means an old service worker cached an old app shell.

Try:

1. Open the production site in Safari or Chrome.
2. Refresh once or twice.
3. Fully close the iPhone Home Screen app and reopen it.
4. If it is still broken, delete the Home Screen icon and add it again from the production URL.
5. In Safari settings, clear website data for the production domain if the browser is still stuck.

</details>

<details>
<summary><strong>The Coach Hub sync card says local-only</strong></summary>

The app cannot see Supabase settings.

For local development:

```bash
cp .env.example .env.local
```

Fill in:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Then restart the dev server.

For Vercel, add the same variables in the Vercel project settings and redeploy.

</details>

<details>
<summary><strong>Sign in works in Safari but not the iPhone Home Screen app</strong></summary>

Safari and installed web apps can keep separate auth sessions. Open the Home Screen app directly and sign in from Coach Hub inside that app.

This project uses email and password auth so login does not depend on a magic link opening in the correct browser context.

</details>

<details>
<summary><strong>GIFs do not appear</strong></summary>

Check:

- `WORKOUTX_API_KEY` exists in Vercel Production environment variables.
- The site was redeployed after adding the key.
- The key is valid and has quota remaining.
- Local GIF testing is done with `npx vercel dev`, not plain `npm run dev`.

</details>

<details>
<summary><strong>Data looks different on two devices</strong></summary>

Check:

- Both devices are signed in with the same email.
- Both devices use the same production URL.
- Supabase variables in Vercel match the Supabase project where `schema.sql` was run.
- The Coach Hub sync card says cloud sync is active before switching devices.

</details>

---

## Safety Note

This app is a training and nutrition tracker. It is not medical advice.

Stop a movement if you feel sharp pain, dizziness, chest pain, unusual shortness of breath, numbness, or symptoms that feel wrong. If nutrition changes cause severe hunger, dizziness, digestive issues, or conflict with a medical condition or medication, speak with a physician or registered dietitian.

If deep squatting feels mechanically blocked because of knee or hip shape, do not force it. Use the supported options in the app and consider a physiotherapist or physician assessment, especially if there is pain, instability, swelling, locking, or reduced knee range of motion.

For pain-related skipped exercises, use the built-in skip reason and notes field so the pattern is visible later.

---

## Credits And References

Exercise cues and resource links are based on reputable public training references, including:

- [ACE Exercise Library](https://www.acefitness.org/resources/everyone/exercise-library/)
- [NASM Exercise Library](https://www.nasm.org/resource-center/exercise-library)
- [Mayo Clinic Fitness Videos](https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia)
- [Cleveland Clinic: Bow Legged](https://my.clevelandclinic.org/health/diseases/22049-bow-legged)
- [Mayo Clinic: Patellofemoral Pain Syndrome](https://www.mayoclinic.org/diseases-conditions/patellofemoral-pain-syndrome/symptoms-causes/syc-20350792)
- [Mayo Clinic: Knee Pain](https://www.mayoclinic.org/diseases-conditions/knee-pain/symptoms-causes/syc-20350849)
- [AAOS Knee Conditioning Program](https://www.orthoinfo.org/recovery/knee-conditioning-program)
- [NHS Knee Osteoarthritis Exercises](https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/leg-and-foot-problems-and-conditions/exercises-for-osteoarthritis-of-the-knee)
- [CUH Early Knee Exercises](https://www.cuh.nhs.uk/our-services/physiotherapy-outpatients/outpatient-physio-resources/resources/knee/early-knee-exercises/)
- [South Tees: Hip Abduction In Standing](https://www.southtees.nhs.uk/resources/hip-abduction-in-standing/)
- [Hip Abductor And Lateral Rotator Strengthening Meta-Analysis](https://pubmed.ncbi.nlm.nih.gov/35988215/)
- [Cleveland Clinic: Glute Bridges](https://health.clevelandclinic.org/glute-bridges)
- [WorkoutX: Barbell Glute Bridge](https://workoutxapp.com/exercises/barbell-glute-bridge.html)
- [PureGym Exercise Guides](https://www.puregym.com/exercises/)
- [NSCA Dynamic Warm-Up Guide](https://www.nsca.com/education/articles/kinetic-select/introduction-to-dynamic-warm-up/)
- [CDC Physical Activity Guidance](https://www.cdc.gov/physical-activity-basics/guidelines/adults.html)
- [Mayo Clinic: Eating and Exercise](https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/exercise/art-20045506)
- [Mayo Clinic: Lean Beef Cuts](https://www.mayoclinic.org/healthy-lifestyle/nutrition-and-healthy-eating/in-depth/cuts-of-beef/art-20043833)
- [Mayo Clinic: Whole Grains](https://www.mayoclinic.org/healthy-lifestyle/nutrition-and-healthy-eating/in-depth/whole-grains/art-20047826)
- [Academy of Nutrition and Dietetics: Timing Your Pre- and Post-Workout Nutrition](https://www.eatright.org/fitness/physical-activity/exercise-nutrition/timing-your-pre-and-post-workout-nutrition)
- [MedlinePlus: Fainting](https://medlineplus.gov/fainting.html)
- [MyPlate: Protein Foods](https://www.myplate.gov/web/web/eat-healthy/protein-foods)
- [Supabase Documentation](https://supabase.com/docs)
- [Vercel Documentation](https://vercel.com/docs)

> [!IMPORTANT]
> This repository currently has no explicit open-source license. Add a `LICENSE` file before treating it as open-source software.
