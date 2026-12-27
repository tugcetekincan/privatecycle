# PrivateCycle — Project Briefing

## From an early period tracker to a privacy-first personal insights product

**Portfolio case study · Product ownership, hands-on development, data management, analytics and dashboard design**  
**Prepared:** 8 November 2026

> I developed PrivateCycle beyond its initial period-tracking foundation into an on-device personal insights product that helps people record their cycles, understand their own patterns and retain control of sensitive health data. My work covered the product direction, hands-on data management, the decisions about what to capture and when, metric definitions, data-quality improvements, dashboard design and the engineering pipeline supporting delivery.

## 1. The problem the product solves

Period tracking is more useful when it helps someone understand their own history, rather than simply storing dates. The product needs to answer three practical questions:

- **What happened?** Record period days, flow, symptoms, mood and user-reported ovulation against the correct day.
- **What does my history suggest?** Show cycle-length trends, symptom patterns, mood changes and clearly identified estimates.
- **Who controls this information?** Keep records on the user's device and let the user decide when to export, transfer or delete them.

PrivateCycle addresses these needs without an account or application backend. Cycle records are stored locally in SQLite. Moving data between devices is an explicit JSON export/import operation. Reminders are scheduled locally rather than sent by a push-notification server.

The product is a personal tracking and wellness tool. Forecasts and phase labels are estimates, not diagnoses or a method of contraception.

## 2. My role and hands-on contribution

**I owned the subsequent product and data evolution, including both the product decisions and their implementation.** This was broader than adding screens: I defined how observations become reliable records, how those records become metrics, and how the interface communicates their meaning.

| Area I owned | Hands-on work | Product value |
| --- | --- | --- |
| Product definition | Defined the relationship between daily logging, historical analysis and contextual insights | Each screen has a clear job |
| Data management | Extended the existing SQLite and backup foundation with versioned migration handling, web compatibility, richer records and rules for saving, updating and clearing data | Records remain usable as the product evolves |
| Collection design | Defined the fields, local-day boundaries, optional inputs and separation of observed versus predicted events | Captured data represents what the user actually logged |
| Metric design | Defined cycle summaries, variation, symptom denominators, mood scales and phase-based aggregation | Numbers have explicit meaning and evidence requirements |
| Data quality | Addressed empty rows, duplicate symptom counting, inconsistent phase calculations, future-date entry and partial-update behavior | Fewer misleading records and contradictory outputs |
| Dashboard and UX design | Designed the Calendar → Overview → Insights structure and shared visual language | Users can move from recording to understanding |
| Privacy design | Added an isolated, PIN-gated private calendar and explicit backup inclusion | Sensitive information has a separate access and disclosure boundary |
| Delivery engineering | Developed verification workflows, installable app variants and automated versioned Android releases | Changes can be checked and distributed repeatably |

PrivateCycle was not an adaptation of an external open-source project. The repository records an initial implementation by **Nizar Can**, followed by substantial development by **Tuğçe Tekin Can**. The first-person contribution described here is Tuğçe's product and engineering work on that existing project, with the initial foundation credited separately.

## 3. Development history: what it was and what it became

The timeline below is grounded in local Git history, including commit authors and changes. The earliest available commit is PrivateCycle's initial tracked version, not an external upstream release.

### Authorship and development phases

- **Initial foundation — 9 June 2025:** Nizar Can authored the initial tracker (`7895c7a`), theming, the AsyncStorage-to-SQLite transition (`dc7ba8a`), backup/restore (`f5cfa94`), expanded predictions and dialogs. These are the project's starting foundation rather than later features attributed to Tuğçe.
- **Collaborative development — June 2026:** Nizar authored the initial signed-release workflow (`72af6bb`) and early release improvements. Tuğçe authored ovulation/fertility work (`5582a48`), versioned database migrations (`6433351`), web SQLite/backup fixes (`963bfd4`) and Android build/dependency fixes. Some early feature work was reverted (`304f457`) before later reintroduction.
- **Product, data and delivery expansion — October–November 2026:** the reviewed commits are authored under Tuğçe Tekin Can / `tugcetekincan`. They document the verification harness, automated per-push releases, richer mood data, data-quality corrections, shared cycle calculations, dashboard/design-system work, private calendar and local reminders.

Commit authorship provides an implementation trail; it does not capture every discussion or product decision. The first-person product-ownership narrative also reflects the project owner's account.

| Stage | Repository evidence | Evolution |
| --- | --- | --- |
| **Working tracker baseline — June 2025** | `7895c7a`, 9 June | Calendar, Track, Insights and Settings; period/flow/symptom logging; one mood string; basic cycle averages, countdowns and frequency lists. Data was stored in two AsyncStorage JSON structures. |
| **Storage and usability foundation — June 2025** | `dc7ba8a`, `f5cfa94`, `8b9a069`, `a5e6d71` | SQLite-backed data handling, backup/restore, multi-cycle calendar predictions and a shared dialog system. |
| **Platform and release groundwork — June 2026** | `72af6bb`, `6433351`, `963bfd4` | Signed Android release automation, versioned database migrations and web SQLite/backup fixes. Fertility features were explored and subsequently reverted in this period. |
| **Verification and delivery maturity — October 2026** | `92e8ac3`, `c58e40f`, `8aa9e41`, `5fea571` | Web/device verification, CI checks, a separate development identity and versioned releases containing stable and nightly APKs. |
| **Richer observations and analysis — October 2026** | `e3b6260`, `584a8f1`, `4dbc285` | Reintroduced ovulation/fertility tracking; added mood valence, feeling-strength tags and phase-based mood trends. |
| **Data-quality consolidation — October 2026** | `423dd43`, `dba6653`, `038df7a`, `43d73dc` | Removed cleared-day rows, consolidated symptom definitions and aligned calendar and insight calculations through a shared cycle model. |
| **Product and dashboard redesign — late October 2026** | `8a494ec`, `c8f6e65`, `feb06cb`, `824d1f5` | PIN-protected private calendar, shared design system, read-only Overview and Insights, and blocking future-date entry. |
| **Contextual reminders — October–November 2026** | `8e9ccd5`, `fe5d769`, `1e4c2cd`, `1e5d414` | Local reminder planning, notification settings, tap routing and live-timezone handling. |

**Current working-copy refinement:** additional changes keep the current cycle anchored to the latest recorded period even when its next expected start has passed. Forecast-only cycles do not become recorded history, and overdue phase attribution becomes unknown. These changes were present locally when this briefing was prepared; they are not represented as a verified published release.

### Comparison snapshot: baseline → developed product

| Dimension | Earliest repository version | Developed PrivateCycle |
| --- | --- | --- |
| Main experience | Log data and inspect basic totals | Record observations, explore trends and read contextual interpretations |
| Storage | Two JSON objects with overlapping period/daily information | SQLite records with append-only schema migrations |
| Mood | One categorical string | Valence from 1–5 plus multiple feeling tags with strength from 1–3 |
| Cycle interpretation | Average cycle, last period length and next-period countdown | Shared cycle windows, recorded ovulation overrides and historical trend summaries |
| Symptoms | Most-common symptom counts | Logged-day rates, phase distributions and supporting sample sizes |
| Dashboard | Four summary tiles, frequency bars and generic tips | Overview for evidence; Insights for personal patterns, today's focus and phase tips |
| Visual system | Screen-local styles | Shared tokens, components, semantic phase colors and light/dark themes |
| Data portability | No backup service in the initial tree | Validated JSON export/import with optional private-data inclusion |
| Private records | No separate protected calendar | Separate table and PIN-gated experience outside the main tabs |
| Delivery | No CI workflow in the initial tree | Automated verification and versioned, signed Android release pairs |

## 4. Data management: deciding what to collect and when

**I treated data collection as a product-design decision.** The goal was to collect enough information to support useful analysis without requiring every field or turning missing observations into invented facts.

| Data | When it is captured | Storage and interpretation rule |
| --- | --- | --- |
| Local date | When a user selects a day to log | Use local `YYYY-MM-DD` keys; UTC conversion must not shift the record to another day |
| Period and flow | On an observed day, including retrospective entry | Period days form consecutive runs; their starts anchor cycle calculations |
| Symptoms | When experienced and recorded for the selected day | Use a shared catalog; count a symptom at most once per day in pattern aggregation |
| Mood valence | When the user rates how they felt | Values 1–5 are observations; 0 means unset and is excluded from averages |
| Feeling tags and strength | When the user wants more detail | Multiple tags distinguish feeling type from intensity; legacy mood compatibility is retained |
| Ovulation | When the user records an ovulation day | User-reported evidence overrides the estimate for its cycle; it is not automatically inferred as a recorded event |
| Private activity | Only inside the unlocked private calendar | Store separately from cycle data; exclude from main dashboards and reminders |
| Reminder preferences | During explicit notification setup | Master opt-in, selected reminder types, timing and discreet/detailed wording |
| Backup | During export or configured backup activity | Export a validated envelope; private records require explicit inclusion |

### Record lifecycle and update decisions

1. **Capture:** daily cycle entry happens in the Calendar day modal. Future dates are not available for ordinary logging.
2. **Persist:** period/symptom edits use the daily save path. Mood changes auto-save through a mood-only update so they do not overwrite other unsaved edits.
3. **Clear correctly:** clearing all meaningful content removes the day row. An empty saved form must not look like a tracked day.
4. **Derive:** load recorded period starts and observations, then calculate summaries and cycle windows from those records.
5. **Refresh:** dashboards reload on focus; reminder scheduling responds to foregrounding and relevant cycle/backup changes.
6. **Restore:** validate a backup before restoring cycle data through a bulk transaction. Replace private records only when the file explicitly contains that section.

A missing row means **no recorded content**. It does not establish that the user had no symptoms or felt well. A gap in period logging can also change inferred period-start boundaries; the model depends on the completeness of the user's history.

### Data-quality improvements I developed

| Quality concern | Implementation decision | Why it matters |
| --- | --- | --- |
| Structural consistency | SQLite schema migrations tracked with `PRAGMA user_version` | Existing installations can evolve without ad hoc schema changes |
| False tracked days | Delete/skip empty records; migration v4 removes old empty rows | Calendar markers and tracked-day denominators reflect meaningful entries |
| Partial-edit integrity | Mood-only saving | Updating a feeling does not accidentally save or replace unrelated fields |
| Vocabulary consistency | Shared symptom and feeling definitions | Entry controls and analytical labels use the same identifiers |
| Date correctness | Local day keys; live-timezone helpers for reminders | Records and delivery times follow the user's local context |
| Calculation consistency | Shared cycle model for forecasts and phase-based views | Calendar and dashboards use the same cycle boundaries |
| Observation provenance | Distinguish recorded ovulation and predicted dates | Estimates do not silently become facts |
| Missingness | Exclude unset valence; expose sample sizes and empty states | Sparse data is not presented as a strong conclusion |
| Import continuity | Backward-compatible optional fields and transactional bulk restore | Older exports remain useful as the schema grows |

These are implemented quality controls, not a measured percentage improvement in data quality.

## 5. Metrics: what I chose to derive, update and display

**I defined the metric, its denominator, its refresh condition and the evidence needed before showing a result.** “Days logged” became supporting context rather than a headline success metric.

| Metric | Definition / evidence | When it should change |
| --- | --- | --- |
| Completed-cycle length | Days between two consecutive recorded period starts | A period start is added, corrected, removed or restored |
| Recent average cycle length | Mean of up to the six most recent completed cycles in Overview; no observed average without a completed cycle | The completed-cycle history changes |
| Recent cycle variation | Rounded half-range: `(maximum − minimum) / 2`; needs at least two completed cycles | The recent-cycle window changes |
| Regularity label | Recent observed range at most four days is labeled regular; otherwise variable | Recent lengths change; this is a descriptive product rule |
| Current cycle day | Local-day distance from the latest recorded start, plus one | The local day or latest recorded start changes |
| Expected next start | Forecast anchored to recorded period starts and their mean spacing; a 28-day fallback is used when history is insufficient | Recorded starts change; relative countdown changes with today |
| Estimated ovulation / fertile window | Expected next start minus estimated luteal length; recorded ovulation overrides the estimate | Period history or ovulation observations change |
| Personal luteal estimate | Mean observed ovulation-to-next-period gap, accepting 8–17-day gaps; 14-day fallback | A qualifying completed cycle becomes available or is corrected |
| Symptom logged-day rate | Days logging that symptom divided by all tracked cycle-data days | Relevant entries are added, edited, cleared or restored |
| Symptom phase distribution | Share of phase-attributable symptom days in each phase | Symptom records or cycle/ovulation boundaries change |
| Mood by phase | Average of recorded 1–5 valences; feeling frequencies and average strengths; supporting day counts | Mood data or phase assignments change |
| Mood timeline | A 60-calendar-day series; missing values remain missing observations | Mood edits or the chart's reference date changes |

### Important analytical distinctions

- **Recent trends and forecasting use different windows.** Overview summarizes up to six completed cycles; forecast mean spacing uses the available recorded start history. Those scopes should be explained rather than assumed identical.
- **Symptom frequency is logging-dependent.** A rate over tracked days is not symptom prevalence over all calendar days. A phase share is not a phase-normalized risk estimate.
- **Phase labels are model-derived.** The model uses rules, including a six-day menstrual phase window; that window is not a measurement of actual bleeding duration.
- **Forecasts are heuristics.** Later predicted starts include deterministic variability adjustments, not statistical confidence intervals or a trained machine-learning model.
- **Prediction accuracy is not established.** A legacy analytics helper contains a variability-based value called `predictiveAccuracy`; that is not validation against held-out outcomes and should not be presented as measured forecasting accuracy.

### Metrics I would use for the next evaluation cycle

These are **proposed evaluation measures**, not claims of currently collected telemetry or achieved results:

| Evaluation metric | Proposed measurement | Decision it supports |
| --- | --- | --- |
| Forecast error | Absolute days between a prediction saved before the event and the next recorded start; summarize across eligible cycles | Whether forecasting changes actually improve estimates |
| Observation coverage | Logged days in an explicit time window, plus field-specific coverage | Whether an insight has sufficient supporting history |
| Phase-attribution coverage | Eligible observations with a known phase / all eligible observations | Whether phase summaries omit substantial portions of history |
| Cross-view consistency | Calendar, Overview, Insights and reminder dates agree for the same fixtures | Whether the shared model remains consistent |
| Backup fidelity | Export → restore → compare record values and optional private-data behavior | Whether users can recover their history reliably |
| Logging usability | Task completion, time to save and correction errors in consented usability sessions | Whether capture friction or ambiguity needs redesign |

These can be evaluated locally, with synthetic data or through consented research; they do not require adding a remote health-data analytics pipeline.

## 6. Dashboard design: from numbers to understanding

**I designed the dashboard around three distinct questions:**

| Surface | User question | Design response |
| --- | --- | --- |
| **Calendar** | “What happened on this day?” | A single daily-entry path, visible recorded/forecast states, an unobscured today marker and a day sheet |
| **Overview** | “What does my history look like?” | Read-only Cycle, Symptoms and Mood views; cycle-length trends, variation, phase distributions and a mood timeline |
| **Insights** | “What is useful for me to understand now?” | Today's focus, data-derived personal patterns, phase tips and visible evidence counts |
| **Settings** | “How do I control this product and my information?” | Preferences, reminders, backup/restore, privacy controls and access to the private calendar |

The visual direction is **soft editorial wellness**: warm surfaces, readable numbers, restrained cards and consistent semantic colors. Pink identifies menstrual context, green follicular, teal ovulation and amber luteal. Labels accompany color so meaning does not depend on color alone.

I made the design reusable through tokens and shared components rather than styling each screen independently. I also made analytical communication part of the design: visible sample sizes, honest empty states and wording that describes associations without claiming causality.

### Dashboard comparison snapshot

The following is a **source-based schematic**, not a historical screenshot or a display of real user records.

```text
EARLIEST INSIGHTS                     DEVELOPED EXPERIENCE
┌─────────────────────────┐          ┌──────────────────────────────┐
│ Avg cycle │ Last period │          │ OVERVIEW — the evidence      │
│ Next      │ Total       │          │ Current cycle context        │
├─────────────────────────┤          │ Recent lengths + variation   │
│ Common symptoms: counts │    →     │ Symptoms: rates + sample size│
│ Mood patterns: counts   │          │ Mood: timeline + phase views │
│ Generic health tips     │          ├──────────────────────────────┤
└─────────────────────────┘          │ INSIGHTS — interpretation    │
                                    │ Today's focus                │
                                    │ Personal patterns + evidence │
                                    │ Contextual phase tips        │
                                    └──────────────────────────────┘
```

Visual design reference: [design language](../design/DESIGN.md). The comparison boards used to choose each direction are not kept in the repository.

## 7. Product topology

```mermaid
flowchart TB
    User[User] --> UI[Expo / React Native application]
    subgraph Device[User device or local browser environment]
        UI --> Screens[Calendar / Overview / Insights / Settings]
        Screens --> DS[DataService: primary record access]
        DS --> DB[(SQLite: daily_data and intimate_data)]
        DS --> Model[CycleModel and pure analytical services]
        Model --> Screens
        UI --> Prefs[AsyncStorage: preferences]
        UI --> Gate[PrivateAccessService and private-calendar gate]
        Gate --> Pin[Native SecureStore / web AsyncStorage: PIN verification material]
        Gate --> DS
        Model --> Planner[NotificationPlanner]
        Planner --> NS[NotificationService]
        NS --> OS[Native OS local notification scheduler]
        DS <--> Backup[BackupService]
    end
    Backup <--> File[User-controlled JSON backup file]
    File <--> Other[Another installation via explicit import]
```

- **Runtime:** Expo SDK 58, React Native 0.88.1, TypeScript and Expo Router. The repository supports Android, iOS and web; the automated release workflow distributes Android APKs.
- **Storage:** SQLite holds cycle and private-calendar records. Preferences are separate. Native PIN verification uses SecureStore; the web adapter uses AsyncStorage.
- **Privacy boundaries:** private-calendar access is PIN-gated, locks on backgrounding and has native screenshot/recents protection. This is an access-control design; it does not establish whole-database encryption.
- **Web behavior:** SQLite runs through a web worker. Development uses a proxy on port 8082 with cross-origin-isolation headers. Web does not provide the native local-notification scheduling experience.
- **Implementation nuance:** `DataService` is the primary screen-facing data facade. The repository also retains a legacy `AnalyticsService` that opens SQLite directly; the topology shows the main product path, not a claim that every database call has already been consolidated.
- **External systems:** GitHub hosts source and release assets. It is part of software delivery, not a destination for users' cycle records.

## 8. Data pipeline

```mermaid
flowchart LR
    Capture[Observed daily input] --> Rules[Local-day and field rules]
    Rules --> Save[Scoped save / update / clear]
    Save --> DB[(Local SQLite)]
    DB --> History[Recorded starts and observations]
    History --> Model[Shared cycle windows]
    History --> Summary[Cycle / symptom / mood summaries]
    Model --> Summary
    Summary --> Views[Overview and Insights]
    Model --> Forecast[Calendar forecasts]
    Model --> Reminders[Opt-in local reminder planning]
    DB --> Export[Validated backup export]
    Import[Validated backup import] --> Bulk[Transactional bulk restore]
    Bulk --> DB
```

This is an **on-device analytical pipeline**. Transformations run in application services; there is no cloud warehouse, scheduled server-side ETL or remote model-training system. Private-calendar records take a separate access path and do not feed cycle insights or reminders.

## 9. Development and release pipeline

```mermaid
flowchart TD
    Change[Product / data / design change] --> Local[Local typecheck and relevant Jest tests]
    Local --> Smoke[Web smoke for UI / data / flow changes]
    Smoke --> Review[Screenshot review and user verification]
    Review --> Native[Device checks when native behavior changes]
    Native --> Commit[Focused conventional commits]
    Commit --> Push[Push to main]
    Push --> CI[GitHub Actions: npm ci, typecheck, Jest]
    CI --> Version[Derive semantic version from commit history]
    Version --> Build[Android prebuild / codegen / signed arm64 builds]
    Build --> Release[One versioned GitHub Release]
    Release --> Stable[PrivateCycle.apk]
    Release --> Nightly[PrivateCycle-Nightly.apk]
```

**Local verification and CI have different responsibilities.** The web harness uses deterministic demo data, checks save/dialog flows and persistence, and produces screenshots for review. Native-only behavior is checked on a device or emulator. The current GitHub Actions workflow runs typecheck and Jest before building; it does not run the web smoke suite.

Release versions are derived from conventional commits: `feat:` advances the minor version, breaking changes advance major, and other changes advance patch. Both APKs share the release version. A build-time Android `versionCode` supports upgrades.

Three identities support safe iteration with separate data sandboxes:

| Variant | Package | Purpose |
| --- | --- | --- |
| Stable | `com.ncan.privatecycle` | Release installation |
| Local dev | `com.ncan.privatecycle.dev` | Debug development client |
| Nightly | `com.ncan.privatecycle.nightly` | Release-signed installation alongside stable |

Gradle/native-output caches and ccache reduce repeated build work. New Architecture code-generation checks protect the native build. Eligible pushes to `main` publish releases automatically; documentation-only and other configured path exclusions skip CI.

## 10. Outcome and interview summary

The demonstrated outcome is a more capable, structured and maintainable product: richer observations, explicit data semantics, consistent cycle calculations, purposeful dashboards, controlled data portability and repeatable Android delivery.

There are no substantiated adoption, retention, clinical-accuracy or percentage-uplift results in the evidence reviewed. The strongest portfolio evidence is the implemented product, its recorded development history and the concrete decisions behind its data and interface.

### My 60-second project explanation

> “I developed PrivateCycle from an early period tracker into a privacy-first personal insights product. Building on the initial application and SQLite/backup foundation created by Nizar Can, I owned the subsequent product evolution, data-management improvements, metric definitions, dashboard design and hands-on implementation.
>
> A major part of my work was deciding what data should be captured, when it should be recorded and how it should be interpreted. I extended the data layer with versioned migrations, richer mood tracking, data-quality rules and shared cycle calculations so the calendar and analytical views would use consistent definitions.
>
> I redesigned the experience into Calendar for logging, Overview for evidence and Insights for interpretation. I also extended backup handling, developed private-calendar controls and local reminders, and evolved the release workflow into automated per-push, versioned Android delivery. The result is a product that turns personal observations into understandable patterns while keeping the underlying records on the user's device.”

## Evidence and attribution notes

- **Project origin:** corrected to reflect the owner's clarification that this project was not open source. The reviewed history contains no external upstream-project attribution or tracked root LICENSE/COPYING/NOTICE/README history. The configured origin is `github.com:nizarcan/privatecycle`. No external open-source adaptation is asserted.
- **Repository visibility:** `package.json` has `private: true`, which prevents npm publication; this is not proof of GitHub repository visibility or licensing. This briefing makes no claim about historical public/private hosting settings.
- **Ownership framing:** first-person refers to Tuğçe Tekin Can. Initial implementation, SQLite migration, original backup/restore and initial release automation are credited to Nizar Can based on commit authorship. Tuğçe's subsequent development is supported by the author-specific milestones above; product ownership also follows the owner's account.
- **Baseline:** commit `7895c7a`, particularly `services/DataService.ts` and `app/(tabs)/insights.tsx`.
- **Current implementation:** `services/DataService.ts`, `CycleModel.ts`, `CycleTrends.ts`, `MoodInsights.ts`, `SymptomInsights.ts`, backup/private-access/notification services and the tab screens.
- **Design evidence:** `design/DESIGN.md`, `design/tokens.ts`, `components/ui/` and the linked HTML studies.
- **Delivery evidence:** `.github/workflows/ci.yml`, `scripts/release-version.mjs`, `scripts/smoke-web.mjs` and repository verification guidance.
- **Status boundary:** this briefing uses committed history plus the working tree available on 8 November 2026. It is not a release certification. The comparison snapshots are source-based tables and schematics rather than reconstructed historical screenshots.
