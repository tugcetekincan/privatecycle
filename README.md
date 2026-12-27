<p align="center">
  <img src="assets/images/tidemark/production-icon.png" alt="PrivateCycle icon" width="88" height="88">
</p>

<h1 align="center">PrivateCycle</h1>

<p align="center"><strong>Your cycle. Your business.</strong></p>

<p align="center">
  Track your period, log how you feel, and get to know your patterns.<br>
  Your history stays on your device. No account, no ads, no tracking.
</p>

<p align="center">
  <a href="https://github.com/tugcetekincan/privatecycle/releases/latest"><strong>Download for Android</strong></a>
  &nbsp; · &nbsp;
  <a href="https://github.com/tugcetekincan/privatecycle/releases">Release notes &amp; nightly builds</a>
</p>

<table>
  <tr>
    <td align="center"><strong>Your calendar</strong></td>
    <td align="center"><strong>Your patterns</strong></td>
    <td align="center"><strong>A little perspective</strong></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/calendar.png" width="260" alt="Calendar in light mode, with logged periods, predicted dates and period estimates"></td>
    <td><img src="docs/screenshots/overview.png" width="260" alt="Overview in light mode, showing the current cycle, cycle stats and a cycle-length chart"></td>
    <td><img src="docs/screenshots/insights-dark.png" width="260" alt="Insights in dark mode, with today's cycle phase and patterns from the log"></td>
  </tr>
</table>

<p align="center"><sub>Current development build, captured on the web with demo data. Light (<strong>Paper Almanac</strong>) and dark (<strong>Lamplit paper</strong>) themes are both included.</sub></p>

## Dashboards & graphs

<table>
  <tr>
    <td valign="top"><img src="docs/screenshots/cycle-length.png" width="390" alt="Cycle length chart showing four cycles with their average line and range"></td>
    <td valign="top"><img src="docs/screenshots/mood-by-phase-dark.png" width="390" alt="Insights card in dark mode comparing average mood in the ovulation and menstrual phases, with 121 logged mood days"></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/screenshots/symptom-patterns.png" width="390" alt="Symptom dashboard with frequency, sample sizes and phase-colored bars showing each symptom's cycle phases"></td>
    <td valign="top"><img src="docs/screenshots/mood-trends-dark.png" width="390" alt="Mood dashboard in dark mode with a 60-day line chart, shaded period days and mood averages for all four phases"></td>
  </tr>
</table>

<p align="center"><sub>A closer look at Overview and Insights. Actual chart cards from the current development build, shown with demo data in light and dark mode.</sub></p>

## A calm, paper-editorial look

PrivateCycle is styled like a well-kept paper diary: warm oat and cream surfaces, clay accents and quiet hairline borders. Light mode is **Paper Almanac**; dark mode is **Lamplit paper**, designed as its own first-class palette rather than an inversion.

Fraunces (for titles, dates and numbers) and DM Sans (for UI and body text) are bundled with the app, so the typography works offline with no web fonts. The interface uses one quiet line-icon family and five custom line-drawn mood faces instead of emoji.

## What you can do

- **Keep a daily log.** Tap a calendar day to record your period and flow, symptoms, mood and ovulation. Pick from five custom line-drawn mood faces, then add any of eight feelings and how strongly you feel them.
- **See what's coming.** View upcoming period estimates, predicted fertile windows and expected ovulation, based on your cycle history.
- **Make sense of your history.** Overview shows cycle length and variation, typical period length, symptom patterns split by cycle phase, and a 60-day mood trend with averages for each phase — each with the sample size behind it.
- **Check in with yourself.** Insights brings together your current phase, a focus and tips for today, patterns from your own entries, and a phase-by-phase guide.
- **Choose your reminders.** On mobile, turn on period, logging or backup reminders, plus other optional nudges. Lock-screen wording is discreet by default.
- **Keep an intimacy log separately.** An optional private calendar sits behind its own PIN. Its entries stay out of your main calendar, insights and notifications.
- **Take your data with you.** On mobile, **Save a backup file** writes a verified copy to a folder you pick, then import it on another device. Automatic backup copies stay inside PrivateCycle on mobile. The web app only starts a browser download, so check your browser's downloads to keep the file.

Period and fertility forecasts are estimates. Don't use them as contraception or a diagnosis.

## Private means it stays with you

PrivateCycle has no server or account to send your history to. Your entries and cycle calculations stay on your device. Moving to another device is your choice: export a JSON backup, then import it there.

The private calendar locks when the app goes into the background. On mobile, it also blocks screenshots. Private entries are left out of backups unless you explicitly include them.

Keep an exported backup somewhere you trust. There's no cloud copy to recover if you lose your device or delete the app's data.

Backup files are plaintext JSON with no password. On mobile, Settings shows **Last backup file saved** only after a verified copy is written to the folder you choose; cancelling or a failed save leaves that date unchanged. On web, PrivateCycle only starts a browser download and cannot confirm that your browser kept the file.

Automatic backups on mobile are in-app copies stored inside PrivateCycle's app storage. A due copy is made the next time you open or return to the app — it does not run in the background. These copies are not encrypted and cannot be browsed from Files. If you lose your phone or uninstall the app, they are lost with it, so save a backup file somewhere outside the app. The mobile backup reminder runs every 30 days after a confirmed file save, or from your tracked history when no file save has been confirmed yet.

<details>
<summary><strong>Run and build locally</strong></summary>

Use Node.js 22.13 or newer. Start by installing the dependencies:

```sh
npm ci
```

**Web**

```sh
npm run dev:web
```

Open [localhost:8082](http://localhost:8082). To explore with sample history, use [localhost:8082/?seed=1](http://localhost:8082/?seed=1); it only adds demo data when the calendar is empty.

To export the web app:

```sh
npm run build:web
```

The output goes to `dist/`. Your web server must send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` so local storage works.

**Android**

With the Android SDK, JDK 17 and a connected device or emulator:

```sh
npm run prebuild:android:dev
npm run android:dev
```

This builds and installs PrivateCycle Dev alongside the stable app, with its own data. Repeat prebuild after native dependency or configuration changes.

**iOS**

On macOS with Xcode installed:

```sh
npm run ios
```

This builds and launches the app in the iOS simulator. Local reminders are available on mobile only.

More device setup and verification details are in [the project guide](AGENTS.md).

</details>
