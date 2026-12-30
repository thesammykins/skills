const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

// The deck's engine calls `window.sendToAgent` on Submit. This one asks the plugin and waits for the
// answer. It also reports the deck's height so the block fits it and never needs a scroll bar.
const BRIDGE = `<style>html { overflow: hidden; }</style><script>window.sendToAgent = (text) => new Promise((ok, no) => {
    const id = Math.random().toString(36).slice(2);
    const on = (e) => { if (e.detail?.id === id) end(e.detail.ok ? ok : no); };
    const end = (f) => { window.removeEventListener("opencode:message", on); clearTimeout(timer); f(); };
    const timer = setTimeout(() => end(no), 3000);
    window.addEventListener("opencode:message", on);
    window.opencode.postMessage({ id, text });
});
addEventListener("load", () => {
    const deck = document.getElementById("sc");
    // The app can add \`window.opencode\` after the page has loaded.
    const report = () => window.opencode ? window.opencode.postMessage({ height: deck.offsetHeight }) : setTimeout(report, 50);
    new ResizeObserver(report).observe(deck);
});</script>`;
const FENCE = "swipe-review";
const DECK_HEIGHT = 640;

module.exports = plugin.defineWindow((ctx) => {
    const Embeds = ctx.GetService("Embeds");
    const Composer = ctx.GetService("Composer");
    const Workspace = ctx.GetService("Workspace");
    const changed = ctx.CreateSignal();
    /** Block text to its deck. `embed` is empty while it loads. */
    const decks = new Map();

    async function open(path) {
        const file = await Workspace.ReadFileAsync(path);
        if (file.text == null) throw new Error(`Could not read ${path}: ${file.error || "unknown error"}. The deck must be inside the project folder.`);
        if (!file.text.includes('id="sc"')) throw new Error("That is not a built deck. Run `deck.mjs build cards.html deck.html` and pass deck.html.");
        return Embeds.CreateAsync({ html: file.text.replace('<meta charset="utf-8">', (m) => m + BRIDGE), height: DECK_HEIGHT });
    }

    // A deck from before a restart loads again from its file when its message is drawn.
    function deckFor(code) {
        const known = decks.get(code);
        if (known) return known;
        const deck = { embed: "", error: "", height: DECK_HEIGHT };
        decks.set(code, deck);
        task.spawn(async () => {
            try {
                deck.embed = await open(code.replace(/ #\w+$/, ""));
            } catch {
                deck.error = "This review deck is no longer in the project.";
            }
            changed.Fire();
        });
        return deck;
    }

    // Sends the text as a note of its own, so whatever the user has typed stays in the message box.
    // `SendAttachment` needs the `server-write` capability. Plugins loaded with `--plugin-dir` skip that check.
    function send(text) {
        const note = Composer.AttachNote({ title: "Swipe review", text });
        if (note == null) return false;
        if (Composer.SendAttachment(note)) return true;
        Composer.DetachAttachment(note);
        return false;
    }

    ctx.AddCodeBlock({
        id: "deck",
        languages: [FENCE],
        render: (view, props) => {
            const code = props.code.trim();
            // While the reply streams, the path may still be half written.
            if (props.streaming && !decks.has(code)) return ui.box({ w: "full", h: DECK_HEIGHT });
            const deck = deckFor(code);
            return view.Memo(code, `${changed.Version()}`, () =>
                deck.error
                    ? ui.text(deck.error, { color: "text-weak" })
                    : ui.box({ w: "full", h: deck.height }, deck.embed ? [ui.embed({ embed: deck.embed, w: "full", h: "full", label: "Swipe review" })] : [])
            );
        },
    });

    Embeds.Message.Connect((embed, message) => {
        const deck = [...decks.values()].find((d) => d.embed === embed);
        if (!deck) return;
        if (typeof message?.height === "number" && message.height > 0 && message.height !== deck.height) {
            deck.height = message.height;
            changed.Fire();
        }
        if (typeof message?.id !== "string" || typeof message.text !== "string") return;
        Embeds.PostMessage(embed, { id: message.id, ok: send(message.text) });
    });

    ctx.AddMcpTool({
        // The app lists plugin tools without the plugin id, so the name has to be unique on its own.
        name: "swipe_review_show",
        description:
            "Shows a built swipe-card review deck (deck.html from the reviewing-ux-with-swipe-cards skill) to the user inside your reply. Use it instead of `deck.mjs review` or a browser tab. It returns a code block: copy that block into your reply unchanged, then end your turn. The user swipes and presses Submit, which sends their choices as their next message.",
        inputSchema: {
            type: "object",
            properties: { path: { type: "string", description: "Path of the built deck.html, inside the project folder." } },
            required: ["path"],
        },
        call: async (args) => {
            if (!Embeds.Available()) throw new Error("This build of OpenCode cannot show web pages. Use `deck.mjs review` instead.");
            const embed = await open(args.path);
            const code = `${args.path} #${Date.now().toString(36)}`;
            decks.set(code, { embed, error: "", height: DECK_HEIGHT });
            return `The deck appears where you put this block. Copy it into your reply unchanged, then end your turn:\n\n\`\`\`${FENCE}\n${code}\n\`\`\``;
        },
    });
});
