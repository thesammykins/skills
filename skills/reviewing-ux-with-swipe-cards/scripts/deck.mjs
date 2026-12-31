#!/usr/bin/env node
// Builds and checks a swipe-card deck, and records looping clips. Needs Node 22+, Chrome, and ffmpeg for `record`.
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const HELP = `Usage:
  deck.mjs build <cards.html> <deck.html> [--mode visual|page] [--layout auto|stack|split|grid]
      Inline media, add the deck engine, check every card in Chrome, and save
      one screenshot per card to <deck>-shots/. Exits 1 and lists each problem.
      Use --mode page for complex visualisations, diffs, or >6 cards (for Amp kind: "pages").
  deck.mjs review <deck.html> [--open no] [--port 0]
      Serve the deck on this computer, open it in the default browser, and wait
      for Submit. Then print the choices, save them to <deck>-choices.txt, and
      exit. --open no only prints the address, for an in-app browser.
  deck.mjs record <scene.html> <clip.webp> [--size 400x388] [--ms 2400] [--fps 15] [--scale 1.5]
      Record a page's CSS animations as a looping WebP. --size is the card size
      minus 112px of height. --ms is one full loop.
Set CHROME to a Chrome or Chromium binary if it is not found.`;

const ENGINE = path.join(import.meta.dirname, '../templates/engine.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => { console.error(msg); process.exit(1); };

function chromePath() {
	const dir = path.join(os.homedir(), '.agent-browser/browsers');
	const own = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => d.startsWith('chrome-')).sort().map((d) => path.join(dir, d, 'chrome')) : [];
	const found = [process.env.CHROME, ...own.reverse(), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => p && fs.existsSync(p));
	return found || fail('Chrome not found. Install Chrome or Chromium, or set CHROME to its path.');
}

async function withPage(fn) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
	const chrome = spawn(chromePath(), ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });
	try {
		const portFile = path.join(dir, 'DevToolsActivePort');
		for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
		await sleep(100);
		const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
		const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
		const ws = new WebSocket(target.webSocketDebuggerUrl);
		await new Promise((r) => { ws.onopen = r; });
		let id = 0; const waiting = new Map(), errors = [];
		ws.onmessage = ({ data }) => {
			const m = JSON.parse(data);
			if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
			waiting.get(m.id)?.(m);
		};
		const send = (method, params = {}) => new Promise((ok, no) => { const n = ++id; waiting.set(n, (m) => { waiting.delete(n); m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
		const run = async (expression) => {
			const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
			if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
			return r.result.value;
		};
		const size = (width, height, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
		const shot = async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
		await send('Runtime.enable'); await send('Page.enable');
		return await fn({ send, run, size, shot, errors });
	} finally { chrome.kill('SIGKILL'); await sleep(200); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}

const MIME = { '.webp': 'image/webp', '.gif': 'image/gif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
const inline = (html, dir) => html.replace(/(src=["']|url\(["']?)(?!data:|#|https?:)([^"')]+)/g, (all, pre, ref) => {
	const file = path.resolve(dir, ref), type = MIME[path.extname(file).toLowerCase()];
	if (!type) return all;
	if (!fs.existsSync(file)) fail(`Missing media: ${ref} (looked in ${file})`);
	return `${pre}data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
});

function assemble(src, opt = {}) {
	const raw = fs.readFileSync(src, 'utf8'), problems = [];
	if (opt.mode && !['visual', 'page'].includes(opt.mode)) fail(`Invalid --mode "${opt.mode}".\n\n${HELP}`);
	if (opt.layout && !['auto', 'stack', 'split', 'grid'].includes(opt.layout)) fail(`Invalid --layout "${opt.layout}".\n\n${HELP}`);
	const mode = opt.mode || 'visual';
	const layout = opt.layout || 'auto';
	const title = raw.match(/<title>([^<]+)<\/title>/)?.[1].trim();
	if (!title) problems.push('Add a <title>: the short deck name.');
	const scripts = [];
	const cards = raw.replace(/<title>[^<]*<\/title>/, '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (s) => { scripts.push(s); return ''; });
	const tags = [...cards.matchAll(/<section\b[^>]*>/g)].map((m) => m[0]);
	const attr = (tag, name) => tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`))?.slice(1).find((v) => v !== undefined)?.trim();
	const ids = tags.map((t) => attr(t, 'id'));
	if (!tags.length) problems.push('No cards. Each card is <section id data-title data-nope>.');
	const maxCards = mode === 'page' ? 12 : 6;
	if (tags.length > maxCards) problems.push(`${tags.length} cards. Cut to ${maxCards} or fewer${mode === 'visual' ? ' (or build with --mode page for a larger decision queue)' : ''}: keep the decisions that matter most, and list the rest as assumptions in your reply.`);
	tags.forEach((t, i) => {
		const name = `Card ${i + 1}`, head = attr(t, 'data-title'), nope = attr(t, 'data-nope');
		const rawSize = (attr(t, 'data-size') || '400x500').toLowerCase();
		if (!ids[i]) problems.push(`${name}: add an id.`);
		if (!head) problems.push(`${name}: add data-title, what gets built on Keep.`);
		else if (/\?|\bor\b|\bvs\b/i.test(head) || /^(which|what|where|how|should|does|is|do)\b/i.test(head)) problems.push(`${name}: "${head}" is a question. Write what gets built on Keep, such as "Fill the width on phones".`);
		if (!nope) problems.push(`${name}: add data-nope, what gets built instead.`);
		if (rawSize !== 'fluid') {
			const [w, h] = rawSize.split('x').map(Number);
			const maxW = mode === 'page' ? 960 : 720, maxH = mode === 'page' ? 680 : 540;
			if (!(w >= 300 && w <= maxW && h >= 320 && h <= maxH)) problems.push(`${name}: data-size must be "fluid" or 300-${maxW} wide and 320-${maxH} tall.`);
		}
	});
	if (/\d(d|s|l)?vh\b/.test(raw)) problems.push('Remove vh units. The thread frame has no fixed height, so they collapse.');
	const meta = `<meta name="sc-mode" content="${mode}"><meta name="sc-layout" content="${layout}">`;
	const html = fs.readFileSync(ENGINE, 'utf8')
		.replaceAll('{{TITLE}}', () => title || '')
		.replace('{{META}}', () => meta)
		.replace('{{CARDS}}', () => cards)
		.replace('{{SCRIPTS}}', () => scripts.join('\n'));
	return { html: inline(html, path.dirname(path.resolve(src))), problems, count: tags.length, mode, layout };
}

// Runs in the frame that holds the deck: describes the top card.
const INSPECT = `(() => {
	const w = document.getElementById('f').contentWindow, d = w.document, top = d.querySelector('.sc-top');
	if (!top) return null;
	const scene = top.querySelector('.sc-scene'), S = scene.getBoundingClientRect(), texts = [];
	const moving = d.getAnimations().map((a) => a.effect.target);
	const walk = d.createTreeWalker(top, 4);
	while (walk.nextNode()) {
		const n = walk.currentNode; if (!n.data.trim() || n.parentElement.closest('.sc-stamp, .sc-tags, .sc-gfoot, style, [hidden]') || moving.some((m) => m?.contains(n))) continue;
		const g = d.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect();
		const hit = n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true });
		if (hit && r.width && r.height && r.top < S.bottom) texts.push({ t: n.data.trim().slice(0, 30), x: r.x, y: r.y, w: r.width, h: r.height, el: n.parentElement });
	}
	const piles = [];
	for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
		const a = texts[i], b = texts[j];
		const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
		if (ox > 4 && oy > Math.min(a.h, b.h) * .6 && a.el.offsetParent === b.el.offsetParent) piles.push(a.t + ' / ' + b.t);
	}
	const votes = [...top.querySelectorAll('[data-vote]')].filter((e) => !e.closest('[hidden]')).map((e) => { const r = e.getBoundingClientRect(); return { name: e.dataset.vote, tag: e.tagName, size: r.width * r.height, inside: r.right > S.left + 8 && r.left < S.right - 8 && r.bottom > S.top + 8 && r.top < S.bottom - 8 }; });
	const busy = w.eval('swipeTags').busy(scene), rel = w.eval('swipeTags').rel(scene), covered = [];
	for (const e of scene.querySelectorAll('.sc-tag')) { const a = rel(e.getBoundingClientRect()); if (busy.some((q) => Math.min(a.r, q.r) - Math.max(a.l, q.l) > .5 && Math.min(a.b, q.b) - Math.max(a.t, q.t) > .5)) covered.push(e.textContent); }
	const cap = top.querySelector('.sc-cap'), capVisible = cap && cap.checkVisibility({ opacityProperty: true });
	const capOver = capVisible ? cap.scrollHeight > cap.clientHeight + 2 : false;
	return { title: top.dataset.title, view: d.getElementById('sc').dataset.view, variants: [...top.querySelectorAll('.sc-vbar button')].map((b) => b.dataset.v), geo: texts.map((t) => [t.t, Math.round(t.x), Math.round(t.y)]), piles, votes, covered, capOver, height: d.getElementById('sc').offsetHeight, wide: Math.max(d.documentElement.scrollWidth - w.innerWidth, scene.scrollWidth - scene.clientWidth), area: S.width * S.height, empty: !scene.querySelector('img, svg, canvas, video') && !texts.some((t) => scene.contains(t.el)), alt: !!top.querySelector('[data-alt], [data-live], [data-variant], .sc-scene img'), tuned: !!top.querySelector('[data-tune]'), controls: [...top.querySelectorAll('input, [data-sortable]')].filter((e) => !e.closest('[data-live]') && !e.closest('.sc-gfoot')).length };
})()`;

async function build(src, out, opt = {}) {
	const { html, problems, count, mode, layout } = assemble(src, opt);
	if (problems.length) fail(problems.map((p) => '✗ ' + p).join('\n'));
	if (html.length > 524288) console.error(`! The deck is ${html.length} characters. Amp publishes at most 524288, so in Amp record clips again with --scale 1.25, --fps 12 or a shorter --ms, or shrink the images.`);
	fs.writeFileSync(out, html);
	const shots = out.replace(/\.html?$/, '') + '-shots';
	fs.rmSync(shots, { recursive: true, force: true }); fs.mkdirSync(shots, { recursive: true });
	const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/deck' ? html : '<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:760px;display:block}</style><iframe id="f"></iframe>'); });
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const found = new Set();
	const deskW = mode === 'page' ? 1040 : 760;
	const maxH = mode === 'page' ? 920 : 700;
	try {
		await withPage(async ({ send, run, size, shot, errors }) => {
			const seen = {};
			for (const [m, width] of [['shown', deskW], ['hidden', deskW], ['phone', 360]]) {
				const snap = async (file) => {
					const h = Math.min(4000, Math.max(400, (await run(`document.getElementById('f').contentDocument.getElementById('sc').offsetHeight`)) || 760));
					await size(width, h, 2);
					await run(`document.getElementById('f').style.height = '${h}px'`);
					await sleep(60);
					await shot(file);
				};
				await size(width, 760, 2);
				await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }); await sleep(300);
				await run(`new Promise(r => { const f = document.getElementById('f'); f.style.display = '${m === 'hidden' ? 'none' : 'block'}'; f.onload = () => setTimeout(r, 400); f.src = '/deck'; })`);
				await run(`document.getElementById('f').style.display = 'block'`); await sleep(400);
				const initialView = await run(`document.getElementById('f').contentDocument.getElementById('sc').dataset.view`);
				if (initialView === 'grid') {
					const wide = await run(`document.getElementById('f').contentDocument.documentElement.scrollWidth - document.getElementById('f').contentWindow.innerWidth`);
					if (wide > 1) found.add(`Grid view scrolls sideways at ${width}px wide.`);
					if (m === 'shown') await snap(path.join(shots, 'grid.png'));
					await run(`document.getElementById('f').contentDocument.querySelector('#sc-views button[data-layout="split"]')?.click()`); await sleep(300);
				}
				seen[m] = [];
				for (let i = 0; i < count; i++) {
					const c = await run(INSPECT); if (!c) break;
					seen[m].push(c);
					const at = `Card ${i + 1} "${c.title}"`;
					if (m === 'shown') {
						await snap(path.join(shots, `card${i + 1}.png`));
						if (!c.votes.length) found.add(`${at}: mark the element being voted on with data-vote="Short label".`);
						for (const v of c.votes) {
							if (!v.size || !v.inside) found.add(`${at}: "${v.name}" is outside the visible part of the card.`);
						}
						if (c.votes.length > 1) found.add(`${at}: use one data-vote per card. Wrap the parts in one element, or split the card.`);
						if (!c.alt) found.add(`${at}: show what Nope looks like and mark it data-alt="Short label", as an outline in place or as a second panel. A vote needs both options in view.`);
						if (c.tuned && /\d/.test(c.title)) found.add(`${at}: the slider sets the value, so take the number out of data-title.`);
						if (c.empty) found.add(`${at}: the scene is empty.`);
						if (c.capOver) found.add(`${at}: the title and Nope text do not fit. Shorten them.`);
						if (c.controls) found.add(`${at}: put the slider or sortable list inside an element with data-live, or using it will swipe the card.`);
					}
					if (c.height > maxH) found.add(`${at}: the deck is ${c.height}px tall at ${width}px wide. The limit is ${maxH}.`);
					if (c.wide > 1) found.add(`${at}: the page scrolls sideways at ${width}px wide.`);
					for (const n of c.covered) found.add(`${at}: the label "${n}" covers text or an icon. Leave a clear 24px strip near what it marks, or shorten it.`);
					for (const p of c.piles) found.add(`${at}: text overlaps${m === 'hidden' ? ' when the frame is hidden at load' : ''}: ${p}`);
					if (m === 'hidden') {
						const was = seen.shown[i], moved = was.geo.filter((g, n) => !c.geo[n] || Math.abs(c.geo[n][1] - g[1]) > 4 || Math.abs(c.geo[n][2] - g[2]) > 4).length;
						if (moved) found.add(`${at}: ${moved} pieces of text land in a different place when the frame is hidden at load. Do not measure elements at load; use normal CSS layout.`);
					}
					if (m !== 'hidden' && c.variants.length > 1) {
						for (let vi = 1; vi < c.variants.length; vi++) {
							const vname = c.variants[vi];
							await run(`(() => { const d = document.getElementById('f').contentDocument, v = ${JSON.stringify(vname)}; const b = [...d.querySelectorAll('#sc-rail-variants button, .sc-top .sc-vbar button')].find((x) => x.dataset.v === v); b?.click(); })()`);
							await sleep(250);
							const vc = await run(INSPECT);
							if (vc) {
								if (m === 'shown') await snap(path.join(shots, `card${i + 1}-v${vi + 1}.png`));
								const vat = `${at} [${vname}]`;
								if (m === 'shown' && !vc.votes.length) found.add(`${vat}: mark the element being voted on with data-vote="Short label".`);
								for (const v of vc.votes) if (!v.size || !v.inside) found.add(`${vat}: "${v.name}" is outside the visible part of the card.`);
								if (vc.votes.length > 1) found.add(`${vat}: use one data-vote per variant panel.`);
								if (vc.height > maxH) found.add(`${vat}: the deck is ${vc.height}px tall at ${width}px wide. The limit is ${maxH}.`);
								if (vc.wide > 1) found.add(`${vat}: the page scrolls sideways at ${width}px wide.`);
								for (const n of vc.covered) found.add(`${vat}: the label "${n}" covers text or an icon.`);
								for (const p of vc.piles) found.add(`${vat}: text overlaps: ${p}`);
							}
						}
					}
					await run(`document.getElementById('f').contentDocument.getElementById('sc-yes').click()`); await sleep(420);
				}
				if (m === 'shown') await snap(path.join(shots, 'summary.png'));
			}
			for (const e of errors) found.add('Script error: ' + e.split('\n')[0]);
			if (seen.shown.length !== count) found.add(`Only ${seen.shown.length} of ${count} cards appeared.`);
		});
	} finally { server.close(); }
	const kb = Math.round(fs.statSync(out).size / 1024);
	if (found.size) fail([...found].map((p) => '✗ ' + p).join('\n') + `\nScreenshots: ${shots}`);
	console.log(`✓ ${count} cards (${mode}/${layout}), ${kb} KB: ${out}\nScreenshots to look at: ${shots}`);
}

async function review(src, opt) {
	// The random path keeps other web pages from posting an answer.
	const base = '/' + randomUUID(), out = src.replace(/\.html?$/, '') + '-choices.txt';
	const html = fs.readFileSync(src, 'utf8').replace(/<meta charset="utf-8">/, (m) => `${m}<meta name="sc-reply" content="${base}/choices">`);
	const choices = await new Promise((done, no) => {
		const server = http.createServer((q, r) => {
			if (q.method === 'GET' && q.url === base + '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end(html); }
			if (q.method !== 'POST' || q.url !== base + '/choices') { r.statusCode = 404; return r.end(); }
			let body = ''; q.setEncoding('utf8');
			q.on('data', (d) => { body += d; if (body.length > 1e6) q.destroy(); });
			q.on('end', () => { r.end('ok', () => { server.close(); server.closeAllConnections(); done(body); }); });
		});
		server.on('error', no);
		server.listen(+(opt.port || 0), '127.0.0.1', () => {
			const url = `http://localhost:${server.address().port}${base}/`;
			console.log(`Deck: ${url}\nWaiting for Submit.`);
			if (opt.open === 'no') return;
			const [cmd, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
			spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Could not open a browser. Give the user the address above.')).unref();
		});
	});
	fs.writeFileSync(out, choices + '\n');
	console.log(`\n${choices}\n\nSaved to ${out}`);
}

async function record(src, out, opt) {
	const [w, h] = (opt.size || '400x388').split('x').map(Number), ms = +(opt.ms || 2400), fps = +(opt.fps || 15), n = Math.round(ms * fps / 1000);
	if (!(w && h && n > 1)) fail(HELP);
	const css = fs.readFileSync(ENGINE, 'utf8').match(/<style>[\s\S]*?<\/style>/)[0], tags = fs.readFileSync(ENGINE, 'utf8').match(/<script id="sc-place">[\s\S]*?<\/script>/)[0];
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-'));
	const page = path.join(dir, 'scene.html');
	fs.writeFileSync(page, `<!doctype html><meta charset="utf-8">${css}<style>body{width:${w}px;height:${h}px;overflow:hidden;position:relative;font:14px/20px system-ui,sans-serif}</style>` + inline(fs.readFileSync(src, 'utf8'), path.dirname(path.resolve(src))) + tags);
	await withPage(async ({ send, run, size, shot }) => {
		await size(w, h, +(opt.scale || 1.5));
		await send('Page.navigate', { url: 'file://' + page }); await sleep(500);
		if (!await run('document.getAnimations().length')) fail('No CSS animations found in the scene. Use @keyframes with `infinite`; the recorder steps through them.');
		const seek = (i) => run(`document.getAnimations().forEach(a => { a.pause(); a.currentTime = ${i * ms / n}; }); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
		// Labels stay put for the whole clip, clear of the text in every frame.
		await run('window.busy = new Map(); window.marks = []');
		for (let i = 0; i < n; i++) {
			await seek(i);
			await run(`for (const q of swipeTags.busy(document.body)) busy.set(Object.values(q).map(Math.round).join(), q);
				swipeTags.marks(document.body).forEach((m, i) => { const area = (x) => x?.at ? (x.at.r - x.at.l) * (x.at.b - x.at.t) : 0; if (!marks[i] || area(m) >= area(marks[i])) marks[i] = m; });`);
		}
		await run('swipeTags.place(document.body, [...busy.values()], marks)');
		const covered = await run(`(() => { const rel = swipeTags.rel(document.body); return [...document.querySelectorAll('.sc-tag')].filter((e) => { const a = rel(e.getBoundingClientRect()); return [...busy.values()].some((q) => Math.min(a.r, q.r) - Math.max(a.l, q.l) > .5 && Math.min(a.b, q.b) - Math.max(a.t, q.t) > .5); }).map((e) => e.textContent); })()`);
		if (covered.length) fail(covered.map((c) => `✗ The label "${c}" covers text or an icon in some frames. Leave a clear 24px strip near what it marks, or shorten it.`).join('\n'));
		for (let i = 0; i < n; i++) {
			await seek(i);
			await shot(path.join(dir, `f${String(i).padStart(4, '0')}.png`));
		}
	});
	execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.png'), '-c:v', 'libwebp_anim', '-pix_fmt', 'bgra', '-lossless', '1', '-compression_level', '6', '-quality', '100', '-loop', '0', out], { stdio: 'inherit' });
	fs.rmSync(dir, { recursive: true, force: true });
	console.log(`✓ ${n} frames, ${Math.round(fs.statSync(out).size / 1024)} KB: ${out}`);
}

const [cmd, src, ...more] = process.argv.slice(2), [out, ...rest] = cmd === 'review' ? ['', ...more] : more;
if (cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(0); }
if (!['build', 'review', 'record'].includes(cmd) || !src || (!out && cmd !== 'review')) fail(HELP);
if (!fs.existsSync(src)) fail(`No such file: ${src}`);
const opt = {}; for (let i = 0; i < rest.length; i += 2) { if (!/^--[a-z-]+$/.test(rest[i]) || rest[i + 1] === undefined) fail(HELP); opt[rest[i].slice(2)] = rest[i + 1]; }
await (cmd === 'build' ? build(src, out, opt) : cmd === 'review' ? review(src, opt) : record(src, out, opt));
