# PrivateCycle UX & Product Audit

**Date:** 1 November 2026  
**Audit baseline:** `597065b` (latest `main` at the end of the audit; the notification timezone hardening landed while the audit was running and is included in the review).  
**Scope:** every screen, the day modal, the private calendar, settings, notifications, data/backup services, theme/accessibility, and the web harness.  
**Method:** full code walk; Playwright probes on the web build at 390px, 320px and in dark mode; empty, overdue and predicted-boundary datasets written through the dev globals; DOM accessibility/touch-target checks; `npm run typecheck`, `npm test`, `npm run smoke:web`; competitor feature research (official product/support pages, November 2026).

**No app code was changed for this audit.** Screenshots are in `artifacts/audit/`; smoke screenshots are in `artifacts/screenshots/`.

---

## 1. Executive summary

PrivateCycle has a genuinely good core: calm editorial design, local-only data, an honest data voice, a shared cycle model, and a verification harness that most side projects never get. The private calendar and the new notification setup are thoughtful additions.

It is **not yet a complete tracker**, though. The biggest problems are not visual polish; they are:

1. **The cycle state is wrong in the situations where users need it most.** An overdue period is labelled “Today”; the Overview can say “Cycle day 38 of ~28”; and a predicted period start can label today “Menstrual · Day 23”.
2. **Prediction length and cycle settings are hardcoded.** Predicted periods are drawn for 7 days, the menstrual phase for 6, and Settings says 28/5/14 even when the user’s own data says 29/6.
3. **The first-run experience is a blank calendar.** There is no onboarding, no “log your last period” CTA, and the empty Overview renders missing values as thick black bars.
4. **Daily logging is slower than it should be.** The period control is below the fold in the day modal, a multi-day period needs repeated modal opens, there are no notes/custom symptoms/severity, and closing the modal silently throws away unsaved period/symptom edits.
5. **Backups are not safe enough for a local-only app.** Only one local backup is kept despite a 5-backup setting; there is no backup list or restore-from-local; import validates only the envelope and clears data before inserting; “Create backup” writes to an app-private folder the user cannot browse; backups are plaintext.
6. **The privacy promise is stronger than the implementation.** The private calendar PIN is a UI lock, not encryption; failed-attempt state resets on app restart; there is no app-wide PIN/biometric; the main calendar is not screenshot-protected; private notes and backups are plaintext.
7. **The app is narrow compared with competitors.** Seven symptoms, no notes, no severity, no spotting, no BBT/cervical mucus/LH, no custom tags, no medication/appointment reminders, no cycle history detail, no PDF/CSV export, and no pregnancy/perimenopause/no-period modes.
8. **Accessibility and localization are behind the design quality.** Calendar day cells have no accessible labels or roles; several controls are 30–36px; status pills fail AA contrast; everything is English with Monday-only weeks and `en-US` dates.

**Verdict:** fix trust and data safety before adding breadth. The next release should make the existing tracker *correct, safe and effortless*. After that, the strongest differentiation is a privacy-first tracker with real logging depth and doctor/partner export — not a clone of Flo’s cloud/community model.

---

## 2. What already works (do not regress)

- **Design language.** The tokens, card system, typography, semantic phase colors and screen recipes are coherent. The app feels like a thoughtful journal rather than a clinical dashboard.
- **Honest data voice.** Sample sizes, “wellness estimate, not a contraceptive method”, and “observations, not medical advice” are better than most competitors.
- **One cycle model.** Calendar, Overview and Insights share `CycleModel`, recorded ovulation overrides predictions, and the luteal phase is personalised once data exists. Keep this.
- **Local-only architecture.** No account, no backend, no push tokens, no analytics. This is the product’s moat.
- **Private calendar separation.** `intimate_data` is a separate table, excluded from seed data, insights and notifications; backups are opt-in. The explicit warning that the PIN is a UI lock is honest.
- **Notification design.** Discreet copy by default, explicit detailed opt-in, per-reminder toggles, test notification, and a privacy note are the right shape.
- **Mood detail.** Valence plus multi-select feelings with strength is richer than most simple trackers, and mood auto-save avoids overwriting other edits.
- **Verification culture.** Deterministic seed, smoke flow, 20 Jest suites/189 tests, and a design doc that explains decisions. This is a strong base.
- **The new Today tips** are a good correction: they are based on today’s log rather than repeating a historical pattern.

---

## 3. The ten findings that matter most

| # | Finding | Evidence | Why it matters | Fix direction |
|---|---|---|---|---|
| 1 | **Overdue periods have no state** | Probe data with starts 28 Aug and 25 Sep (5-day periods): on 1 Nov the Upcoming card says “Fri, Oct 23 — Today”; Overview says “CYCLE DAY 38 of ~28” and “Follicular phase”; no “late/overdue” text anywhere | Users cannot tell “prediction was wrong” from “my period is late”; the app looks broken and can cause anxiety | Add a first-class `expected`/`late` cycle state; never call a past prediction “Today”; show “Period expected 9 days ago” with Log period / Not yet actions |
| 2 | **Predicted-start boundary breaks phase and cycle day** | With a one-day period on 10 Oct, the model predicts 1 Nov. On 1 Nov Insights says “MENSTRUAL · DAY 23” and “Rest & replenish” | The phase and the cycle day contradict each other; the Today card gives the wrong advice | Keep the current cycle anchored to the last *recorded* start until a new period is logged; show “Period expected today” instead of opening a predicted menstrual phase |
| 3 | **Prediction lengths are hardcoded** | `PREDICTED_PERIOD_DAYS = 7` in `app/(tabs)/index.tsx`; `MENSTRUAL_PHASE_DAYS = 6` in `CycleModel.ts`; Settings prints `28 days / 5 days / 14 days` | A 4-day period is shown as 7 predicted days; a 7-day period is called follicular on day 7; Settings contradicts Overview (29d/6d) | Learn period length from the last 3–6 runs; use it for predicted marks, the menstrual phase and the phase guide; show `—` or “Add your cycle” until known |
| 4 | **First run is a blank calendar** | Empty DB screenshot `e1-calendar-empty.png`: a blank month, one “Track a period…” sentence, no primary action; Overview `e2` has black-bar em dashes | Most users churn before their first log; the app never asks for the minimum data it needs to predict | Onboarding: last period date, usual cycle/period length, goal/mode, reminder choice, backup prompt, privacy note; then a “Log today” CTA |
| 5 | **Unsaved edits disappear silently** | In the day modal, toggling Period then closing with X leaves no row (`UNSAVED_PERIOD_SURVIVED_CLOSE false`); only mood auto-saves | Data loss and distrust; users think they logged a period when they did not | Dirty-state tracking + “Discard changes?” confirmation; toast “Saved” instead of a blocking success dialog; keep mood auto-save |
| 6 | **Backups are unsafe and misleading** | `cleanupOldBackups()` deletes all but the newest; `keepLocalBackups` is stored but unused; no backup list/restore; `validateBackupData` does not validate `dailyData` entries; `restoreFromBackup` clears first, then inserts; “Create backup” writes to `documentDirectory/backups/`; JSON is plaintext | A local-only app’s only recovery path is weak; a malformed file can wipe data; users cannot find the “saved” file | Keep N backups; list/restore/delete/share each; preview + deep-validate before clearing; restore in one transaction; encrypted export; make local backups user-visible or remove the internal copy |
| 7 | **Privacy promise vs implementation** | Private PIN is salted SHA-256 in SecureStore/AsyncStorage, but the DB and notes are plaintext; lockout counters are module variables; no biometric/app-wide PIN/auto-lock timeout; only the private screen blocks captures | “Private” is the brand; a shared unlocked phone or a copied DB reveals data; the 30s lockout is bypassed by restarting the app | App-wide PIN/biometric, persisted attempts/backoff, encrypted private data and backups, auto-lock timeout, secure delete, optional screenshot/recents block, disguised icon/panic wipe |
| 8 | **Logging depth is too shallow** | `SYMPTOMS` has 7 items; no notes field; no severity; no spotting; no custom symptoms; no BBT/CM/LH; no medication/appointment; no range logging | Users with real symptoms will keep a second app; Insights can only be as deep as the log | Add notes, severity, spotting, custom tags, multi-day period range, and an optional fertility set (BBT, CM, LH/OPK) |
| 9 | **No cycle history or shareable report** | Overview shows a 6-bar chart and one “last period” stat; no tap-through, list, comparison, PDF/CSV; Settings Help is a 4-bullet dialog | Users cannot review a cycle, prepare for a doctor visit, or share with a partner | Cycle history screen with per-cycle detail; period-length trend; PDF/CSV doctor report; local partner share |
| 10 | **Accessibility/localization lag** | Calendar day cells have `aria-label=null`, `role=null`; month arrows 30×30; phase tabs 36px high; status pills have contrast ratios 1.97–3.67:1; all dates `en-US`, Monday start, English only | Excludes screen-reader, low-vision, motor and non-English users; conflicts with the inclusive design language | Labels/roles/states on every day cell; 44px targets; darker status text; dynamic type; system theme; week-start/locale settings; RTL-safe layout |

---

## 4. Screen-by-screen audit

### 4.1 Calendar

**What works:** the month card is the signature surface, the today ring is clear, recorded/predicted/fertile/ovulation marks are distinguishable, the day modal is the single entry path, and future dates are now blocked.

**Gaps**

| Gap | Detail / evidence | Recommendation |
|---|---|---|
| No first-run action | Empty month with no CTA; subtitle only says “Tap a day to log or edit” | Add an onboarding/empty card: “Start with your last period” + date picker + “I’m not sure” |
| Overdue predictions | “Fri, Oct 23 — Today” on 1 Nov; past predicted days still get the predicted fill; `daysUntilLabel` returns “Today” for `days <= 0` | Distinguish `predicted` (future), `expected` (today/past due) and `late`; hide past predictions or render them as a dashed “was expected” range |
| Hardcoded predicted span | `PREDICTED_PERIOD_DAYS = 7`; a 5-day period still produces 7 pink days | Derive from the user’s median period length, clamp 2–10, show the learned length in the legend/card |
| No Today button | After browsing to another month there is no one-tap return; only arrows | Add a compact “Today” pill next to the month label; support a month/year picker later |
| “No Period” is ambiguous | Every row that is not a period day becomes “No Period”, including mood-only/symptom-only days; the code filters `!dayData.isPeriod` | Rename to “Logged” or “Tracked”; reserve “No Period” for an explicit confirmation |
| Legend density | Six 9px chips wrap onto a second line; “Today” is alone | Two rows with deliberate grouping, or a collapsible legend; raise to 10–11px |
| Future cells look enabled | Tapping a future cell opens a modal warning, but the cell has no disabled styling | Dim/disable future cells with `accessibilityState={{ disabled: true }}` and a short inline hint |
| No range logging | A 5-day period requires five modal opens | “Period started” / “Period ended” / “Log last N days” quick actions; optionally drag/select a range |
| No day-to-day navigation | Day modal has no previous/next day; editing a multi-day period is repetitive | Add chevrons beside the date, plus “Today” |
| Save friction | Every explicit save opens a blocking “Success — Data saved successfully!” dialog (`p2-save-success.png`) | Inline toast/snackbar with Undo; keep dialogs for errors/destructive actions only |
| Silent discard | Toggling Period then X leaves no row; no dirty indicator | Confirm discard when any non-mood field changed; optionally auto-save all fields with undo |
| Accessibility | Day cells are `TouchableOpacity` but have no `accessibilityRole`, `accessibilityLabel` or state; a screen reader hears only “1”, “2” | Label each cell: “Saturday, October 10, 2026, period day, ovulation recorded, today”; expose selected/disabled states |
| Week start/localization | `DAYS`/`MONTHS` hardcoded English; week always Monday | Settings for first day of week; `Intl.DateTimeFormat` with the device locale |
| Month nav size | Chevrons are 30×30, below the 44px guideline | Increase hit area/hitSlop to 44×44 |
| Calendar animation | Month slide ignores reduced-motion; `Dimensions.get` is captured once at module load | Respect `AccessibilityInfo.isReduceMotionEnabled`; use `useWindowDimensions` |

### 4.2 Day modal

**What works:** one place to log, mood auto-save, flow levels, ovulation toggle with a prediction hint, symptom chips, sticky Save, and a clear date header.

**Gaps**

- **Order:** Mood comes first and the Period control is below the fold (`p1-day-modal-past.png`). Period is the most common daily action; put a compact Period/Flow block first (or a quick-action row) and let Mood follow.
- **No notes:** the data model has no notes field; users cannot record “started at work”, medication, or a symptom trigger.
- **No severity:** symptoms are binary. Add 1–3 intensity (the mood picker already has the pattern).
- **No custom symptoms:** seven fixed ids. Add a user catalog with add/edit/archive; keep old ids readable.
- **No spotting / products:** flow is light/medium/heavy only; add spotting, clots, pad/tampon/cup use if the product wants that depth.
- **No “clear this day”:** users must toggle everything off; add a destructive “Clear day” action with confirmation.
- **No period-ended flow:** period length is inferred only from consecutive period days; add “Period ended today” and a follow-up nudge.
- **No day navigation:** previous/next day chevrons.
- **Mood auto-save cost:** each tap writes the DB, reloads all daily data and calls `NotificationService.syncSchedule()` (which cancels/rebuilds up to 60 notifications). Debounce the sync, update local state optimistically, and only reload if the row is created/deleted.
- **Auto-save error state:** the “✓ Saved” pill appears before the write resolves; a failure only logs to console. Show “Not saved” and retry.
- **Future date dialog:** the warning is clear but modal; an inline disabled state is less interruptive.

### 4.3 Overview (`/track`)

**What works:** the hero, three stats, cycle-length chart with average line, symptom phase bars, mood trend and phase averages are a strong read-only data view. Sample sizes are visible.

**Gaps**

- **Cycle state truth:** “38 of ~28” and “Follicular” while 9 days overdue; “Menstrual · Day 23” at a predicted start. This is the top correctness issue.
- **Empty dashes:** a 44px/800 `—` renders as a long black bar (`e2-overview-empty.png`). Use a smaller, lighter em dash, or an explicit “No data yet” state with CTA.
- **Symptom bar hides unphased days:** `SymptomInsights` computes `phasedDays`, and the Overview bar divides by `phasedDays` only. If 1 of 20 symptom days has a phase, the bar is 100% one color. Add a grey “not in a cycle” segment and a caption.
- **No cycle detail:** bars are not tappable; no per-cycle list, period length, flow, or notes. Add a cycle history screen.
- **No period length trend:** only “last period” stat; add a 6-cycle period-length chart or list.
- **Mood chart:** no dates/axis labels/tooltips and no accessible summary. Add a table/alt text at minimum.
- **No data freshness:** no “last logged 4 days ago” or “126 days logged since June”; useful for trust and logging habits.
- **No share/export:** add a “Doctor summary” action later.
- **Chart colors:** the newest bar is primary while older bars are primaryWeak; this is clear, but the average line has no label. Add “avg 29d” at the line.

### 4.4 Insights

**What works:** the Today card, phase/day pill, Today’s Focus, new Today’s Tips, three pattern cards, sample chips, phase guide and disclaimer are coherent and honest.

**Gaps**

- **Predicted-boundary bug** (above): “Menstrual · Day 23” on a predicted start; the Today card must not claim a phase that is only predicted.
- **Only three patterns:** no “see all”, no filtering, no feedback (“helpful / not helpful”), no explanation of how a pattern was selected.
- **Phase guide day ranges are hardcoded:** “Days 1–6 / 7–14 / 15–17 / 18–28+” even when the user’s cycle/period length differs. Derive ranges from the model; show “typical for you” with sample size.
- **No cycle history/deviation:** no “your cycles are getting longer/shorter” or “this cycle is outside your usual range” card (with careful, non-diagnostic copy).
- **No predictive symptom card:** “Headaches usually show up 2 days before your period” is the kind of insight users expect; current patterns only describe the past.
- **No links:** no glossary/article for “luteal”, “fertile window”, “BBT”; Help is four bullets.
- **Phase guide is always long:** consider collapsing it by default or moving it behind “Learn”.
- **No sharing:** add “Share this insight” later (local image/PDF).
- **Pattern visuals:** mini phase bars are not accessible; add labels/summary text.

### 4.5 Settings

**What works:** clear sections, 30px icon tiles, switches, privacy note, backup/import/export, private calendar entry, Developer section gated by `__DEV__`.

**Gaps**

- **Hardcoded cycle information:** `28 days / 5 days / 14 days` are literal strings, even with demo data showing 29d average and 6d last period. Replace with derived values or editable defaults; show `—` when unknown.
- **No display settings:** no System/Light/Dark theme option (the app defaults to light even with `userInterfaceStyle: automatic`), no first day of week, no 12/24-hour, no language, no units.
- **Help & About are dialogs:** Help is four bullets; About says “About Period Tracker” instead of PrivateCycle. No privacy policy, terms, licenses, contact, changelog, or “what’s new”.
- **No app-wide privacy controls:** only the private calendar. Add “App lock”, “Hide in recents”, “Block screenshots”, “Discreet icon/name”, “Panic wipe”.
- **Backup section:** no local backup list, no restore-from-local, no retention control, no last-export status on share-only export, no encryption/password, no preview/merge. See §6.
- **No data export for care:** no CSV/PDF.
- **Clear All Data:** resets the private PIN but leaves notification preferences/schedules; clarify or reset them too.
- **No “Reset onboarding”** in production (only demo reset in dev).
- **No storage/health indicator:** last backup, database size, days logged, last entry; useful for a local-only app.
- **No notification next-reminder summary** after moving notifications to a separate screen.

### 4.6 Private calendar

**What works:** separate table, PIN gate, AppState lock, native capture block, opt-in backup inclusion, clear warning that the PIN is not encryption, protection labels, notes, change PIN, delete all.

**Gaps**

- **UI lock, not encryption:** private notes/protection are plaintext in SQLite; backups (when opted in) are plaintext JSON. If the threat model includes a copied DB or rooted device, this is insufficient.
- **Lockout resets on restart:** `failedAttempts`/`lockedUntil` are module-level variables. A 4-digit PIN can be brute-forced by restarting the app between 5-attempt batches. Persist attempts/lockout with exponential backoff.
- **No biometric unlock:** Face ID/fingerprint would improve both security and daily use.
- **No auto-lock timeout:** the screen stays unlocked while the app is foregrounded. Add 30s/1m/5m.
- **No app-wide lock:** the main calendar is visible to anyone with the unlocked phone; add an optional app lock.
- **No panic wipe/scheduled deletion:** Euki/drip-style features are a strong differentiator for a privacy-first app.
- **No disguised label/icon:** “Private calendar” is visible in Settings; a partner can see it exists. Offer a neutral label or hidden gesture.
- **Design inconsistency:** the private calendar uses 16px side margins, 17/600 card titles, a 32px header icon and a different switch treatment; align with the shared design language.
- **Month nav 30×30; no Today button; Monday-only week.**
- **No live lockout countdown:** the message says “Try again in 30s” but the value is static; a disabled button with a countdown is clearer.
- **No “last activity” privacy option:** the summary exposes “Last logged”; decide whether that is desirable on the unlocked screen.

### 4.7 Notifications

The new `/notifications` screen is a real improvement: privacy, tone, preview, per-reminder switches, test, and platform notice. It also introduces several edge cases.

**Gaps**

| Gap | Detail | Recommendation |
|---|---|---|
| First-run length | Seven reminder rows plus style, preview, privacy note and Enable at the bottom; decision fatigue | Two-step setup: essentials (period, late, backup) then “More reminders”; keep defaults |
| “Girly” tone | `NotificationTone = 'friendly' \| 'girly' \| 'formal'`; copy uses 💕 and “Period care mode” | Rename to “Playful”/“Warm” or drop the third tone; avoid gendered stereotypes in a privacy/inclusive product |
| No next reminder | No `getNextNotification` and no “Next reminder” row after the refactor | Add “Next reminder: Sun, Nov 22 · 09:00” and a “View schedule” list |
| Same-day collisions | Planner dedupes by id only, not by date; period + fertile + phase + logging + weekly + backup can all land on one day | One reminder per day with priority (period > late > fertile > phase > logging > weekly > backup), or a digest |
| No actions | Notifications have only `data.url`, no category/actions; tapping always opens `/(tabs)` | Add “Log period”, “Not today”, “Snooze 1 day”; deep-link period reminders to today’s day modal |
| Late check-in can miss | Late check-in is scheduled at predicted start +2; if the app is not opened before then, it is in the past and dropped | Schedule a “period is late” reminder from the current overdue state, not only from future predicted starts |
| Backup reminder can repeat/postpone | If no backup, `dueMs` is in the past → dateKey becomes tomorrow; every foreground cancels and reschedules it for the next tomorrow, so an active user may never receive it | Track “backup reminder shown/snoozed”; schedule one per interval, not a rolling tomorrow |
| Fixed times | Period/late/fertile 09:00, phase 08:00, backup 10:00, weekly 18:00; only logging time is configurable | Let users set a morning/evening window or per-type time; add quiet hours |
| “Weekly summary” is static | Copy says “Your latest patterns and phase tips are ready” but no summary data is included | Rename to “Weekly insights reminder” or generate a real summary (period length, symptoms, mood) |
| No permission/status row | Native screen only shows a warning when denied; no “Permission: granted” or test row until enabled | Add a status row and “Send test” always visible (disabled with explanation) |
| Clear All Data | Notification settings/schedules are not reset | Reset or explicitly preserve with a note |
| Web | Only a style preview; no tone selector/preview variants | Fine for now; explain that mobile is required |

**Technical note:** the committed timezone hardening moves planner wall-clock math to live `Intl` helpers and iOS calendar triggers. Keep that; it is the right direction.

### 4.8 Cross-cutting UX

- **No error/loading surface:** `RootLayout` returns `null` while migrations run, and `useMigration` has an `error` state that is never rendered. A failed migration means a permanently blank app. Add a splash/loading screen and a recoverable error screen with “Retry / Export diagnostics”.
- **No error boundary:** a screen crash blanks the app; add a boundary with a safe reset.
- **Empty states are inconsistent:** Calendar has no CTA; Overview uses black-bar dashes; Insights has good copy; Settings shows fake values.
- **No dirty-state system:** day modal and private modal can lose edits; notification settings save immediately (good).
- **No undo:** deletes (day, private entry, backup, clear data) are irreversible; add undo for non-destructive deletes and typed confirmation for destructive ones.
- **No “last saved” feedback** except the blocking dialog and the mood pill.
- **No global “Today” shortcut** from Overview/Insights to the day modal.

---

## 5. Data correctness and edge cases (priority zero)

### 5.1 The current-cycle model is ambiguous

`getCurrentPhaseStatus()` picks `phase` with `phaseForDateInWindows(today, model.windows)`, which can select a **predicted** window, while `cycleDay` is computed from the last **recorded** period start. At a predicted boundary these disagree.

Observed with data `2026-08-28` (5d), `2026-09-25` (5d), `2026-10-10` (1d):

- `2026-11-01` is the predicted next start.
- Insights: **“MENSTRUAL · DAY 23”**, “Rest & replenish”.
- The cycle before that predicted start is 22 days; day 23 is outside it.
- The “Your cycle is variable / 22d average / 15–28 days” card is technically derived from the data, but the one-day 10 Oct entry created a new “cycle”. There is no warning that a single isolated period day is being treated as a start.

**Recommendation:** define one explicit state machine:

```
recorded cycle (last start … today)
  ├─ normal (cycleDay <= expected length)
  ├─ period expected (predicted start today / within ±window)
  └─ late (predicted start < today, no new period)
predicted cycles (future, not "current")
```

- The current cycle stays anchored to the last recorded start until the user logs a new period or confirms “period started”.
- The predicted start should show “Period expected today” / “9 days late”, not a menstrual phase.
- `cycleDay` and `phase` must come from the same window.
- If the user logs an isolated period day far from the previous run, ask “Start a new cycle?” or offer undo.

### 5.2 Predicted period length and menstrual phase are not learned

- `PREDICTED_PERIOD_DAYS = 7`: all predicted spans are seven days.
- `MENSTRUAL_PHASE_DAYS = 6`: the model calls the first six days menstrual, regardless of actual bleeding.
- Settings prints 28/5/14 literals.

**Recommendation:** compute a robust period length from recent runs (median of last 3–6, clamp 2–10; fall back to 5 with fewer than 2 runs) and use it consistently for:
- predicted calendar spans,
- the menstrual phase,
- the phase guide day ranges,
- the “period length” stat,
- notification phase tips.

### 5.3 Past predictions and “Today”

`daysUntilLabel` returns “Today” for `days <= 0`; `futurePeriods` is not filtered to today. Result: an overdue predicted start is shown as “Today”. Predicted period keys also include past days.

**Recommendation:**

- Filter `futurePeriodStarts` to `>= today` for “Upcoming”.
- Render a separate “Expected” row for the most recent past predicted start: “Expected Oct 23 · 9 days late”.
- Do not paint past predicted days; if you keep them, use a distinct “was expected” pattern and legend.

### 5.4 One source of truth for “tracked”

- `noPeriodDates` is every row with `!isPeriod`; the legend calls it “No Period”.
- `hasDataForDate` ignores `moodValence`/`moodTags`; a valence-only day gets a grey dot but not the clickable style.
- `saveMoodData` can create a row with only valence; `getPeriodData().moods` only reads legacy `mood`.

**Recommendation:** define “tracked” as `dayHasContent`; use one helper everywhere; rename the legend to “Logged”; include valence/tags in `hasDataForDate`.

### 5.5 Cycle history and period detection

- Period starts are inferred by consecutive `is_period` days; a gap creates a new cycle.
- No explicit period end; no confirmation.
- No cycle validation (e.g., 15-day cycle from an accidental single day).

**Recommendation:** add range logging and a “this looks unusual” confirmation; show a cycle history list; let users correct/delete a start.

---

## 6. Privacy, security and data safety

### 6.1 The privacy bar

The product promises “private by default” and “all data stays on your device”. That is true for network traffic, but the local threat model is incomplete:

| Area | Current state | Risk | Recommendation |
|---|---|---|---|
| App access | No app-wide PIN/biometric; only private calendar | Anyone with an unlocked phone sees cycle data | Optional app lock (PIN + biometric), lock on background with timeout |
| Private data | PIN gates UI; `intimate_data` notes/protection plaintext | Rooted device / copied DB / backup exposes intimate data | Encrypt private fields or the DB; at minimum encrypt backups and document the threat model |
| Private lockout | 5 attempts → 30s, in-memory | Restart bypasses; 4-digit PIN brute-forceable | Persist attempts/lockout; exponential backoff; optional 6-digit minimum; biometric |
| Backups | Plain JSON; private opt-in | Sharing/cloud upload exposes health data | Password-protected export (Argon2/PBKDF2 + AES-GCM), clear “unencrypted” warning, encrypted auto-backup |
| Screenshots | Private screen only | Main calendar/insights visible in recents/screenshots | Optional global screen-capture block; hide in recents |
| Disguise | App name/icon visible; “Private calendar” row | Casual inspection reveals the app/feature | Discreet icon/name option; neutral private row label; quick exit |
| Panic/sweep | None | No fast way to remove sensitive data | Panic wipe and scheduled data sweeps (Euki-style) |
| Deletion | SQL DELETE; WAL/free pages may retain | Deleted data may be recoverable | `PRAGMA secure_delete`, checkpoint/VACUUM after clear; document |
| Telemetry | None (good) | — | Keep it that way; publish a privacy policy/threat model in-app |

### 6.2 Backup audit

The backup feature is the highest-risk area for a local-only app.

1. **Retention is broken.** `keepLocalBackups` defaults to 5, but `cleanupOldBackups()` deletes everything except `backups[0]`. Only one rolling copy exists.
2. **No local backup management.** There is no list, no restore-from-local, no individual delete, no share. `deleteBackup` deletes only the newest file (`backups[0]`), and the UI labels it “Delete backup”.
3. **“Create backup” is not user-accessible.** It writes to `FileSystem.documentDirectory/backups/`, which is app-private on Android/iOS. The success message says “saved successfully”, but the user cannot browse it in Files. “Export backup” is the one that opens the share sheet.
4. **Share-only export does not update `lastBackupTime`.** A user can export successfully and still be told there is no recent backup; the backup reminder can fire.
5. **Import is destructive before it is proven safe.** The confirmation happens before file selection. `validateBackupData` checks the envelope but not each `dailyData` entry. `restoreFromBackup` calls `clearDailyData()` and then `saveManyDailyData()`; a malformed entry can throw after the clear.
6. **Restore is not atomic.** Clear + insert are separate calls; a failure can leave partial data.
7. **No preview/merge.** Users cannot see the file’s date range, version, private-data flag, or choose merge vs replace before confirming.
8. **Plaintext.** Health data and private notes are JSON; no password.
9. **Docs overpromise.** `BACKUP_GUIDE.md` claims configurable retention, local backup list, batch delete, stats before restoration, background auto-backup and “validation before importing” that are not implemented.

**Recommended backup redesign**

- `BackupService.listBackups()` → UI list with date, size, version, private-data badge.
- Actions per backup: Restore, Share, Delete; “Create backup” writes a user-visible file or uses the share sheet.
- Retention: keep `N` (default 5) and enforce it; expose the setting.
- Import flow: pick file → parse → deep validate → preview (date range, days, private days, version) → “Merge” or “Replace” → confirm → transactional restore.
- Deep validation: every day object, date key, types, array lengths, max size; reject unknown future versions with a clear message.
- Encrypt exports with an optional password; never include private data unless explicitly chosen.
- Update `lastBackupTime` on every successful export/share; show “Last backup” on Settings and a stale-backup card.
- Auto backup: foreground trigger is acceptable, but call it “on app open” in the UI/docs; consider a background task only if reliable.

### 6.3 Data model security note

`intimate_data` is separate and excluded from insights/seed/notifications, which is excellent. The next step is to make the separation meaningful at rest: encrypted fields or an encrypted database, plus encrypted backups. If full DB encryption is too large for now, encrypt the private note/protection columns and all backups; document the residual risk honestly.

---

## 7. Missing tracking depth (versus what users expect)

PrivateCycle currently tracks: period flag, flow (light/medium/heavy), ovulation flag, seven symptoms, mood valence + eight feeling tags. That is a good MVP, but it is shallow for a tracker used daily.

| Category | PrivateCycle | What competitors offer | Recommendation |
|---|---|---|---|
| Period | Yes; no spotting/products | Spotting, clots, products, period end confirmation | Add spotting, clots, product, “period ended” |
| Symptoms | 7 fixed, binary | Dozens–150+ categories, custom tags, severity, duration | Add custom symptoms, 1–3 severity, duration; keep catalog shared |
| Notes | None | Daily notes, triggers, life events | Add a note field with privacy warning/encryption |
| Mood | Strong (valence + tags + strength) | Similar | Keep; add trend by tag and “what helped” |
| BBT | None | BBT charts, coverline, wearable temp | Add optional BBT + chart for TTC/FAM |
| Cervical mucus | None | CM types + chart | Add optional CM |
| LH/OPK | None | LH test results, test line reader | Add optional LH/OPK |
| Intercourse | Private calendar only | Fertility apps link intercourse timing | Optional private link, never surfaced in main tabs |
| Pregnancy test | None | Test result, pregnancy mode | Add optional test result and mode |
| Medication/appointment | None | Euki reminders; Ovia/Flo content | Add optional reminders |
| Sleep/energy/weight/water | None | Many trackers | Add a small optional set, not a dashboard |
| Cycle history | Chart only | Per-cycle detail, comparison, stats | Add cycle history screen |
| Export/share | JSON only | PDF/CSV, doctor report, partner share | Add PDF/CSV and local share |
| Life stages | Cycle only | Pregnancy, postpartum, perimenopause, no-period, TTC | Add modes (see §8) |
| Wearables/health | None | Apple Health, Health Connect, Oura, Fitbit | Optional export/import later |
| Widgets/watch | None | Widgets, watch apps | Later |

**Design guardrail:** do not turn the day modal into a 40-field form. Use a **quick log** (period, flow, mood, top symptoms) plus “More” for the long tail. The current modal is already long; depth must be progressive.

---

## 8. Missing product modes / life stages

The current model assumes a regular, cyclic, menstruating user. Competitors have moved to life-stage modes; this is the biggest product-level gap.

| Mode | Why it matters | Minimum implementation |
|---|---|---|
| **Track cycle** (current) | Core | Keep |
| **Trying to conceive** | Fertility forecast is already there, but no BBT/CM/LH/intercourse timing | Add optional fertility signs, “fertile window” emphasis, test reminders |
| **Avoid pregnancy** | Users may use predictions for this; the app correctly says “not contraception”, but the experience should not imply safety | Add a clear “wellness estimate, not birth control” mode; never show a green “safe” day; link to contraception info |
| **Pregnancy** | Users need to stop period predictions and track weeks/appointments | Pause cycle predictions; gestational week; appointment reminders; export |
| **Postpartum** | Cycles return unpredictably | No-prediction mode; bleeding logging; clinician prompts |
| **Perimenopause / menopause** | Cycles become irregular; period tracking alone is misleading | Symptom tracking, cycle variability, hot-flush/sleep/mood, clinician summary |
| **No period / hormonal contraception** | Continuous pills, IUDs, HRT; predictions are meaningless | “No period expected” mode; bleeding/spotting log; suppress period reminders |
| **Irregular cycles / PCOS** | Average + jitter predictions are not enough | Ranges, variability, cycle-deviation insight, clinician export |

**Recommendation:** start with a simple “What are you tracking?” onboarding choice: **Cycle / Trying to conceive / Pregnancy / Perimenopause / No period**. It changes the default cards, hides irrelevant predictions, and makes the app useful beyond a single life stage. Keep the same local-only data model.

---

## 9. Accessibility and localization

### 9.1 Accessibility findings

- **Calendar day cells:** `aria-label=null`, `role=null`; only the number is exposed. A screen reader cannot tell period/predicted/fertile/ovulation/today.
- **Touch targets:** month arrows 30×30; phase tabs 36px high; private header buttons 32×32; mood chips ~31px; close buttons 32×32. Below the 44×44 guideline.
- **Contrast:** status pills use colored text on soft tint at 10px:
  - warning `#ff9800` on `#fff3e0`: **1.97:1**
  - success `#4caf50` on `#e8f5e9`: **2.47:1**
  - teal `#009688` on `#e0f2f1`: **3.17:1**
  - primary `#e91e63` on `#fce4ec`: **3.61:1**
  - white on primary button: **4.35:1** (below AA for 15px text)
  - Fail AA (4.5:1) for small text; several fail even 3:1.
- **Charts:** mood trend, cycle bars, symptom phase bars and pattern visuals have no accessible summary/table.
- **Dialogs:** `CustomDialog` has no `accessibilityViewIsModal`/focus trap; background controls remain reachable.
- **Dynamic type:** fixed 34px day cells, 30px nav, 36px tabs and 9px labels will clip at large font sizes. Test 200% text on device.
- **Reduced motion:** `ScreenFade` respects it; calendar month animation and modal slides do not.
- **Web keyboard:** calendar days are not focusable buttons; keyboard users cannot log a day.

### 9.2 Localization

- All strings are English; dates use `toLocaleDateString('en-US')`.
- Week always starts Monday (`DAYS`/`WEEKDAYS`).
- Times are 24-hour `HH:mm` in notifications; other labels use “days”.
- No RTL handling; no translation extraction.
- The design doc explicitly avoids Turkish uppercase bugs, but the app itself is not Turkish.

**Recommendation:** add a `LocaleProvider` with device locale, `Intl.DateTimeFormat`, first-day-of-week, 12/24-hour and RTL support; extract strings to a catalog. If Turkish users are a target, ship Turkish first as a differentiator.

---

## 10. Competitive landscape

### 10.1 Mainstream trackers

| Feature | PrivateCycle | Flo | Clue | Natural Cycles | Ovia | Fertility Friend | Apple Health |
|---|---|---|---|---|---|---|---|
| Local-only / no account | **Yes** | No (account/cloud) | No (account/cloud) | No (account/cloud) | No | No (account) | Local device, iCloud optional |
| Cycle predictions | Yes | Yes | Yes | Yes (temperature-based) | Yes | Yes | Yes |
| Pregnancy mode | No | Yes | Yes | Yes | Yes | Yes (premium) | Yes |
| Perimenopause | No | Yes | Yes | No (postpartum/pregnancy) | Yes | No | Yes (iOS 27) |
| TTC/fertility | Basic forecast | Yes | Yes | Yes | Yes | Yes (deep) | Fertile window |
| BBT | No | Varies | Plus | Yes (core) | Yes | Yes (core) | Watch temperature |
| Cervical mucus / LH | No | Varies | Plus categories | LH optional | Yes | Yes (core) | Ovulation test |
| Custom tags / many categories | No (7 symptoms) | Yes | Yes (unlimited custom tags) | Limited | Yes | Yes (custom data) | Yes |
| Notes | No | Yes | Yes | Yes | Yes | Yes | Yes |
| Cycle history / comparison | Chart only | Yes | Plus | Yes | Yes | Yes (overlay/duo) | Yes |
| PDF/CSV export | No | Limited | Limited | — | Yes (export) | Yes (PDF report) | PDF (12 months) |
| Partner sharing | No | Flo for Partners | Clue Connect | Partner View | Friends & Family | Sharing | No |
| Wearables / health | No | Yes | Yes (Oura, WHOOP, etc.) | Yes (Oura, Apple Watch) | Health Connect/Fitbit | Apple Health/Oura/Fitbit | Apple ecosystem |
| App PIN | Private calendar only | Anonymous mode | Account privacy | Account | Yes | Passcode | Device passcode |
| Cycle deviation alerts | No | Content | Analysis | No | No | Alerts | Yes |
| Widgets/watch | No | Yes | Yes | Yes | Yes | Yes | Yes |
| Education library | 4-bullet Help | Huge | Huge | Large | Large + coaches | Large course | Articles |

**Takeaways:** PrivateCycle cannot win on breadth, content or integrations. It can win on **trust, calm, honest statistics, local-only data, and a focused daily log**. The features worth borrowing are the ones that reinforce that: app lock, notes/custom symptoms, cycle history, PDF export, partner/doctor share (local), and life-stage modes.

*Feature availability and plan tiers change; treat this table as a product-direction comparison, not a contractual spec.*

### 10.2 Privacy-first trackers

| Feature | PrivateCycle | Euki | drip. | Periodical | Stardust |
|---|---|---|---|---|---|
| No account / local-only | **Yes** | Yes | Yes | Yes | No (account/cloud) |
| Open source | No | Yes (non-profit) | Yes | Yes | No |
| App PIN | Private only | Yes | Password | Unknown | Account |
| Scheduled data deletion / panic wipe | No | Yes | Data sweep/panic wipe | Unknown | No |
| Custom sections / hide | No | Yes | No | Unknown | No |
| Custom tracking | 7 symptoms | Customizable | Sympto-thermal | Yes | Broad |
| BBT/CM/LH | No | No (notes workaround) | Yes (sympto-thermal) | Unknown | CM |
| Medication/appointment reminders | No | Yes | No | No | No |
| Care/abortion resources | No | Yes | No | No | No |
| Partner mode | No | No | No | No | Yes |
| Pregnancy/moon/cycle syncing | No | No | No | No | Yes |

**Takeaways:** Euki is the closest privacy peer. Its differentiators are **app-wide PIN, scheduled deletion, customizable sections, appointment/medication reminders, and vetted reproductive-health resources**. drip. shows the value of **sympto-thermal depth**. PrivateCycle already has the cleanest design of the group; adding Euki-style privacy controls plus a doctor export would make it a credible “private tracker for people who want real data”.

### 10.3 Distinct competitor features worth considering

**High fit (privacy + data depth):**
- App-wide PIN/biometric + discreet mode (Euki, Ovia, drip).
- Scheduled data sweeps / panic wipe (Euki, drip).
- Custom symptoms/tags and notes (Clue, Flo, Ovia, FF).
- BBT, cervical mucus, LH/OPK for TTC (Natural Cycles, FF, Ovia, Clue).
- Cycle history / comparison (Clue, FF, Ovia).
- PDF/CSV doctor report (FF, Apple, Ovia).
- Life-stage modes (Flo, Clue, Ovia, Apple).
- Cycle deviation insight (Apple, Clue analysis).
- Offline education library (Euki, Clue, Flo).

**Medium fit (later):**
- Partner sharing / partner view (Clue Connect, Flo, NC, Stardust).
- Widgets/watch/quick actions (Flo, Clue, NC, Apple).
- Health Connect/Apple Health export (Ovia, FF, Clue, NC).
- Medication/appointment reminders (Euki).
- Cycle syncing lifestyle plan (MyFlo, Stardust, PhaseBloom).

**Low fit / avoid for now:**
- Cloud accounts/sync (breaks local-only promise).
- Ads/affiliate commerce.
- Community/social feed.
- AI chatbot/medical diagnosis.
- “Fertility score” or green “safe day” claims; keep the wellness-estimate disclaimer.

---

## 11. Recommended roadmap

### Now — trust, safety, and the first five minutes (2–4 weeks)

| ID | Item | Effort | Why |
|---|---|---|---|
| N1 | **Cycle state machine**: expected/late states, predicted boundary, past predictions, learned period length, one source for cycle day/phase | M | Fixes the most visible correctness bugs |
| N2 | **First-run onboarding + empty states**: last period, cycle/period length, goal, reminders, backup, privacy; Calendar/Overview CTAs | M | Converts first-time users; removes blank/fake states |
| N3 | **Backup safety**: retention N, list/restore/delete, preview + deep validation, transactional restore, encrypted export, update last-backup on every export | M | Protects the only recovery path |
| N4 | **Privacy baseline**: app-wide PIN/biometric + persisted lockout + auto-lock; encrypted private fields and backups; optional screenshot/recents block | L | Makes “private” true beyond the private calendar |
| N5 | **Logging quick wins**: period first, multi-day range, notes, unsaved-changes guard, toast instead of success dialog, clear day | M | Makes daily logging fast and safe |
| N6 | **Accessibility pass**: day-cell labels/roles, 44px targets, contrast fixes, dialog focus, chart alt text | S/M | The design deserves accessible implementation |

### Next — depth and sharing (1–2 months)

| ID | Item | Effort | Why |
|---|---|---|---|
| X1 | **Cycle history + editable cycle settings**: history list, per-cycle detail, period-length trend, derived vs custom values | M | Turns the chart into a usable record |
| X2 | **Tracking depth**: custom symptoms, severity, spotting, notes, optional BBT/CM/LH (progressive “More”) | M/L | Closes the biggest functional gap |
| X3 | **Export/share**: PDF/CSV doctor report, local partner share, optional Health Connect/Apple Health export | M | High-value, privacy-compatible |
| X4 | **Notifications polish**: next-reminder card, one-per-day priority, custom times/quiet hours, actions, tap-to-day, late-state reminder, remove “girly” | M | Makes the new system reliable and respectful |
| X5 | **Display/localization**: System/Light/Dark, first day of week, 12/24h, locale dates, string extraction | M | Broadens audience; fixes theme mismatch |
| X6 | **Trust content**: privacy policy/threat model, Help/FAQ screen, licenses, changelog, About fix | S | Expected of a privacy product |

### Later — differentiation (1–2 quarters)

| ID | Item | Effort | Why |
|---|---|---|---|
| L1 | **Life-stage modes**: TTC, pregnancy, postpartum, perimenopause, no-period/hormonal contraception | L | Makes the app useful across life stages |
| L2 | **Fertility toolkit**: BBT chart, CM, LH/OPK, intercourse timing, test reminders | L | Credible TTC/FAM offering without cloud |
| L3 | **Cycle deviation insight**: careful “outside your usual range” card + clinician prompt/summary | M | High health value; Apple/Clue do it |
| L4 | **Widgets/watch/quick actions** | L | Daily retention |
| L5 | **Disguised icon/name, panic wipe, scheduled deletion, custom sections** | M | Strong privacy differentiation |
| L6 | **Offline education library + care resources** | M | Euki-style trust/content without a backend |

### Quick wins (1–2 days each)

- Fix “Today” for past predicted starts; filter upcoming periods.
- Fix `—` rendering in empty stats (smaller/lighter or explicit empty state).
- Show derived cycle info in Settings or `—`; remove literal 28/5/14.
- Add “Today” button to Calendar/private month nav.
- Add dirty-state confirmation to the day modal.
- Replace success dialog with a toast.
- Add `accessibilityLabel`/`role` to calendar day cells.
- Increase month/close/phase-tab hit areas to 44px.
- Use `text` color + colored dot for pills (contrast).
- Rename “No Period” to “Logged” (or explain it).
- Add a “Next reminder” row.
- Rename “Girly” to “Playful” or remove.
- Fix “About Period Tracker” → “About PrivateCycle”.
- Change `scheme: "myapp"` → `privatecycle`.
- Update `BACKUP_GUIDE.md` to match reality.
- Add privacy-policy/support links.
- Add `lastBackupTime` update on share export.
- Add `moodValence`/`moodTags` to `hasDataForDate`.
- Dedupe notifications by day.
- Add a “Log today” CTA to empty Calendar/Overview/Insights.

---

## 12. How to measure success (without betraying privacy)

Do **not** add third-party analytics. Use local counters, opt-in diagnostics, or manual testing:

- **Activation:** % of new users who log a first period within 24h; onboarding completion.
- **Logging habit:** % of users logging 3+ days/week after 4 weeks; median time to log a day (target < 20s).
- **Trust:** restore success rate; zero data-loss reports; “late period” card interactions.
- **Privacy:** app-lock adoption; encrypted-backup adoption; notification opt-in; private calendar usage.
- **Support:** backup/restore questions per 100 users; “how do I know if I’m late” questions.
- **Accessibility:** 100% of interactive elements labelled; 44px targets; AA contrast; screen-reader smoke.
- **Quality:** typecheck, unit tests, smoke, and device checks for notifications/backup.

---

## 13. Decisions worth making before the next build

1. **Positioning:** focused cycle tracker, fertility/TTC tracker, or life-stage companion? This decides whether BBT/CM/LH and pregnancy/perimenopause modes are P1 or P2.
2. **Privacy bar:** is “UI lock + local-only” enough, or do we commit to encryption at rest and encrypted backups? The brand suggests the latter.
3. **Backup model:** local file only (keep) vs optional encrypted cloud (break the promise)? Recommendation: local-only, password-protected exports.
4. **Platform:** Android-first (current CI) vs iOS parity. Notifications/backup must be device-tested on both.
5. **Localization:** English-only vs Turkish-first (the design already accounts for Turkish uppercase). If the audience is Turkish, this is a strong differentiator.
6. **Medical scope:** cycle-deviation alerts and “see a clinician” prompts need careful, non-diagnostic copy and a review path.

---

## 14. Evidence appendix

### Commands run

```text
npm run typecheck   # pass
npm test            # 20 suites, 189 tests, pass
npm run smoke:web   # all checks passed, 0 page/console errors
```

### Screenshots

- `artifacts/audit/e1-calendar-empty.png` — blank first-run calendar.
- `artifacts/audit/e2-overview-empty.png` — black-bar em dashes.
- `artifacts/audit/o1-calendar-overdue.png` — “Fri, Oct 23 — Today”.
- `artifacts/audit/o3-overview-overdue.png` — “CYCLE DAY 38 of ~28”.
- `artifacts/audit/p11-insights-boundary-full.png` — “MENSTRUAL · DAY 23”.
- `artifacts/audit/p1-day-modal-past.png` — Mood first, Period below fold.
- `artifacts/audit/p2-save-success.png` — blocking success dialog.
- `artifacts/audit/p4-notifications.png` — web notification preview.
- `artifacts/audit/p5-calendar-dark.png` — dark mode.
- `artifacts/audit/p7-calendar-320.png` / `p8-insights-320.png` / `p9-settings-320.png` — narrow layout.
- `artifacts/screenshots/02-overview.png` (29d/6d) vs `06-settings.png` (28/5/14).

### Key code references

- `app/(tabs)/index.tsx` — `PREDICTED_PERIOD_DAYS = 7`, `daysUntilLabel`, `noPeriodDates`, `hasDataForDate`, day modal, success dialog.
- `services/CycleModel.ts` — `MENSTRUAL_PHASE_DAYS = 6`, phase windows, predictions.
- `services/CyclePhaseTips.ts` — `getCurrentPhaseStatus` mismatch.
- `app/(tabs)/settings.tsx` — hardcoded 28/5/14, theme toggle, backup UI.
- `services/BackupService.ts` — `cleanupOldBackups`, `validateBackupData`, `restoreFromBackup`, `exportBackup`.
- `services/PrivateAccessService.ts` — in-memory lockout.
- `components/PrivateCalendar.tsx` — plaintext note, design drift.
- `services/NotificationPlanner.ts` / `NotificationService.ts` — dedupe by id, fixed times, tap URL.
- `services/NotificationCopy.ts` / `NotificationSettings.ts` — “girly” tone.
- `hooks/useMigration.ts` + `app/_layout.tsx` — blank error state.
- `app.json` — `scheme: "myapp"`.
- `BACKUP_GUIDE.md` — overpromised backup features.

### Competitor sources (checked November 2026)

- Clue Plus features: <https://support.helloclue.com/hc/en-us/articles/29048806152605-Premium-features-with-Clue-Plus>
- Clue modes/Connect/wearables: <https://helloclue.com/>
- Flo cycle/pregnancy/perimenopause/partner/anonymous mode: <https://flo.health/>
- Natural Cycles temperature algorithm, FDA clearance, partner view: <https://www.naturalcycles.com/how-does-natural-cycles-work> and <https://help.naturalcycles.com/hc/en-us/articles/12119773095069-How-Natural-Cycles-works>
- Ovia goals, PIN, Health Connect/Fitbit, export: <https://www.oviahealth.com/ovia-app>, <https://www.oviahealth.com/guide/323797/viewing-current-and-past-data-in-ovia>
- Fertility Friend BBT/CM/OPK/charts/PDF: <https://www.fertilityfriend.com/>, <https://www.fertilityfriend.com/comparison.html>
- Apple Health cycle tracking, deviations, PDF, perimenopause: <https://www.apple.com/health/>, <https://support.apple.com/en-us/120356>
- Euki PIN, scheduled deletion, custom calendar, appointment/med reminders, resources: <https://eukiapp.org/app-features>, <https://eukiapp.org/privacy-faqs-resources>
- Stardust partner mode, moon/cycle syncing, pregnancy: <https://stardust.app/app-features>
- Privacy-first comparison (drip/Periodical/Euki): <https://unstore.io/discover/best-privacy-period-tracker-apps-android-2026>, Consumer Reports period-tracker privacy review.

---

## 15. Bottom line

The app’s visual and ethical foundation is stronger than its data model and safety net. The next release should **not** add more cards. It should make the existing promise true:

1. **Tell the truth about the cycle** — late, expected, predicted, and recorded are different states.
2. **Protect the data** — app lock, encrypted backups, real retention, safe restore.
3. **Make the first five minutes work** — onboarding and a quick log.
4. **Make daily logging effortless** — period first, range logging, notes, undo.
5. **Make the record portable** — cycle history, PDF/CSV, doctor/partner share.

After that, the privacy-first differentiators (app-wide lock, panic wipe, BBT/CM/LH, life-stage modes, offline education) can be layered on without turning PrivateCycle into a cloud product.
