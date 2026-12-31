---
name: reviewing-ux-with-swipe-cards
description: Gets the user's sign-off on a UX change before production UI is written, defaulting to a script-built Tinder-style swipe deck (with stills, clips, or interactive live demos) and using a working inline mock in Amp only for multi-step flows, drag/type/filter, or major redesigns. Use before building or changing any user-facing UI, or when asked for a UX review, design options, mockups to choose between, or sign-off on a look, layout, animation or interaction. Not for backend work, bug fixes that restore the intended look, or QA of a finished app.
---

# Reviewing UX with swipe cards

## Choose a swipe deck or a working mock

Default to a script-built swipe deck. Use a working mock in Amp only when the user must try the whole interaction to decide:

- **Choosing between discrete changes, fixes, copy, layout, or visual options: build a swipe deck.** This is the default, including when cards need a local interaction (toggling a state, hovering, dragging a list, tuning a slider, or comparing before and after inside `data-live`). Never hand-write a deck or swap a deck for a list, screenshots, or a clip.
- **Trying a multi-step flow, dragging/typing/filtering across real controls, or testing a major redesign: build a working mock.** Use this only when you have Amp's `artifact` tool and the pieces interact across steps or screens in a way independent cards cannot settle. Read `reference/working-mock.md` and follow it instead of the steps below.

When a change mixes discrete decisions with local interactions, stay in a swipe deck and put each interaction in a `data-live` card. Without the `artifact` tool, always build a swipe deck.

## Build a deck

You write only the cards. The bundled engine supplies the quiet Amp-native chrome (Stack, Split, and Grid layouts), swiping, KEEP and NOPE stamps, Nope variant pills and "Needs rethink", in-card variant switching, arrow and number keys, undo, haptics, summary, and Submit. Never write or edit those parts: hand-written decks broke when shown.

### Steps

1. List the decisions that change what gets built. Keep the 3 to 6 that matter most for an inline visual (up to 12 with `--mode page`) and state the rest as assumptions in your reply. Split compound ones: "dim the page" and "block clicks" are two cards. Start with whether to make the change at all, unless the user already decided that. All the Keeps together must describe one design that works: "the page stays clickable" and "clicking outside closes it" cannot both be kept.
2. Read `templates/cards.html`, then write your own `cards.html` in the same form.
3. Run `node <skill>/scripts/deck.mjs build cards.html deck.html` (add `--mode page` for complex visualisations, wide fluid stages, or 7–12 card queues; optionally `--layout stack|split|grid`). It inlines media, checks every card, and saves screenshots. Fix each ✗ and run it again.
4. Look at every screenshot. Can someone who has not read your code tell what they are voting on in two seconds? Fix the card if not.
5. Show the deck, using "Show it and get the choices" below.
6. Say in your reply what you assumed, and that no production UI gets built until the choices come back. Then wait for them.
7. When the choices arrive, build the kept cards faithfully (honouring any `[variant: ...]` and tuned slider values), apply any chosen Nope alternative, and leave `RETHINK` items unbuilt until you propose a new option. A Keep on a detail of a noped change is a preference if that change comes back, not approval to build it. Ask only about what a swipe could not settle.

## Show it and get the choices

Use the first that fits your tools. Never paste the cards into your reply instead.

- **You have a `swipe_review_show` tool**, from the OpenCode plugin (`tools.rune.swipe_review_show({ path })`). Build the deck inside the project folder, call the tool with its path, and copy the code block it returns into your reply unchanged. The deck appears there. End your turn: Submit sends the choices as the user's next message.
- **You have Amp's `artifact` tool.** Publish `deck.html` with `kind: "visual"` (or `kind: "pages"` when built with `--mode page` if the `artifact` tool offers `pages`, otherwise `kind: "visual"`) and `content_path`, and embed it in your reply as `![Name](URL)`. Submit puts the choices in the message box.
- **You have a browser the user can see inside your app**, such as `tools.browser` in OpenCode Desktop. Run `node <skill>/scripts/deck.mjs review deck.html --open no` as a background command, then open the address it prints in a new tab: `tools.browser.tabs.open({ url })`. In OpenCode Desktop, also offer the plugin, as described below.
- **Anything else with a shell.** Run `node <skill>/scripts/deck.mjs review deck.html` as a background command. It opens the user's own browser.

`review` exits when the user presses Submit, and its output is the choices. Let the background command tell you it finished; do not press the buttons yourself. If your shell has no background mode, give the command its longest timeout. If it stops before Submit, the deck offers Copy and the user pastes the choices.

### Set up the OpenCode Desktop plugin

The plugin shows decks inside the conversation and sends the choices straight to you. When you are in OpenCode Desktop and have no `swipe_review_show` tool, show the current deck in the browser as above, and ask in the same reply whether to install the plugin for next time. If the user says yes, run:

```bash
plugins="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}/plugins"
tmp="$(mktemp -d)"
git clone --depth 1 https://github.com/thesammykins/skills "$tmp" && mkdir -p "$plugins" && cp -R "$tmp/opencode-plugins/swipe-review" "$plugins/"
```

Then tell the user to restart OpenCode Desktop and choose Enable. The dialog lists two permissions: `embeds` draws the deck, and `server-write` sends the choices when they press Submit. If the `swipe-review` folder was already there, the plugin is probably waiting for that restart or Enable, or is turned off in Settings › Extensions › Plugins.

### If the deck cannot reach the user

If you work on a different computer from the user and none of these reach them, send them `deck.html`. Copy works there too.

## Write each card

```html
<section id="corner" data-size="400x500"
	data-title="Open Settings in the bottom-right corner"
	data-nope="open it in the bottom-left corner"
	data-alts="open it in the bottom-left corner | keep the centred modal">
	<div class="window">…the app, drawn or as an <img>…</div>
</section>
```

- `data-title` says what gets built on Keep, as a statement. `data-nope` says the default fallback on Nope. "Fill the width on phones" with "keep the centred dialog" is clear. "On phones, keep the centred dialog?" is not, because Keep meant the other option.
- Optional `data-alts="opt A | opt B | opt C"` supplies named fallback pills in the Nope sheet (pressing Nope also always offers **Needs rethink**, which emits `- RETHINK` so rejecting a card never forces the fallback).
- For 2–4 visual variants on one card (such as icon styles, palettes, or architecture diagrams), add sibling `<div data-variant="Label">` panels as direct children of the `<section>`, `.stage`, or `.window` (deeper ones do not get a switcher). The engine adds a variant switcher (`1`–`4` keys) and appends `[variant: Label]` to the card's result.
- Keep is always your recommendation. For A versus B, make A the title and B the nope.
- `data-size` is `fluid` (recommended for responsive cards, charts, diagrams, or diff proofs, since it reflows via CSS container queries instead of shrinking text on phones) or `WxH` (up to `720x540` in `visual` mode, `960x680` in `page` mode; `112px` of the declared height is reserved for chrome, so `400x500` gives a `400x388` scene). The caption sits cleanly below the scene (or in the side rail in Split view) rather than covering the scene.
- The user votes on every card, even after a Nope, so each one must make sense without the others.

## Draw the scene

- Give each card `creating-artifacts`-grade visual clarity: quiet, crisp layout, real copy from the app, one clear focus per scene, and legible type and contrast at 360px. Use the app's own colours and proportions from its code, with explicit CSS fallbacks for any Amp tokens so decks render cleanly outside Amp too.
- Show the real app when you can run it: screenshot it and use the image. Otherwise draw it in HTML or inline SVG with believable content, in the app's own colours. Use `painter`, if you have it, for illustrations and icons.
- Every card sits on a quiet neutral frame (`--sc-surface` with a hairline border). Use `class="window"` to float a mocked app window, `class="stage"` for fluid diagrams, charts, or proof comparisons, or an `<img>` directly in the section to fill edge to edge. Fill the scene; do not leave most of it blank.
- Crop in until the part being voted on is large. A whole page at thumbnail size cannot be judged.
- Put `data-vote="Short label"` on the element being voted on. It gets an amber outline and label, and the rest dims softly. Add `data-dim="off"` when dimming would mislead, such as a vote about the page background, a chart/diagram, or a live demo.
- Show the Nope too, marked `data-alt="Short label"`: a dashed outline where it would sit, or a second panel beside or below. Every still needs one. Without it, "compact" and "centred" have nothing to be judged against.
- Use one `data-vote` per card (or one per `data-variant` panel). The engine puts each label in clear space and draws a line to it when needed. Leave an empty 24px strip near each marked element: the build fails if a label covers text.
- Write normal CSS layout. Do not measure elements when the page loads: the app showing the deck can load it while it is hidden, and every measurement is then 0.

## Choose still, clip or live demo

Prefer an interactive `data-live` visualisation inside a card whenever trying a toggle, state, hover, drag, or parameter helps the user judge that single decision; a card with an interaction stays in the swipe deck instead of forcing a full working mock.

| The vote is about | Use |
|---|---|
| How it looks: layout, copy, colour, icons | A still (or a `data-live` toggle between states when switching in place is clearer) |
| Motion you only watch: a slide-in, a loading state | A looping clip, or a `data-live` replayable demo |
| How one component responds: toggleable states, hover/focus, tabs, expand/collapse, reorder, typing, resizing | A `data-live` interactive card |
| A value worth tuning: timing, spacing, density, size | A `data-live` card with one slider (`data-tune`) |

Clip: write the scene with CSS `@keyframes … infinite`, including a pause at each end, then run `node <skill>/scripts/deck.mjs record scene.html slide.webp --size 400x388 --ms 2400`. Use the result as `<img src="slide.webp">`. Its classes and `data-vote` work in the recorded scene too.

Live demo: put the interactive part in an element with `data-live` (and `data-dim="off"` on its `data-vote` element). Dragging, clicking buttons, or toggling inside `data-live` never swipes the card, and arrow keys stay with it until a click outside. Keep each card to one focused interaction, make it readable at rest before anyone touches it, and re-render state cleanly in place (no layout jumps or clipped controls at 360px).

- **Toggleable states / before-after / interactive visualisations**: put compact state buttons or segmented switches inside `data-live` (such as Proposed vs Today, Default vs Empty/Error, or Collapsed vs Open) and update the scene via a small `<script>{ … }</script>` after the cards.
- **Reorderable list**: `<div data-live data-sortable data-handle=".grip">` with the rows as direct children. Leave out `data-handle` to drag anywhere on a row. No script needed.
- **Slider**: `<label class="tune">Slide time<input type="range" min="100" max="500" step="20" value="240" data-tune="Slide time" data-unit=" ms"></label>` inside `data-live`. The chosen value goes in the Submit text, so leave numbers out of the title: "Size the illustration to the height you set". Listen for `input` and update or replay the effect so the change is visible immediately.
- **Custom interaction**: add a block-scoped `<script>{ … }</script>` after the cards (block scope prevents collisions with browser globals).

Outside Amp, build a full clickable prototype only when the decision needs a walk through a whole multi-step flow, and say why.
