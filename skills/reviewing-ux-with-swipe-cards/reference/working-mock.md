# Building a working mock in Amp

Use a working mock only when the user genuinely needs to try a multi-step flow, drag/type/filter across real controls, or test a major redesign before you build it. If discrete decisions, copy, layout, or single-component interactive cards can settle it, go back to `SKILL.md` and build a swipe deck instead. A picture or a looping clip of the flow does not count here: the user must be able to run the flow themselves.

1. Load `creating-artifacts` and read its `reference/views.md` and `reference/ui-explorations.md`. They cover the frame, layout and publishing.
2. Build one self-contained HTML page in the app's own colours, type and copy, taken from its code when you have it. Use believable content.
3. Put a switch above the mock with "Today" and the proposed version, plus up to two alternatives when there is a real choice. Open on the proposed version. Skip "Today" only when nothing exists yet. The only other text outside the mock is one short title, with no subtitle: put instructions, trade-offs, assumptions and rejected ideas in your reply.
4. Make every control on the changed path work, by mouse, touch and keyboard: open, close, drag, type, filter, save, undo. Leave out controls that do nothing. Add a switch for the state most likely to break the design, such as an empty list, an error or long text, and a Reset.
5. End with one button, "Use this version". It puts the version on screen, and any values the user set, in their message box, where they can add what they want changed. Use the code below.
6. Open the page in a browser and use it as the user would: every control, every version, and at 360px wide. Fix what breaks.
7. Publish it with `kind: "visual"` and embed it in your reply as `![Name](URL)`. Say in one or two sentences what to try and what you assumed, and that no production UI gets built until they answer.

When feedback arrives, change the same artifact and ask again. Once they approve a version, build it faithfully. If discrete details remain (look, copy, spacing, or single-component options), settle those with a swipe deck.

## Button code

```html
<button id="use" class="ui-btn primary">Use this version</button> <span id="use-msg" class="ui-muted" role="status"></span>
<script>{
const viaParent = (text) => new Promise((ok, no) => {
	const id = Math.random().toString(36).slice(2);
	const end = (f) => { removeEventListener('message', on); clearTimeout(timer); f(); };
	const on = (e) => { if (e.source === parent && e.data?.id === id) end(e.data.error || e.data.result?.isError ? no : ok); };
	const timer = setTimeout(() => end(no), 3000);
	addEventListener('message', on);
	parent.postMessage({ jsonrpc: '2.0', id, method: 'ui/message', params: { role: 'user', content: [{ type: 'text', text }] } }, '*');
});
document.getElementById('use').onclick = async () => {
	const text = `Use this version: ${currentVersion()}`; // write currentVersion(): the version's name and any values the user set
	const msg = document.getElementById('use-msg');
	try {
		if (window.amp?.draft) await amp.draft(text); else if (window.amp?.send) await amp.send(text); else await viaParent(text);
		msg.textContent = 'Added to your message box.';
	} catch { msg.textContent = `Couldn’t reach your message box. Reply with: ${text}`; }
};
}</script>
```
