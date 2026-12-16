# Functional parity audit — Paper Almanac redesign

**Purpose.** Verify that approving this design cannot drop a function that exists in the current app.
Every screen, control, state and dialog was checked against the current code under `app/`, `components/` and `services/`. Mockups are visual only; no app code has been changed.

## 1. The guarantee

The redesign is a **visual layer change**. These stay untouched:

- SQLite schema, migrations, local date keys, cycle/bleeding/fertility math, mood/symptom models.
- Backup JSON format and validation (version, optional private section, import/export rules).
- PIN hashing, lockout persistence/timekeeping, SecureStore/AsyncStorage, screen protection.
- Notification scheduling, timezone handling, permission flow, copy generator.
- Onboarding state, first-run gating, routes and tab structure.
- All `testID`s stay (or get a documented replacement) so Jest, smoke and Maestro can verify parity.

Every item below is therefore either **already covered by a mockup** or **a same-layout state using a covered template whose exact current copy/logic is preserved**.

## 2. Gaps found in the first hero mockups — and closed

The first boards (00–10) were only the happy-path hero state of each tab. The audit found these real gaps; all are now fixed or added in boards 11–16.

| # | Gap in the first mockups | Where the current app does it | How it is closed |
| --- | --- | --- | --- |
| 1 | Calendar legend had 4 keys; app has 6 (Period, No Period, Predicted, Ovulation, Fertile window, Today) | `app/(tabs)/index.tsx` day grid & legend | All six keys restored in 03-calendar, 09-calendar-dark, 10-dark-board, 11-states |
| 2 | Calendar estimates dropped "Next 3", standard-cycle fallback, period-span median/clamp notes | `index.tsx` period estimates card | 03/04 boards + 11-states spec copy matrix below |
| 3 | Fertility card dropped last recorded ovulation, "in N days", personalized/standard note, empty copy | `index.tsx` fertility card | 03/04 updated; empty copy in spec |
| 4 | Calendar empty journal, guided last-period banner, saved notice, "Back to today" missing | `index.tsx` | 11-states (4 screens) |
| 5 | Day sheet invented an "Add a note" field that does not exist in daily entry | `index.tsx` Sheet children | Removed from 06-day-sheet |
| 6 | Day sheet had only 4 of 7 symptoms | `services/Symptoms.ts` | All 7 in 06-day-sheet (Cramps, Headache, Bloating, Mood Changes, Fatigue, Back Pain, Breast Pain) |
| 7 | Day sheet showed feelings always open; app collapses them by default (disclosure + summary) | `MoodPicker` `collapsibleFeelings` | Default collapsed in 06; expanded + strength cycle in 11-states |
| 8 | Day sheet had a fake "switch off" ovulation; app has "No Ovulation / Ovulation Day" toggle + hint text | `index.tsx` ovulation card | Real control + hint in 06; ON state & error/guided states in 11 |
| 9 | Missing day-sheet states: guided last-period sheet, close guard (Save & close / Keep editing / Discard changes + mood note), saving, save error, mood statuses | `index.tsx` | 11-states + copy matrix |
| 10 | Overview 4th stat was "Cycles noted"; app shows "Last period" with "In progress" + hints | `track.tsx` | 04-overview fixed + 12-states hints |
| 11 | Overview dropped period-median basis note, today marker on phase track, full Symptoms card (Top 4, legend, footnote), entire Mood card (trend, phase rows, tags, Log today), start card, requirements, uncertain-phase, neutral symptom bars, recent moods | `track.tsx` | 04 updated; full lower + empty + late states in 12-states |
| 12 | Insights dropped confetti of Today variants, sample label + Try-this tip per pattern, full Phase guide card, readiness card, phase-uncertain state | `insights.tsx` | 05 updated; 12-states covers empty, logged-no-phase, late, readiness, full guide |
| 13 | Settings had an inline "Reminders" toggle; app row is "Notifications" and navigates to its own screen | `settings.tsx`, `notifications.tsx` | 07 fixed; 13-states adds full Notifications screen |
| 14 | Notifications screen was absent (web notice, first-run setup, configured/paused, permission blocked, 7 reminders, routines, style choices, preview, test, privacy) | `app/notifications.tsx` | 13-states (5 notification screens) + choice dialogs in 16 |
| 15 | Settings missed Auto backup, Backup frequency, Create backup, Delete latest backup, Backup info, Help & FAQ, About dialog, Developer tools, web variant, loading states | `settings.tsx` | 07 updated; 13-states continued native + web screens; 16 dialogs |
| 16 | Private gate was dots-only; app uses a secure PIN field (4–6 digits), setup flow, lockout panel, storage error, forgot-PIN confirmation | `PrivateGate.tsx`, `PrivateLockoutPanel.tsx` | 08 updated (PIN field); 14-states adds setup, wrong PIN, lockout, unavailable |
| 17 | Unlocked private calendar, private day sheet, change PIN, delete confirmations were missing | `PrivateCalendar.tsx` | 14-states (calendar, day sheet on/off, Change PIN); dialogs in 16 / spec |
| 18 | Onboarding steps 2 and 3 were missing | `FirstRun.tsx` | 15-states light + dark |
| 19 | Dialogs / saved notice / unsaved guard were missing | `CustomDialog`, `Sheet`, `index.tsx` | 16-dialogs, 11-states, 13-states |
| 20 | No destructive colour token; destructive actions looked like normal clay actions | current error semantics | `danger` token added light/dark, used in dialogs, clear-data rows and delete controls |

## 3. Screen-by-screen parity matrix

Legend: **M** = shown in a mockup; **T** = same layout template, exact current variants/copy preserved by spec (not every permutation drawn).

### 3.1 First run (`FirstRun.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Step 1 arcs artwork, "Find your own rhythm.", body, quiet privacy line, Continue, Skip, step indicator | 02-onboarding, dark-01 | M |
| Back on step 3 only (top bar), Back + Continue on step 2 | 15-states | M |
| Step 2 mini-calendar illustration (decorative, May 2026), "First day" Period pill, body, estimates disclaimer | 15-states step 2 light/dark | M |
| Step 3 device + backup illustration, privacy & backup statements, "Start with my last period", "Import a backup", "I'm unsure — explore Calendar", "Reminders stay off until you choose.", Skip | 15-states step 3 light/dark | M |
| Import confirmation / error / success dialogs during onboarding | 16-dialogs template | M (template) |
| No account field, no notification permission request, no fabricated data | unchanged | invariant |

### 3.2 Calendar (`app/(tabs)/index.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Header title/subtitle; guided-subtitle variant | 03-calendar, 11-states guided | M |
| Guided last-period banner + "Skip for now" | 11-states | M |
| Empty journal card: title, body, Start with my last period, Log today, Import a backup, local-only caption | 11-states empty | M |
| Month nav (prev/next), swipe animation, month label, today caption on current month, "Back to today" on other months | 03, 11-states other month | M |
| Day cells: period, predicted period, fertile window, recorded ovulation dot, predicted ovulation hollow dot, today marker (ring), logged non-period dot, future dim, previous-month blanks | 03 + legend; predicted/hollow dot rules in spec | M (legend) / T (predicted ovulation style) |
| 6-key legend: Period, No Period, Predicted, Ovulation, Fertile, Today | 03 / 04 / 10 / 11 | M |
| Period estimates: Next 3 future starts with "in N days"; standard-cycle basis note; median-of-last-N span note; clamped note; standard fallback when fewer runs | 03 populated; 11-states spec | M + T |
| Fertility forecast: recorded/last recorded ovulation, ovulation expected/next ovulation with days, fertile window, personalized vs standard note, wellness disclaimer, empty copy ("Track a period…" / "No upcoming fertile window right now.") | 03 populated; T for empty | M + T |
| Saved notice: non-blocking, date-specific title, optional detail (first forecast / completed last period), auto-dismiss 8s/10s, replaced/cleared by new entry, blur, unmount, Android a11y timing | 11-states saved | M |
| Day sheet header date + context subtitle + close | 06-day-sheet, 11-states | M |
| Guided first-run hint in sheet ("This will be saved as the first day…") | 11-states guided | M |
| Period toggle On/Off with switch semantics; Flow chips Light/Medium/Heavy only when Period On; tap selected flow clears | 06, 11-states | M |
| Mood: 5 faces Rough–Great; auto-save; "Auto-saves" → transient "✓ Saved"; 8 feelings collapsed by default; toggle title Add/Edit/Hide feelings; summary count + names + strengths; strength cycles 1→2→3→1; clear × per feeling; list of 8 feelings | 06 collapsed; 11-states expanded; spec | M + T |
| Symptoms: all 7 chips multi-select with selected state | 06 | M |
| Ovulation toggle "No Ovulation" ↔ "Ovulation Day"; contextual hint when off | 06 off state; spec ON/hint | M + T |
| Footer: dirty groups summary (Period, Flow, Ovulation, Symptoms canonical order); "Mood saving…" / "Mood not saved" / "Mood saved"; Save day / Save last period; Saving…; save error in sheet | 06, 11-states error, guided, guard | M |
| Close guard: waits for in-flight mood write; Save & close / Keep editing / Discard changes; mood note ("already saved" etc.); reverts-to-baseline closes silently | 11-states guard | M |
| Modal/busy states disable mutation/closing; queued mood writes generation-scoped | unchanged logic | invariant |

### 3.3 Overview (`app/(tabs)/track.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Header + cycle meta ("N periods · M cycles", "No period starts yet", "Getting started") | 04, 12-states | M |
| Hero: cycle day, "of ~N", estimated phase label, next period days/date/expected-overdue, standard cycle basis note, segmented phase track + today marker, uncertain-phase track + note | 04, 12-states late | M |
| 2×2 stats: Avg cycle, Typical period, Last period (+ In progress), Cycle variation; missing-value `—`; "N more period starts" / "Needs N more completed periods" hints; period-length basis note, clamp note, active-period exclusion note | 04; missing-data variants 12-states + T | M + T |
| Cycle length card: Regular/Variable pill, "Last N cycles" / "All N cycles", bars, dashed average, min–max average caption, single-cycle copy, swipe for older cycles, empty-text + "Open Calendar" | 04; 12-states partial for empty; T for 1-cycle/swipe labels | M + T |
| No-period-starts start card: copy variants (tracked days > 0), Add a period start, Import a backup, definition line, "WHAT APPEARS NEXT" requirements | 12-states empty | M |
| Symptoms: Top 4, intro copy variants, emoji → line glyphs, name/rate/phase bar, "X of Y tracked days", "Z% in phase" / "Count only" / "No dominant phase", phase legend + footnote or neutral-bar context note, empty panel "Make a note of how you feel" + Log today | 12-states lower (full) & partial (neutral) & empty; T for empty symptom/mood panels | M + T |
| Mood: "Trend + phases" / "Recent moods" modes, 60-day trend with period bands, caption, phase rows (custom face, score, top feelings + level dots + days), recent entries with rating / no rating / legacy feeling, trend progress note, phase-context notes, Log today, empty panel | 12-states lower populated; logged-without-phase and empty variants in T | M + T |
| Footnote "Everything here comes from your Calendar entries…" | stays at bottom in same style | T |

### 3.4 Insights (`app/(tabs)/insights.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Today: phase available (badge, tagline, summary, today's focus, log-backed tips), overdue/uncertain phase (badge, expected copy, summary, focus), no phase but today logged (From today's log, headline, tips or logged detail, phase note, Edit today in Calendar), nothing logged (no-entries card, Log today, Add a period start) | 05; 12-states empty, logged, late | M |
| Patterns: 3 visual types (phase split bar + legend, mood comparison bars, cycle range strip with average dot); title, stat value/label, body, sample pill, tip label + tip text; sample size thresholds; max counts | 05 phase/mood; range strip in T; readiness card in 12 | M + T |
| Patterns empty: "As your history grows" readiness title/lead/requirements rows/actions (Add a period start / Open Calendar / Import a backup when no days) | 12-states readiness/empty | M |
| Phase guide: 4 phase tabs with current-phase dot; active title, hormones, day range ("Days vary" fallback), tagline/summary only when viewing non-current phase, 4 tips (Nutrition, Movement, Wellness, Mindset) with icons, general guide fallback, estimate note variants | 12-states full card; T for other phases/fallback | M + T |
| Loading (sections hidden until loaded) | keeps current empty/loading behavior, styled in tokens | invariant |

### 3.5 Notifications (`app/notifications.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Web: "Available in the mobile app" notice, style preview, privacy note | 13-states web | M |
| Loading spinner | same layout, token spinner | T |
| Not configured: intro card, Style (Lock-screen detail, Voice), Preview, Cycle reminders (Period reminder + conditional Lead time, Late-period check-in, Fertile-window alert, Phase-change tips), note, Routines (Logging reminder + conditional Cadence/Time, Backup reminder, Weekly summary), Enable notifications, privacy note | 13-states first time; lower reminder rows in T | M + T |
| Configured: master switch row with summary count/Off; paused hint; permission-denied warning card + Open system settings; Style; Preview; Cycle reminders; Routines; Test section; privacy note | 13-states configured, paused/routines, blocked | M |
| Preview card (app badge, PRIVATECYCLE, now, dynamic title/body) | 13-states, styled in Almanac | M |
| Choice dialogs: Lock-screen detail (2 options), Voice (3), Period lead time (1/2/3/5 days), Logging cadence (daily / Sunday), Logging time (5 times), Backup frequency (Daily/Weekly/Monthly), Show permission help (Not now / Open settings), test scheduled/error/info, save-error alert | 16-dialogs choice/confirm/info/error templates | M (templates) + T |
| Cycle note "Cycle reminders begin after you log a period; routines work right away." | 13-states | M |
| Busy “Enabling…” / switches disabled during save | same states, token spinner | T |

### 3.6 Settings (`app/(tabs)/settings.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Header, Notifications row with dynamic summary (Loading… / web notice / set up / N reminders on / Off) → Notifications screen, Dark mode switch | 07, 13-states web | M |
| Private calendar row → `/private` | 07, 13-states | M |
| Help & FAQ dialog; About dialog with version | 13-states row; 16-dialogs info template; about copy in T | M + T |
| Web notice in Backup & Restore; native: Auto backup switch, conditional Backup frequency, Create backup, Export backup, Import backup, Delete latest backup with loading spinners/disabled | 07 native top, 13-states web & native continuation | M |
| Backup information card (Available/None, total size, last backup, next auto backup when enabled) | 13-states backup info | M |
| Developer section (`__DEV__`): Load demo data, Reset demo data | 13-states data & dev | M |
| Data management: Clear all data with 3-way choice (Export backup first / Delete everything / Cancel) and privacy note | 13-states + 16-dialogs | M |
| Import confirm, import success with backup details, import failed, delete latest confirm, no backup info, frequency choice, clear success, backup created, export/import/delete errors | 16-dialogs templates + T | M + T |

### 3.7 Private gate (`components/PrivateGate.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Loading "Checking private access…" | calm token spinner, same copy | T |
| Setup: Choose a PIN (4–6 digits), Confirm PIN, mismatch/format errors, warning note, Create PIN, web deterrent note | 14-states setup | M |
| Unlock: PIN field, error "Incorrect PIN." / format error, Unlock, Forgot PIN? | 08, 14-states wrong | M |
| Lockout: PLEASE WAIT panel, "Try again in Ns", persistence copy above disabled fields, disabled button "Unlock in Ns" | 14-states lockout | M |
| Storage unavailable: shield-alert state, generic message, Try again, Close, Forgot PIN? | 14-states unavailable | M |
| Forgot-PIN confirmation (delete & reset), close X, AppState background re-lock | 16-dialogs confirm template; behavior invariant | M + invariant |
| PIN never logged; generic errors; 30s bounded clock policy | invariant | — |

### 3.8 Unlocked private calendar (`components/PrivateCalendar.tsx`)

| Current function / state | New design | Covered |
| --- | --- | --- |
| Header "Intimacy / Private calendar", Lock button, Close button; background re-lock; screenshot protection | 14-states calendar; dark in 15-states | M |
| Month nav, weekday row, loading spinner, logged-day markers, today ring, future dim | 14-states | M |
| Summary: month count (day/days logged), last logged / Never | 14-states | M |
| Settings: Include in backups switch + explanation + on-enable notice dialog; Change PIN; Delete all private activity + confirm + success/error | 14-states; dialogs in 16/T | M |
| Footnote "Stored locally on this device. Notes are not encrypted." | 14-states | M |
| Day sheet: Activity toggle On/Off, hint "Turn on activity to add protection or a note.", Protection chips Protected/Unprotected/Not applicable (tap again clears), Note textarea (max 500), plain-text hint, unsaved groups Activity/Protection/Note, Delete entry (existing), Save entry, save error, close guard, future-date info | 14-states on/off sheet; guards/dialogs 11/16/T | M + T |
| Change PIN modal: current/new/confirm fields, validation errors, updating, lockout panel + "Update in Ns" disabled, storage unavailable + Try again, success announcement/dialog | 14-states modal; lockout/error in T | M + T |

### 3.9 Dialogs, notices and system states

| Current pattern | New design | Covered |
| --- | --- | --- |
| Success / Error / Info / Warning / Confirm dialogs via `useDialog` | 16-dialogs | M |
| Choice dialog with 2+ vertically stacked options | 16 lock-screen choice, clear-all choice | M |
| Inline dialog inside open sheet (never two native modals, focus trap, a11y hidden sheet) | 11-states guard | M |
| Destructive confirmation styling | danger token + filled danger action / explicit cancel | M |
| Saved notice banner (non-blocking) | 11-states saved | M |
| Dialog button order: primary, cancel, destructive vertical list | 16, 11-states | M |
| Missing error/success variants copy | preserved verbatim from current code | invariant |

## 4. Copy decisions to confirm (behaviour unchanged)

1. **Tab names and routes stay** (Calendar, Overview, Insights, Settings; `/track` stays Overview).
2. Proposed calmer page titles/subtitles: "Period Calendar" → "Your cycle"; "Cycle, symptoms and mood over time" → "Your cycle, gently measured"; a short date line above the title on Calendar. Say if you prefer the original titles.
3. Emoji are replaced by the custom line icon family and line mood faces. Data ids/labels, legacy mood strings and all summaries remain identical.
4. "No Period" legend label: mockups currently keep the current wording; happy to rename it "Logged day" for clarity if approved.
5. Section labels stay literal uppercase strings (never `textTransform`), so Turkish locale dotted-İ is avoided.
6. The private gate mockup shows a masked PIN field (dots) + Unlock; implementation keeps the secure numeric TextInput with placeholder and 4–6 digits as today.

## 5. Implementation guardrails for "no gaps"

- Keep every existing `testID` and add kebab-case ones for new controls; update smoke screenshots, not smoke assertions.
- Keep all services and hooks untouched except new theme/token mapping; no data migration needed.
- Replace components in place, screen by screen, verifying with typecheck → Jest → smoke → dark/light screenshot review at each step; check 320px width and 130% font scale; reduced motion respected.
- Native-only checks (Notifications permission/delivery, SecureStore/PIN, screen protection, share sheet, file picker) stay on device per the mobile skill.

## 6. Sign-off checklist

- [ ] Direction approved: Paper Almanac (light) + Lamplit paper (dark, primary use)
- [ ] Boards 00–16 reviewed; no missing feature from section 3
- [ ] Copy decisions in section 4 accepted or amended
- [ ] Ready to implement (no code written yet)
