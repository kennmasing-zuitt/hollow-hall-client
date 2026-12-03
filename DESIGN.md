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

Demo links ("DEMO: …") from the Figma prototype are built as drawn: tiny ash DM Mono caps at the end of the screen. They drive the mock API states and are shown only while the app runs on mock data.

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
- **Brass (#C9A96E):** VIP screens only, like a backstage laminate: VIP experiences, VIP tickets, VIP confirmation and the VIP day sheet. Used for the VIP pass (strap, border, label, divider), brass labels on those screens ("YOUR NIGHT · SAT, APR 18 /", "VIP LANE · 01 TICKETS"), the brass status dot ("YOUR SPOT IS HELD FOR 30 MIN"), and the line on the selected VIP row in the compare table (2px left rule and 1px bottom rule in brass across the full row; the top stays the grey row divider; no right edge). Not used anywhere else: the event-page tier list and the admin tier editor show VIP tiers in grey (ash meta, grey outlined tag), ticket-summary dividers stay dashed rule even on VIP screens, and section labels such as "THREE WAYS IN /" stay ash. Never on buttons and never as a fill behind text; red stays the action color. Passes AA on ink (8.3:1) and stage (7.8:1). One exception outside the VIP screens: the VIP item in the nav-bar (brass text, 1px brass outline).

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

- **Grid:** 12 columns inside one page container, max 1920px wide and centred; 64px outer margins up to 1440 (24px on mobile), growing equally on both sides above that. Nothing (text, buttons, links, chips, panels, navbar and footer contents) crosses the container's left or right edge; only background bars and hero/featured images may run past it. Content inside the container is left-aligned on hard edges. Fixed-width two-part blocks keep their Figma width and are centred as one unit in the container: event detail (lineup + ticket panel), checkout (picker/payment + 440 summary), VIP tickets + summary, enquiry form + panel, booking detail + panel, account sidebar + content, sign-in form (photo stays full-bleed right), confirmation. Grids have fixed column counts; fewer items leave the slot empty, cards never stretch. Gutters are 24-32px inside grids and about 96px between a main column and a side panel. Admin keeps its full-width layout: 32px header inset, content from x 280 to the right with a 48px right margin.
- **Wide screens (1920 and up):** Home hero photo 1920x800 (the stat strip with BOOK TICKETS stays on the first screen at 2560x1440), pick of the week 1920x760. Home THIS WEEK is 4 columns from 1440 up (1440: 4 cards of 304px, 32px gaps, photo 304x202); TONIGHT is 2 cards with the photo left and the text right, the photo 60% of the card from 1440 up (1440: card 640, photo 384x256, 3:2). Event list stays a 3-column grid, featured pick image spans 2 columns with its text on the 3rd. Size order on Home: hero > pick of the week > TONIGHT > THIS WEEK.
- **Asymmetry:** pair a dense mass (image, card stack) with an open one (hollow word, empty ink). Two columns may be near-equal (event detail: 616px content, 96px gutter, 600px panel) when one is text and the other a panel.
- **Vertical rhythm:** sections are separated by 80px to 192px of empty ink as drawn in each frame (e.g. 80px between Tonight and Pick of the week on Home, 128px above the VIP perks); groups inside a section by 40-56px. Every section uses the same pattern: **label → monumental word → quiet data**, varied slightly each time like a repeating riff.
- **Controlled crossing:** a hero's hollow title may overlap the bottom edge of the hero image by 35–65% of its height, crossing from the light into the dark. A 2-line title puts line 1 inside the image and line 2 across or below the edge. The title is inset 44px from the image's left edge (32px on the VIP hero). Other planned overlaps are listed under Shapes (chips, labels and credits on images).
- **Tempo marks:** multi-step flows use equal horizontal ticks about 72px long, numbered `01–03` (or "✓ STEP" when finished): the active tick red, finished ticks white, upcoming ticks dim. Never dots. Mobile carousels show the next card peeking at the right edge instead.
- **Mobile:** display sizes scale down by about 45% (`display-xl` → about 5.5rem), and the hollow stroke stays at 1.5px. The primary button sits in the page flow at full content width (342px at 390), inside the summary panel where there is one. Only Event detail also has a pinned bottom bar (hairline on top, "FROM" label over the mono price, red BOOK TICKETS 270px wide); it shows only while the in-panel BOOK TICKETS is out of view, so the two are never on screen together.

Main screens:

1. **Home:** red-duotone hero (1312x520 at 1440, 1920x800 at 1920 and up) with a 2-line hollow title crossing its edge; a stat strip DATE / GATES / FROM / VENUE (venue in Instrument Sans) with the red BOOK TICKETS; filter chips; "TONIGHT /" cards; Pick of the week; "THIS WEEK /" cards; "LATER THIS MONTH /" rows.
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

Everything is square-edged (`rounded.none`). Two exceptions: seat cells (`rounded.hair`, 2px), and user avatars, which are circles (`rounded.full`) with a 1px rule border and initials (88px on Profile, 56px in the account menu). Lines are 1px hairlines in `rule`. Dashed 1px lines are used for ticket-stub dividers (summary panels, ticket cards) and for upload drop zones, and must read clearly (even dashes, ash-grey). Arrows are long thin strokes with small open heads, matching the hairline weight. Icons are 1.5px outline only, never filled.

## Components

- **nav-bar:** wordmark and "LIVE · EVENTS · TICKETS" at the left; centre links WHAT'S ON, VENUES, ARTISTS, GIFT CARDS in bone, then VIP in brass with a 1px brass outline (links to /vip); right side in ash: "SIGN IN" and "CART · 02" when signed out, the first name and "MY BOOKINGS" when signed in. Sign out lives in the account menu, not the header. A search icon button (magnifying glass, about 20px, 1.5px stroke, ash, square, no fill) sits at the far right after the account links; on phones it sits next to the menu toggle. While the search band is open the icon shows a 1px bone outline (pressed). The nav-bar is sticky: it stays pinned at the top of every public and account page (not admin) while the page scrolls under it, with the search band attached directly below.
- **search-band:** no longer a fixed band on Home: a slide-down panel directly under the sticky nav-bar on every page where the nav shows, closed by default on every page (Home included). The search icon at the far right of the nav-bar toggles it (slides down and up in about 300ms, ease-out); Escape closes it and returns focus to the icon, opening it moves focus into the WHAT field, and going to another page closes it. Inside: a 70px hairline box with WHAT ("Artist, event or venue"), WHERE ("Metro Manila") and WHEN ("Any date") fields, each with a small label, and an outlined "SEARCH →"; the band background runs the full width, its contents stay inside the page column, and a hairline closes it at the bottom. Phone: one stacked column, WHAT, WHERE, WHEN, then a full-width SEARCH →.
- **admin-bar:** 93px; wordmark at 32px with "ORGANISER" inline; right side "VIEW SITE →", "+ CREATE EVENT" and the organiser menu "LIVE NATION PH ▾". Mobile: wordmark, "Organiser · Live Nation PH", "MENU ≡", and a tab strip EVENTS / BOOKINGS / REPORTS / SETTINGS with a 2px red underline on the active tab.
- **button-primary:** the red light. One per viewport. Square, uppercase Jura, generous padding. Hover darkens; focus shows a 2px `signal` outline offset by 3px.
- **button-outline:** the secondary button: 1px bone border, transparent fill, Jura caps, same height as button-primary (56px; 48px in a joined field + button bar). Used for SEARCH →, JOIN, CONTINUE WITH GOOGLE, CONTACT ORGANISER, ENQUIRE, BACK TO THE EVENT, EXPORT CSV and admin + CREATE EVENT where a red button is already on screen. Never red.
- **text-link:** small Jura caps with a long thin arrow ("SEE EVENT →", "COMPARE VIP AND GA →", "ADD TO CALENDAR →", "EDIT →", "← MY BOOKINGS"). Bone by default; hover turns it signal and the arrow slides 8px right. Red signal text links only for the small actions listed under Signal.
- Big headline ghost links (the old button-ghost) are not used.
- **chip:** small square labels. Red (`chip`) only for urgency ("FEW LEFT · ₱2,200", "TONIGHT", "NEW DATE"). Bone fill with ink text (`chip-pick`) for "PICK OF THE WEEK". Dark (`chip-price`) for prices on images ("FROM ₱650", "FREE"). `chip-sold-out` (rule fill) for "SOLD OUT · WAITLIST" and "CANCELLED". Filter chips (`chip-filter`, 1px rule border, 36px tall; 32px on admin mobile) turn bone-filled with ink text when active; active filters on mobile show as bone chips with "×". On mobile a chip row scrolls sideways in one line and never wraps.
- **hero-light:** full-bleed red-duotone image, ember fallback, hollow `display-xl` title crossing its bottom edge, tempo marks top right.
- **event-card:** no panel, no border, no radius, no shadow: a soft-monochrome image (no colour change on hover) with one status chip at its top-left ("FROM ₱650", "FREE", "FEW LEFT · ₱2,200", "SOLD OUT · WAITLIST", "CANCELLED"), then on plain ink: the date in `event-meta` mono ("TODAY · 21:00 PHT", "TOMORROW · 20:00 PHT", else "SAT, APR 18 · 18:00 PHT"), the name in `title-md` (24px), the venue in `event-venue`. No separate price line and no photo credit on card images. Hover turns the name white. Desktop grid on the Event list: 3 columns of 416px with 32px gaps; Home THIS WEEK: 4 columns (304px at 1440) from 1440 up; Home TONIGHT cards put the photo left (60% of the card) and the text right; mobile: full-width cards 40px apart, or a 280px carousel with the next card peeking on Home.
- **pick-card:** the one faded-colour highlight per screen, tagged with the bone `chip-pick` "PICK OF THE WEEK", title solid white, never hollow. Home: full-width photo (656px tall desktop, 342x300 mobile), title about 100px at the top-left followed by a long thin arrow, credit bottom-right, and a strip below (mono bone date, ash venue, mono "FROM ₱…", "SEE EVENT →"). Events list: image 864x576 on the left (cols 1-8, 342x228 on mobile) with the pick and price chips, text on the right: "FEATURED /", mono date, title (48px Big Shoulders desktop, 24px Instrument Sans mobile), ash venue, the note "Picked by the Hollow Hall team. Not a paid placement.", "SEE EVENT →". No overlay or gradient on the photo. Chosen by the team, never a paid placement.
- **stat-block:** small `label` over a white `stat` value. Home strip: DATE / GATES / FROM / VENUE with all four labels on one baseline; the venue value is Instrument Sans, vertically centred. Event detail panel: GATES / SHOW / VENUE / AGE. Use "GATES", never "DOORS".
- **seat-available / seat-selected:** haze squares; selected seats light primary red. Unavailable seats are a `rule`-colored outline only.
- **ticket-summary:** a stage panel like a printed ticket stub: line items, dates and prices in mono; tier names and the one-line footnote in Instrument Sans ash; a 1px dashed rule divider running edge to edge (never brass); total or date in white `stat` (3.5rem for the date on event detail). Padding 40px (24px on mobile). The page's primary button sits inside the panel under the total.
- **input:** ink fill, 1px `rule` border, mono values in ash (bone while focused), uppercase Jura label above. Focus turns the border signal red. Dates and times are typed mono text ("Sat, Apr 18, 2026", "15:00", 24-hour), never native pickers. Checkboxes are a 20px square with a 1px rule outline; textareas have no resize grip.
- **status-confirmed:** a small success-green label or ✓ with a dot, used for confirmed bookings (confirmation, My bookings, booking detail, admin bookings), ENQUIRY SENT, ON SALE, finished editor steps and passed ready-check lines.
- **vip-label:** a brass `label` used only on VIP screens ("YOUR NIGHT · SAT, APR 18 /", "VIP LANE · 01 TICKETS"), on ink or stage. The VIP pass uses the same brass for its strap, 1px border and divider. VIP tiers on the event page and in the admin tier editor are not marked in brass; they use the normal ash meta line and the grey outlined tier-type tag.
- **footer:** bone headings over ash links (26px link pitch, first link 26px under the heading). Desktop: VISIT, TICKETS, COMPANY packed at x 64 / 273 / 473 and NEWSLETTER at x 956. The newsletter input (placeholder "EMAIL ADDRESS", never prefilled) and an outlined JOIN (200px) form one 48px bar with no gap. Bottom row: "© 2026 HOLLOW HALL" left, mono "N° 0322" right. Mobile: VISIT and TICKETS side by side, COMPANY below, input and JOIN on one row. Booking-flow pages (VIP tickets, checkout, payment) have no footer.

**Motion:** slow and stage-like. Light fades in (300–500ms, ease-out); hollow display words draw their stroke in once on first view (600ms); everything else is still. Respect `prefers-reduced-motion` by disabling the stroke draw and fades.

## Do's and Don'ts

**Do**
- Use red for the one primary action, chips, on-toggles, selected/active markers and the hero light. Small red text and icons (links like CHANGE, NOT YOU?, ENQUIRE →, FAQ "+", step numerals, alerts) are always signal.
- Use brass only on VIP screens: the pass, VIP labels, the hold dot and the selected VIP row line, and the nav-bar VIP item.
- Set hero titles and confirmation words hollow; set every other page title solid white at `headline` size, as drawn in Figma.
- Set every date, time, seat and price in DM Mono with tabular numbers.
- Leave large areas of empty ink between sections; treat space as material.
- Check every screen at 100% zoom for alignment, consistent 1px hairlines and even gaps. The identity depends on the finish looking expert and deliberate.

**Don't**
- Don't use rounded corners, drop shadows, gradients between hues or pure #000.
- Don't use the base red (#E21638) for small text on dark; use signal.
- Don't add accent colors beyond brass, don't use brass outside the VIP screens (except the nav-bar VIP item) or on buttons, and don't color-code categories; use labels.
- Don't write paragraphs in display or label fonts, or set Big Shoulders below 2.25rem (the header wordmark is the only exception).
- Don't let anything overlap except the planned hero title crossing and small marks placed on a photo: chips and tags, the hero label, the photo credit, the back link on the VIP hero, the pick title with its arrow, and the sign-in photo title.
- Don't put two red buttons in the same viewport.
- Don't use the red duotone below the hero, put more than one faded-colour image on a screen, or set hollow type on a colour photo. The one exception is the admin cover-photo block, which shows the organiser's upload next to small labelled previews of the three looks.
