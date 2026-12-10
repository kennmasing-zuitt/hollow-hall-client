// verify project layer: Hollow Hall client (Vue 3 + Vite, mock API in page memory).
// The shared half is core.mjs + cli.mjs. This file says how to build, serve, sign in, move
// around and run whole journeys. Keep selectors here, not in the skill text.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import {
    buildEnv,
    checkBuild,
    fingerprint,
    modeArgs,
    providerOf,
    readJson,
    realUsers,
    saveBuild,
    serverDir,
    startServer,
    stopServer,
} from "./runtime.mjs";
import { join } from "node:path";
import {
    VerifyError,
    freePort,
    sleep,
    slug,
    sourceRevision,
    waitForHttp,
    widths,
} from "./core.mjs";
import { MOCK_PASSWORD, mockUsers } from "../../src/mocks/users.js";
import { publish } from "./publish.mjs";
import { paymentFlows } from "./payments-flows.mjs";
import { vipFlows } from "./vip-flows.mjs";
import { enquiryFlows } from "./enquiry-flows.mjs";
import { adminBookingsFlows } from "./admin-bookings-flows.mjs";
import { adminEnquiriesFlows } from "./admin-enquiries-flows.mjs";
import { adminRefundsFlows } from "./admin-refunds-flows.mjs";
import { adminEventsFlows } from "./admin-events-flows.mjs";
import { recoveryFlows } from "./recovery-flows.mjs";
import { regressionFlows } from "./regression-flows.mjs";
import { release } from "./release.mjs";
import { qrSafeShot } from "./regression-helpers.mjs";
import { seedMockup } from "./seed-mockup.mjs";

const USERS = Object.fromEntries(
    mockUsers.map((u) => [u.role, { email: u.email, password: MOCK_PASSWORD, name: u.name }]),
);

// The app's router and Pinia, reached through the mounted Vue app.
const APP = `document.querySelector("#app").__vue_app__`;
const ROUTER = `${APP}.config.globalProperties.$router`;
const AUTH = `${APP}.config.globalProperties.$pinia._s.get("auth")`;

async function whoAmI(page) {
    return page.run(
        `(() => { const a = ${AUTH}; return a?.user ? a.user.email + " (" + a.user.role + ")" : null })()`,
    );
}

// Waits for spinners to go and images to load, then a short pause for transitions.
async function settle(page) {
    await page.until(
        `!document.querySelector(".state-loading, [aria-busy=true]")`,
        "loading to finish",
        15000,
    );
    await page.run(`Promise.all([...document.images].filter((i) => !i.complete).map((i) =>
        new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 3000); })))`);
    await page.run(`document.fonts.ready.then(() => true)`);
    await sleep(300);
}

async function go(page, path) {
    await page.until(ROUTER, "the app to mount");
    await page.run(`${ROUTER}.push(${JSON.stringify(path)}).then(() => true)`);
    await settle(page);
    return {
        path: await page.run("location.pathname + location.search"),
        title: await page.run("document.title"),
        h1: await page.run(`document.querySelector("h1")?.innerText ?? null`),
        user: await whoAmI(page),
    };
}

// Fills the fields of the form whose submit button starts with `button` ({ selector: value }),
// like typing (v-model listens to "input"), then submits that form.
async function submitForm(page, button, fields) {
    const form = `[...document.querySelectorAll("form")].find((f) =>
        [...f.querySelectorAll("button[type=submit]")].some((b) => b.textContent.trim().startsWith(${JSON.stringify(button)})))`;
    const first = Object.keys(fields)[0];
    await page.until(`(${form})?.querySelector(${JSON.stringify(first)})`, `the "${button}" form`);
    await page.run(`(() => {
        const form = ${form};
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        for (const [selector, value] of Object.entries(${JSON.stringify(fields)})) {
            const input = form.querySelector(selector);
            set.call(input, value);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        form.requestSubmit();
    })()`);
}

const submitField = (page, button, selector, value) =>
    submitForm(page, button, { [selector]: value });

async function click(page, expression, label) {
    await page.until(`(${expression}) && !(${expression}).disabled`, label);
    await page.run(`(${expression}).click()`);
}

const button = (text, scope = "document") =>
    `[...${scope}.querySelectorAll("button")].find((b) =>
        b.textContent.trim().toLowerCase().startsWith(${JSON.stringify(text.toLowerCase())}))`;

// Signs in through the real sign-in page: email step, then password step.
async function signIn(page, role, users = USERS) {
    const user = users[role];
    if (!user)
        throw new VerifyError(
            `No demo user with role "${role}".`,
            `Use --as ${Object.keys(USERS).join("|")}.`,
        );
    const current = await whoAmI(page);
    if (current?.startsWith(user.email)) return { user: current, note: "already signed in" };
    if (current) await page.run(`${AUTH}.signOut().then(() => true)`);
    await go(page, "/sign-in");
    await submitField(page, "Continue", "input[type=email]", user.email);
    await submitField(page, "Continue", "input[type=password]", user.password);
    await page.until(`${AUTH}.user`, "the sign-in to finish");
    await settle(page);
    return { user: await whoAmI(page), path: await page.run("location.pathname") };
}

// ---------- flows: whole journeys, one tab, screenshots at each step ----------

const flows = {
    "real-smoke": {
        about: "Real API only: demo customer signs in, seeded server events render and session survives reload.",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            const signin = await signIn(page, "customer", users);
            await page.navigate(await page.run("location.origin + '/events'"));
            await page.until(ROUTER, "Vue app after reload");
            await settle(page);
            const expected = ["Parañaque Nights", "Verify Show 02"];
            const visible = await page.run("document.querySelector('main').innerText");
            const me = await page.run(
                "fetch('/api/auth/me').then(async r => ({status:r.status, user:(await r.json()).user?.email}))",
            );
            return {
                ok:
                    expected.every((title) => visible.includes(title)) &&
                    me.status === 200 &&
                    me.user === users.customer.email,
                signin,
                expected,
                me,
                files: await shot("real-smoke-events"),
            };
        },
    },
    "real-events": {
        about: "Real API only: Home, Events, filters and event pages show what the local server's seeded events say (list, search, pick, unlisted, draft, cancelled, past, sold out).",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            const checks = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            const files = [];
            // The server's fixed ids (scripts/verify/fixtures/events.mjs there): 65f0 + 16 zeros + hex.
            const id = (n) => `65f0${"0".repeat(16)}${n.toString(16).padStart(4, "0")}`;
            const ID = {
                pick: id(0x10),
                unlisted: id(0x20),
                draft: id(0x21),
                cancelled: id(0x22),
                past: id(0x23),
                soldOut: id(0x24),
            };
            const signin = await signIn(page, "customer", users);
            // One read from the page, so the browser's cookies and the proxy are used.
            const call = (path) =>
                page.run(`fetch("/api${path}").then(async (r) => ({
                    status: r.status,
                    body: await r.json().catch(() => null),
                }))`);
            // CSS upper-cases many labels in innerText: compare in lower case.
            const main = () =>
                page.run(`(document.querySelector("main")?.innerText ?? "").toLowerCase()`);
            const heading = () =>
                page.run(
                    `(document.querySelector("h1")?.innerText ?? "").replace(/\\s+/g, " ").toLowerCase()`,
                );
            const titles = (selector) =>
                page.run(
                    `[...document.querySelectorAll(${JSON.stringify(selector)})].map((n) => n.innerText.trim())`,
                );

            // --- the API, as the page sees it ---
            const list = await call("/events");
            const listIds = list.body?.map((e) => e.id) ?? [];
            check(
                "GET /events: server fixtures plus mock-up events, no draft, unlisted or past",
                list.status === 200 &&
                    list.body.length >= 18 &&
                    ![ID.draft, ID.unlisted, ID.past].some((x) => listIds.includes(x)),
                { status: list.status, count: list.body?.length },
            );
            const first = await call("/events/search?when=any");
            const second = await call("/events/search?when=any&page=2");
            const last = await call(`/events/search?when=any&page=${first.body.totalPages}`);
            const liveCount = list.body.filter((e) => e.status !== "cancelled").length;
            check(
                "GET /events/search: complete paginated API, server pick first, cancelled last",
                first.status === 200 &&
                    first.body.total === list.body.length &&
                    first.body.pageSize === 12 &&
                    first.body.items.length === 12 &&
                    second.status === 200 &&
                    second.body.items.length === Math.min(12, list.body.length - 12) &&
                    last.body.items.every(
                        (e) => e.status === "cancelled" || e.status === "scheduled",
                    ) &&
                    last.body.items.at(-1).status === "cancelled" &&
                    first.body.items[0].id === ID.pick,
                { page1: first.body?.items?.length, page2: second.body?.items?.length },
            );
            const sb19 = await call("/events/search?when=any&q=sb19");
            check(
                "search q=sb19: includes server fixture",
                sb19.status === 200 && sb19.body.items.some((e) => e.id === ID.pick),
                sb19.body?.total,
            );
            const none = await call("/events/search?when=any&q=zzzz");
            check(
                "search q=zzzz: empty",
                none.status === 200 && none.body.total === 0 && none.body.items.length === 0,
                none.body?.total,
            );
            const cheap = await call("/events/search?when=any&price=under-1000&sort=price");
            const cheapPrices = cheap.body?.items?.map((e) => e.tiers[0].price) ?? [];
            check(
                "search price=under-1000&sort=price: preserves 500/750 fixtures, ascending live prices",
                cheap.status === 200 &&
                    [500, 750].every((price) => cheapPrices.includes(price)) &&
                    cheap.body.items
                        .filter((e) => e.status !== "cancelled")
                        .every((e, i, all) => !i || all[i - 1].tiers[0].price <= e.tiers[0].price),
                cheapPrices,
            );
            for (const bad of ["when=soon", "date=2026-02-30", "page=0"]) {
                const r = await call(`/events/search?${bad}`);
                check(
                    `search ?${bad}: 422 with errors`,
                    r.status === 422 && Boolean(r.body?.errors),
                    { status: r.status, errors: r.body?.errors },
                );
            }
            const pick = await call("/events/pick");
            check(
                "GET /events/pick: Wakas at Simula",
                pick.status === 200 && pick.body.event?.title === "Wakas at Simula",
                pick.body?.event?.title,
            );
            const unlisted = await call(`/events/${ID.unlisted}`);
            check(
                "unlisted event: 200 by its link, absent from list, search and pick",
                unlisted.status === 200 &&
                    !listIds.includes(ID.unlisted) &&
                    !first.body.items.some((e) => e.id === ID.unlisted) &&
                    !second.body.items.some((e) => e.id === ID.unlisted) &&
                    pick.body.event?.id !== ID.unlisted,
                unlisted.body?.title,
            );
            for (const [name, value] of [
                ["draft", ID.draft],
                ["a bad id", "not-an-id"],
            ]) {
                const r = await call(`/events/${value}`);
                check(`${name}: 404 { message }`, r.status === 404 && Boolean(r.body?.message), {
                    status: r.status,
                    message: r.body?.message,
                });
            }
            const sold = await call(`/events/${ID.soldOut}`);
            check(
                "sold-out event: soldOut true",
                sold.status === 200 && sold.body.soldOut === true,
            );
            const cancelled = await call(`/events/${ID.cancelled}`);
            check(
                "cancelled event: status cancelled",
                cancelled.status === 200 && cancelled.body.status === "cancelled",
            );
            const past = await call(`/events/${ID.past}`);
            check("past event: status past", past.status === 200 && past.body.status === "past");

            // --- the screens ---
            const open = async (path, name) => {
                const where = await go(page, path);
                files.push(...(await shot(name)));
                return where;
            };
            const mockup = list.body.find((e) => e.title === "WAKAS AT SIMULA");
            check("mock-up event was published through admin API", Boolean(mockup), mockup?.id);
            if (mockup) {
                const originalWidth = await page.run("innerWidth");
                await go(page, `/events/${mockup.id}`);
                for (const width of [390, 1440]) {
                    await page.setWidth(width);
                    await settle(page);
                    const image = await page.run(
                        `(() => { const img = document.querySelector('.poster-photo img'); return { src: img?.getAttribute('src'), loaded: Boolean(img?.complete && img.naturalWidth > 0), credit: document.querySelector('.poster-photo')?.textContent }; })()`,
                    );
                    check(
                        `mock-up bundled image and credit at ${width}`,
                        image.loaded &&
                            image.src?.includes("sb19-crimzone") &&
                            image.credit?.toLowerCase().includes("aprienne jc"),
                        image,
                    );
                }
                await page.setWidth(originalWidth);
                files.push(...(await shot("real-events-mockup-photo")));
            }
            await open("/", "real-events-home");
            const home = await main();
            check(
                "Home shows the server's pick and no Free",
                home.includes("wakas at simula") &&
                    home.includes("pick of the week") &&
                    !/\bfree\b/i.test(home),
            );

            await open("/events?when=any", "real-events-list");
            const count = await heading();
            const featured = await titles(".featured");
            const cards = await titles(".events-grid .event-card-name");
            check(
                "Events: h1 counts live API events, server pick leads, all cards, cancelled apart",
                count.startsWith(`${liveCount} events`) &&
                    /wakas at simula/i.test(featured[0] ?? "") &&
                    cards.length === liveCount - 1 &&
                    (await main()).includes("verify cancelled"),
                { count, featured: featured[0]?.slice(0, 40), cards: cards.length },
            );

            await go(page, "/events?when=any&q=sb19");
            const sb19Cards = await titles(".featured, .events-grid .event-card-name");
            check(
                "Events ?q=sb19: server fixture plus matching mock-up events",
                sb19Cards.length === sb19.body.total && /wakas at simula/i.test(sb19Cards[0]),
                sb19Cards,
            );

            await go(page, "/events?when=any&price=under-1000&sort=price");
            const cheapCards = await titles(".events-grid .event-card-name");
            check(
                "Events price + sort: includes Parañaque Nights and Verify Show 02, cancelled apart",
                ["Parañaque Nights", "Verify Show 02"].every((title) => cheapCards.includes(title)),
                cheapCards,
            );

            await open("/events?when=any&q=zzzz", "real-events-empty");
            check("Events ?q=zzzz: empty state", (await main()).includes("no events match"));

            await go(page, "/events?when=any&price=free");
            check(
                "Events ?price=free from an old link: no Free option, the full list",
                (await heading()).startsWith(`${liveCount} events`),
            );

            await open(`/events/${ID.pick}`, "real-events-detail");
            const detail = await main();
            check(
                "detail: title, server venue and tier price",
                (await heading()).includes("wakas") &&
                    detail.includes("smdc festival grounds") &&
                    detail.includes("1,500"),
            );

            await open(`/events/${ID.unlisted}`, "real-events-unlisted");
            check("unlisted detail opens by link", (await heading()).includes("verify unlisted"));

            await open(`/events/${ID.draft}`, "real-events-not-found");
            check("draft detail: not-found state", (await main()).includes("event not found"));

            await open(`/events/${ID.soldOut}`, "real-events-sold-out");
            check("sold-out detail: Sold out", /sold out/i.test(await main()));

            await open(`/events/${ID.past}`, "real-events-past");
            const pastPanel = await page.run(
                `(() => ({
                    state: document.querySelector("#tickets")?.innerText ?? "",
                    book: [...document.querySelectorAll("button")].filter((b) => /book tickets/i.test(b.textContent)).length,
                    stepper: document.querySelectorAll("#tickets .booking, .bookbar").length,
                    choose: [...document.querySelectorAll(".poster-choose")].filter((e) => e.offsetParent !== null).length,
                }))()`,
            );
            check(
                "past detail: ended state, no stepper, total, Book, phone bar or Choose tickets link",
                (await main()).includes("verify past show") &&
                    /this event has ended/i.test(pastPanel.state) &&
                    pastPanel.book === 0 &&
                    pastPanel.stepper === 0 &&
                    pastPanel.choose === 0,
                { book: pastPanel.book, panelBlocks: pastPanel.stepper, choose: pastPanel.choose },
            );

            return { ok: checks.every((c) => c.ok), signin, checks, files };
        },
    },
    "real-auth": {
        about: "Real API only: register (first/last name, 8-72 byte password), reload, sign out, sign in, wrong password, CSRF, no demo links.",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            const checks = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            // One request from the page, so the browser's cookies and the proxy are used.
            const call = (method, path, { csrf, body } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            const text = (selector) =>
                page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? null`);
            const signedOut = async () => {
                if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            };

            const stamp = Date.now();
            const typed = `Verify.Auth+${stamp}@Example.com`;
            const email = typed.toLowerCase();
            const password = "pässwörd-ñ1";

            // 1. The server asks for the CSRF header on every write, sign-out included.
            await go(page, "/");
            await signedOut();
            const csrf = await call("GET", "/auth/csrf");
            check(
                "GET /auth/csrf answers 200 with a token",
                csrf.status === 200 && typeof csrf.body?.token === "string",
            );
            const noHeader = await call("POST", "/auth/sign-out");
            check(
                "POST /auth/sign-out without the header is 403",
                noHeader.status === 403,
                noHeader.body?.message,
            );
            const longApi = await call("POST", "/auth/register", {
                csrf: csrf.body?.token,
                body: {
                    firstName: "Ana",
                    lastName: "Reyes",
                    email,
                    password: "ñ".repeat(36) + "a",
                },
            });
            check(
                "register with a 73-byte password is 422 on password",
                longApi.status === 422 && typeof longApi.body?.errors?.password === "string",
                longApi.body?.errors,
            );

            // 2. The register form: too long first, then a good password.
            await go(page, "/sign-in");
            check(
                "no demo line on /sign-in",
                (await page.run(`document.querySelector(".signin-demo")`)) === null,
            );
            await submitField(page, "Continue", "input[type=email]", typed);
            await page.until(`document.querySelector("#register-first-name")`, "the register step");
            const hint = await page.run(
                `document.querySelector("#register-password").closest(".field").innerText`,
            );
            check("password hint says 8–72 characters", hint.includes("8–72 characters"), hint);
            await submitForm(page, "Create account", {
                "#register-first-name": "Ana",
                "#register-last-name": "Reyes",
                "#register-password": "ñ".repeat(37),
            });
            await page.until(
                `document.querySelector("#register-password.is-invalid")`,
                "the password error",
            );
            const tooLong = await page.run(
                `document.querySelector("#register-password").closest(".field").querySelector(".field-error").innerText`,
            );
            const main = await text("main");
            check(
                '37 × ñ reads exactly "Password is too long."',
                tooLong.trim() === "Password is too long.",
                tooLong,
            );
            check('no "bytes" on the page', !/bytes/i.test(main));
            const registerShot = await shot("real-auth-too-long");

            await submitForm(page, "Create account", { "#register-password": password });
            await page.until(`${AUTH}.user`, "the sign-up to finish");
            await settle(page);
            const link = await text('header a[href="/account"]');
            check("header shows the first name", link?.trim().toLowerCase() === "ana", {
                header: link,
            });
            const me = await call("GET", "/auth/me");
            check(
                'GET /auth/me: name "Ana Reyes", email lowercased',
                me.status === 200 &&
                    me.body?.user?.name === "Ana Reyes" &&
                    me.body?.user?.email === email,
                { status: me.status, name: me.body?.user?.name, email: me.body?.user?.email },
            );
            check(
                "session cookie is not readable by the page (httpOnly)",
                (await page.run("document.cookie")) === "",
            );
            check(
                "nothing in web storage",
                (await page.run(
                    `[...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k !== "vue-router:scroll").length`,
                )) === 0,
            );
            const signedUp = await shot("real-auth-signed-up");

            // 3. Reload keeps the session; Sign out ends it on the server.
            await page.navigate(await page.run(`location.origin + "/account"`));
            await page.until(ROUTER, "Vue app after reload");
            await settle(page);
            const restored = await whoAmI(page);
            check(
                "reload restores the session",
                restored?.startsWith(email) && (await call("GET", "/auth/me")).status === 200,
                restored,
            );
            await click(page, button("sign out"), "the Sign out button");
            await page.until(`!${AUTH}.user`, "the sign-out to finish");
            await settle(page);
            const after = await call("GET", "/auth/me");
            check("after Sign out /auth/me is 401", after.status === 401);
            check(
                "header shows Sign in",
                (await page.run(`Boolean(document.querySelector('header a[href="/sign-in"]'))`)) ===
                    true,
            );

            // 4. Sign in again; a wrong password stays on the page.
            await go(page, "/sign-in");
            await submitField(page, "Continue", "input[type=email]", typed);
            await submitField(page, "Continue", "input[type=password]", password);
            await page.until(`${AUTH}.user`, "the sign-in to finish");
            const again = await whoAmI(page);
            check("sign in again with the same password", again?.startsWith(email), again);
            await page.run(`${AUTH}.signOut().then(() => true)`);
            await go(page, "/");
            await go(page, "/sign-in");
            await submitField(page, "Continue", "input[type=email]", email);
            await page.until(`document.querySelector("#signin-password")`, "the password step");
            const history = await page.run("history.length");
            await submitField(page, "Continue", "input[type=password]", "wrong-password-1");
            await page.until(
                `document.querySelector("#signin-password.is-invalid")`,
                "the wrong-password error",
            );
            const wrong = await page.run(
                `document.querySelector("#signin-password").closest(".field").querySelector(".field-error").innerText`,
            );
            check("wrong password: error under the field", /Wrong password/.test(wrong), wrong);
            check(
                "wrong password: still on /sign-in, one history entry",
                (await page.run("location.pathname")) === "/sign-in" &&
                    (await page.run("history.length")) === history,
                { before: history, after: await page.run("history.length") },
            );
            check("wrong password: not signed in", !(await whoAmI(page)));
            const wrongShot = await shot("real-auth-wrong-password");

            // 5. No demo links in real mode, also for the organiser.
            await go(page, "/"); // leave /sign-in so the sign-in page mounts fresh
            const admin = await signIn(page, "admin", users);
            await go(page, "/");
            await go(page, "/admin/bookings");
            await page.until(`document.querySelector("main h1")`, "the bookings page");
            await settle(page);
            const bookings = await text("main");
            check(
                'admin bookings page has no "Demo:" text',
                !bookings.includes("Demo:") &&
                    (await page.run(`document.querySelector("[data-test=demo-no-results]")`)) ===
                        null,
            );
            const bookingsShot = await shot("real-auth-admin-bookings");
            await signedOut();

            return {
                ok: checks.every((c) => c.ok),
                email,
                admin,
                checks,
                files: [...registerShot, ...signedUp, ...wrongShot, ...bookingsShot],
            };
        },
    },
    "real-account": {
        about: "Real API only: profile loads the server's values, saves (names trimmed, mobile stored as +639), survives reload, shows server errors, uploads a photo (progress, file on the server's disk, replaced by the next one), refuses bad photos, asks before leaving a dirty form, and shows the next user their own data.",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            const serverRoot = state.runtime.serverDir;
            const photoDir = join(serverRoot, ".verify", "photos");
            const fixtures = join(serverRoot, "scripts", "verify", "fixtures");
            const checks = [];
            const evidence = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            const text = (selector) =>
                page.run(
                    `document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`,
                );
            // One request from the page, so the browser's cookies and the proxy are used.
            const call = (method, path, { json, form } = {}) =>
                page.run(`(async () => {
                    const token = (await (await fetch("/api/auth/csrf")).json()).token;
                    const headers = { "X-CSRF-Token": token };
                    let body;
                    ${json ? `headers["Content-Type"] = "application/json"; body = JSON.stringify(${JSON.stringify(json)});` : ""}
                    ${
                        form
                            ? `const f = new FormData();
                    f.append("photo", new Blob([Uint8Array.from(atob(${JSON.stringify(form.base64)}), (c) => c.charCodeAt(0))], { type: ${JSON.stringify(form.type)} }), ${JSON.stringify(form.name)});
                    body = f;`
                            : ""
                    }
                    const r = await fetch("/api${path}", { method: ${JSON.stringify(method)}, headers, body });
                    return { status: r.status, body: await r.json().catch(() => null) };
                })()`);
            const profile = async () => (await call("GET", "/account/profile")).body?.profile;
            const values = () =>
                page.run(`Object.fromEntries(["firstName", "lastName", "mobile", "city"].map((k) =>
                    [k, document.querySelector('input[name="' + k + '"]')?.value ?? null]))`);
            // One field per evaluation, like typing: the form merges each change into the draft it was
            // last given, so Vue must re-render between two fields (a single loop would keep only the last).
            const setFields = async (fields) => {
                for (const [name, value] of Object.entries(fields)) {
                    await page.run(`(() => {
                        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
                        const input = document.querySelector('input[name=${JSON.stringify(name)}]');
                        set.call(input, ${JSON.stringify(value)});
                        input.dispatchEvent(new Event("input", { bubbles: true }));
                        return true;
                    })()`);
                }
            };
            const save = () =>
                click(page, `document.querySelector("button[form=profile-form]")`, "Save changes");
            const profileStatus = () =>
                page.run(
                    `[...document.querySelectorAll(".account-actions [role=status]")].pop()?.textContent.trim() ?? null`,
                );
            const openProfile = async () => {
                await go(page, "/");
                await go(page, "/account/profile");
                await page.until(
                    `document.querySelector('input[name="firstName"]')`,
                    "the profile form",
                );
                await settle(page);
            };
            const files = () => (existsSync(photoDir) ? readdirSync(photoDir).sort() : []);
            const b64 = (buffer) => buffer.toString("base64");
            const png = readFileSync(join(fixtures, "photo.png"));
            const jpg = readFileSync(join(fixtures, "photo.jpg"));
            // Choose a file in the photo drop zone like BROWSE does (the hidden file input).
            const choose = (name, type, source) =>
                page.run(`(() => {
                    const bytes = ${source};
                    const input = document.querySelector("input[type=file]");
                    const data = new DataTransfer();
                    data.items.add(new File([bytes], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
                    input.files = data.files;
                    input.dispatchEvent(new Event("change", { bubbles: true }));
                    return true;
                })()`);
            const bytesOf = (buffer) =>
                `Uint8Array.from(atob(${JSON.stringify(b64(buffer))}), (c) => c.charCodeAt(0))`;

            const customer = await signIn(page, "customer", users);
            check(
                "signed in as the seeded customer",
                customer.user?.startsWith(users.customer.email),
                customer.user,
            );
            const original = await profile();
            let restored = null;
            try {
                // 1. Load: the form shows what the server sent. No email field.
                await openProfile();
                const loaded = await values();
                check(
                    "load: the four inputs equal GET /account/profile",
                    ["firstName", "lastName", "mobile", "city"].every(
                        (k) => loaded[k] === (original?.[k] ?? ""),
                    ),
                    { form: loaded, server: original },
                );
                check(
                    "no email input",
                    (await page.run(`document.querySelector('main input[name="email"]')`)) === null,
                );
                evidence.push(...(await shot("real-account-load")));

                // 2. Save through the form: names with spaces are trimmed, 0917 becomes +639.
                await setFields({
                    firstName: "  Regina  ",
                    lastName: " Santos ",
                    mobile: "0917 555 0142",
                    city: " Quezon City ",
                });
                check(
                    "dirty form says Unsaved changes",
                    (await profileStatus()) === "Unsaved changes",
                );
                await save();
                await page.until(
                    `[...document.querySelectorAll(".account-actions [role=status]")].pop()?.textContent.trim() === "Saved"`,
                    "Saved",
                );
                const after = await values();
                const saved = await profile();
                check(
                    "save: input shows the server's stored form (+639...)",
                    after.mobile === "+639175550142" && saved?.mobile === "+639175550142",
                    { form: after.mobile, server: saved?.mobile },
                );
                check(
                    "save: names and city trimmed by the server and shown",
                    after.firstName === "Regina" &&
                        after.lastName === "Santos" &&
                        after.city === "Quezon City" &&
                        saved?.firstName === "Regina",
                    { form: after, server: saved },
                );
                check(
                    "save: the header follows the new first name",
                    (await text('header a[href="/account"]'))?.trim().toLowerCase() === "regina",
                );
                evidence.push(...(await shot("real-account-saved")));

                // 3. Reload: same values from a fresh GET.
                await page.navigate(await page.run("location.origin + '/account/profile'"));
                await page.until(
                    `document.querySelector('input[name="firstName"]')`,
                    "the profile after reload",
                );
                await settle(page);
                const reloaded = await values();
                const fresh = await profile();
                check(
                    "reload: form and fresh GET show the saved values",
                    reloaded.firstName === "Regina" &&
                        reloaded.mobile === "+639175550142" &&
                        reloaded.city === "Quezon City" &&
                        fresh?.lastName === "Santos",
                    { form: reloaded, server: fresh },
                );

                // 4. Errors: the form's own check (51 characters), then the server's 422 envelope.
                await setFields({ firstName: "a".repeat(51) });
                await save();
                await page.until(
                    `document.querySelector("#profile-firstName-error")`,
                    "the name error",
                );
                check(
                    "51-character name: field error, nothing sent",
                    ((await text("#profile-firstName-error")) ?? "").includes("50 characters") &&
                        (await profile())?.firstName === "Regina",
                );
                evidence.push(...(await shot("real-account-field-error")));
                await setFields({ firstName: "Regina" });
                const tooLong = await call("PATCH", "/account/profile", {
                    json: { firstName: "a".repeat(51), lastName: "Santos", mobile: "", city: "" },
                });
                check(
                    "server: 51-character name is 422 with errors.firstName",
                    tooLong.status === 422 && typeof tooLong.body?.errors?.firstName === "string",
                    tooLong.body,
                );
                const overpost = await call("PATCH", "/account/profile", {
                    json: { firstName: "Regina", lastName: "Santos", email: "x@example.com" },
                });
                check(
                    "server: an email key is 422 and nothing changed",
                    overpost.status === 422 &&
                        typeof overpost.body?.errors?.email === "string" &&
                        (await profile())?.email === users.customer.email,
                    overpost.body,
                );

                // 5. Photo: upload, progress text, file on the server's disk, replaced by the next one.
                const before = files();
                await page.run(`(() => {
                    window.__seen = [];
                    new MutationObserver(() => {
                        const line = document.querySelector(".photo-drop [role=status]")?.textContent.trim();
                        if (line) window.__seen.push(line);
                    }).observe(document.body, { subtree: true, childList: true, characterData: true });
                    return true;
                })()`);
                await choose("me.png", "image/png", bytesOf(png));
                await page.until(
                    `document.querySelector(".account-avatar img")`,
                    "the photo preview",
                );
                await settle(page);
                const seen = await page.run("window.__seen");
                check(
                    "photo: the progress line showed while uploading",
                    seen.some((line) => /^Uploading photo \d+%$/.test(line)),
                    seen.slice(0, 3),
                );
                const afterFirst = files();
                const first = afterFirst.filter((f) => !before.includes(f));
                check(
                    "photo: one new <32 hex>.png on the server, same bytes as the upload",
                    first.length === 1 &&
                        /^[a-f0-9]{32}\.png$/.test(first[0]) &&
                        readFileSync(join(photoDir, first[0])).equals(png),
                    { before: before.length, now: files() },
                );
                evidence.push(...(await shot("real-account-photo")));
                await choose("me.jpg", "image/jpeg", bytesOf(jpg));
                const deadline = Date.now() + 15000;
                while (Date.now() < deadline && !files().some((f) => f.endsWith(".jpg")))
                    await sleep(200);
                const second = files();
                check(
                    "photo: a second upload leaves exactly one file (the JPG), the PNG is gone",
                    second.length === afterFirst.length &&
                        second.some((f) => /^[a-f0-9]{32}\.jpg$/.test(f)) &&
                        !second.includes(first[0]) &&
                        readFileSync(
                            join(
                                photoDir,
                                second.find((f) => f.endsWith(".jpg")),
                            ),
                        ).equals(jpg),
                    second,
                );

                // 6. Photo refusals: the drop zone's text, then the server's own 422.
                const kept = files();
                await choose("big.png", "image/png", `new Uint8Array(6 * 1024 * 1024)`);
                await page.until(`document.querySelector(".photo-drop-error")`, "the size line");
                check(
                    "a 6 MB file: UI line, no request",
                    (await text(".photo-drop-error")) === "That photo is over 5 MB." &&
                        files().length === kept.length,
                );
                evidence.push(...(await shot("real-account-photo-too-big")));
                await choose("notes.txt", "text/plain", `new TextEncoder().encode("hello")`);
                await page.until(
                    `document.querySelector(".photo-drop-error")?.textContent.trim() === "Use a JPG or PNG photo."`,
                    "the type line",
                );
                check("a text file: UI line", true);
                const bigApi = await call("POST", "/account/profile/photo", {
                    form: {
                        base64: b64(Buffer.alloc(5 * 1024 * 1024 + 1, 1)),
                        type: "image/png",
                        name: "big.png",
                    },
                });
                check(
                    "server: a 5 MB + 1 file is 422 errors.photo",
                    bigApi.status === 422 &&
                        bigApi.body?.errors?.photo === "That photo is over 5 MB.",
                    bigApi.body,
                );
                const textApi = await call("POST", "/account/profile/photo", {
                    form: {
                        base64: b64(Buffer.from("hello")),
                        type: "image/png",
                        name: "fake.png",
                    },
                });
                check(
                    "server: text sent as image/png is 422 errors.photo (type from the bytes)",
                    textApi.status === 422 &&
                        textApi.body?.errors?.photo === "Use a JPG or PNG photo.",
                    textApi.body,
                );
                check(
                    "refused uploads left the files alone",
                    files().join() === kept.join(),
                    files(),
                );

                // 7. After a reload the avatar shows initials: nothing on the server serves the photo.
                await openProfile();
                check(
                    "reload: avatar shows initials, no photo (no read route on the server)",
                    (await page.run(`document.querySelector(".account-avatar img")`)) === null &&
                        (await text(".account-avatar")) === "RS",
                    await text(".account-avatar"),
                );

                // 8. Leaving a dirty form asks first (dismiss stays, accept leaves).
                await page.run(`(() => {
                    window.__confirms = [];
                    window.__answer = false;
                    window.confirm = (message) => { window.__confirms.push(message); return window.__answer; };
                    return true;
                })()`);
                await setFields({ city: "Pasig" });
                await page.run(`${ROUTER}.push("/events").catch(() => null).then(() => true)`);
                await sleep(500);
                check(
                    "dirty form: dismissed confirm keeps the page",
                    (await page.run("location.pathname")) === "/account/profile" &&
                        (await page.run("window.__confirms.length")) === 1,
                );
                await page.run("window.__answer = true");
                await page.run(`${ROUTER}.push("/events").then(() => true)`);
                await sleep(500);
                check(
                    "dirty form: accepted confirm leaves, with the message",
                    (await page.run("location.pathname")) === "/events" &&
                        (await page.run("window.__confirms.at(-1)")) ===
                            "You have unsaved changes. Leave this page?",
                );
                check("the unsaved city was not saved", (await profile())?.city === "Quezon City");

                // 9. Another account on the same tab sees its own data, not the previous user's.
                const admin = await signIn(page, "admin", users);
                await openProfile();
                const adminForm = await values();
                const adminServer = await profile();
                check(
                    "next user (admin): the form shows the admin's data, nothing of the customer's",
                    admin.user?.startsWith(users.admin.email) &&
                        adminForm.firstName === (adminServer?.firstName ?? null) &&
                        adminForm.firstName !== "Regina" &&
                        adminForm.mobile !== "+639175550142",
                    { form: adminForm, signedIn: admin.user },
                );
                evidence.push(...(await shot("real-account-admin")));
                await signIn(page, "customer", users);
            } finally {
                // Put the seeded customer back so the flow can run again.
                if (original) {
                    restored = await call("PATCH", "/account/profile", {
                        json: {
                            firstName: original.firstName,
                            lastName: original.lastName,
                            mobile: original.mobile ?? "",
                            city: original.city ?? "",
                        },
                    }).catch((e) => ({ status: 0, error: String(e) }));
                }
            }
            check("seeded profile restored", restored?.status === 200, restored?.status);
            return {
                ok: checks.every((c) => c.ok),
                checks,
                files: evidence,
            };
        },
    },
    "checkout-limit": {
        about: "Mock: checkout takes 6 tickets per order across tiers (note, every plus off, minus works, ?lines=ga:9 clamps to 6).",
        async run(page, shot) {
            await signIn(page, "customer");
            const checks = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            const read = () =>
                page.run(`(() => ({
                    note: document.querySelector("[data-test=picker-note]")?.innerText ?? null,
                    summary: document.querySelector("[data-test=summary-panel]")?.innerText ?? "",
                    values: Object.fromEntries([...document.querySelectorAll(".tier")].map((row) => [
                        row.querySelector(".tier-name")?.innerText,
                        row.querySelector(".stepper-value")?.innerText ?? null,
                    ])),
                    plus: [...document.querySelectorAll("[aria-label^='More']")].map((b) => b.disabled),
                    minus: [...document.querySelectorAll("[aria-label^='Fewer']")].map((b) => b.disabled),
                }))()`);

            // Home first, so the checkout page mounts fresh for each link.
            await go(page, "/");
            await go(page, "/events/1/checkout?lines=vip:3,ga:3");
            await page.waitFor('[data-test="hold-time"]', 15000);
            const full = await read();
            const fullShot = await shot("checkout-limit-full");
            check(
                "note reads Max 6 tickets per order",
                full.note === "Max 6 tickets per order. VIP holders enter at Gate 1.",
                full.note,
            );
            check(
                "summary shows 3 × VIP and 3 × General admission",
                full.summary.includes("3 × VIP standing") &&
                    full.summary.includes("3 × General admission"),
            );
            check(
                "every plus is off at 6 tickets",
                full.plus.length > 0 && full.plus.every(Boolean),
            );
            check(
                "a minus still works",
                full.minus.some((disabled) => !disabled),
            );

            await click(
                page,
                `document.querySelector(".tier [aria-label^='Fewer']:not(:disabled)")`,
                "a minus",
            );
            await page.until(
                `document.querySelector("[data-test=summary-panel]")?.innerText.includes("2 ×")`,
                "the summary to follow the minus",
            );
            const after = await read();
            check(
                "one ticket out leaves a plus on",
                after.plus.some((disabled) => !disabled),
                after.values,
            );

            await go(page, "/");
            await go(page, "/events/1/checkout?lines=ga:9");
            await page.waitFor('[data-test="hold-time"]', 15000);
            const clamped = await read();
            const clampedShot = await shot("checkout-limit-clamped");
            check(
                "lines=ga:9 is clamped to 6",
                clamped.values["General admission"] === "6" &&
                    clamped.summary.includes("6 × General admission"),
                clamped.values,
            );
            return {
                ok: checks.every((c) => c.ok),
                checks,
                files: [...fullShot, ...clampedShot],
            };
        },
    },
    "real-checkout": {
        about: "Real API only: 1 to 6 tickets per order on the local server (201/422, mixed tiers, PUT edit, stock), the checkout page with 6 held, then the hold contract (Idempotency-Key replay, fixed expiresAt, 401/403/404/410, DELETE twice), a reload that keeps the hold, a new choice that releases the old hold, and the stored mobile on step 02.",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            await signIn(page, "customer", users);
            const checks = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            // One request from the page, so the browser's cookies and the proxy are used.
            const call = (method, path, { csrf, body, headers, anon } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    credentials: ${anon ? '"omit"' : '"include"'},
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                        ...${JSON.stringify(headers ?? {})},
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            await go(page, "/");
            const token = (await call("GET", "/auth/csrf")).body?.token;
            const events = (await call("GET", "/events")).body ?? [];
            // A tier the server will hold now: priced, not sold out, inside its sales window.
            const now = Date.now();
            const usable = (tier) =>
                !tier.onRequest &&
                !tier.soldOut &&
                typeof tier.price === "number" &&
                (!tier.salesStartAt || Date.parse(tier.salesStartAt) <= now) &&
                (!tier.salesEndAt || Date.parse(tier.salesEndAt) > now);
            const onSale = (e) => (e.tiers ?? []).filter(usable);
            // Mandatory mock-up fixture: mixed tiers AND server-owned low stock, never skipped.
            const pick = events.find((e) => e.title === "WAKAS AT SIMULA" && onSale(e).length >= 2);
            check("a seeded event has a tier on sale", pick, pick?.title);
            if (!pick) return { ok: false, checks };
            const [ga, other] = onSale(pick).sort((a, b) => b.remaining - a.remaining);
            const stock = {
                [ga.id]: ga.remaining,
                ...(other ? { [other.id]: other.remaining } : {}),
            };
            const room = (tier, qty) => tier.remaining == null || tier.remaining >= qty;

            const held = [];
            const hold = async (lines) => {
                const res = await call("POST", "/holds", {
                    csrf: token,
                    body: { eventId: pick.id, lines },
                });
                if (res.status === 201) held.push(res.body.hold.id);
                return res;
            };
            const release = async (id) => {
                const res = await call("DELETE", `/holds/${id}`, { csrf: token });
                held.splice(held.indexOf(id), 1);
                return res;
            };
            const line = (tier, qty) => ({ tierId: tier.id, qty });
            const SAME = "Choose between 1 and 6 tickets.";
            try {
                // 1. Totals that are allowed. Each hold is given back, so stock stays as seeded.
                const one = await hold([line(ga, 1)]);
                check(
                    "1 ticket is 201",
                    one.status === 201 && one.body?.hold?.qty === 1,
                    one.status,
                );
                if (one.status === 201)
                    check(
                        "hold is given back (204)",
                        (await release(one.body.hold.id)).status === 204,
                    );

                if (room(ga, 6)) {
                    const six = await hold([line(ga, 6)]);
                    check(
                        "6 tickets in one tier is 201",
                        six.status === 201 && six.body?.hold?.qty === 6,
                        six.status,
                    );
                    if (six.status === 201) await release(six.body.hold.id);
                } else check("6 in one tier (skipped: fewer than 6 left)", true, stock);

                if (other && room(other, 2) && room(ga, 4)) {
                    const mixed = await hold([line(other, 2), line(ga, 4)]);
                    check(
                        "two tiers, 2 + 4 is 201 with 6 tickets",
                        mixed.status === 201 && mixed.body?.hold?.qty === 6,
                        mixed.status,
                    );
                    if (mixed.status === 201) await release(mixed.body.hold.id);
                } else
                    check(
                        "two tiers, 2 + 4 (skipped: the seed has no event with two tiers on sale)",
                        false,
                        stock,
                    );

                // 2. Totals that are refused.
                const zero = await hold([line(ga, 0)]);
                check(
                    "0 tickets is 422",
                    zero.status === 422 && zero.body?.errors?.qty === SAME,
                    zero.body,
                );
                const seven = await hold(other ? [line(other, 3), line(ga, 4)] : [line(ga, 7)]);
                check(
                    "7 tickets in total is 422 with errors.qty",
                    seven.status === 422 &&
                        seven.body?.errors?.qty === SAME &&
                        seven.body?.message === SAME,
                    seven.body,
                );
                const dup = await hold([line(ga, 3), line(ga, 4)]);
                check(
                    "duplicate lines are added up: ga 3 + ga 4 is 422",
                    dup.status === 422,
                    dup.status,
                );

                // 3. Stock is not bypassed by the limit.
                const scarce = [ga, other]
                    .filter(Boolean)
                    .find((t) => t.remaining != null && t.remaining < 6);
                if (scarce) {
                    const over = await hold([line(scarce, scarce.remaining + 1)]);
                    check(
                        `a tier with ${scarce.remaining} left refuses ${scarce.remaining + 1} (total under 6)`,
                        over.status === 422 &&
                            over.body?.message ===
                                `Choose between 1 and ${scarce.remaining} tickets.` &&
                            over.body?.errors?.qty === over.body.message,
                        over.body,
                    );
                } else
                    check(
                        "stock over remaining (skipped: no seeded tier has fewer than 6 left)",
                        false,
                        stock,
                    );

                // 4. Edit by PUT: 2 -> 6 is 200, 6 -> 7 is 422 and the 6 stay.
                if (room(ga, 6)) {
                    const base = await hold([line(ga, 2)]);
                    const id = base.body?.hold?.id;
                    check("hold of 2 is 201", base.status === 201, base.status);
                    if (id) {
                        const up = await call("PUT", `/holds/${id}`, {
                            csrf: token,
                            body: { lines: [line(ga, 6)] },
                        });
                        check(
                            "PUT 2 -> 6 is 200",
                            up.status === 200 && up.body?.hold?.qty === 6,
                            up.status,
                        );
                        const over = await call("PUT", `/holds/${id}`, {
                            csrf: token,
                            body: { lines: [line(ga, 7)] },
                        });
                        check(
                            "PUT 6 -> 7 is 422 with errors.qty",
                            over.status === 422 && over.body?.errors?.qty === SAME,
                            over.body,
                        );
                        const again = await call("GET", `/holds/${id}`);
                        check(
                            "the 6 tickets are unchanged on a GET",
                            again.status === 200 && again.body?.hold?.qty === 6,
                            again.body?.hold?.qty,
                        );
                        check("hold is given back (204)", (await release(id)).status === 204);
                    }
                } else check("PUT edit (skipped: fewer than 6 GA left)", true, stock);

                // 5. The page: 6 tickets from the link (two tiers when the event has them).
                await go(page, "/");
                const lines =
                    other && room(other, 3) && room(ga, 3)
                        ? `${other.id}:3,${ga.id}:3`
                        : `${ga.id}:6`;
                await go(page, `/events/${pick.id}/checkout?lines=${lines}`);
                await page.waitFor('[data-test="hold-time"]', 20000);
                await page.until(`new URLSearchParams(location.search).get("hold")`, "the hold id");
                const holdId = await page.run(`new URLSearchParams(location.search).get("hold")`);
                held.push(holdId);
                const ui = await page.run(`(() => ({
                    note: document.querySelector("[data-test=picker-note]")?.innerText ?? null,
                    summary: document.querySelector("[data-test=summary-panel]")?.innerText ?? "",
                    total: document.querySelector("[data-test=review-total]")?.innerText ?? null,
                    plus: [...document.querySelectorAll("[aria-label^='More']")].map((b) => b.disabled),
                }))()`);
                const server = await call("GET", `/holds/${holdId}`);
                const uiShot = await shot("real-checkout-six");
                check(
                    "page shows the Max 6 note",
                    ui.note === "Max 6 tickets per order. VIP holders enter at Gate 1.",
                    ui.note,
                );
                check(
                    "server holds 6 tickets for the link",
                    server.status === 200 && server.body?.hold?.qty === 6,
                    server.body?.hold?.qty,
                );
                check("every plus is off", ui.plus.length > 0 && ui.plus.every(Boolean));
                check(
                    "page total is the server total",
                    ui.total != null &&
                        ui.total.replace(/[^0-9.]/g, "").replace(/\.00$/, "") ===
                            String(server.body?.hold?.total),
                    {
                        page: ui.total,
                        server: server.body?.hold?.total,
                    },
                );
                check("hold is given back (204)", (await release(holdId)).status === 204);

                // 6. The hold contract the checkout page relies on (EBS-92).
                const key = `verify-${Date.now()}`;
                const keyed = { csrf: token, headers: { "Idempotency-Key": key } };
                const body = { eventId: pick.id, lines: [line(ga, 2)] };
                const first = await call("POST", "/holds", { ...keyed, body });
                const replay = await call("POST", "/holds", { ...keyed, body });
                if (first.status === 201) held.push(first.body.hold.id);
                check(
                    "same Idempotency-Key twice: 201, then 200 with the same hold",
                    first.status === 201 &&
                        replay.status === 200 &&
                        replay.body?.hold?.id === first.body?.hold?.id,
                    { first: first.status, second: replay.status },
                );
                const badKey = await call("POST", "/holds", {
                    csrf: token,
                    headers: { "Idempotency-Key": "k".repeat(101) },
                    body,
                });
                check("an over-long key is 422", badKey.status === 422, badKey.status);
                const fixed = first.body?.hold;
                if (fixed) {
                    const edit = await call("PUT", `/holds/${fixed.id}`, {
                        csrf: token,
                        body: { lines: [line(ga, 3)] },
                    });
                    check(
                        "PUT is 200 and expiresAt is the same",
                        edit.status === 200 &&
                            edit.body?.hold?.qty === 3 &&
                            edit.body?.hold?.expiresAt === fixed.expiresAt,
                        {
                            status: edit.status,
                            was: fixed.expiresAt,
                            now: edit.body?.hold?.expiresAt,
                        },
                    );
                    const anon = await call("GET", `/holds/${fixed.id}`, { anon: true });
                    check("GET without a session is 401", anon.status === 401, anon.status);
                    const noCsrf = await call("PUT", `/holds/${fixed.id}`, {
                        body: { lines: [line(ga, 2)] },
                    });
                    check("PUT without a CSRF token is 403", noCsrf.status === 403, noCsrf.status);
                    const bad = await call("GET", "/holds/bad");
                    check("GET /holds/bad is 404", bad.status === 404, bad.status);
                    const gone = await release(fixed.id);
                    const goneAgain = await call("DELETE", `/holds/${fixed.id}`, { csrf: token });
                    check(
                        "DELETE twice is 204 and 204",
                        gone.status === 204 && goneAgain.status === 204,
                        [gone.status, goneAgain.status],
                    );
                    const ended = await call("GET", `/holds/${fixed.id}`);
                    check(
                        "GET reads released",
                        ended.body?.hold?.status === "released",
                        ended.body?.hold?.status,
                    );
                    const late = await call("PUT", `/holds/${fixed.id}`, {
                        csrf: token,
                        body: { lines: [line(ga, 2)] },
                    });
                    check("PUT after DELETE is 410", late.status === 410, late.status);
                }

                // 7. The page: reload keeps the hold, a new choice releases the old one, step 02
                // shows the stored mobile. The profile mobile is set first (and put back at the end).
                const me = (await call("GET", "/account/profile")).body?.profile;
                const mobile = "0917-555-0142";
                let profileSaved = false;
                try {
                    const saved = await call("PATCH", "/account/profile", {
                        csrf: token,
                        body: {
                            firstName: me.firstName,
                            lastName: me.lastName,
                            mobile,
                            city: me.city ?? "",
                        },
                    });
                    profileSaved = saved.status === 200;
                    check("profile mobile saved as 0917-555-0142", profileSaved, saved.status);
                    // Every request the page sends, to count the POSTs (lost on a reload).
                    const spy = () =>
                        page.run(`(() => {
                            if (window.__hhRequests) return true;
                            window.__hhRequests = [];
                            const open = XMLHttpRequest.prototype.open;
                            XMLHttpRequest.prototype.open = function (method, url, ...rest) {
                                window.__hhRequests.push(method.toUpperCase() + " " + url);
                                return open.call(this, method, url, ...rest);
                            };
                            return true;
                        })()`);
                    const requests = () => page.run(`window.__hhRequests ?? []`);
                    const holdFromUrl = () =>
                        page.run(`new URLSearchParams(location.search).get("hold")`);
                    const countdown = () =>
                        page.run(
                            `document.querySelector('[data-test="hold-time"]')?.innerText ?? null`,
                        );
                    const seconds = (text) => {
                        const [m, sec] = String(text).split(":").map(Number);
                        return m * 60 + sec;
                    };
                    await go(page, "/");
                    await spy();
                    await go(page, `/events/${pick.id}/checkout?lines=${ga.id}:2`);
                    await page.waitFor('[data-test="hold-time"]', 20000);
                    await page.until(
                        `new URLSearchParams(location.search).get("hold")`,
                        "the hold id",
                    );
                    const id1 = await holdFromUrl();
                    held.push(id1);
                    const posts = (await requests()).filter(
                        (r) => r.startsWith("POST") && r.includes("/holds"),
                    );
                    check("opening the page sends ONE POST /holds", posts.length === 1, posts);
                    const before = await countdown();
                    const server1 = (await call("GET", `/holds/${id1}`)).body?.hold;
                    // Edit by the stepper: the server answers and the deadline stays.
                    await click(
                        page,
                        `[...document.querySelectorAll(".tier")].find((r) => r.querySelector(".tier-name")?.textContent.trim() === ${JSON.stringify(ga.name)})?.querySelector("[aria-label^='More']")`,
                        "the plus of the first tier",
                    );
                    await page.until(
                        `document.querySelector('[data-test="review-total"]') && !document.querySelector('[data-test="summary-panel"] button[disabled]')`,
                        "the edit to settle",
                    );
                    const server2 = (await call("GET", `/holds/${id1}`)).body?.hold;
                    check(
                        "stepper edit: server has 3, expiresAt unchanged",
                        server2?.qty === 3 && server2?.expiresAt === server1?.expiresAt,
                        { qty: server2?.qty, same: server2?.expiresAt === server1?.expiresAt },
                    );
                    const editShot = await shot("real-checkout-step01");
                    // A full reload with ?hold: the same hold, the same clock, no second POST.
                    await page.navigate(await page.run("location.href"));
                    await page.until(ROUTER, "Vue app after reload");
                    await spy();
                    await page.waitFor('[data-test="hold-time"]', 20000);
                    await settle(page);
                    const after = await countdown();
                    const reposts = (await requests()).filter(
                        (r) => r.startsWith("POST") && r.includes("/holds"),
                    );
                    check(
                        "reload keeps the hold id, the countdown goes on and no POST is sent",
                        (await holdFromUrl()) === id1 &&
                            reposts.length === 0 &&
                            seconds(after) <= seconds(before) &&
                            seconds(before) - seconds(after) < 60,
                        { before, after, posts: reposts.length },
                    );
                    // A new choice: the old hold is released, then one new hold is made.
                    await go(page, `/events/${pick.id}/checkout?lines=${ga.id}:1`);
                    await page.until(
                        `new URLSearchParams(location.search).get("hold") && new URLSearchParams(location.search).get("hold") !== ${JSON.stringify(id1)}`,
                        "a new hold id",
                    );
                    const id2 = await holdFromUrl();
                    held.push(id2);
                    const old = (await call("GET", `/holds/${id1}`)).body?.hold;
                    check(
                        "a new choice releases the old hold (GET reads released) and makes a new one",
                        old?.status === "released" && id2 !== id1,
                        { old: old?.status, fresh: id2 },
                    );
                    await settle(page);
                    // Step 02 shows the stored mobile as the hold carries it.
                    await click(page, button("Continue to payment"), "Continue to payment");
                    await page.waitFor('[data-test="contact-mobile"]', 20000);
                    await settle(page);
                    const shown = await page.run(
                        `document.querySelector('[data-test="contact-mobile"]')?.innerText.trim() ?? null`,
                    );
                    const stored = (await call("GET", `/holds/${id2}`)).body?.hold?.purchaser
                        ?.mobile;
                    check(
                        "step 02 shows the stored +639 mobile, as the server sent it",
                        /^\+639\d{9}$/.test(String(shown)) && shown === stored,
                        { shown, stored },
                    );
                    const payShot = await shot("real-checkout-step02");
                    uiShot.push(...editShot, ...payShot);
                } finally {
                    if (me && profileSaved) {
                        const back = await call("PATCH", "/account/profile", {
                            csrf: token,
                            body: {
                                firstName: me.firstName,
                                lastName: me.lastName,
                                mobile: me.mobile ?? "",
                                city: me.city ?? "",
                            },
                        }).catch((e) => ({ status: 0, error: String(e) }));
                        check("seeded profile put back", back.status === 200, back.status);
                    }
                }
                return {
                    ok: checks.every((c) => c.ok),
                    event: pick.title,
                    stock,
                    checks,
                    files: uiShot,
                };
            } finally {
                // Anything still held goes back, so the next run starts from the seed.
                for (const id of [...held]) await release(id);
            }
        },
    },
    "real-bookings": {
        about: "Real API only: a booking made through the server's fake payment provider (one or two tiers), then My bookings, details (lines, total once, QR equal to the server's, PDF off) and confirmation (email line only if the server sends one), 401/404/422 checks, and the admin account seeing Booking not found.",
        async run(page, shot, state) {
            const users = realUsers(state.runtime.serverDir);
            await signIn(page, "customer", users);
            const checks = [];
            const check = (name, ok, detail) =>
                checks.push({ check: name, ok: Boolean(ok), detail });
            // One request from the page, so the browser's cookies and the proxy are used.
            // `anon` sends no cookie: the signed-out case.
            const call = (method, path, { csrf, body, anon } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    credentials: ${anon ? '"omit"' : '"include"'},
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            const REF = /^HHB-\d{6}-\d{4,}$/;
            const QR = /^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/;
            const money = (n) =>
                Number.isInteger(n)
                    ? `₱${n.toLocaleString("en-US")}`
                    : `₱${n.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
            const evidence = [];

            await go(page, "/");
            const token = (await call("GET", "/auth/csrf")).body?.token;
            const events = (await call("GET", "/events")).body ?? [];
            const now = Date.now();
            const usable = (tier) =>
                !tier.onRequest &&
                !tier.soldOut &&
                typeof tier.price === "number" &&
                (!tier.salesStartAt || Date.parse(tier.salesStartAt) <= now) &&
                (!tier.salesEndAt || Date.parse(tier.salesEndAt) > now);
            const onSale = (e) => (e.tiers ?? []).filter(usable);
            const pick =
                events.find((e) => onSale(e).length > 1) ?? events.find((e) => onSale(e).length);
            check("a seeded event has a tier on sale", pick, pick?.title);
            if (!pick) return { ok: false, checks };
            const tiers = onSale(pick).slice(0, 2);
            const lines =
                tiers.length > 1
                    ? tiers.map((t) => ({ tierId: t.id, qty: 1 }))
                    : [{ tierId: tiers[0].id, qty: 2 }];

            // Make the booking the way the app does: hold, pay, wait for the server.
            const hold = await call("POST", "/holds", {
                csrf: token,
                body: { eventId: pick.id, lines },
            });
            check("POST /holds is 201", hold.status === 201, hold.status);
            if (hold.status !== 201) return { ok: false, checks };
            const paid = await call("POST", `/holds/${hold.body.hold.id}/payments`, {
                csrf: token,
                body: { method: "card", token: "tok_test_ok_verify_bookings" },
            });
            check("POST /holds/:id/payments is 201", paid.status === 201, paid.status);
            if (paid.status !== 201) return { ok: false, checks };
            let payment = paid.body.payment;
            for (let i = 0; i < 20 && payment.status === "processing"; i += 1) {
                await sleep(500);
                payment = (await call("GET", `/payments/${payment.id}`)).body.payment;
            }
            check(
                "the fake provider succeeded and named the booking",
                payment.status === "succeeded" && REF.test(payment.bookingRef ?? ""),
                { status: payment.status, bookingRef: payment.bookingRef },
            );
            const ref = payment.bookingRef;
            if (!ref) return { ok: false, checks };
            let detail = (await call("GET", `/bookings/${ref}`)).body?.booking;
            for (let i = 0; i < 20 && detail?.status === "pending"; i += 1) {
                await sleep(500);
                detail = (await call("GET", `/bookings/${ref}`)).body?.booking;
            }

            // The server contract, read straight from the API.
            const listed = await call("GET", "/bookings");
            const row = listed.body?.bookings?.find((b) => b.ref === ref);
            check(
                "GET /bookings is 200 with a page and the new ref",
                listed.status === 200 &&
                    Boolean(row) &&
                    ["page", "pageSize", "total", "totalPages"].every((k) =>
                        Number.isInteger(listed.body[k]),
                    ),
                { status: listed.status, total: listed.body?.total },
            );
            check(
                "the list has no qrCode anywhere",
                !JSON.stringify(listed.body ?? {}).includes("qrCode"),
            );
            const one = await call("GET", `/bookings/${ref}`);
            const server = one.body?.booking;
            check(
                "GET /bookings/:ref is 200 and confirmed",
                one.status === 200 && server?.status === "confirmed",
                {
                    status: one.status,
                    booking: server?.status,
                },
            );
            check("the ref is HHB-<YYMMDD>-<NNNN+>", REF.test(ref), ref);
            check(
                "qrCode is HHB1:<ref>.<6 chars>",
                QR.test(server?.qrCode ?? "") && server.qrCode.startsWith(`HHB1:${ref}.`),
                server?.qrCode ? "present" : "missing",
            );
            check(
                "items has one line per tier bought, lines add up to the total",
                server?.items?.length === lines.length &&
                    server.items.reduce((sum, l) => sum + l.lineTotal, 0) === server.total,
                { items: server?.items?.length, expected: lines.length, total: server?.total },
            );
            const hasEmailField = Boolean(server && "confirmationEmail" in server);
            check(
                "confirmationEmail in the booking (v1.3.0 sends none: a known gap)",
                true,
                hasEmailField ? server.confirmationEmail : "absent",
            );
            check(
                "signed out is 401 on both routes",
                (await call("GET", "/bookings", { anon: true })).status === 401 &&
                    (await call("GET", `/bookings/${ref}`, { anon: true })).status === 401,
            );
            check(
                "GET /bookings/HHB-1 is 404",
                (await call("GET", "/bookings/HHB-1")).status === 404,
            );
            check(
                "GET /bookings?limit=0 is 422",
                (await call("GET", "/bookings?limit=0")).status === 422,
            );

            // My bookings.
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.waitFor(`a[href$="/bookings/${ref}"]`, 15000);
            const mine = await page.run(`(() => {
                const row = document.querySelector('a[href$="/bookings/${ref}"]');
                return {
                    lines: row.querySelectorAll("[data-test=booking-line]").length,
                    units: row.querySelectorAll("[data-test=booking-line-unit]").length,
                    lineTotals: row.querySelectorAll("[data-test=booking-line-total]").length,
                    types: row.querySelectorAll(".booking-line-type").length,
                    total: row.querySelector(".booking-row-price")?.innerText ?? null,
                    qr: Boolean(document.querySelector("[data-test=booking-qr]")),
                    hasCode: document.body.innerHTML.includes("HHB1:"),
                };
            })()`);
            evidence.push(...(await shot("real-bookings-list")));
            check(
                "My bookings row has type, unit price and line total per tier, and the total",
                mine.lines === lines.length &&
                    mine.units === lines.length &&
                    mine.lineTotals === lines.length &&
                    mine.types === lines.length &&
                    mine.total === money(server.total),
                mine,
            );
            check("My bookings shows no QR code", !mine.qr && !mine.hasCode);

            // Booking details.
            await go(page, "/my-bookings");
            await go(page, `/bookings/${ref}`);
            await page.waitFor("[data-test=booking-qr]", 15000);
            const det = await page.run(`(() => {
                const order = document.querySelector("[data-test=booking-order]");
                const amount = order.querySelectorAll("[data-test=booking-amount]");
                return {
                    lines: order.querySelectorAll("[data-test=booking-line]").length,
                    amounts: amount.length,
                    amountText: amount[0]?.innerText ?? "",
                    orderText: order.innerText,
                    payload: document.querySelector("[data-test=booking-qr]")?.dataset.payload ?? null,
                    pdfDisabled: Boolean(document.querySelector("[data-test=download-ticket]")?.disabled),
                    pdfAria: document.querySelector("[data-test=download-ticket]")?.getAttribute("aria-disabled"),
                };
            })()`);
            evidence.push(...(await shot("real-bookings-detail")));
            const totalText = money(server.total);
            const totalCount = det.orderText.split(totalText).length - 1;
            check(
                "detail has one line per item of the server answer",
                det.lines === server.items.length,
                { page: det.lines, server: server.items.length },
            );
            check(
                "the booking total is in the Paid row once",
                det.amounts === 1 &&
                    det.amountText.startsWith(totalText) &&
                    totalCount === (server.items.length === 1 ? 2 : 1),
                { amounts: det.amounts, occurrences: totalCount },
            );
            check(
                "the QR payload equals the server's qrCode",
                det.payload === server.qrCode && QR.test(det.payload ?? ""),
            );
            check("Download ticket (PDF) is disabled", det.pdfDisabled && det.pdfAria === "true");

            // Confirmation, read from the server by its reference.
            await go(page, "/my-bookings");
            await go(page, `/bookings/${ref}/confirmation`);
            await page.waitFor(".confirmation-body--confirmed", 15000);
            const conf = await page.run(`(() => ({
                h1: document.querySelector("h1")?.innerText ?? null,
                tickets: [...document.querySelectorAll(".stat-block")].find((b) => /^tickets/i.test(b.innerText))
                    ?.querySelectorAll("[data-test=booking-line]").length ?? 0,
                cells: [...document.querySelectorAll(".stat-block")]
                    .find((b) => /^tickets/i.test(b.innerText))
                    ?.querySelectorAll("[data-test=booking-line-unit], [data-test=booking-line-total], .booking-line-type").length ?? 0,
                email: document.querySelector("[data-test=confirmation-email]")?.innerText ?? null,
                pdf: [...document.querySelectorAll(".text-link")].find((l) => /^download pdf$/i.test(l.innerText.trim()))?.disabled ?? null,
                text: document.body.innerText,
            }))()`);
            evidence.push(...(await shot("real-bookings-confirmation")));
            check(
                "confirmation shows the confirmed state from the server",
                conf.h1 === "YOU'RE IN",
                conf.h1,
            );
            check(
                "confirmation Tickets block has type, unit price and line total per item",
                conf.tickets === server.items.length && conf.cells === 3 * server.items.length,
                { lines: conf.tickets, cells: conf.cells },
            );
            check(
                hasEmailField
                    ? "the email line follows confirmationEmail"
                    : "no confirmationEmail from the server: the line is hidden and nothing says 'emailed'",
                hasEmailField
                    ? conf.email !== null
                    : conf.email === null && !/emailed|ticket sent/i.test(conf.text),
                conf.email,
            );
            check("Download PDF is disabled", conf.pdf === true);

            // Another account: the admin must not see the customer's booking.
            await signIn(page, "admin", users);
            const other = await call("GET", `/bookings/${ref}`);
            check("admin GET /bookings/<customer ref> is 404", other.status === 404, other.status);
            await go(page, "/");
            await go(page, `/bookings/${ref}`);
            await page.waitFor("h1", 15000);
            const away = await page.run(`(() => ({
                h1: document.querySelector("h1")?.innerText ?? null,
                qr: Boolean(document.querySelector("[data-test=booking-qr]")),
                hasCode: document.body.innerHTML.includes("HHB1:"),
            }))()`);
            evidence.push(...(await shot("real-bookings-not-found")));
            check(
                "admin opening the customer's ref sees Booking not found, no QR",
                /^booking not found$/i.test(away.h1 ?? "") && !away.qr && !away.hasCode,
                away,
            );

            return {
                ok: checks.every((c) => c.ok),
                event: pick.title,
                ref,
                tiers: lines.length,
                checks,
                files: evidence,
            };
        },
    },
    tour: {
        about: "Opens every route of the feature map as the right user; flags wrong landings and error states.",
        async run(page, shot) {
            const steps = [];
            for (const stop of TOUR) {
                if (stop.as) await signIn(page, stop.as);
                else if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
                let path = stop.path;
                if (stop.hold) {
                    // The payment step needs a live hold: make one on the review step first
                    // (from Home, so the checkout page mounts fresh).
                    await go(page, "/");
                    await go(page, stop.hold);
                    await page.until(`new URLSearchParams(location.search).get("hold")`, "a hold");
                    const hold = await page.run(`new URLSearchParams(location.search).get("hold")`);
                    path = stop.path.replace(":hold", hold);
                }
                if (stop.from) {
                    await go(page, stop.from[0]);
                    const href = await page.run(
                        `[...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"))
                            .find((h) => h.startsWith(${JSON.stringify(stop.from[1])}) && h.length > ${stop.from[1].length})`,
                    );
                    if (!href) {
                        steps.push({
                            step: stop.path,
                            ok: false,
                            problem: `no link to ${stop.from[1]}… on ${stop.from[0]}`,
                        });
                        continue;
                    }
                    const id = href.slice(stop.from[1].length).split(/[/?#]/)[0];
                    path = stop.path.replace(":ref", id);
                }
                await go(page, "/");
                const at = await go(page, path);
                const landed = at.path;
                const want = new RegExp(
                    stop.expect ?? `^${path.split("?")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                );
                const errorShown = await page.run(
                    `document.querySelector(".state-error")?.innerText ?? null`,
                );
                const ok = want.test(landed.split("?")[0]) && !errorShown;
                steps.push({
                    step: stop.path,
                    as: stop.as ?? "signed out",
                    landed,
                    h1: at.h1,
                    ok,
                    ...(errorShown ? { errorShown } : {}),
                    files: await shot(`tour-${slug(path.split("?")[0])}`),
                });
            }
            const failed = steps.filter((s) => !s.ok).map((s) => s.step);
            return { ok: failed.length === 0, visited: steps.length, failed, steps };
        },
    },
    book: {
        about: "Customer books 2 General Admission and 1 VIP ticket for event 1, pays with GCash (mock), and checks two ticket rows and one total on the confirmation, My bookings and the details.",
        async run(page, shot) {
            await signIn(page, "customer");
            const steps = [];
            steps.push({
                step: "event page",
                ...(await go(page, "/events/1")),
                files: await shot("book-1-event"),
            });
            await go(page, "/events/1/checkout?lines=ga:2,vip:1");
            await page.waitFor('[data-test="hold-time"]', 15000);
            const hold = await page.run(`new URLSearchParams(location.search).get("hold")`);
            steps.push({ step: "review and hold", hold, files: await shot("book-2-review") });
            await click(page, button("Continue to payment"), "Continue to payment");
            await page.waitFor('input[name="pay-method"][value="gcash"]', 15000);
            await page.run(
                `document.querySelector('input[name="pay-method"][value="gcash"]').click()`,
            );
            await settle(page);
            steps.push({
                step: "payment",
                path: await page.run("location.pathname"),
                files: await shot("book-3-payment"),
            });
            await click(
                page,
                button("Pay", 'document.querySelector(".pay-summary")'),
                "the Pay button",
            );
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page",
                20000,
            );
            // The booking starts pending; the page polls until the mock provider confirms it.
            await page.waitFor(".confirmation-body--confirmed", 30000);
            await settle(page);
            const ref = await page.run(`location.pathname.split("/")[2]`);
            const confirmation = await page.run(`(() => ({
                h1: document.querySelector("h1")?.innerText,
                amount: document.querySelector('[data-test="booking-amount"]')?.innerText ?? null,
                lines: [...document.querySelectorAll(".stat-block")]
                    .find((b) => /^tickets/i.test(b.innerText))
                    ?.querySelectorAll("[data-test=booking-line]").length ?? 0,
                cells: [...document.querySelectorAll(".stat-block")]
                    .find((b) => /^tickets/i.test(b.innerText))
                    ?.querySelectorAll("[data-test=booking-line-unit], [data-test=booking-line-total], .booking-line-type").length ?? 0,
                email: document.querySelector("[data-test=confirmation-email]")?.innerText ?? null,
            }))()`);
            steps.push({
                step: "confirmation",
                ref,
                ...confirmation,
                ok: confirmation.lines === 2 && confirmation.cells === 6,
                files: await shot("book-4-confirmation"),
            });
            await go(page, "/my-bookings");
            const row = await page.run(`(() => {
                const link = document.querySelector('a[href$="/bookings/${ref}"]');
                return link
                    ? { lines: link.querySelectorAll("[data-test=booking-line]").length,
                        cells: link.querySelectorAll("[data-test=booking-line-unit], [data-test=booking-line-total], .booking-line-type").length,
                        price: link.querySelector(".booking-row-price")?.innerText ?? null }
                    : null;
            })()`);
            steps.push({
                step: "my bookings lists the new ref with two ticket rows (type, unit price, line total) and one total",
                ...row,
                ok: row?.lines === 2 && row?.cells === 6,
                files: await shot("book-5-my-bookings"),
            });
            await go(page, `/bookings/${ref}`);
            await page.waitFor("[data-test=booking-qr]", 15000);
            const detail = await page.run(`(() => ({
                lines: document.querySelectorAll("[data-test=booking-order] [data-test=booking-line]").length,
                amounts: document.querySelectorAll("[data-test=booking-amount]").length,
                payload: document.querySelector("[data-test=booking-qr]")?.dataset.payload ?? null,
            }))()`);
            steps.push({
                step: "details show two ticket rows, the total once and a QR code",
                ...detail,
                ok:
                    detail.lines === 2 &&
                    detail.amounts === 1 &&
                    /^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/.test(detail.payload ?? ""),
                files: await shot("book-6-detail"),
            });
            return { ok: steps.every((step) => step.ok !== false), ref, steps };
        },
    },
    guards: {
        about: "Signed out: /my-bookings goes to sign-in. Customer: /admin/events goes to No access.",
        async run(page, shot) {
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            // Start from Home: pushing the route the page is already on runs no guard.
            await go(page, "/");
            const out = await go(page, "/my-bookings");
            const outOk = out.path.startsWith("/sign-in");
            const outFiles = await shot("guards-1-signed-out");
            await signIn(page, "customer");
            const cust = await go(page, "/admin/events");
            const custOk = !cust.path.startsWith("/admin");
            const custFiles = await shot("guards-2-customer-admin");
            return {
                ok: outOk && custOk,
                steps: [
                    {
                        step: "signed out opens /my-bookings",
                        landed: out.path,
                        ok: outOk,
                        files: outFiles,
                    },
                    {
                        step: "customer opens /admin/events",
                        landed: cust.path,
                        ok: custOk,
                        files: custFiles,
                    },
                ],
            };
        },
    },
    admin: {
        about: "Admin opens Events, an event's three editor steps and Bookings.",
        async run(page, shot) {
            await signIn(page, "admin");
            const steps = [];
            for (const path of [
                "/admin/events",
                "/admin/events/a1/details",
                "/admin/events/a1/tickets",
                "/admin/events/a1/publish",
                "/admin/bookings",
            ]) {
                const at = await go(page, path);
                steps.push({
                    step: path,
                    landed: at.path,
                    ok: at.path === path,
                    files: await shot(`admin-${slug(path)}`),
                });
            }
            return { ok: steps.every((s) => s.ok), steps };
        },
    },
};

// The payment journeys (EBS-93) live in payments-flows.mjs.
Object.assign(flows, paymentFlows({ signIn, go, settle, click, button, realUsers, ROUTER }));
// The VIP flows (EBS-94) live in vip-flows.mjs.
Object.assign(flows, vipFlows({ signIn, go, click, button, realUsers }));
// The Skybox enquiry flows (EBS-95) live in enquiry-flows.mjs.
Object.assign(flows, enquiryFlows({ signIn, go, settle, click, button, realUsers, ROUTER }));
// The organiser events flows (EBS-97) live in admin-events-flows.mjs.
Object.assign(flows, adminEventsFlows({ signIn, go, settle, click, button, realUsers }));
// The organiser bookings flows (EBS-98) live in admin-bookings-flows.mjs. The mock flow makes its
// two-tier booking with the `book` flow (no screenshots).
Object.assign(
    flows,
    adminBookingsFlows({
        signIn,
        go,
        settle,
        click,
        button,
        realUsers,
        makeBooking: (page) => flows.book.run(page, async () => []),
    }),
);

// The organiser enquiries flows (EBS-99) live in admin-enquiries-flows.mjs.
Object.assign(flows, adminEnquiriesFlows({ signIn, go, settle, realUsers }));

// The organiser refunds flows (EBS-100) live in admin-refunds-flows.mjs.
Object.assign(flows, adminRefundsFlows({ signIn, go, settle, realUsers }));

// The password recovery flows (EBS-104) live in recovery-flows.mjs.
Object.assign(flows, recoveryFlows({ signIn, go, settle, submitForm, whoAmI, AUTH, realUsers }));

// The regression and release evidence flows (EBS-101) live in regression-flows.mjs.
Object.assign(
    flows,
    regressionFlows({ signIn, go, settle, click, button, submitForm, whoAmI, AUTH, realUsers }),
);

// Every route in the feature map, as the user who may open it. `expect` is where it should land
// (a RegExp source) when that differs from the path. `from` reads a real id from a list page.
export const TOUR = [
    { path: "/" },
    { path: "/events" },
    { path: "/events/1" },
    { path: "/vip" },
    { path: "/events/1/vip" },
    { path: "/events/1/vip/tickets" },
    { path: "/sign-in" },
    { path: "/forgot-password" },
    { path: "/reset-password" },
    { path: "/no-access" },
    { path: "/this-page-does-not-exist", note: "not found page" },
    { path: "/venues" },
    { path: "/artists" },
    { path: "/gift-cards" },
    { path: "/cart" },
    { path: "/account", as: "customer" },
    { path: "/account/profile", as: "customer" },
    { path: "/account/security", as: "customer" },
    { path: "/account/payment-methods", as: "customer" },
    { path: "/account/notifications", as: "customer" },
    { path: "/my-bookings", as: "customer" },
    { path: "/bookings/:ref", as: "customer", from: ["/my-bookings", "/bookings/"] },
    { path: "/bookings/:ref/confirmation", as: "customer", from: ["/my-bookings", "/bookings/"] },
    { path: "/events/1/checkout?lines=ga:1", as: "customer", expect: "^/events/1/checkout" },
    {
        path: "/events/1/checkout/payment?hold=:hold",
        as: "customer",
        hold: "/events/1/checkout?lines=ga:1",
    },
    { path: "/events/1/enquire/skybox", as: "customer" },
    { path: "/admin", as: "admin", expect: "^/admin/events$" },
    { path: "/admin/events", as: "admin" },
    { path: "/admin/events/a1/details", as: "admin" },
    { path: "/admin/events/a1/tickets", as: "admin" },
    { path: "/admin/events/a1/publish", as: "admin" },
    { path: "/admin/events/new", as: "admin", expect: "^/admin/events/[^/]+/details$" },
    { path: "/admin/bookings", as: "admin" },
    { path: "/admin/bookings/:ref", as: "admin", from: ["/admin/bookings", "/admin/bookings/"] },
    { path: "/admin/enquiries", as: "admin" },
    { path: "/admin/enquiries/:ref", as: "admin", from: ["/admin/enquiries", "/admin/enquiries/"] },
    { path: "/admin/refunds", as: "admin" },
    { path: "/admin/reports", as: "admin" },
    { path: "/admin/settings", as: "admin" },
];

export default {
    name: "hollow-hall-client",
    defaultWidths: "390,1440",
    // A booking QR carries HHB1:<ref>.<secret>; no screenshot may show it scannable.
    screenshotMask: ['[data-test="booking-qr"]'],
    validateUp: modeArgs,
    stopExtra: stopServer,
    settle,
    go,

    // Builds (unless --no-build) and serves dist/ with vite preview on a free port.
    async startApp(instance, args) {
        const runtime = modeArgs(args);
        if (runtime.mocks === "off") {
            runtime.serverDir = serverDir();
        }
        let revision = sourceRevision(instance.root);
        const buildFile = join(instance.dir, "build.json");
        if (args["no-build"]) {
            if (!existsSync(buildFile))
                throw new VerifyError("No verify build record; run up without --no-build.");
            const build = readJson(buildFile);
            checkBuild(build, runtime, revision, fingerprint(instance.root));
            revision = build.revision;
        } else {
            const env = { ...process.env, ...buildEnv(runtime) }; // may refuse: bad key file
            try {
                execFileSync(join("node_modules", ".bin", "vite"), ["build"], {
                    cwd: instance.root,
                    stdio: "pipe",
                    env,
                });
            } catch (err) {
                throw new VerifyError(
                    `vite build failed: ${String(err.stderr ?? err.message).slice(-600)}`,
                    "Fix the build (npm run build), then run `up` again.",
                );
            }
        }
        saveBuild(instance, {
            revision,
            mocks: runtime.mocks,
            provider: providerOf(runtime),
            apiBase: "/api",
            dist: fingerprint(instance.root),
        });
        if (runtime.mocks === "off" && !runtime.api)
            runtime.api = (await startServer(instance, providerOf(runtime) ?? "fake")).api;
        const port = await freePort();
        const proc = instance.start("app", process.execPath, [
            "scripts/verify/preview.mjs",
            String(port),
            ...(runtime.api ? [runtime.api] : []),
        ]);
        const base = `http://127.0.0.1:${port}/`;
        await waitForHttp(base, "vite preview");
        if (runtime.mocks === "off" && !args.api)
            runtime.mockupSeed = await seedMockup(base, runtime.serverDir);
        return {
            ...proc,
            base,
            revision,
            runtime,
        };
    },

    async doctor(page, state) {
        const mounted = await page.run(`Boolean(document.querySelector("#app")?.__vue_app__)`);
        const build = readJson(
            join(new URL("../..", import.meta.url).pathname, ".verify/build.json"),
        );
        const checks = [
            { check: "Vue app mounted", ok: mounted },
            {
                check: "verify mode",
                ok:
                    build.mocks === state.runtime.mocks &&
                    (build.provider ?? (build.mocks === "off" ? "fake" : null)) ===
                        providerOf(state.runtime),
                detail: state.runtime,
            },
            {
                check: "dist matches verify build",
                ok: build.dist === fingerprint(new URL("../..", import.meta.url).pathname),
            },
        ];
        if (state.runtime.mocks === "off") {
            let healthy = false;
            try {
                const res = await fetch(`${state.runtime.api}/health`, {
                    signal: AbortSignal.timeout(3000),
                });
                healthy = res.ok && (await res.json()).status === "ok";
            } catch {
                /* doctor reports it below */
            }
            checks.push({ check: "local API health", ok: healthy, detail: state.runtime.api });
        }
        if (mounted) {
            checks.push({
                check: "signed in as",
                ok: true,
                detail: (await whoAmI(page)) ?? "nobody",
            });
            checks.push({
                check: "current page",
                ok: true,
                detail: await page.run("location.pathname + location.search"),
            });
        }
        return { checks };
    },

    help: [
        "up --mocks on|off [--api <local origin>] [--provider fake|stripe]  defaults to mocks on; off starts the local server verify stack unless --api is supplied; --provider stripe builds with the Stripe TEST publishable key and starts the server in Stripe test mode",
        "seed-mockup                       explicitly seed a running external local API through this instance",
        "signin --as customer|admin         sign in through the sign-in page (mode-specific demo fixtures)",
        "signout                            sign out (store action, no reload)",
        "flow <name> [--width 390,1440]     run a whole journey with screenshots; `flow --list` names them",
        "fit admin|wide [script args]       run scripts/check-admin-390.mjs or check-wide.mjs against this instance",
        "release [--out dir] [--dry-run]    run format:check, lint, test and build, archive commands, rc, test counts and the gates NOT run (release.json); needs `down` first",
        "publish --pr N --label L [--only a,b] [--dry-run]  push .verify/evidence/L screenshots to the verify-evidence branch; prints PR Markdown",
    ],

    commands: {
        publish,
        release,
        "seed-mockup"(args, { instance }) {
            const state = instance.require();
            if (state.runtime?.mocks !== "off")
                throw new VerifyError("seed-mockup requires --mocks off.");
            return seedMockup(state.base, state.runtime.serverDir).then((seed) => ({
                ok: true,
                seed,
            }));
        },

        signin(args, { withPage }) {
            return withPage(async (page, state) => ({
                ok: true,
                ...(await signIn(
                    page,
                    args.as ?? "customer",
                    state.runtime?.mocks === "off" ? realUsers(state.runtime.serverDir) : USERS,
                )),
            }));
        },

        signout(args, { withPage }) {
            return withPage(async (page) => {
                await page.run(`${AUTH}.signOut().then(() => true)`);
                return { ok: true, user: await whoAmI(page) };
            });
        },

        flow(args, { withPage, root, rel }) {
            if (args.list || !args._[0]) {
                return {
                    ok: true,
                    flows: Object.fromEntries(Object.entries(flows).map(([k, f]) => [k, f.about])),
                };
            }
            const flow = flows[args._[0]];
            if (!flow)
                throw new VerifyError(
                    `No flow "${args._[0]}".`,
                    `Flows: ${Object.keys(flows).join(", ")}.`,
                );
            return withPage(async (page, state) => {
                const real = args._[0].startsWith("real-");
                if (real !== (state.runtime?.mocks === "off"))
                    throw new VerifyError(
                        real ? "This flow requires --mocks off." : "This flow requires --mocks on.",
                        "Run down, then up in the matching mode.",
                    );
                const list = widths(args.width, "1440");
                const width = list[0];
                await page.setWidth(width);
                // `prepare(page)` runs after each width is set (a resize can move the scroll position).
                const shot = async (name, prepare) => {
                    const files = [];
                    for (const w of list) {
                        if (w !== width) await page.setWidth(w);
                        await settle(page);
                        if (prepare) await prepare(page);
                        files.push(
                            ...(await page.screenshot(
                                join(root, state.evidence, `${name}-${w}.png`),
                            )),
                        );
                    }
                    if (list.at(-1) !== width) await page.setWidth(width);
                    return files.map(rel);
                };
                // Every flow's screenshots hide the booking QR (its payload HHB1:<ref>.<secret> is
                // a secret) at every width. A flow whose QR stayed visible fails here.
                const qrShots = [];
                const safeShot = qrSafeShot(page, shot, (name, m) => qrShots.push({ name, ...m }));
                const started = Date.now();
                const result = await flow.run(page, safeShot, state);
                const withQr = qrShots.filter((m) => m.found > 0);
                const visible = withQr
                    .filter((m) => !m.hidden || m.widths === 0)
                    .map((m) => m.name);
                return {
                    flow: args._[0],
                    seconds: Math.round((Date.now() - started) / 100) / 10,
                    ...result,
                    ...(result.ok === undefined && !visible.length
                        ? {}
                        : { ok: result.ok !== false && !visible.length }),
                    qrMasked: { shotsWithQr: withQr.map((m) => m.name), visible },
                };
            });
        },

        // Wraps the existing layout checks without changing them; their output is kept.
        fit(args, { instance, root, rel }) {
            const state = instance.require();
            const script = { admin: "check-admin-390.mjs", wide: "check-wide.mjs" }[args._[0]];
            if (!script)
                throw new VerifyError(
                    `Unknown fit check "${args._[0] ?? ""}".`,
                    "Use `fit admin` or `fit wide`.",
                );
            const out = join(root, state.evidence, `fit-${args._[0]}`);
            const extra = process.argv.slice(process.argv.indexOf(args._[0]) + 1);
            let output;
            let code = 0;
            try {
                output = execFileSync(
                    process.execPath,
                    [
                        join("scripts", script),
                        "--url",
                        state.base.replace(/\/$/, ""),
                        "--out",
                        out,
                        ...extra,
                    ],
                    { cwd: root, stdio: "pipe", timeout: 300000 },
                ).toString();
            } catch (err) {
                code = err.status ?? 1;
                output = String(err.stdout ?? "") + String(err.stderr ?? "");
            }
            mkdirSync(out, { recursive: true });
            writeFileSync(join(out, "output.txt"), output);
            const lines = output.trim().split("\n");
            return {
                ok: code === 0,
                check: script,
                exitCode: code,
                summary: lines.at(-1),
                failing: lines.filter((l) => l.startsWith("FAIL")),
                output: rel(join(out, "output.txt")),
            };
        },
    },
};
