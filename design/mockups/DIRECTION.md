# Paper Almanac — design direction 01 (mockups only)

Static mockups for review. Launcher icons (production and nightly) are intentionally unchanged.
Open `index.html` (main + dark) or `states.html` (all states) in a browser, or view the PNG boards.

## Assets
- `PARITY.md` — full functional parity audit: every current feature/state mapped to a mockup or spec rule
- `00-board.png` — main light screens (8)
- `01-brand-system.png` — in-app mark & wordmark, palette, type, icons, faces, components, rules (existing launcher icons unchanged)
- `02-onboarding.png` · `03-calendar.png` · `04-overview.png` · `05-insights.png`
- `06-day-sheet.png` · `07-settings.png` · `08-private-locked.png` · `09-calendar-dark.png`
- `10-dark-board.png` — dark mode across every main screen + night palette panel
- `dark-01-onboarding.png` … `dark-07-private-locked.png`
- `11-states.png` — calendar & day-entry states (empty, guided, saved, month away, expanded feelings, close guard, guided sheet, save error)
- `12-states.png` — Overview & Insights states (symptoms/mood full, empty, late/uncertain, logged-only, readiness, phase guide)
- `13-states.png` — Notifications (setup, configured, paused, blocked, web) + remaining Settings native/web screens
- `14-states.png` — Private space (PIN setup, wrong PIN, lockout, unavailable, unlocked calendar, private day sheet on/off, Change PIN)
- `15-states.png` — Onboarding steps 2 & 3 (light + dark) and dark variants of Notifications, Private gate/calendar/day sheet
- `16-dialogs.png` — dialog system (confirm, destructive choice, choice, success, info, delete confirm)

## Tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| paper | #F5EFE4 | #181410 | Canvas |
| paper deep | #EAE1D0 | #13100D | Board / recessed |
| card | #FCF8F0 | #221D18 | Surfaces |
| raised | — | #2A241E | Raised tone (dark) |
| ink | #2B2622 | #F2E9DC | Primary text |
| ink 2 | #6C6359 | #C6B9A8 | Body, secondary |
| ink 3 | #9C9184 | #A09385 | Captions, meta |
| line | #E4D9C8 | #362D25 | Hairline borders |
| clay | #B15A4B | #CC8672 | Period + primary action |
| clay wash | #F1DDD5 | #3C2822 | Selected chips, soft fills |
| eucalyptus | #5C827B | #84ACA2 | Fertile window / ovulation |
| sage | #7F906D | #A0B18C | Follicular phase |
| honey | #BD8C4D | #D8A86B | Luteal phase |
| danger | #9E463B | #E69684 | Destructive actions only |

## Type & primitives
- Display / dates / numbers: **Fraunces** 500 (italic for asides and estimates)
- UI / body: **DM Sans** 400–600
- Eyebrows: 9.5px / 600 / 0.15em tracking, no colored dot prefix
- Icons: one custom 1.5px rounded line family; custom line mood faces replace emoji
- Cards: light = flat cream with hairline; dark = smoked paper with 1px cream top highlight and soft shadow
- Dark mode ("Lamplit paper") is first-class, never inverted: warm near-black gradient, cream text, softened clay/phase accents
- Dialogs: one card language; stacked pill actions; destructive always explicit with Cancel visible; inline inside open sheets

## Source
- `mockup.css` — all shared styles/tokens
- `index.html` — main light/dark screens, brand board, contact sheet
- `states.html` — all state, notification, settings, private, onboarding, dialog boards
- `render.mjs` / `render-states.mjs` — Playwright export scripts
- `fonts/` — self-hosted Fraunces & DM Sans subsets
