---
name: reviewing-ux-with-swipe-cards
description: Gets the user's sign-off on a UX change before production UI is written, with a Tinder-style deck of swipe cards or, in Amp, a working inline mock for major changes. Use before building or changing any user-facing UI, or when asked for a UX review, design options, mockups to choose between, or sign-off on a look, layout, animation or interaction. Not for backend work, bug fixes that restore the intended look, or QA of a finished app.
---

# Reviewing UX with swipe cards

## Choose a deck or a working mock

If you have Amp's `artifact` tool, choose by what the user needs in order to decide:

- **They need to try it: build a working mock.** This covers a new screen or flow, a redesign, several parts that work together, and any change to how people do something, such as dragging, navigating, filtering, editing, or opening and closing a panel. Read `reference/working-mock.md` and follow it instead of the steps below.
- **A picture settles it: build a swipe deck.** This covers small changes, such as wording, an icon, a colour, spacing, or where one button sits.

When a change has both, build the mock. Without the `artifact` tool, build a deck.

## Build a deck

You write only the cards. The bundled engine supplies the stack, swiping, KEEP and NOPE stamps, buttons, arrow keys, undo, Nope notes, summary and Submit. Never write or edit those parts: hand-written decks broke when shown.

### Steps

1. List the decisions that change what gets built. Keep the 3 to 6 that matter most and state the rest as assumptions in your reply. Split compound ones: "dim the page" and "block clicks" are two cards. Start with whether to make the change at all, unless the user already decided that. All the Keeps together must describe one design that works: "the page stays clickable" and "clicking outside closes it" cannot both be kept.
2. Read `templates/cards.html`, then write your own `cards.html` in the same form.
3. Run `node <skill>/scripts/deck.mjs build cards.html deck.html`. It inlines media, checks every card, and saves screenshots. Fix each ✗ and run it again.
4. Look at every screenshot. Can someone who has not read your code tell what they are voting on in two seconds? Fix the card if not.
5. Show the deck, using "Show it and get the choices" below.
6. Say in your reply what you assumed, and that no production UI gets built until the choices come back. Then wait for them.
7. When the choices arrive, build the kept cards faithfully and act on the Nope notes. A Keep on a detail of a noped change is a preference if that change comes back, not approval to build it. Ask only about what a swipe could not settle.

## Show it and get the choices

Use the first that fits your tools. Never paste the cards into your reply instead.

- **You have a `swipe_review_show` tool**, from the OpenCode plugin (`tools.rune.swipe_review_show({ path })`). Build the deck inside the project folder, call the tool with its path, and copy the code block it returns into your reply unchanged. The deck appears there. End your turn: Submit sends the choices as the user's next message.
- **You have Amp's `artifact` tool.** Publish `deck.html` with `kind: "visual"` and `content_path`, and embed it in your reply as `![Name](URL)`. Submit puts the choices in the message box.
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
	data-nope="open it in the bottom-left corner">
	<div class="window">…the app, drawn or as an <img>…</div>
</section>
```

- `data-title` says what gets built on Keep, as a statement. `data-nope` says what gets built instead. "Fill the width on phones" with "keep the centred dialog" is clear. "On phones, keep the centred dialog?" is not, because Keep meant the other option.
- Keep is always your recommendation. For A versus B, make A the title and B the nope.
- `data-size` is width x height, up to 720x540. Pick the shape that suits the picture: tall for one panel or a phone, wide for a full desktop page. Text on a wide card shrinks on phones.
- The bottom 112px holds the title, so a 400x500 card has a 400x388 scene.
- The user votes on every card, even after a Nope, so each one must make sense without the others.

## Draw the scene

- Show the real app when you can run it: screenshot it and use the image. Otherwise draw it in HTML with believable content, in the app's own colours. Use `painter`, if you have it, for illustrations and icons.
- Every card gets a colourful backdrop. `class="window"` floats an app window on it. Fill the window; do not leave most of it blank. An `<img>` placed directly in the section fills the scene edge to edge.
- Crop in until the part being voted on is large. A whole page at thumbnail size cannot be judged.
- Put `data-vote="Short label"` on the element being voted on. It gets a yellow outline and label, and the rest dims. Add `data-dim="off"` when dimming would mislead, such as a vote about the page background, or on a live demo.
- Show the Nope too, marked `data-alt="Short label"`: a dashed outline where it would sit, or a second panel beside or below. Every still needs one. Without it, "compact" and "centred" have nothing to be judged against.
- Use one `data-vote` per card. The engine puts each label in clear space and draws a line to it when needed. Leave an empty 24px strip near each marked element: the build fails if a label covers text.
- Write normal CSS layout. Do not measure elements when the page loads: the app showing the deck can load it while it is hidden, and every measurement is then 0.

## Choose still, clip or live demo

| The vote is about | Use |
|---|---|
| How it looks: layout, copy, colour, icons | A still. This is the default. |
| Motion you only watch: a slide-in, a loading state | A looping clip |
| How it responds to you: drag, hover, typing, resizing | A live demo |
| A value worth tuning: speed, spacing, size | A live demo with one slider |

Clip: write the scene with CSS `@keyframes … infinite`, including a pause at each end, then run `node <skill>/scripts/deck.mjs record scene.html slide.webp --size 400x388 --ms 2400`. Use the result as `<img src="slide.webp">`. Its classes and `data-vote` work in the recorded scene too.

Live demo: put the working part in an element with `data-live`. Dragging in it never swipes the card, and arrow keys stay with it until a click outside. One interaction per card, and the card must make sense before anyone touches it.

- Reorderable list: `<div data-live data-sortable data-handle=".grip">` with the rows as direct children. Leave out `data-handle` to drag anywhere on a row. No script needed.
- Slider: `<label class="tune">Slide time<input type="range" min="100" max="500" step="20" value="240" data-tune="Slide time" data-unit=" ms"></label>` inside `data-live`. The chosen value goes in the Submit text, so leave numbers out of the title: "Size the illustration to the height you set". Listen for `input` and replay the effect so the change is visible.
- Anything else: add a `<script>{ … }</script>` after the cards.

Outside Amp, build a full clickable prototype only when the decision needs a walk through a whole flow, and say why.
