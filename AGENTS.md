# AGENTS.md — PrivateCycle

PrivateCycle is a privacy-first period tracker for Android, iOS and web. All
data stays on-device in SQLite; users move data between devices only via JSON
backup files they export/import themselves. There is no backend and no account.

This file is the operating guide for agents working in this repository. Keep it
current when the workflow changes. Deeper runbooks live in
`.opencode/skills/` (load them with the `skill` tool):

| Skill | Use for |
| --- | --- |
| `privatecycle-verify` | Running/seeing/testing the app on web, seed data, screenshots, unit tests |
| `privatecycle-mobile` | Real Android device: builds, adb, Maestro, native-only behavior |
| `privatecycle-release` | Version bumps, tags, the GitHub Actions release pipeline |

## Stack

- Expo SDK 58 / React Native 0.88.1, **New Architecture (the only option since SDK 55)**, TypeScript strict
- `expo-router` v8 (file-based routes under `app/`), `useFocusEffect` re-exported by `expo-router` (no direct `@react-navigation/*` imports)
- `expo-sqlite` (wa-sqlite on web), AsyncStorage for preferences only
- `expo-font` + bundled **Fraunces** (display/dates/numbers) and **DM Sans** (UI/body) in `assets/fonts/`, loaded in `app/_layout.tsx`
- `expo-notifications` for local, on-device reminders (no push backend)
- Playwright + Jest for verification; Maestro for device flows
- Node 22 locally and in CI (SDK 58 requires >=22.13; npm runs with `legacy-peer-deps` — see `.npmrc`)

## Repository map

```
app/                    expo-router screens
  _layout.tsx           providers, migration gate, dev-seed gate, first-run gate, dev globals
  (tabs)/index.tsx      Calendar (month grid, day modal, period + fertility forecast)
  (tabs)/track.tsx      Overview (read-only cycle stats, symptom + mood trends;
                        route stays /track for stability)
  (tabs)/insights.tsx   Today card, data-derived pattern cards, phase tips
  (tabs)/settings.tsx   Preferences, backup UI, Privacy section, Developer section (__DEV__)
  notifications.tsx     Reminder setup: privacy, voice, per-reminder toggles
  private/index.tsx     PIN-protected intimacy calendar (outside the tab bar)
app.config.js           base identity from app.json + APP_VARIANT=dev overrides
components/             CustomDialog, MoodPicker (faces + tags), MoodFace (custom line faces),
                        PrivateGate (PIN gate), PrivateCalendar (month + day sheet),
                        onboarding/FirstRun (skippable first-run guide)
components/ui/          ScreenHeader, SectionHeader, Card/GradientCard, Pill,
                        IconTile, SettingsRow, EmptyState, PrimaryButton,
                        ScreenFade (the shared design-language primitives)
                        Sheet (shared daily/private/PIN entry sheet with safe
                        footer insets and reduced-motion support)
design/                 DESIGN.md (Paper Almanac visual language), tokens.ts,
                        tidemark-vector/ (launcher trace and proof),
                        mockups/ (approved light/dark boards + PARITY.md audit)
assets/fonts/           Fraunces + DM Sans TTF subsets (bundled, no network fonts)
hooks/                  useTheme, useDialog, useMigration, useAutoBackup,
                        useDevSeed (URL-seed handling), useFirstRun (root gate),
                        useFrameworkReady, useOpenCalendar (typed Calendar
                        handoff intents),
                        useNotifications (scheduling + tap routing),
                        useNotificationSettings (local preference loader),
                        usePrivateScreenProtection (native screenshot block)
services/               DataService (SQLite owner), BackupService,
                        LocalBackupFiles (native file verification + listing),
                        BackupValidation (deep backup validation),
                        OnboardingService (device-local first-run state),
                        NotificationService (local delivery + permissions),
                        NotificationPlanner (pure reminder dates/copy),
                        NotificationSettings (stored preferences),
                        DevSeedService, CycleModel
                        (shared cycle windows, ovulation + phase math),
                        JournalReadiness (cycle/mood/pattern thresholds + copy),
                        CalendarIntent (typed consumed-once tab handoffs),
                        FertilityService (forecast built on CycleModel),
                        CyclePhaseTips (phase tips + current phase + Today focus),
                        CycleTrends (cycle length summary + phase track segments),
                        CycleNarrative (insight pattern cards),
                        TodayTips (log-backed tips for the Today card),
                        SymptomInsights (symptom/phase math), Symptoms
                        (shared catalog), PrivateAccessService (PIN gate),
                        IntimacyService (private calendar summaries),
                        privateAccess/ (PIN hash + platform storage), devGlobals
scripts/                web harness (see below), debug probe,
                        make-app-icons.mjs (Tidemark launcher exports),
                        make-notification-icon.mjs (96px Android icon),
                        release-version.mjs (production release version),
                        release-metadata.mjs (CI tag + APK filename)
__tests__/              Jest suites
maestro/                on-device smoke flow
.opencode/skills/       agent runbooks (keep updated)
.github/workflows/      ci.yml (per-push nightly), publish.yml (manual production),
                        build-android.yml (shared verification + Android build)
plugins/withAndroidSigning.js   Expo config plugin for release signing
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | install exact deps (use after pulling changes) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run icons:generate` | Export production/nightly launcher PNGs from the Tidemark SVG masters |
| `npm test` | Jest unit suite (`jest-expo` preset) |
| `node scripts/release-version.mjs` | preview the next manual production version |
| `npm run smoke:web` | headless end-to-end + screenshots (~1–3 min) |
| `npm run dev:web` | interactive app at http://localhost:8082 |
| `npm run debug:web` | headless probe: console, failed requests, DB check |
| `npm run e2e:mobile` | Maestro smoke flow on the dev variant (needs a connected device) |
| `npm run emulator:start` | Boot the headless AVD and wait until ready |
| `npm run prebuild:android:dev` | Regenerate `android/` for the dev app identity |
| `npm run android:dev` | Build/install/run the dev variant (coexists with the release app) |
| `npm run dev` | Expo dev server (native, no proxy) |

## Working with the user

**Clarify before building.** When a request is ambiguous, or the approach,
scope or trade-offs are not clearly defined, do not guess and charge ahead.
Brainstorm with the user first:

1. Restate the goal and constraints as you understand them (1–2 sentences).
2. Lay out the realistic options (usually 2–4), each with its pros and cons
   and what it means for this repository.
3. Give your recommendation and the reasoning behind it.
4. Ask which direction to take — use the `question` tool when available so
   the choice is explicit — and only then start the work.

This applies to decisions that are expensive to reverse: architecture,
dependencies, data or backup formats, migration strategies, UX flows, build
tooling. Small, obvious changes (typos, copy tweaks, local fixes) don't need
the ceremony; use judgment.

**Report results, get verification, then commit and push.** Finish by
explaining the achieved results: what changed, what you ran, and the evidence
(test output, screenshots). Ask the user to verify that everything looks
right. Only after they confirm, commit in small focused commits and push to
the current branch. Commit messages are one-liners — imperative and scoped
(`fix: …`, `feat: …`, `test: …`, `docs: …`), no body; the details belong in
the diff and the report. Don't leave verified work sitting uncommitted or
unpushed — once the user says yes, land it promptly. If the user has
explicitly pre-authorized committing, the round trip can be skipped. Pushes
build nightly prereleases automatically; production releases are manual through
Actions → Publish new version. Deleting, retagging or overwriting a published
release needs explicit approval — see `privatecycle-release`.

## The verification ladder

Work down only as far as the change requires; stop when the risk is covered.

1. **`npm run typecheck`** — always.
2. **`npm test`** — any logic/service/hook change. Add or extend a test.
3. **`npm run smoke:web`** — any UI, data or flow change. It seeds
   deterministic data, walks all four tabs plus save/dialog flows, asserts
   stats, checks persistence across reload, and fails on console/page errors.
   **Review `artifacts/screenshots/`** before declaring success; passing
   assertions can hide visual breakage.
4. **`npm run dev:web` + browser/Playwright** — interactive debugging and
   reproduction. Use `http://localhost:8082` (see gotchas).
5. **Device (`privatecycle-mobile` skill)** — only when the change touches
   native-only behavior: date pickers, share sheet, document picker, file
   system, permissions, haptics, splash/icons, safe areas, performance.

Never use the GitHub release pipeline as a test loop; it exists for shipping.

## Web harness internals (why it is built this way)

- `scripts/dev-web.mjs` starts Expo on :8081 and a small reverse proxy on
  :8082 that adds `Cross-Origin-Opener-Policy`/`Cross-Origin-Embedder-Policy`
  to **every** response, including the HTML document. Without those headers
  `expo-sqlite`'s web worker cannot run (`SharedArrayBuffer` needs a
  cross-origin-isolated document). Expo's dev server only applies them to
  Metro bundle responses, which is why the proxy exists.
- The proxy merges headers case-insensitively. Duplicate COOP/COEP headers
  block the SQLite worker with `net::ERR_BLOCKED_BY_RESPONSE` — do not
  "simplify" that logic away.
- Both scripts use `detached: true` + process-group kill and fail fast when
  ports are occupied, so no orphaned Metro servers.
- `services/DevSeedService.ts` generates deterministic demo data (126 days,
  26–30 day cycles) used by `?seed=1|force`, `?reset=1`, the Settings
  Developer section, tests and smoke. Seeding marks first-run complete;
  resetting clears it.
- `services/devGlobals.ts` exposes `__privatecycle` (DataService,
  BackupService, NotificationSettingsService, OnboardingService,
  PrivateAccessService, seed helpers) on web dev builds for inspection from the
  console/Playwright. Production and native builds are unaffected.

## Real-data previews (local export)

Estimates and new UI are easiest to judge against a real history. `local-data/`
is a gitignored drop box for a user export — the app's normal
`cycle_backup_<timestamp>.json`, accepted by `BackupService.validateBackupData`.

- Drop the newest export as `local-data/latest.json`. Other `*.json` files in
  that folder are fine; `latest.json` is the convention agents and ad-hoc
  scripts read. `cycle_backup_*.json` is ignored anywhere in the repo as a
  safety net, but never commit it: it is personal health data.
- Skip the Settings → Import file picker and load it through dev globals while
  `npm run dev:web` is running (Playwright against :8082):

  ```js
  const backup = JSON.parse(fs.readFileSync('local-data/latest.json', 'utf8'));
  await page.evaluate((data) => window.__privatecycle.BackupService.restoreFromBackup(data), backup);
  await page.reload();
  ```

  Restore replaces the cycle data and, only when the file contains
  `data.intimateData`, the private log; the PIN is untouched. That is
  intended: the web DB becomes a copy of the exported device.
- Go back to demo data with `__privatecycle.seedDemoData({ force: true })` or
  Settings → Load Demo Data. Smoke runs and their screenshots keep using the
  deterministic seed, never this file.
- Prefer exporting **without** the private calendar unless the change needs
  it, and don't copy the file into commits, fixtures or tracked screenshots.
  `artifacts/` and `test-results/` are already ignored.

## Conventions

**Data layer**
- `DataService` is the only module that talks to SQLite; screens and other
  services go through its static facade. The class instance owns one
  connection with lazy initialization.
- Schema changes are **append-only migrations** in `MIGRATIONS`
  (`services/DataService.ts`), each atomic, each bumping `PRAGMA user_version`.
  Never edit or reorder a shipped migration. Use `addColumnIfMissing` for new
  columns.
- Bulk writes go through `DataService.saveManyDailyData` (single transaction).
  Keep `BackupService.restoreFromBackup` on that path.
- A day with nothing tracked has **no row**: `saveTodayData`, `saveMoodData`
  and `saveManyDailyData` delete/skip fully cleared days (see `dayHasContent`),
  and migration v4 removes the empty rows older versions left behind. The
  calendar's grey "No Period" mark follows row presence, so never re-add an
  empty-row upsert.
- Mood detail is additive: `mood_valence` (1-5, 0 = unset) and `mood_tags`
  (`[{id, level}]`, level 1-3). The legacy `mood` string mirrors the first tag
  so the calendar and insights keep working; old backups may contain only that
  string, so `getInsights.recentMoods` preserves it read-only without inventing
  a valence or tag strength. Feeling ids/labels live in
  `MOOD_OPTIONS` (`services/MoodTags.ts`); the phase summary and trend series
  are pure helpers in `services/MoodInsights.ts`. Phases come from the shared
  cycle model (`services/CycleModel.ts`), the same source as the calendar's
  ovulation dates — never reintroduce fixed day-14 thresholds. The calendar
  day modal's mood picker auto-saves mood-only via `DataService.saveMoodData`
  so unsaved period/symptom edits are never overwritten.

**Dates**
- Day keys are **local-time** `YYYY-MM-DD` from
  `DataService.formatDateKey`. Never use `toISOString().split('T')[0]` for day
  keys — it shifts dates in negative-offset timezones. `__tests__/dataService.test.ts`
  guards this.
- Period-start detection lives in SQL (`DATE(date, '-1 day')`); the shared
  cycle model (`CycleModel.buildCycleModel`) must consume that same ascending
  list so the calendar and Insights stay aligned.
- Bleeding duration is learned separately from cycle length in
  `services/BleedingModel.ts`: consecutive `is_period` days form runs, and the
  typical span is the median of the last six complete runs, clamped to 2–10
  days, with a labelled 5-day fallback until two complete runs exist. An active
  run is excluded and shown as “in progress”. `CycleWindow.menstrualPhaseDays`
  uses the actual run for recorded cycles and the learned/standard estimate for
  predicted cycles; the calendar's predicted spans and notification phase-tip
  dates use the same value. **Never feed bleeding duration into ovulation,
  luteal-length or fertile-window math** — recorded bleeding is not evidence of
  ovulation. Overview shows “Typical period” and “Last period” separately.
- Ovulation/fertile-window forecasting and cycle phases are pure math in
  `services/CycleModel.ts` (day helpers in `services/dateKey.ts`), exposed
  through `DataService.getFertilityForecast()`. Recorded ovulation beats the
  prediction for the cycle it belongs to. The Overview phase buckets and
  Insights phase tips derive from the same model, so calendar, Overview and
  Insights cannot disagree about an ovulation date.
- `CycleModel.currentCycle` stays anchored to the latest recorded start, even
  after its expected end. Forecast-only windows have `predictedStart: true`
  and never supply current/historical phase labels. At/past the expected end,
  phase is unknown until a new period is logged; show expected/overdue copy,
  not a synthetic menstrual phase. Phase reminders use recorded-start windows
  only; late check-ins refer only to the open recorded cycle's expected start.

**Backups**
- Native manual and foreground auto saves share the `BackupService` queue
  and retention rule: keep the newest `keepLocalBackups` copies (1–10, default
  5), reserving a slot for the new file. Verify the staged and final file
  before pruning app-owned backups. Failed cleanup leaves extra copies for
  the next successful save. Shared exports and web downloads are separate.
- `BackupData` JSON is a public interface: users keep these files. Only add
  fields, keep old ones optional, bump `BACKUP_VERSION` for breaking shape
  changes, and extend `validateBackupData` (it must return a real boolean).
  Validation lives in `services/BackupValidation.ts` and must stay deep:
  every day key is a real local date, every field has the right type, only
  supported versions pass, and file/entry sizes are bounded. Validate before
  any mutation and keep accepting unknown extra fields for forward
  compatibility.
- `BackupService` still imports the classic file API from
  `expo-file-system/legacy`: SDK 54 replaced the module's default export with
  the object-oriented `File`/`Directory` API. The legacy entry point still
  ships in SDK 58, so migrating the backup folder code is a standalone
  follow-up, not part of an SDK bump.
- Restore is destructive but atomic: `BackupService.restoreFromBackup`
  validates first and delegates to `DataService.replaceAllData`, which clears
  and re-inserts cycle data (and the optional private section) in one
  transaction. Never restore with separate clear/save calls. The private
  calendar is replaced only when the backup contains `data.intimateData`;
  otherwise the device's private log is preserved.
- Private calendar backups are opt-in (`Include in backups`, default off):
  `data.intimateData` is optional, and `metadata.includesPrivateData` /
  `metadata.privateDays` describe it. Normal backups keep version `1.0.0`.
- Backup outcomes are tracked separately in `BackupSettings`:
  `lastBackupTime` is only the newest verified in-app local copy and drives
  automatic-backup scheduling. `lastConfirmedBackupTime` is set only after a
  verified write to the user-picked folder (`saveBackupToDestination`, fresh
  or reused) and drives the Settings date and the 30-day mobile export
  reminder. Never infer it from legacy `lastBackupTime`, in-app copies,
  picker attempts, web downloads or legacy `exportBackup` shares
  (`expo-sharing` resolves void and cannot confirm delivery). A fresh local
  copy followed by a destination failure must not change the confirmed time.
  Clear All removes the settings key and both stamps.
- The mobile backup reminder repeats every 30 days from the confirmed file
  save, advancing by whole 30-day slots if one was missed. With no confirmed
  date it anchors to the earliest tracked day (first slot after a week of
  tracked days, then every 30 days) so foreground reschedules cannot postpone
  it to “tomorrow” forever.
- Backup UI copy must stay honest: automatic copies are made on app
  open/foreground, live in app-private storage, are plaintext JSON without a
  password, and are lost on uninstall; users need a backup file saved
  somewhere outside the app. Settings shows one `Last backup file saved:
  <date>` line only on native when a folder save is confirmed. Web shows only
  `Download started` / check downloads with a neutral icon and no confirmed
  date. Actual failures keep the confirmed date and show `Couldn’t save your
  backup` / `Your entries are still available in PrivateCycle. Please try
  again.` with Try again (waiting for iOS dialog dismissal before reopening
  the picker) and Cancel; Cancel or failure never clears data.

**Private calendar**
- `intimate_data` is its own table (migration v5); a row means activity was
  logged for that local day. Never merge it into `daily_data`, the main
  calendar, Insights, notifications or seed data.
- Reached only through Settings → Privacy → Private calendar (`/private`,
  outside the tabs). `PrivateAccessService` owns the 4–6 digit PIN: salted
  SHA-256 hash in SecureStore on native / AsyncStorage on web, 5 failed
  attempts → 30s lockout. There is no device-PIN reset; `Forgot PIN?` deletes
  the private log. The gate locks on AppState background. Native screenshots
  and recents are blocked by `usePrivateScreenProtection`; web is a deterrent
  only.
- The failed-attempt count and active deadline are persisted in the same
  version-1 PIN record as an optional `throttle` block (`failedAttempts`,
  `lockedUntil`, `observedAt`); only a missing record (`null`) means no PIN.
  An empty or malformed record, and a malformed present throttle, are
  closed-gate storage errors rather than a reset. An active throttle must have
  `lockedUntil > observedAt`; impossible intervals fail closed. The wait starts
  when the fifth failure is determined (after hashing), and persistence time
  counts against it.
  Every read/verify/write is serialized by one service queue. A successful
  unlock or PIN change clears the history before returning success; an explicit
  reset removes it. Opening, closing, backgrounding and reloading never clear
  it. Gate and Change PIN both restore the wait before enabling entry; the
  status panel (PLEASE WAIT, remaining seconds, persistence copy) sits above
  disabled fields, and the disabled action reads “Unlock in {n}s”.
- Clock policy: while the process is alive, the wait is measured with a
  monotonic anchor, so device-clock edits cannot shorten or extend it. After a
  process restart the persisted wall deadline is authoritative; a clock moved
  backward (or an impossibly distant deadline) is rebased once to at most 30
  seconds and persisted, so there is one bounded countdown rather than a
  perpetual 30. A forward jump across a restart is indistinguishable from real
  elapsed time for a local-only lock; do not claim trusted-time
  tamper-proofness. Countdown ticks are display-only and never write storage.
- Storage read/write/remove failures fail closed with
  “Private access is temporarily unavailable. Try again.”, Try again and Close.
  They never delete private data. `Forgot PIN?` keeps the existing explicit
  delete-and-reset confirmation, now also reachable from that state. Serious
  errors thrown to the gate stay generic; never log PINs, hashes or raw secure
  records.
- `Clear All Data` deletes both tables and resets the PIN. The dev
  `Reset Demo Data` clears both tables but keeps the PIN; `Load Demo Data`
  wipes both too. Private calendar data is never generated by `DevSeedService`.
- No main-calendar marker and no Insight. The outside labels stay neutral;
  the explicit "Intimacy" title renders only after unlock.

**Notifications**
- Local-only via `expo-notifications`: there is no push server and no
  account. `NotificationService` owns permissions, Android channels,
  scheduling and tap routing; `NotificationPlanner` is pure and computes the
  dates/copy from `CycleModel` + `BackupService` state.
- All reminders are opt-in behind the master switch on `/notifications`.
  Default to discreet lock-screen copy; detailed wording is an explicit
  choice. Never include private-calendar data or PIN state in a notification.
- Reschedule on app foreground and after cycle/backup changes. Keep the
  rolling horizon below iOS's 64 pending-notification limit; cycle reminders
  cover three predicted cycles and logging reminders two weeks.
- Timezone: Hermes caches the default `Date` zone after a device timezone
  change (react-native#59131), so planner wall-clock math uses the live `Intl`
  helpers in `services/dateKey.ts` (`getDeviceTimeZone`,
  `getDateKeyInTimeZone`, `dateKeyAtTimeInTimeZone`, `addDaysToDateKey`). iOS
  schedules CALENDAR triggers in that live zone (DST-safe); Android uses
  absolute DATE triggers, and `useNotifications` rebuilds when the zone/offset
  signature changes or the app foregrounds. A timezone/DST change while the app
  is closed can leave the next reminder at the previous local time until it is
  opened again.
- Web has no reliable local scheduling: `/notifications` shows an explanatory
  notice, and the root hook is a no-op.
- No `SCHEDULE_EXACT_ALARM` permission; Android delivery is best-effort and
  may be delayed by battery optimization. Copy is a wellness estimate, never
  medical advice or contraception.

**First run**
- `OnboardingService` keeps completion in AsyncStorage (`onboarding_v1`) and
  never in SQLite or backups. It is device-local preference state, not health
  data.
- The root layout gates after migrations and the dev-seed action. Existing
  installs with tracked days are silently marked complete; an in-progress
  last-period setup resumes the Calendar banner; a failed preference write
  never blocks the calendar (the guide may reappear next launch).
- `FirstRun` is a three-step Tidemark guide: welcome arcs, an illustrated
  calendar (clearly labelled and decorative to assistive tech) and the
  local-only/backup choice. Skip is available on every step and Back on steps
  2–3. It has no account field and never requests notification permission. All
  paths land on Calendar; reminders stay opt-in on `/notifications`.
- Marker geometry is shared through
  `components/onboarding/tidemarkGeometry.ts`; derive the pink dot from the same
  SVG center/radius/angle as its arc instead of eyeballing coordinates.
- “Start with my last period” hands off to the existing Calendar day sheet with
  Period pre-set. Only a saved Period day completes setup; saving a mood alone
  keeps the banner. Never fabricate a period range or seed data for setup.
- Chart/Overview/Insights empty states are PRIVATECYC-6, not this flow.
- Clear All Data and the dev reset clear first-run state; loading demo data
  marks it complete. `?reset=1` therefore returns to the first guide step.
- Web dev exposes `__privatecycle.OnboardingService`; the smoke uses a separate
  browser context for the skip/relaunch/import paths.

**UI**
- Read `design/DESIGN.md` before adding or changing UI. Use
  `design/tokens.ts` (spacing, radii, typography, shadows) and the
  `components/ui/*` primitives instead of one-off card/header styles.
- Daily entry lives only in the Calendar day modal. Overview (`track.tsx`) and
  Insights are read-only; do not bring the old inline Track form back.
- The day sheet is a quick log, in this order: Period + optional Flow first
  (heading and On/Off switch on one row, `day-modal-period-toggle` keeps its
  switch semantics, flow chips only while Period is on), then Mood faces with
  the eight feelings behind a 44px collapsed disclosure
  (`day-modal-mood-feelings-toggle`), then Symptoms, then Ovulation. The guided
  last-period hint stays above Period. Every control keeps a 44px target and
  wraps instead of clipping. The shared sheet reopens at the first field, not
  the previous entry's scroll position.
- Save routines in the Calendar sheet show one non-blocking, date-specific
  saved notice over the Calendar above the tab bar (`calendar-saved-feedback`,
  "Dec 1 saved") after persistence, refresh and dismissal. It never steals
  focus, blocks taps, offers Undo or needs an OK; it auto-clears (8s, 10s for
  detailed copy, or the Android accessibility recommendation), is replaced or
  cleared by a new entry, tab blur or unmount, and a save that settles after a
  blur must not revive it. iOS announces only after the sheet dismisses;
  Android/web rely on the live region and must not announce twice. Guided
  last-period saves use the same notice (with the standard-estimate copy) and
  keep the pending banner when no period was saved. Errors stay in the sheet;
  future-date, import and unsaved guard dialogs remain.
- Read-only CTAs hand off through `useOpenCalendar` + `CalendarIntent`
  (`today`, `last-period`, `import`) with a fresh nonce. Calendar consumes the
  intent once, clears the route params and refreshes data before opening the
  existing sheet, choose-date mode or import confirmation. Never duplicate
  entry/import logic or reopen a consumed flow on tab refocus.
- Empty/partial states follow PRIVATECYC-6 option B: no-period Overview uses
  one start card; symptoms keep counts with a neutral bar until a phase exists;
  moods keep ratings/tags and a recent list; Insights Today renders log-backed
  tips without a phase; pattern panels state the exact 3-starts / phased-days /
  mood-comparison thresholds without promising a pattern.
- The Calendar grid is a soft card with circular day cells: period = clay disc with `onPrimary` numerals; predicted = clay outline; fertile window = `tealSoft` disc; recorded ovulation = eucalyptus dot; tracked non-period days = tiny `textTertiary` dot (never a grey fill); today = offset ink ring so a period fill remains visible. The legend inside the card shows all six keys in a 3×2 grid. ScreenHeader has no decorative icon tile; SectionHeader has no colored dot prefix.
- Theming via `useTheme()` only; no hardcoded colours or old hot-pink accents. Charts/cards use semantic tokens (`primary`, `primaryText`, `primarySoft`, `teal*`, `success*`, `warning*`, `danger*`, `textTertiary`, `cardDeep`).
- Dialogs go through `useDialog()` (`showSuccess`, `showConfirm`, `showChoice`,
  …) and render `<DialogComponent />` once per screen.
- Emoji are never rendered in the UI: use Lucide line icons (semantic glyphs for symptoms, today focus/tips, pattern cards, phase tips) and `components/MoodFace.tsx` custom line faces. Catalog data may keep emoji for compatibility.
- Dialogs use `components/CustomDialog.tsx`'s stacked pill system; destructive actions always use explicit `danger` fill with Cancel visible, and inline guards stay inside the open `Sheet`.
- Add `testID` to every new interactive element, kebab-case
  (`area-element` / `area-element-{id}`). See the verify skill for the current
  inventory. Text selectors are a last resort.
- Entry modals use `components/ui/Sheet.tsx`: a scrollable body, 44px close
  control and sticky footer above Android's navigation inset. Use `compact`
  for PIN changes. Keep save errors in the sheet so entries can be retried.
- Daily and private entry sheets compare the open draft with the persisted
  baseline. The sticky footer names only the groups that are still unsaved
  (`Period`, `Flow`, `Ovulation`, `Symptoms`; `Activity`, `Protection`, `Note`)
  and X, Android back and `onRequestClose` share one guard offering Save &
  close / Keep editing / Discard changes. Reverting to baseline closes with no
  prompt. Mood auto-save is separate: a persisted mood is never listed as
  discarded, and a pending or failed write is never labelled saved. A close
  request waits for an in-flight mood write to settle before closing or opening
  the guard; queued writes are generation-scoped so a previous day cannot
  overwrite a reopened entry. The guard is rendered inline inside the open
  `Sheet` (`useDialog` `inline`, `Sheet` `dialog`) so iOS never stacks two
  native modals; it traps web focus (Tab/Escape) and hides the sheet from
  native assistive tech while active. Save refs are synchronous; mutation and
  closing are disabled while a save or delete is in flight.
- Semantic colored labels use `primaryText` / `successText` / `warningText` /
  `tealText` for contrast. Original semantic colors remain the chart/mark fills.
- `useReducedMotion` responds to live OS preference changes; shared sheets,
  dialogs, screen fades and calendar month navigation all respect it.
- New screens must use the design language doc's new-feature checklist:
  ScreenHeader, SectionHeader, Card tokens, literal uppercase labels, semantic
  phase colors, honest empty states and sample sizes.
- Platform differences belong either behind `Platform.OS` checks with a web
  fallback (see `BackupService`) or in platform-specific files.
- Write uppercase headings as literal strings, never with
  `textTransform: 'uppercase'`: React Native Android applies the transform
  with the device locale, so Turkish devices render dotted İ (`FEELİNGS`).
- Dev-only UI/logic is wrapped in `__DEV__`.
- Launcher sources live in `assets/images/tidemark/*.svg`; regenerate their committed PNG exports with `npm run icons:generate` after editing. `app.json`
  selects production and `app.config.js` selects nightly (dark teal + amber
  marker); dev reuses the production Tidemark artwork, so only the name, scheme
  and package distinguish that identity. Android adaptive exports have separate
  full-bleed backgrounds, padded foregrounds and monochrome layers. Validate the
  resolved Expo config and generated Android resources, not just the SVG
  preview: changing source artwork alone does not update the app icon.

**Tests**
- Put pure logic in services so it can be tested without a database.
- Native/Expo modules are mocked centrally in `jest.setup.js`.
- Existing suites: backup envelope/validation/restore, seed generator
  determinism, date keys, first-run state + welcome screen + calendar handoff,
  dialog + mood picker components, mood tags/insights, journal readiness
  thresholds + cross-service narrative boundaries, empty/sparse Overview +
  Insights states, DataService recent/summary mood data, Calendar intent
  consume/repeat/blur lifecycle, fertility forecast + cycle phases, cycle phase
  tips, cycle trends + phase tracks, cycle narrative cards, today tips
  (including legacy mood/flow-only rows), symptom patterns, notification
  settings/planner/screen, private-access PIN/lockout, intimacy summaries,
  private backup sections, entry unsaved-change comparisons and the private
  day-sheet guard. Backup outcome coverage checks confirmed vs local stamps,
  legacy non-inference, cancel/failure/web/share-unconfirmed paths, retry after
  iOS dismissal, Clear All safety, stable export reminders and the automatic
  sheet status. Extend rather than duplicate.

**Scopes of change**
- Keep changes consistent with the surrounding style; no drive-by refactors.
- Do not edit `node_modules/`, `.expo/`, `artifacts/`, `android/`, `ios/`.
- Deleting or overwriting published releases/tags needs explicit approval
  (`privatecycle-release`); per-push nightly prereleases are automatic.

## Definition of done

A change is done when:

- `npm run typecheck` and `npm test` pass;
- `npm run smoke:web` passes and the screenshots show the intended result;
- no new console warnings/errors in the smoke output beyond the known noise
  (`shadow*` / `pointerEvents` deprecations, React DevTools banner);
- new UI has testIDs and new logic has tests;
- notification changes are checked on a device/emulator for the permission
  prompt and actual delivery (web only verifies the notice);
- data/migration/backup changes are backward compatible (or the version bump
  and migration path are called out);
- the relevant skills/AGENTS.md are updated if the workflow itself changed;
- the achieved results were reported and the user verified them;
- once verified, the work is committed and pushed (see "Working with the
  user").

## CI

Every push to `main` runs `.github/workflows/ci.yml`: typecheck, Jest, then
builds only the signed nightly APK (arm64-v8a, release keystore) and publishes
it as a GitHub **prerelease**:

- tag `vX.Y.Z-nightly-YYMMDD-<sha>` (`X.Y.Z` is the latest production version,
  the date is UTC, the SHA is 7 characters);
- asset `Privatecycle-X.Y.Z-nightly-<sha>.apk`.

The SHA suffix gives every push its own release, so same-day builds never
collide; rerunning a run edits that release and replaces its asset.
Prereleases never take the "Latest" badge and never advance production
versioning. There are no path exclusions or cancellations of earlier nightly
runs, and nightlies never move production tags.

The nightly identity is `com.ncan.privatecycle.nightly`, installable next to
the stable app to test with imported real data. It reuses the latest production
version as `versionName` (or `app.json` before the first release); the nightly
suffix lives only in the release tag and APK filename.

Every build also stamps a build-time `versionCode` (unix minutes, wired
through `ANDROID_VERSION_CODE` in `app.config.js`), so each APK is
installable over the previous one — updater apps that compare versionCodes
rely on this.

Both workflows call `build-android.yml` for verification and one Android
build. Cold builds are ~15 min; warm builds reuse cross-run caches (Gradle
home, `native-libs-v4`, variant-scoped `app-build-v3`, ccache) and are much
faster. Cache keys are versioned — **bump the version suffix when the cached
paths change**, because GitHub's cache entries are
immutable and an old key would keep restoring the old layout.

## Releases

Production is manual: **Actions → Publish new version → Run workflow → main**
(`.github/workflows/publish.yml`). It verifies, builds only the stable
`com.ncan.privatecycle` app, and publishes `Privatecycle-X.Y.Z.apk` on a
GitHub Release `vX.Y.Z`. Production runs are serialized and cannot be cancelled
by nightly pushes. Selecting another branch skips the production job.

The version comes from `scripts/release-version.mjs`, using all conventional
commits since the previous production release tag: `feat:` bumps minor, a
`!` in the header or a `BREAKING CHANGE:` footer bumps major, everything else
bumps patch. Rerunning an already-released commit reuses its version. The
version is stamped into the APK as `versionName` (`APP_VERSION` via
`app.config.js`; Settings → About reads it back) and used as the release tag.

Run the verification ladder appropriate to the change before pushing and the
full ladder before publishing production. Manually pushing `v*` tags does
not trigger builds. Bump rules, verification and recovery details:
`privatecycle-release` skill.

## Environment & gotchas

- **Always use :8082 for the web app.** :8081 serves the same UI but without
  document isolation, so SQLite hangs. This is the single most common source
  of "the web build is broken".
- Expo/Metro first bundle takes ~30 s (≈2400 modules); subsequent rebuilds are
  fast. Timeouts already account for it.
- CI needs `./gradlew generateCodegenArtifactsFromSchema` before
  `assembleRelease` (New Arch header-only TurboModules); don't remove that
  step. `build-android.yml` skips it only when the restored caches contain every
  codegen dir (see the guard step).
- `arm64-v8a` only in CI releases (speed), so x86 devices need a local build.
- Node 22.13+ is required locally (CI uses 22); Node 18 breaks Metro with
  `configs.toReversed is not a function`.
- The private calendar adds native `expo-secure-store`, `expo-crypto` and
  `expo-screen-capture`; notifications add `expo-notifications` (local-only,
  no push service). Run `npm run prebuild:android:dev` and
  `npm run android:dev` after changing any of them. Web resolves the
  AsyncStorage storage adapter, the no-op screen-protection hook and the
  notifications notice, so the web smoke still runs; screenshots there are not
  protected.
- **Three installable identities.** Stable `com.ncan.privatecycle` (release
  APK from the newest release), local dev `com.ncan.privatecycle.dev`
  ("PrivateCycle Dev", same Tidemark launcher as production, debug-signed dev
  client, `npm run android:dev`), and nightly `com.ncan.privatecycle.nightly`
  ("PrivateCycle Nightly", dark teal Tidemark icon with an amber marker,
  release-signed, downloaded from the
  Nightly prereleases). They
  coexist on one device with separate data sandboxes — import a backup
  exported from the stable app to test with realistic data. `android/`
  targets one identity at a time: `android:dev` refuses to run when it was
  generated for another package, and `npm run prebuild:android` switches
  back. Details in the `privatecycle-mobile` skill.
- Android tooling on the Linux host: SDK at `$HOME/Android/Sdk`
  (platform-tools, NDK, CMake, build-tools), AVD `privatecycle` exists;
  `npm run emulator:start` boots it headless. Maestro is installed. On the Mac
  host the SDK lives at `/opt/homebrew/share/android-commandlinetools` and
  there is no local AVD, so use a physical device over adb.
  `adb` must be on PATH, e.g.
  `export ANDROID_HOME=$HOME/Android/Sdk`.
