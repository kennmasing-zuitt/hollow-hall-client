---
version: alpha
name: Amplified Hollow
description: A dark-stage event booking identity. One red light, giant hollow display type, whisper-quiet labels, and nothing on screen that has not earned its place.
colors:
  primary: "#E21638"
  primary-hover: "#C40F2E"
  signal: "#FF3355"
  ink: "#141212"
  stage: "#1C1918"
  haze: "#2A2423"
  bone: "#ECE6DC"
  white: "#FFFFFF"
  ash: "#968E86"
  rule: "#3A3431"
  ember: "#78081A"
  success: "#7FD1A0"
  brass: "#C9A96E"
typography:
  display-xl:
    fontFamily: Big Shoulders Display
    fontSize: 10rem
    fontWeight: 800
    lineHeight: 0.85
    letterSpacing: "-0.01em"
  display-lg:
    fontFamily: Big Shoulders Display
    fontSize: 6rem
    fontWeight: 800
    lineHeight: 0.88
    letterSpacing: "-0.01em"
  headline:
    fontFamily: Big Shoulders Display
    fontSize: 3rem
    fontWeight: 800
    lineHeight: 0.95
  stat:
    fontFamily: Big Shoulders Display
    fontSize: 2.5rem
    fontWeight: 800
    lineHeight: 1
  title-md:
    fontFamily: Instrument Sans
    fontSize: 1.5rem
    fontWeight: 500
    lineHeight: 1.25
  body-md:
    fontFamily: Instrument Sans
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: Instrument Sans
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Jura
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.32em"
  label-lg:
    fontFamily: Jura
    fontSize: 1rem
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.28em"
  data:
    fontFamily: DM Mono
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.08em"
  button:
    fontFamily: Jura
    fontSize: 0.8125rem
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.24em"
rounded:
  none: 0px
  hair: 2px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
  xl: 64px
  2xl: 128px
  3xl: 192px
  gutter: 24px
  margin: 64px
  hairline: 1px
components:
  page:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
    typography: "{typography.body-md}"
  nav-bar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
    secondaryTextColor: "{colors.ash}"
    typography: "{typography.button}"
    height: 72px
    padding: 0 64px
  search-band:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
    typography: "{typography.data}"
    height: 70px
    border: 1px solid "{colors.rule}"
  admin-bar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
    height: 93px
    padding: 0 32px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 18px 32px
    height: 56px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.white}"
  button-primary-disabled:
    backgroundColor: "{colors.haze}"
    textColor: "{colors.ash}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    border: 1px solid "{colors.bone}"
    padding: 18px 32px
    height: 56px
  button-outline-hover:
    backgroundColor: "{colors.haze}"
    textColor: "{colors.white}"
  text-link:
    backgroundColor: "transparent"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
  text-link-hover:
    textColor: "{colors.signal}"
  chip:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 6px 10px
  chip-sold-out:
    backgroundColor: "{colors.rule}"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 6px 10px
  chip-pick:
    backgroundColor: "{colors.bone}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 6px 10px
  chip-price:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 6px 10px
  chip-filter:
    backgroundColor: "transparent"
    textColor: "{colors.bone}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 36px
  chip-filter-active:
    backgroundColor: "{colors.bone}"
    textColor: "{colors.ink}"
  hero-light:
    backgroundColor: "{colors.ember}"
    textColor: "{colors.white}"
    typography: "{typography.display-xl}"
  event-card:
    backgroundColor: "transparent"
    textColor: "{colors.bone}"
    typography: "{typography.title-md}"
    rounded: "{rounded.none}"
    padding: 0px
  event-card-hover:
    backgroundColor: "transparent"
    textColor: "{colors.white}"
  event-meta:
    backgroundColor: "transparent"
    textColor: "{colors.ash}"
    typography: "{typography.data}"
  event-venue:
    backgroundColor: "transparent"
    textColor: "{colors.ash}"
    typography: "{typography.body-sm}"
  section-label:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ash}"
    typography: "{typography.label-lg}"
  stat-block:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    typography: "{typography.stat}"
  signal-text:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.signal}"
    typography: "{typography.label}"
  input:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ash}"
    typography: "{typography.data}"
    rounded: "{rounded.none}"
    padding: 14px 16px
    height: 48px
  input-focus:
    backgroundColor: "{colors.stage}"
    textColor: "{colors.bone}"
  seat-available:
    backgroundColor: "{colors.haze}"
    textColor: "{colors.bone}"
    size: 28px
    rounded: "{rounded.hair}"
  seat-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    size: 28px
    rounded: "{rounded.hair}"
  ticket-summary:
    backgroundColor: "{colors.stage}"
    textColor: "{colors.bone}"
    typography: "{typography.data}"
    rounded: "{rounded.none}"
    padding: 40px
  status-confirmed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.success}"
    typography: "{typography.label}"
  vip-label:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.brass}"
    typography: "{typography.label}"
  footer:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ash}"
    headingColor: "{colors.bone}"
    typography: "{typography.label}"
    padding: 128px 64px 64px
---

## Overview

**Amplified Hollow** treats every screen as a dark stage just before the band comes on. The loudest element is often only implied: monumental display words drawn as hairline outlines, which the eye fills in. There is one red light. It floods a hero image or marks the single action that matters, and nothing else.

The source is the *Amplified Hollow* canvas: a warm near-black field, a red follow-spot holding 322 hairline observations, a giant hollow **LOUD** crossing out of the light, one bright solid numeral, and tiny wide-spaced labels. For an event booking site that becomes a set of rules:

- **Events are the performers.** Photography and huge type carry the page. Chrome stays dim.
- **Booking is the red light.** On any screen, red marks the one next step: Book, Select seats, Pay.
- **Text whispers.** Long copy is rare. Labels are small, spaced capitals. Data (dates, times, seats, prices) is set in mono, like a stamped ticket.
- **Craft is the brand.** Every alignment, gap and hairline should look as if it were adjusted many times. A sloppy screen breaks the identity faster than a wrong color.

## Colors

The palette is near-black, bone and one red. There are no gradients between hues; depth comes from light falloff inside a single hue.

- **Primary (#E21638):** the stage light. Used as a fill for the one primary button per viewport, small chips (e.g. FEW LEFT), toggles in the on state and red-flooded hero imagery; and as a 1-2px line for selected and active states (selected card border, active tab underline, active sidebar bar, active step tick). There is still only one red filled button per viewport. White text on it passes AA (4.8:1).
- **Primary hover (#C40F2E):** the light pulled back a step, for hover/pressed only.
- **Signal (#FF3355):** red for *text, icons or thin lines on dark ground*: small action links (CHANGE, NOT YOU?, ENQUIRE →; no underline), "Few left" notes, the ticket-hold timer, FAQ "+" icons, step numerals, admin alerts ("NEEDS A REPLY"), the VOID mark, hover links and focus rings. The base red is too dark for small text on ink (3.9:1); signal reaches 5.1:1. Live-only red text that Figma does not draw (TEST MODE notes, red underlined cancel/edit links) is removed.
- **Ember (#78081A):** the dark edge of the red light. Used for the outer falloff of red-duotone hero photos and as the fallback behind a hero while the image loads.
- **Ink (#141212):** the stage. The page background is warm, never pure #000.
- **Stage (#1C1918) / Haze (#2A2423):** raised surfaces (panels, summaries, bands, skeletons) and their hover. Event cards are not raised. Lift comes from these small value steps, not from shadows.
- **Bone (#ECE6DC):** default text and hollow-type strokes. Warmer than white, like stage-lit paper.
- **White (#FFFFFF):** reserved for the brightest solid on a screen, such as a stat or price total, and text on red.
- **Ash (#968E86):** labels, metadata, footer. Passes AA on ink (5.7:1).
- **Rule (#3A3431):** hairline dividers, input borders, sold-out chips.
- **Success (#7FD1A0):** positive status only: booking confirmed, enquiry sent, event on sale, a finished editor step and a passed ready-check line. Always small (a dot, a ✓ or a label). One of two exceptions to the three-color rule.
- **Brass (#C9A96E):** VIP screens only, like a backstage laminate: VIP experiences, VIP tickets, VIP confirmation and the VIP day sheet. Used for the VIP pass (strap, border, label, divider), brass labels on those screens ("YOUR NIGHT · SAT, APR 18 /", "VIP LANE · 01 TICKETS"), the brass status dot ("YOUR SPOT IS HELD FOR 30 MIN"), and the line on the selected VIP row in the compare table (2px left rule, 1px top and bottom). Not used anywhere else: the event-page tier list and the admin tier editor show VIP tiers in grey (ash meta, grey outlined tag), ticket-summary dividers stay dashed rule even on VIP screens, and section labels such as "THREE WAYS IN /" stay ash. Never on buttons and never as a fill behind text; red stays the action color. Passes AA on ink (8.3:1) and stage (7.8:1).

Photography has three looks, each with one job. Organisers upload one colour photo; the site makes all three.

- **Red duotone (hero only):** the poster or hero image, one per page. Shadows go to ember, highlights to primary, with an outlined title crossing its edge.
- **Soft monochrome (default):** every event card, listing and thumbnail. Grayscale with softened contrast (blacks lifted to about 7%, whites held near 91%) and light film grain (about 7%), so bright stage lights keep their detail and cards stay quieter than the hero.
- **Faded colour (one highlight):** at most one image per screen, for the "Pick of the week" (a block on Home, the first Featured card in listings). Natural colour with lifted blacks, softened whites and a slight warm shift. Titles on it are solid white, never hollow, because outlines get lost on a colour photo.

## Typography

Four families, each with one job:

- **Big Shoulders Display (800):** monumental words such as event titles in heroes, section words ("TONIGHT", "THIS WEEK"), stats and prices. Set tall and tight. Hollow (transparent fill, 1.5px bone stroke via `-webkit-text-stroke`) is used only for hero titles (Home, Event detail, VIP experiences) and for the confirmation words ("YOU'RE IN", "WE'LL BE IN TOUCH"). Every other page title is solid: white Big Shoulders 800 at `headline` (3rem) on desktop and 2.5rem on mobile (2.25rem on admin mobile). "MY BOOKINGS" is the one solid `display-lg` title. Checkout steps have no page title. Never use it under 2.25rem (36px). The one exception is the HOLLOW HALL wordmark in the header, which is set at 24-28px.
- **Instrument Sans:** event names in lists, descriptions, form copy, and list-style navigation (admin sidebar, admin editor steps, account menu rows, profile sidebar), always in sentence case at 16-17px. The only face allowed to form a paragraph. Body paragraphs stay short (max 60ch, 3–4 lines on event pages). Legal and terms notes in `body-sm` ash may run to the full column width (about 700px).
- **Jura (500/700):** labels, buttons, the public header nav and small text links, always uppercase with wide tracking. It plays the canvas's whisper text: "WHAT'S ON / ", "VENUE", "BOOK NOW".
- **DM Mono:** everything that would be printed on a ticket: dates, doors, seat/row, price lines, order numbers. Use tabular numbers.

The scale jumps on purpose: a 12px label sits right above a 160px hollow word, with little in between. That jump is the rhythm. Don't fill it with mid-size headings.

## Layout

- **Grid:** 12 columns, 64px outer left margin on desktop (24px on mobile). Content is left-aligned on hard edges. Gutters are 24-32px inside grids and about 96px between a main column and a side panel. Side panels keep the width drawn in Figma and may stop short of the right margin (e.g. checkout summary 904-1344, enquiry panel 840-1279, booking detail 640-1240). Photos on sign-in run full-bleed to the right edge. Admin uses a 32px header inset, content from x 280 to 1392 (48px right margin). Centering: see Confirmation.
- **Asymmetry:** pair a dense mass (image, card stack) with an open one (hollow word, empty ink). Two columns may be near-equal (event detail: 616px content, 96px gutter, 600px panel) when one is text and the other a panel.
- **Vertical rhythm:** sections are separated by 80px to 192px of empty ink as drawn in each frame (e.g. 80px between Tonight and Pick of the week on Home, 128px above the VIP perks); groups inside a section by 40-56px. Every section uses the same pattern: **label → monumental word → quiet data**, varied slightly each time like a repeating riff.
**Controlled crossing:** a hero's hollow title may overlap the bottom edge of the hero image by 35–65% of its height, crossing from the light into the dark. A 2-line title puts line 1 inside the image and line 2 across or below the edge. The title is inset 44px from the image's left edge (32px on the VIP hero). Other planned overlaps are listed under Shapes (chips, labels and credits on images).
- **Tempo marks:** multi-step flows use equal horizontal ticks about 72px long, numbered `01–03` (or "✓ STEP" when finished): the active tick red, finished ticks white, upcoming ticks dim. Never dots. Mobile carousels show the next card peeking at the right edge instead.
**Mobile:** display sizes scale down by about 45% (`display-xl` → about 5.5rem), and the hollow stroke stays at 1.5px. The primary button sits in the page flow at full content width (342px at 390), inside the summary panel where there is one. Only Event detail also has a pinned bottom bar (hairline on top, "FROM" label over the mono price, red BOOK TICKETS 270px wide); it shows only while the in-panel BOOK TICKETS is out of view, so the two are never on screen together.

Main screens:

1. **Home:** search band; red-duotone hero (1312x520) with a 2-line hollow title crossing its edge; a stat strip DATE / GATES / FROM / VENUE (venue in Instrument Sans) with the red BOOK TICKETS; filter chips; "TONIGHT /" cards; Pick of the week; "THIS WEEK /" cards; "LATER THIS MONTH /" rows.
2. **Event list:** solid title "N EVENTS IN METRO MANILA" with "SORT: SOONEST ▾"; WHEN chips plus PRICE / CATEGORY / AREA dropdown chips and CLEAR; a hairline; the two-column featured pick; a 3-column event-card grid; an "ALSO THIS WEEK · CANCELLED /" block. No pagination on screen (the mock API still pages by 12).
3. **Event detail:** sub-bar (date · gates · venue, organiser at right), hero with hollow title, LINEUP, ABOUT with "COMPARE VIP AND GA →", GOOD TO KNOW (AGE, GATES, WEATHER, PHOTOS, POLICY, ACCESS), the ticket panel on the right (GATES, SHOW, VENUE, AGE facts and the tier list), full-width FAQ, full-bleed GETTING HERE band.
4. **Ticket select:** one row per tier with the mono price and its own − n + stepper, so tiers can be combined; sold-out rows dimmed with a SOLD OUT chip; Skybox shows "On request" and "ENQUIRE →". No seat map is used; the seat tokens stay for a later version.
5. **Checkout:** two columns: step 01 is the ticket picker (DATE and TIME rows with CHANGE, the tier list, "Max 4 tickets per account…"), step 02 is payment (contact card, pay methods, card form, terms); the sticky summary panel (440px) is on the right with the one red button inside it.
6. **Confirmation:** the only centered screen: green "BOOKING CONFIRMED" label, hollow `display-xl` "YOU'RE IN", mono order number, the stat strip (left-aligned blocks on mobile), "Ticket sent to …" with CHANGE, one red VIEW MY TICKETS, the links ADD TO CALENDAR / DOWNLOAD PDF / GETTING THERE, and the mono receipt lines. Other confirmations (enquiry sent) are left-aligned.

## Elevation & Depth

There are no drop shadows. Depth comes from three sources only:

- **Value steps:** ink → stage → haze.
- **Light:** a faint warm radial lift behind the hero (haze color at 10–15% opacity) and red falloff inside duotone images.
- **Grain:** a 3–5% opacity film-grain overlay on the whole page, fixed and non-animated, so surfaces feel like matte ink on stock rather than flat pixels.

Modals and sheets sit on a 70% ink scrim and use `stage`, with a 1px `rule` top border.

## Shapes

Everything is square-edged (`rounded.none`). The only exception is seat cells (`rounded.hair`, 2px), so a dense seat map reads as soft points rather than a hard grid. Lines are 1px hairlines in `rule`. Arrows are long thin strokes with small open heads, matching the hairline weight. Icons are 1.5px outline only, never filled.

## Components

- **button-primary:** the red light. One per viewport. Square, uppercase Jura, generous padding. Hover darkens; focus shows a 2px `signal` outline offset by 3px.
- **button-ghost:** a big `headline` word with a 2px bone underline (the canvas's "BUY TICKETS / EXPLORE" gesture). Used for secondary navigation such as "All events", "Explore". Hover turns it signal red, and the arrow slides 8px right.
- **chip:** a small red label next to a section label ("TONIGHT", "NEW DATE"). Sold out uses `chip-sold-out`, never a grayed-out red.
- **hero-light:** full-bleed red-duotone image, ember fallback, hollow `display-xl` title crossing its bottom edge, tempo marks top right.
- **event-card:** soft-monochrome image (no colour change on hover; hover lifts the panel to haze and the name to white), event name in `title-md`, date/venue in `event-meta` mono. No border, no radius, no shadow.
- **pick-card:** the one faded-colour highlight per screen, labelled "PICK OF THE WEEK" or "FEATURED" with a solid white title. Chosen by the team, never a paid placement.
- **stat-block:** small `label` over a white `stat` value, as in TODAY / TUE. JAN. 30. Used for date, doors and price-from on the home strip and event detail.
- **seat-available / seat-selected:** haze squares; selected seats light primary red. Unavailable seats are a `rule`-colored outline only.
- **ticket-summary:** a stage panel set entirely in mono, as if it were a printed ticket stub: line items, a 1px dashed divider, total in white `stat`.
- **input:** ink fill, 1px `rule` border, mono text, uppercase Jura label above. Focus lifts the fill to stage and turns the border signal red.
- **status-confirmed:** a small success-green label with a dot, used only on the confirmation screen and booking history.
- **vip-label:** a brass `label` for VIP marks ("VIP LANE · 01 TICKETS", "VIP · FRONT PIT"), on ink or stage. The VIP pass uses the same brass for its strap, 1px border and divider.

**Motion:** slow and stage-like. Light fades in (300–500ms, ease-out); hollow display words draw their stroke in once on first view (600ms); everything else is still. Respect `prefers-reduced-motion` by disabling the stroke draw and fades.

## Do's and Don'ts

**Do**
- Use red for the one primary action, chips, on-toggles, selected/active markers and the hero light. Small red text and icons (links like CHANGE, NOT YOU?, ENQUIRE →, FAQ "+", step numerals, alerts) are always signal.
- Use brass only on VIP screens: the pass, VIP labels, the hold dot and the selected VIP row line.
- Set hero titles and confirmation words hollow; set every other page title solid white at `headline` size, as drawn in Figma.
- Set every date, time, seat and price in DM Mono with tabular numbers.
- Leave large areas of empty ink between sections; treat space as material.
- Check every screen at 100% zoom for alignment, consistent 1px hairlines and even gaps. The identity depends on the finish looking expert and deliberate.

**Don't**
- Don't use rounded corners, drop shadows, gradients between hues or pure #000.
- Don't use the base red (#E21638) for small text on dark; use signal.
- Don't add accent colors beyond brass, don't use brass outside the VIP screens or on buttons, and don't color-code categories; use labels.
- Don't write paragraphs in display or label fonts, or set Big Shoulders below 2.25rem (the header wordmark is the only exception).
- Don't let anything overlap except the planned hero title crossing and small marks placed on a photo: chips and tags, the hero label, the photo credit, the back link on the VIP hero, the pick title with its arrow, and the sign-in photo title.
- Don't put two red buttons in the same viewport.
- Don't use the red duotone below the hero, put more than one faded-colour image on a screen, or set hollow type on a colour photo. The one exception is the admin cover-photo block, which shows the organiser's upload next to small labelled previews of the three looks.
