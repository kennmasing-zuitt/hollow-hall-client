// Dev check: do the organiser pages fit a 390 px phone without sideways overflow?
//
// It starts `vite preview` (or uses --url), opens headless Chrome over the DevTools protocol,
// signs in as the mock admin, and visits each route at 390x844. For every route it prints the
// page scroll width, the sticky editor bar, the scrollers, and any element that reaches past
// x 390 without a scrolling or clipping container around it. Exit code: 0 all fit, 1 a route
// fails, 2 no browser found.
//
// Needs a built app (`npm run build`) unless you pass --url. Not part of `npm test`.
//
//   node scripts/check-admin-390.mjs [--url http://localhost:5173] [--out dir] [--width 390]
//       [extra paths...]
//   CHROME_BIN=/path/to/chrome overrides the browser.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const WIDTH = Number(process.argv[process.argv.indexOf("--width") + 1]) || 390;
const HEIGHT = 844;
const ADMIN = { email: "admin@example.com", password: "demo1234" };
const ROUTES = [
    "/admin/events",
    "/admin/events/a1/details",
    "/admin/events/a1/tickets",
    "/admin/events/a1/publish",
    "/admin/bookings",
];

const args = process.argv.slice(2);
const flag = (name) => {
    const at = args.indexOf(name);
    return at === -1 ? null : args[at + 1];
};
const extraPaths = args.filter(
    (arg, i) => arg.startsWith("/") && !["--url", "--out", "--width"].includes(args[i - 1]),
);
const outDir = resolve(flag("--out") ?? "shots");
const log = (msg) => process.env.DEBUG && console.error(`[check] ${msg}`);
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
function measure(limit) {
    const SCROLLING = new Set(["auto", "scroll", "hidden", "clip"]);
    const name = (el) => {
        const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/) : [];
        return el.tagName.toLowerCase() + (cls[0] ? "." + cls.slice(0, 2).join(".") : "");
    };
    const round = (n) => Math.round(n * 10) / 10;
    const right = (el) => round(el.getBoundingClientRect().right);
    // Is some ancestor (below body) clipping or scrolling sideways, and itself inside the page?
    const clipped = (el) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            if (SCROLLING.has(getComputedStyle(p).overflowX)) return true;
        }
        return false;
    };
    const offenders = [];
    const scrollers = [];
    for (const el of document.body.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (style.display === "none" || rect.width === 0 || rect.height === 0) continue;
        // Clipped screen-reader-only text is not visible.
        if (style.clip !== "auto") continue;
        if (["auto", "scroll"].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1) {
            scrollers.push({
                el: name(el),
                right: right(el),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
            });
        }
        if (rect.right > limit + 0.5 && !clipped(el)) {
            offenders.push({ el: name(el), right: right(el), width: round(rect.width) });
        }
    }
    const bar = document.querySelector(".editor-bar");
    let editorBar = null;
    if (bar) {
        const kids = {};
        const primary = bar.querySelector(".editor-primary");
        const draft = bar.querySelector(".editor-draft");
        const status = bar.querySelector(".editor-status");
        if (status) kids.status = right(status);
        if (draft) kids.saveDraft = right(draft);
        if (primary) kids.primary = right(primary);
        editorBar = {
            left: round(bar.getBoundingClientRect().left),
            width: round(bar.getBoundingClientRect().width),
            right: right(bar),
            children: kids,
        };
    }
    return {
        scrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        path: location.pathname,
        editorBar,
        scrollers,
        offenders,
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
    mkdirSync(outDir, { recursive: true });

    const children = [];
    const profile = mkdtempSync(join(tmpdir(), "admin-390-"));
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
            ["preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
            { stdio: "ignore" },
        );
        children.push(server);
        base = `http://127.0.0.1:${port}`;
        await waitFor(base, "vite preview");
        log("preview up");
    }

    const debugPort = 9300 + Math.floor(Math.random() * 400);
    children.push(
        spawn(
            chrome,
            [
                "--headless",
                "--no-sandbox",
                "--disable-gpu",
                `--remote-debugging-port=${debugPort}`,
                `--user-data-dir=${profile}`,
                "about:blank",
            ],
            { stdio: "ignore" },
        ),
    );
    const list = await (await waitFor(`http://127.0.0.1:${debugPort}/json/list`, "Chrome")).json();
    const target = list.find((t) => t.type === "page");
    log("chrome up");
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

    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", {
        width: WIDTH,
        height: HEIGHT,
        deviceScaleFactor: 1,
        mobile: true,
    });

    // Sign in through the page (the mock session lives in memory, so we keep this page open
    // and move between routes with the app router instead of reloading).
    // Waits (up to 10 s) until the selector exists; on failure says what the page shows.
    const waitForPage = async (selector) => {
        for (let i = 0; i < 100; i++) {
            if (await run(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return;
            await sleep(100);
        }
        const text = await run(`document.body.innerText.slice(0, 300)`);
        throw new Error(`"${selector}" never appeared. The page shows: ${text}`);
    };
    // Types like a user would for Vue's v-model: set the value, fire "input", then submit.
    const fill = (selector, value) =>
        run(`(() => {
            const input = document.querySelector(${JSON.stringify(selector)});
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
            set.call(input, ${JSON.stringify(value)});
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.form.requestSubmit();
        })()`);
    await send("Page.navigate", { url: `${base}/sign-in` });
    // The header search is also an input: fill the sign-in form's email field.
    await waitForPage("main input[type=email]");
    log("sign-in page");
    await fill("main input[type=email]", ADMIN.email);
    await waitForPage("input[type=password]");
    await fill("input[type=password]", ADMIN.password);
    await sleep(800);

    log("signed in");
    const go = async (path) => {
        await run(
            `document.querySelector("#app").__vue_app__.config.globalProperties.$router.push(${JSON.stringify(path)})`,
        );
        await sleep(900);
        return run(`location.pathname`);
    };

    const results = [];
    const paths = [...ROUTES, ...extraPaths];
    const slug = (path) => path.replace(/^\/admin\/?/, "").replace(/\W+/g, "-") || "admin";

    async function snap(file) {
        const shot = await send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(outDir, file), Buffer.from(shot.data, "base64"));
        const metrics = await send("Page.getLayoutMetrics");
        const height = Math.ceil(metrics.cssContentSize?.height ?? metrics.contentSize.height);
        const full = await send("Page.captureScreenshot", {
            format: "png",
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 },
        });
        writeFileSync(
            join(outDir, file.replace(".png", "-full.png")),
            Buffer.from(full.data, "base64"),
        );
    }

    for (const path of paths) {
        const landed = await go(path);
        const states = [{ label: "", data: await run(`(${measure})(${WIDTH})`) }];
        if (path.endsWith("/tickets")) {
            // Open the first tier card as well: the form inside is the widest thing here.
            await run(`document.querySelector("[data-test=tier] button[aria-expanded]")?.click()`);
            await sleep(400);
            states.push({ label: " (first tier open)", data: await run(`(${measure})(${WIDTH})`) });
        }
        for (const { label, data } of states) {
            const fits =
                landed === path &&
                data.scrollWidth === WIDTH &&
                data.offenders.length === 0 &&
                data.scrollers.every((s) => s.right <= WIDTH + 0.5) &&
                (!data.editorBar ||
                    (data.editorBar.width === WIDTH &&
                        Object.values(data.editorBar.children).every((r) => r <= WIDTH)));
            results.push({ path: path + label, fits });
            console.log(`\n${fits ? "PASS" : "FAIL"}  ${path}${label}`);
            if (landed !== path) console.log(`  landed on ${landed} instead`);
            console.log(
                `  scrollWidth ${data.scrollWidth} (body ${data.bodyScrollWidth}), viewport ${WIDTH}`,
            );
            if (data.editorBar) {
                const e = data.editorBar;
                const kids = Object.entries(e.children)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(", ");
                console.log(
                    `  editor bar left ${e.left}, width ${e.width}, right ${e.right}; ${kids}`,
                );
            }
            for (const s of data.scrollers) {
                console.log(
                    `  scroller ${s.el}: right ${s.right}, content ${s.scrollWidth} in ${s.clientWidth}`,
                );
            }
            console.log(`  past x ${WIDTH} outside a scroller: ${data.offenders.length}`);
            for (const o of data.offenders) {
                console.log(`    ${o.el}  right ${o.right}  width ${o.width}`);
            }
        }
        // The last state is the one screenshotted (tier open on Tickets), plus the collapsed one.
        await snap(`${slug(path)}.png`);
    }

    cdp.close();
    cleanup();
    const failed = results.filter((r) => !r.fits);
    console.log(
        `\n${results.length - failed.length}/${results.length} pass` +
            (failed.length ? `; failing: ${failed.map((r) => r.path).join(", ")}` : ""),
    );
    process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
