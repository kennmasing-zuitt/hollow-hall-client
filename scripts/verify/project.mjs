// verify project layer: Hollow Hall client (Vue 3 + Vite, mock API in page memory).
// The shared half is core.mjs + cli.mjs. This file says how to build, serve, sign in, move
// around and run whole journeys. Keep selectors here, not in the skill text.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import {
    checkBuild,
    fingerprint,
    modeArgs,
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
        about: "Customer books 2 General Admission tickets for event 1 and pays with GCash (mock).",
        async run(page, shot) {
            await signIn(page, "customer");
            const steps = [];
            steps.push({
                step: "event page",
                ...(await go(page, "/events/1")),
                files: await shot("book-1-event"),
            });
            await go(page, "/events/1/checkout?lines=ga:2");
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
            steps.push({
                step: "confirmation",
                ref,
                h1: await page.run(`document.querySelector("h1")?.innerText`),
                amount: await page.run(
                    `document.querySelector('[data-test="booking-amount"]')?.innerText ?? null`,
                ),
                files: await shot("book-4-confirmation"),
            });
            await go(page, "/my-bookings");
            const listed = await page.run(
                `Boolean(document.querySelector('a[href$="/bookings/${ref}"]'))`,
            );
            steps.push({
                step: "my bookings lists the new ref",
                ok: listed,
                files: await shot("book-5-my-bookings"),
            });
            return { ok: listed, ref, steps };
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
    validateUp: modeArgs,
    stopExtra: stopServer,
    settle,
    go,

    // Builds (unless --no-build) and serves dist/ with vite preview on a free port.
    async startApp(instance, args) {
        const runtime = modeArgs(args);
        if (runtime.mocks === "off") runtime.serverDir = serverDir();
        let revision = sourceRevision(instance.root);
        const buildFile = join(instance.dir, "build.json");
        if (args["no-build"]) {
            if (!existsSync(buildFile))
                throw new VerifyError("No verify build record; run up without --no-build.");
            const build = readJson(buildFile);
            checkBuild(build, runtime, revision, fingerprint(instance.root));
            revision = build.revision;
        } else {
            try {
                execFileSync(join("node_modules", ".bin", "vite"), ["build"], {
                    cwd: instance.root,
                    stdio: "pipe",
                    env: {
                        ...process.env,
                        VITE_USE_MOCKS: runtime.mocks === "on" ? "true" : "false",
                        VITE_API_URL: "/api",
                    },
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
            apiBase: "/api",
            dist: fingerprint(instance.root),
        });
        if (runtime.mocks === "off" && !runtime.api)
            runtime.api = (await startServer(instance)).api;
        const port = await freePort();
        const proc = instance.start("app", process.execPath, [
            "scripts/verify/preview.mjs",
            String(port),
            ...(runtime.api ? [runtime.api] : []),
        ]);
        const base = `http://127.0.0.1:${port}/`;
        await waitForHttp(base, "vite preview");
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
                ok: build.mocks === state.runtime.mocks,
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
        "up --mocks on|off [--api <local origin>]  defaults to mocks on; off starts the local server verify stack unless --api is supplied",
        "signin --as customer|admin         sign in through the sign-in page (mode-specific demo fixtures)",
        "signout                            sign out (store action, no reload)",
        "flow <name> [--width 390,1440]     run a whole journey with screenshots; `flow --list` names them",
        "fit admin|wide [script args]       run scripts/check-admin-390.mjs or check-wide.mjs against this instance",
    ],

    commands: {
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
                const shot = async (name) => {
                    const files = [];
                    for (const w of list) {
                        if (w !== width) await page.setWidth(w);
                        await settle(page);
                        files.push(
                            ...(await page.screenshot(
                                join(root, state.evidence, `${name}-${w}.png`),
                            )),
                        );
                    }
                    if (list.at(-1) !== width) await page.setWidth(width);
                    return files.map(rel);
                };
                const started = Date.now();
                const result = await flow.run(page, shot, state);
                return {
                    flow: args._[0],
                    seconds: Math.round((Date.now() - started) / 100) / 10,
                    ...result,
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
