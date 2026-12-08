// Dev check: does public content stay inside the centred 1920 px page column on wide screens?
//
// It starts `vite preview` (or uses --url), opens headless Chrome over the DevTools protocol and
// visits each route at each width. For every text, button, link, chip and input it checks that
// the box sits inside the column: left >= L and right <= width - L, where L is the side margin
// (64 px up to 1440 and from 1440 to 1920, (width - 1920) / 2 above that, 24 px on a 390 phone).
// Photos, hero art and full-width background bars are not measured. It also prints the centring
// gaps of the two-part blocks, the grid column counts and the image sizes.
//
// Needs a built app (`npm run build`) unless you pass --url. Not part of `npm test`.
//
//   node scripts/check-wide.mjs [--url http://localhost:5173] [--dist dist] [--out dir]
//       [--widths 1440,1920,2560,3840] [--routes /,/events] [--shots] [--menu] [--scrollbars]
//       [--eval 'js expression, printed for every route']
//   Scrollbars are hidden by default (like macOS); --scrollbars keeps the 15px classic bar.
//   CHROME_BIN=/path/to/chrome overrides the browser.
// Exit code: 0 nothing outside the column and every block centred, 1 a failure, 2 no browser.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const HEIGHT = 1440;
const CUSTOMER = { email: "kenneth@example.com", password: "demo1234" };
const ADMIN = { email: "admin@example.com", password: "demo1234" };
const REF = "HHB-260418-0731";
// Pages that work signed out come first; the rest need the demo user.
const ADMIN_ROUTES = ["/admin/events", "/admin/events/a1/details", "/admin/bookings"];
const PUBLIC_ROUTES = [
    "/",
    "/events",
    "/events/1",
    "/events/1/vip",
    "/events/6/vip",
    "/vip",
    "/sign-in",
];
const SIGNED_IN_ROUTES = [
    "/events/1/vip/tickets?tier=vip",
    "/events/1/checkout?lines=ga:1",
    "/events/1/enquire/skybox",
    "/account",
    "/account/profile",
    "/my-bookings",
    `/bookings/${REF}`,
    `/bookings/${REF}/confirmation`,
];
// Two-part blocks that must be centred as one unit: [route prefix, selector of the whole block].
const BLOCKS = [
    ["/events/1", ".event-body"],
    ["/events/1/checkout", ".checkout-grid"],
    ["/events/1/vip/tickets", ".vip-tickets-body"],
    ["/events/1/enquire", ".enquiry-grid"],
    ["/bookings/" + REF, ".booking-detail-body"],
    ["/account/profile", ".account-layout"],
];
// Things to report on every page that has them: grid column counts and image sizes.
const GRIDS = [".home-tonight", ".home-week", ".events-grid", ".cancelled-grid"];
const IMAGES = [
    ".hero-media figure.photo",
    ".pick figure.photo",
    ".featured-photo figure.photo",
    ".signin-photo",
    ".event-card--horizontal .event-card-photo",
    ".home-week .event-card-photo",
];

const args = process.argv.slice(2);
const flag = (name) => {
    const at = args.indexOf(name);
    return at === -1 ? null : args[at + 1];
};
const WIDTHS = (flag("--widths") ?? "1440,1920,2560,3840").split(",").map(Number);
const only = flag("--routes")?.split(",");
// --admin: visit the organiser pages as the admin (for before/after screenshots only).
const admin = args.includes("--admin");
const USER = admin ? ADMIN : CUSTOMER;
const shots = args.includes("--shots");
const outDir = resolve(flag("--out") ?? "shots");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function findChrome() {
    if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
    const root = join(homedir(), ".cache", "ms-playwright");
    if (!existsSync(root)) return null;
    const folders = readdirSync(root)
        .filter((name) => name.startsWith("chromium"))
        .sort()
        .reverse();
    for (const folder of folders) {
        const base = join(root, folder);
        for (const sub of readdirSync(base)) {
            for (const bin of ["chrome-headless-shell", "chrome"]) {
                const path = join(base, sub, bin);
                if (existsSync(path)) return path;
            }
        }
    }
    return null;
}

async function waitFor(url, label, tries = 100) {
    for (let i = 0; i < tries; i++) {
        try {
            const res = await fetch(url);
            if (res.ok) return res;
        } catch {
            // not up yet
        }
        await sleep(100);
    }
    throw new Error(`${label} did not start`);
}

// A small DevTools client: send(method, params) resolves with the result.
async function connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((done, fail) => {
        ws.onopen = done;
        ws.onerror = () => fail(new Error("DevTools connection failed"));
    });
    let nextId = 0;
    const pending = new Map();
    ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (!msg.id) return;
        const call = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) call.fail(new Error(`${call.method}: ${msg.error.message}`));
        else call.done(msg.result);
    };
    const send = (method, params = {}) =>
        new Promise((done, fail) => {
            const id = ++nextId;
            pending.set(id, { done, fail, method });
            ws.send(JSON.stringify({ id, method, params }));
        });
    return { send, close: () => ws.close() };
}

// Runs inside the page. Returns plain data only.
function measure(config) {
    const { margin, blocks, grids, images } = config;
    const round = (n) => Math.round(n * 10) / 10;
    const name = (el) => {
        const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/) : [];
        return el.tagName.toLowerCase() + (cls[0] ? "." + cls.slice(0, 2).join(".") : "");
    };
    // The column is inside the part of the window without a scrollbar.
    const client = document.documentElement.clientWidth;
    const left = margin;
    const right = client - margin;
    // Art is allowed to run past the column: photos, svg and the hero/featured image boxes.
    const ART = "img, picture, svg, canvas, video, [data-art], .skip-link";
    const inArt = (el) => Boolean(el.closest(ART));
    // Full-width background bars: only their contents are measured, never the bar itself.
    const interactive = "a, button, input, select, textarea, .chip, .btn, label";
    const rows = [];
    const seen = new Set();
    const push = (el, rect, kind) => {
        if (rect.width === 0 || rect.height === 0) return;
        if (seen.has(el)) return;
        seen.add(el);
        rows.push({ el: name(el), kind, left: round(rect.left), right: round(rect.right) });
    };
    const visible = (el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        if (style.clip !== "auto" && style.position === "absolute") return false;
        return true;
    };
    for (const el of document.body.querySelectorAll("*")) {
        if (!visible(el) || inArt(el) || el.closest("[hidden]")) continue;
        if (el.matches(interactive)) {
            const rect = el.getBoundingClientRect();
            // A link that wraps a card or a photo is measured by its text instead.
            if (el.matches("a") && el.querySelector("img, picture, .photo")) continue;
            if (el.matches("a") && rect.width > 0 && el.children.length > 0) {
                // block-level link around several lines of text: use the text boxes below
            } else {
                push(el, rect, "control");
                continue;
            }
        }
        for (const node of el.childNodes) {
            if (node.nodeType !== 3 || !node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            // The box of letter-spaced text includes the space after its last letter.
            const spacing = parseFloat(getComputedStyle(node.parentElement).letterSpacing) || 0;
            push(
                node.parentElement === el ? el : node.parentElement,
                {
                    left: rect.left,
                    right: rect.right - spacing,
                    width: rect.width,
                    height: rect.height,
                },
                "text",
            );
        }
    }
    const offenders = rows.filter((r) => r.left < left - 0.5 || r.right > right + 0.5);
    const blockData = [];
    for (const selector of blocks) {
        const el = document.querySelector(selector);
        if (!el || !visible(el)) continue;
        // The block is what its children cover: a grid or flex wrapper may be wider than that.
        const kids = [...el.children].filter(visible).map((c) => c.getBoundingClientRect());
        const rect = {
            left: Math.min(...kids.map((k) => k.left)),
            right: Math.max(...kids.map((k) => k.right)),
        };
        blockData.push({
            selector,
            left: round(rect.left),
            right: round(rect.right),
            gapLeft: round(rect.left - left),
            gapRight: round(right - rect.right),
        });
    }
    const gridData = [];
    for (const selector of grids) {
        const el = document.querySelector(selector);
        if (!el) continue;
        const cols = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean);
        gridData.push({ selector, columns: cols.length, widths: cols.map((c) => c) });
    }
    const imageData = [];
    for (const selector of images) {
        const el = document.querySelector(selector);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        imageData.push({
            selector,
            width: round(rect.width),
            height: round(rect.height),
            left: round(rect.left),
            right: round(rect.right),
        });
    }
    return {
        path: location.pathname + location.search,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        height: document.documentElement.scrollHeight,
        checked: rows.length,
        offenders,
        blocks: blockData,
        grids: gridData,
        images: imageData,
    };
}

async function main() {
    const chrome = findChrome();
    if (!chrome) {
        console.error(
            "No Chrome found. Set CHROME_BIN or install one under ~/.cache/ms-playwright.",
        );
        process.exit(2);
    }
    if (shots) mkdirSync(outDir, { recursive: true });

    const children = [];
    const profile = mkdtempSync(join(tmpdir(), "wide-check-"));
    const cleanup = () => {
        for (const child of children) child.kill();
        try {
            rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        } catch {
            // Chrome may still be closing; the folder is in the temp dir.
        }
    };
    process.on("exit", cleanup);

    let base = flag("--url");
    if (!base) {
        const port = 4390 + Math.floor(Math.random() * 400);
        const vite = join("node_modules", ".bin", "vite");
        const server = spawn(
            vite,
            [
                "preview",
                "--host",
                "127.0.0.1",
                "--port",
                String(port),
                "--strictPort",
                "--outDir",
                flag("--dist") ?? "dist",
            ],
            { stdio: "ignore" },
        );
        children.push(server);
        base = `http://127.0.0.1:${port}`;
        await waitFor(base, "vite preview");
    }

    const debugPort = 9300 + Math.floor(Math.random() * 400);
    children.push(
        spawn(
            chrome,
            [
                "--headless",
                "--no-sandbox",
                "--disable-gpu",
                ...(args.includes("--scrollbars") ? [] : ["--hide-scrollbars"]),
                `--remote-debugging-port=${debugPort}`,
                `--user-data-dir=${profile}`,
                "about:blank",
            ],
            { stdio: "ignore" },
        ),
    );
    const list = await (await waitFor(`http://127.0.0.1:${debugPort}/json/list`, "Chrome")).json();
    const target = list.find((t) => t.type === "page");
    const cdp = await connect(target.webSocketDebuggerUrl);
    const { send } = cdp;
    const run = async (expression) => {
        const res = await send("Runtime.evaluate", {
            expression,
            awaitPromise: true,
            returnByValue: true,
        });
        if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + " in " + expression);
        return res.result.value;
    };
    const viewport = (width) =>
        send("Emulation.setDeviceMetricsOverride", {
            width,
            height: HEIGHT,
            deviceScaleFactor: 1,
            mobile: width < 768,
        });
    const waitForPage = async (selector) => {
        for (let i = 0; i < 100; i++) {
            if (await run(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return;
            await sleep(100);
        }
        throw new Error(`"${selector}" never appeared`);
    };
    const fill = (selector, value) =>
        run(`(() => {
            const input = document.querySelector(${JSON.stringify(selector)});
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
            set.call(input, ${JSON.stringify(value)});
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.form.requestSubmit();
        })()`);
    const go = async (path) => {
        await run(
            `document.querySelector("#app").__vue_app__.config.globalProperties.$router.push(${JSON.stringify(path)})`,
        );
        await sleep(1100);
    };
    const slug = (path) => path.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "home";
    const marginFor = (width) => (width < 768 ? 24 : Math.max(64, (width - 1920) / 2));

    await send("Page.enable");
    await viewport(WIDTHS[0]);
    await send("Page.navigate", { url: `${base}/` });
    await waitForPage("main");
    await sleep(500);

    const results = [];
    async function visit(path, width, state) {
        await go(path);
        const config = {
            width,
            margin: marginFor(width),
            blocks: BLOCKS.filter(([prefix]) => path.split("?")[0].startsWith(prefix)).map(
                (b) => b[1],
            ),
            grids: GRIDS,
            images: IMAGES,
        };
        const data = await run(`(${measure})(${JSON.stringify(config)})`);
        const landed = data.path.split("?")[0] === path.split("?")[0];
        // Blocks are centred from 1441 up; at 1440 and below they keep the Figma layout.
        const bad =
            width > 1440 ? data.blocks.filter((b) => Math.abs(b.gapLeft - b.gapRight) > 1) : [];
        const ok = landed && data.offenders.length === 0 && bad.length === 0;
        results.push({ path, width, ok });
        console.log(
            `${ok ? "PASS" : "FAIL"}  ${String(width).padStart(4)}  ${path}  ` +
                `checked ${data.checked}, outside ${data.offenders.length}, ` +
                `scrollW ${data.scrollWidth}/${width}${landed ? "" : `, landed on ${data.path}`}`,
        );
        for (const o of data.offenders.slice(0, 12)) {
            console.log(`        outside: ${o.el} left ${o.left} right ${o.right} (${o.kind})`);
        }
        for (const b of data.blocks) {
            const flagged =
                width > 1440 && Math.abs(b.gapLeft - b.gapRight) > 1 ? "  NOT CENTRED" : "";
            console.log(
                `        block ${b.selector}: left ${b.left} right ${b.right}, gaps ${b.gapLeft} / ${b.gapRight}${flagged}`,
            );
        }
        for (const g of data.grids) {
            console.log(`        grid ${g.selector}: ${g.columns} columns`);
        }
        for (const i of data.images) {
            console.log(
                `        image ${i.selector}: ${i.width}x${i.height} at ${i.left}-${i.right}`,
            );
        }
        if (flag("--eval")) {
            console.log(`        eval: ${JSON.stringify(await run(flag("--eval")))}`);
        }
        if (shots) {
            // --menu: open the phone menu for the screenshot, so the VIP item shows.
            const menu = args.includes("--menu") && width < 768;
            if (menu) {
                await run(`document.querySelector(".navbar-toggler")?.click()`);
                await sleep(600);
            }
            const file = join(outDir, `${width}-${slug(path)}${state}`);
            const top = await send("Page.captureScreenshot", { format: "png" });
            writeFileSync(`${file}.png`, Buffer.from(top.data, "base64"));
            const full = await send("Page.captureScreenshot", {
                format: "png",
                captureBeyondViewport: true,
                clip: { x: 0, y: 0, width, height: Math.min(data.height, 6000), scale: 1 },
            });
            writeFileSync(`${file}-full.png`, Buffer.from(full.data, "base64"));
            if (menu) await run(`document.querySelector(".navbar-toggler")?.click()`);
        }
    }
    const pick = (routes) => (only ? routes.filter((r) => only.includes(r.split("?")[0])) : routes);

    for (const width of WIDTHS) {
        await viewport(width);
        await sleep(300);
        for (const path of admin ? [] : pick(PUBLIC_ROUTES)) await visit(path, width, "");
    }

    // Sign in once (the mock session lives in memory, so stay on this page and use the router).
    await viewport(1440);
    await go("/sign-in");
    await waitForPage("main input");
    await fill("main input", USER.email);
    await waitForPage("main input[type=password]");
    await fill("main input[type=password]", USER.password);
    await sleep(900);
    for (const width of WIDTHS) {
        await viewport(width);
        await sleep(300);
        for (const path of admin ? ADMIN_ROUTES : pick(SIGNED_IN_ROUTES)) {
            await visit(path, width, "");
        }
    }

    cdp.close();
    cleanup();
    const failed = results.filter((r) => !r.ok);
    console.log(
        `\n${results.length - failed.length}/${results.length} pass` +
            (failed.length
                ? `; failing: ${failed.map((r) => `${r.width} ${r.path}`).join(", ")}`
                : ""),
    );
    process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
