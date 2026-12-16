# PrivateCycle design language — Paper Almanac

Warm, private, editorial. A well-kept paper diary, not a clinical dashboard and not a generic feed of cards. This document is the source of truth for the visual layer; `design/tokens.ts` and `hooks/useTheme.tsx` hold the tokens. Light is **Paper Almanac**, dark is **Lamplit paper** (first-class, not inverted).

## 1. Product decisions baked into the visual language

- **Calendar is the only daily-entry path.** Overview and Insights are read-only.
- **Overview** (route `/track`) is the data view: Cycle, Symptoms and Mood.
- **Insights** is the interpretation: Today, personal patterns and the phase guide.
- Samples are context, not decoration: "126 tracked days" qualifies a percentage.
- Insights always shows its sample size and never claims causality.
- One visual language everywhere: Calendar, Overview, Insights, Settings, the day sheet, MoodPicker, dialogs, the private gate/calendar and onboarding.
- Motion is quiet (month transition, sheet slide, screen fade); reduced motion is respected live.

## 2. Palette

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | #F5EFE4 | #181410 | Warm oat / ember canvas |
| `surface` | #FCF8F0 | #221D18 | Cream / smoked-paper cards and sheets |
| `surfaceTint` / `cardDeep` | #F3EBDD / #F1E9DC | #2A241E | Recessed strips, chips, neutral fills |
| `text` | #2B2622 | #F2E9DC | Espresso ink / oat cream |
| `textSecondary` | #6C6359 | #C6B9A8 | Body, captions |
| `textTertiary` | #9C9184 | #A09385 | Meta, captions, eyebrows |
| `border` / `borderStrong` | #E4D9C8 / #D3C5B0 | #362D25 / #4A3F34 | Hairline borders and dividers |
| `primary` (clay) | #B15A4B | #CC8672 | Period + the single primary action |
| `primaryText` | #8F4437 | #E9AB99 | Clay labels/text on light/dark surfaces |
| `onPrimary` | #FCF8F0 | #1D1511 | Text on filled clay buttons/discs |
| `primarySoft` / `primaryWeak` | #F1DDD5 / #D9A99A | #3C2822 / #6E443B | Selected chips, soft fills, older chart bars |
| `teal` (eucalyptus) | #5C827B | #84ACA2 | Ovulation / fertile window |
| `tealSoft` | #DFEAE5 | #20322E | Fertile tint, teal surface |
| `success` (sage) | #7F906D | #A0B18C | Follicular phase, positive states |
| `successSoft` | #E6EADB | #283023 | Sage tint |
| `warning` (honey) | #BD8C4D | #D8A86B | Luteal phase, caution |
| `warningSoft` | #F4E6CE | #372B1C | Honey tint |
| `danger` / `dangerSoft` | #9E463B / #F1DFD9 | #E69684 / #3B2621 | Destructive actions only |
| `today` | #2B2622 | #F2E9DC | Today ring; never a blue accent |

**Colour means data.** Clay = period + primary action. Eucalyptus = ovulation/fertile. Sage = follicular. Honey = luteal. Danger = destructive only. Nothing else gets a colour wash. Hero/Today cards are plain cream/smoked-paper cards with a warm hairline — no gradients, no glows. Dark mode adds a soft low shadow and faint border emphasis instead of shadows in light mode.

## 3. Typography

Bundled fonts (`assets/fonts/`, loaded in `app/_layout.tsx` via `expo-font`):

- **Fraunces 500** (`Fraunces_500Medium`, `Fraunces_500Medium_Italic`, `Fraunces_600SemiBold`): page titles (33), hero numbers (52–54), Today headlines (26), card titles (19), serif stat values, dates, empty-state headings, dialog titles, sheet titles.
- **DM Sans** (`DMSans_400Regular`, `DMSans_500Medium`, `DMSans_600SemiBold`): body 12.5/19, rows 13/18, captions 10.5–11, buttons 13/600, eyebrows 9.5/600 tracking 1.3–1.4.
- Italic Fraunces is reserved for estimates, asides and footnotes.
- No 800-black type. Uppercase headings are literal strings, never `textTransform` (Turkish dotted İ).
- Avoid more than four type sizes in one card. Body text never below 10px; 11–13 preferred.

## 4. Space, shape, depth

- Spacing scale: 4, 6, 8, 10, 12, 16, 18, 20, 24, 32. Screen horizontal padding 20–22; card gap 8–10; card padding 16–18.
- Radii: 14 controls, 20 standard cards, 22–24 hero/calendar/sheets top, 999 pills and buttons. Calendar day discs and mood faces are circles.
- Light cards: flat `surface` + 1px `border`, no shadow. Dark cards: `surface` + `border` + soft low shadow.
- One dialog/sheet shadow language (`floatingShadow`); never heavy elevation or multiple shadow layers.
- Touch targets at least 44×44; every control has a kebab-case `testID`.

## 5. Components

- **ScreenHeader**: serif page title + quiet subtitle; no decorative right icon tile. 22px side padding.
- **SectionHeader**: literal uppercase label (ink3) left, meta right; **no coloured dot prefix**.
- **Card / GradientCard**: flat paper card (20 radius) with hairline; `tint` uses clay wash; GradientCard is now a warm flat hero card.
- **Pill**: 999 pill, 9.5/600, soft semantic tint + semantic ink; neutral uses `cardDeep`.
- **PrimaryButton**: 50px clay pill, `onPrimary` 13/600 text; secondary = hairline-outline pill in `text`; destructive = danger outline/text. Icons optional; loading spinner replaces icon.
- **SettingsRow**: bare 19px line icon (no coloured tile), title + caption, optional trailing control; 54px min height, hairline divider. Settings cards group rows in a 20-radius surface card.
- **IconTile**: still available for small notice/status tiles; circles/rounded tinted tiles allowed for notice icons, not as a row decoration on every settings row.
- **EmptyState / empty cards**: serif heading, short honest body explaining what unlocks content, clay text actions or one primary pill.
- **Sheet**: surface sheet with 28 top radius, handle, serif 24 title + 10.5 caption, 30px outlined circle close, hairline header/footer, scrollable body, sticky footer padded by safe-area inset. Day/private entries use hairline-separated sections inside the sheet, not stacked card boxes. Compact variant is 66% height.
- **Dialogs**: 24-radius card over `scrim`, 42px tinted icon circle, serif 22 title, 11.5/18 body, stacked pill buttons (primary clay, destructive solid danger, cancel muted text, default outlined). Destructive choices are explicit with Cancel visible. Inline dialogs live inside the open `Sheet` (never nested native modals) and trap web focus.
- **Tab bar**: 76px + bottom inset, surface, hairline top border, Lucide line icons (1.6/1.9 stroke), 9.5px labels, active clay + small clay dot (via label color), inactive ink3.
- **MoodPicker**: five custom line faces (`components/MoodFace.tsx`) replacing emoji; labels Rough–Great; selected clay wash + clay border; feelings chips outline pills with clay strength dots and clear ×; collapsed feelings disclosure row defaults closed per day; truthful "Auto-saves" → "✓ Saved" pill.
- **Icons**: one Lucide line family (1.5–1.7 stroke) everywhere; symptom chips, focus/tips, pattern cards and phase tips use semantic line glyphs instead of emoji. Mood faces are custom SVG lines. Catalog data may still carry emoji for compatibility, but screens never render them.
- **Switch**: clay track when on, cream knob (`activeThumbColor` on web and `thumbColor` native); neutral track when off.

## 6. Calendar

- One 24-radius card: month nav (chevron buttons without tiles), serif month title, Today caption in small caps (clay "TODAY", ink3 date), weekday row, circular day grid, legend.
- Day cells are 35px circles:
  - Period: clay disc with `onPrimary` numerals.
  - Predicted: transparent circle with 1.3px clay outline, clay text.
  - Fertile window: `tealSoft` disc with `tealText` numerals.
  - Recorded ovulation: 4.5px eucalyptus dot at bottom; predicted ovulation is a hollow eucalyptus dot.
  - No Period / logged day: tiny ink3 dot at the bottom (no grey fill).
  - Today: 1.6px ink ring offset 3px outside the cell, so a period fill stays visible.
- Legend has all six keys in a 3×2 grid: Period, No Period, Predicted, Ovulation, Fertile window, Today.
- Below the card: editorial Period estimates (Next 3) and Fertility forecast rows (last recorded ovulation, ovulation expected/next ovulation with days, fertile window, basis note + wellness estimate disclaimer). Empty states use the existing copy rules.
- Saved feedback is a non-blocking toast card above the tab bar (check in sage circle, date-specific title, optional detail; 8s/10s; never blocks taps).
- Welcome/empty card, guided last-period banner and "Back to today" keep the existing logic and testIDs.

## 7. Overview & Insights

- Hero card: cycle day in serif 54, next period serif 26 on the right, 6px phase bar in clay/sage/eucalyptus/honey with a 2.5px ink today marker, phase label with clay dot and italic "estimated". Uncertain overdue state uses a neutral track and explicit "cycle continues; phase uncertain" copy.
- Stats are a flat strip (hairline top/bottom) with serif values, tiny unit labels, and hints only when data is missing; basis note is serif italic.
- Cycle length bars: older bars `primaryWeak`, newest clay; dashed average line; min–max caption.
- Symptoms: hairline-dot in the dominant phase colour, sans name, serif rate, 5px phase bar, tiny captions, phase legend + italic footnote; neutral count bars when no phase context; empty panel when nothing logged.
- Mood: line trend with period bands in `primarySoft`/clay wash, phase rows with custom line face + serif score + top feelings/dots + days, legacy/recent entries, partial-trend and phase-context notes.
- Insights Today card uses flat paper: Today eyebrow + badge, serif headline, body, Today's focus row (line icon in clay circle), log-backed tips with line icons in teal circles, phase note, pill actions.
- Pattern cards: line glyph circle, serif title, serif stat value/label, body, neutral sample pill, phase bar / comparison bars / range strip, "Try this"/"Why it matters" row with clay eyebrow. Empty readiness card explains thresholds and offers the existing actions.
- Phase guide: outline pill tabs (selected clay wash + phase-colour border, current-phase dot), serif phase title + hormones + day range, four hairline-divided tips with line icon circles, italic estimate note.

## 8. Notifications, Settings, Private

- Notifications header: back chevron + serif title + subtitle; no header tile. Notice/warning cards remain tinted; preview card is a paper card with clay app glyph; privacy note is a bare icon + italic serif line. All switches and choice dialogs keep existing behaviour/testIDs.
- Settings: grouped paper cards (20 radius) with bare line icons and hairline dividers; web notice is a clay-wash tinted panel; privacy note is leaf/shield + italic serif; destructive rows use `danger`.
- Private gate: concentric hairline rings + central lock disc, serif 29 title, rounded 14 inputs, pill clay Unlock/Create PIN, lockout panel in clay wash, storage-unavailable state uses ShieldAlert and danger text. Everything stays centered and airy.
- Private calendar: "Intimacy / Private calendar" serif header with circular lock (clay) and close buttons; 24-radius calendar card. Logged days get a `primarySoft` disc + `primaryText` numerals and a tiny clay dot; today gets an ink ring. Summary is a flat hairline strip with serif values (left aligned). Settings card with switch + copy; Change PIN; danger Delete all private activity; italic footnote "Notes are not encrypted." Private day sheet uses hairline-separated sections (Activity toggle, Protection chips, Note textarea).

## 9. First run & dialogs

- Three-step guide: Tidemark mark + serif "PrivateCycle" (italic "Cycle") top-left, Skip always; italic serif step eyebrow; large serif title; pill footer actions.
- Step 1: arcs hero in clay tones, quiet privacy line, Continue.
- Step 2: `ILLUSTRATION` label + decorative May 2026 mini-calendar (serif month, clay outline picked day, Period pill), estimates tinted note, Back / Continue.
- Step 3: privacy backup illustration, two hairline statements, Start with my last period / Import a backup / text explore, reminder line.
- Dialog system: one `CustomDialog` for success/error/warning/info/confirm/choice; vertical pill buttons; inline mode for guards inside sheets. Keep existing copy/buttons and testIDs (`dialog-title`, `dialog-button-*`).

## 10. Accessibility & verification

- 44px targets, 320px width and 130% text scale must stay usable; quick-log footer actions stay visible/reachable.
- Respect reduced motion; Android back and web Escape close sheets/dialogs; inline guard traps Tab/Shift+Tab and restores focus.
- Existing testIDs are preserved; new controls get kebab-case testIDs.
- Before declaring UI done: `npm run typecheck`, `npm test`, `npm run smoke:web`; review dark/light and 320px screenshots. Existing launcher icons (production and nightly) are unchanged by this redesign.
