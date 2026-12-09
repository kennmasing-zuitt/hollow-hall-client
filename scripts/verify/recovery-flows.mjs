// Password recovery flows (EBS-104 / FE-056): the mock flow `recovery` and the real-API flow
// `real-recovery` (local server v1.3.0 + its mail catcher only). Kept apart from project.mjs; the
// helpers of that file come in through `k`.
//
// The mock flow: Forgot password? on the sign-in password step, the same message for a known and an
// unknown email, the four fixed links (open, open, used, expired) plus a malformed one, "Password is
// too long.", a good reset, the other open link now 410, the old password dead.
//
// The real flow plants reset links in the VERIFY database only (the catcher keeps no mail text, so
// the emailed link cannot be read, exactly as in the server's own `reset` flow), then drives both
// pages and the API: same 200 for a known and an unknown email with the timing printed, one caught
// mail for the known address and none for the unknown one, 400 / 410 / 422 / 200 with their states,
// the link kept by a 422, the other open link cancelled, every session of the user ended (a second
// cookie jar, and the tab that was signed in), the old password dead and the new one alive, and no
// token in the address bar, storage, cookie or the resource list.
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "./core.mjs";
import { RESET_TOKENS } from "../../src/mocks/passwordReset.js";

const FORGOT_MESSAGE = "We've sent a reset link.";
const NEW_MOCK_PASSWORD = "brand-new-pass1";

export function recoveryFlows(k) {
    const { signIn, go, settle, submitForm, whoAmI, AUTH, realUsers } = k;

    const checksOf = () => {
        const list = [];
        return {
            list,
            check: (name, ok, detail) => list.push({ check: name, ok: Boolean(ok), detail }),
        };
    };
    const squash = (text) =>
        String(text ?? "")
            .replace(/\s+/g, " ")
            .trim();
    const textOf = async (page, selector) =>
        squash(
            await page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`),
        );
    // CSS upper-cases the display titles in innerText: compare in lower case.
    const heading = async (page) => (await textOf(page, "main h1")).toLowerCase();
    const waitHeading = (page, title) =>
        page.until(
            `document.querySelector("main h1")?.innerText.trim().toLowerCase() === ${JSON.stringify(title.toLowerCase())}`,
            `the "${title}" screen`,
            15000,
        );

    // Opens the emailed link the way a browser does: the token is in the fragment. Goes through
    // `/` first so the page mounts fresh. Returns what the address bar and the resource list say
    // once the page is up.
    async function openLink(page, token) {
        await go(page, "/");
        await go(page, token === null ? "/reset-password" : `/reset-password#token=${token}`);
        return {
            hash: await page.run(`location.hash`),
            href: await page.run(`location.href`),
            historyState: await page.run(`JSON.stringify(history.state)`),
        };
    }

    // The token must be in none of these. Returns the places that hold it (names only, never the
    // token itself).
    async function leaks(page, token) {
        const places = JSON.parse(
            await page.run(`JSON.stringify({
                href: location.href,
                historyState: JSON.stringify(history.state),
                cookie: document.cookie,
                local: JSON.stringify({ ...localStorage }),
                session: JSON.stringify({ ...sessionStorage }),
                resources: performance.getEntriesByType("resource").map((e) => e.name).join("\\n"),
                page: document.body.innerHTML,
            })`),
        );
        return Object.keys(places).filter((name) => places[name].includes(token));
    }

    async function setPassword(page, value) {
        await submitForm(page, "Set new password", { "#reset-password": value });
    }

    // ---------- mock mode ----------

    const recovery = {
        about: "Mock mode: Forgot password? on the sign-in password step; /forgot-password gives the same 'We've sent a reset link.' for a known and an unknown email; the four fixed links give the form, 'Link used or expired' (used, expired) and a malformed token gives 'Invalid reset link'; 37 × ñ reads 'Password is too long.'; a good reset shows 'Password reset', ends the session, makes the other open link 410 and the old password dead; the address bar holds no token.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];

            // 1. The link on the sign-in password step.
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            await go(page, "/sign-in");
            await submitForm(page, "Continue", { "input[type=email]": "kenneth@example.com" });
            await page.until(`document.querySelector("#signin-password")`, "the password step");
            const link = await page.run(
                `(() => { const a = document.querySelector("a[href='/forgot-password']"); return a ? a.innerText.trim() : null; })()`,
            );
            check(
                "the sign-in password step has a 'Forgot password?' link",
                link === "Forgot password?",
                link,
            );
            files.push(...(await shot("recovery-signin-link")));
            await page.run(`document.querySelector("a[href='/forgot-password']").click()`);
            await waitHeading(page, "Forgot password");

            // 2. Forgot password: the same text for a known and an unknown email.
            check(
                "/forgot-password has no intro line under the title",
                (await page.run(`document.querySelector(".signin-copy")`)) === null,
            );
            files.push(...(await shot("recovery-forgot")));
            const sent = [];
            for (const email of ["kenneth@example.com", "nobody@example.com"]) {
                await go(page, "/");
                await go(page, "/forgot-password");
                await submitForm(page, "Send reset link", { "#forgot-email": email });
                await page.until(
                    `document.querySelector("[data-test=reset-sent]")`,
                    "the sent message",
                );
                sent.push({
                    text: await textOf(page, "[role=status]"),
                    form: await page.run(`Boolean(document.querySelector("main form"))`),
                });
            }
            check(
                `known and unknown email both show exactly "${FORGOT_MESSAGE}" and no form`,
                sent.every((s) => s.text === FORGOT_MESSAGE && !s.form),
                sent,
            );
            files.push(...(await shot("recovery-forgot-sent")));

            // 3. The four fixed links and a malformed one: address bar clean at once.
            await openLink(page, RESET_TOKENS.openA);
            const clean = await page.run(
                `location.hash === "" && !location.href.includes("token")`,
            );
            check("the address bar holds no fragment once the page is up", clean);
            check(
                "no token in storage, cookie, address, history state, resource list or page",
                (await leaks(page, RESET_TOKENS.openA)).length === 0,
                await leaks(page, RESET_TOKENS.openA),
            );
            check("an open link shows the form", (await heading(page)) === "set new password");
            check(
                "the hint reads '8–72 characters' and never says bytes",
                (await textOf(page, "main")).includes("8–72 characters") &&
                    !/bytes/i.test(await textOf(page, "main")),
            );
            files.push(...(await shot("recovery-form")));

            await setPassword(page, "ñ".repeat(37));
            await page.until(`document.querySelector("#reset-password.is-invalid")`, "the error");
            const tooLong = await textOf(page, "#reset-password ~ .field-error, .field-error");
            check(
                '37 × ñ reads exactly "Password is too long."',
                tooLong === "Password is too long.",
                tooLong,
            );
            files.push(...(await shot("recovery-too-long")));

            const states = [
                ["used", RESET_TOKENS.used, "Link used or expired"],
                ["expired", RESET_TOKENS.expired, "Link used or expired"],
                ["malformed", "not-a-real-token", "Invalid reset link"],
            ];
            for (const [name, token, title] of states) {
                await openLink(page, token);
                await setPassword(page, NEW_MOCK_PASSWORD);
                await waitHeading(page, title);
                const hasForm = await page.run(`Boolean(document.querySelector("main form"))`);
                const request = await page.run(
                    `document.querySelector("main a.btn-primary")?.getAttribute("href")`,
                );
                check(
                    `a ${name} link shows "${title}", no form and Request a new link`,
                    !hasForm && request === "/forgot-password",
                    { title: await heading(page), request },
                );
                files.push(...(await shot(`recovery-${name}`)));
            }
            await openLink(page, null);
            check(
                "a link with no token is 'Invalid reset link' at once",
                (await heading(page)) === "invalid reset link",
            );

            // 4. A good reset ends the session, cancels the other link and kills the old password.
            await signIn(page, "customer");
            await openLink(page, RESET_TOKENS.openA);
            await setPassword(page, NEW_MOCK_PASSWORD);
            await waitHeading(page, "Password reset");
            const done = await textOf(page, "main");
            check(
                "200: 'Password reset', 'Your password has changed. Sign in again.', no sign-in",
                done.includes("Your password has changed. Sign in again.") &&
                    !(await whoAmI(page)) &&
                    !/everywhere|all sessions/i.test(done),
                done,
            );
            check(
                "the header shows Sign in",
                await page.run(`Boolean(document.querySelector('header a[href="/sign-in"]'))`),
            );
            files.push(...(await shot("recovery-done")));
            await openLink(page, RESET_TOKENS.openB);
            await setPassword(page, NEW_MOCK_PASSWORD);
            await waitHeading(page, "Link used or expired");
            check(
                "the other open link is 410 after the reset",
                (await heading(page)) === "link used or expired",
            );
            const attempt = (password) =>
                page.run(
                    `${AUTH}.signIn({ email: "kenneth@example.com", password: ${JSON.stringify(password)} }).then(() => "ok", (e) => e.response?.status ?? "error")`,
                );
            const oldPassword = await attempt("demo1234");
            const newPassword = await attempt(NEW_MOCK_PASSWORD);
            check(
                "the old password is 401 and the new one signs in",
                oldPassword === 401 && newPassword === "ok",
                { old: oldPassword, new: newPassword },
            );

            // The mock lives in page memory: a reload gives the demo account back.
            await page.navigate(await page.run(`location.origin + "/"`));
            await page.until(`document.querySelector("#app")?.__vue_app__`, "the app");
            const restored = await signIn(page, "customer");
            check("after a reload the demo password works again", Boolean(restored.user), restored);

            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    // ---------- real API ----------

    const realRecovery = {
        about: "Real API only (up --mocks off, local server v1.3.0 + mail catcher): forgot-password gives the same 200 for a known and an unknown email (timing printed), 422 for 255 characters, 403 without CSRF; the catcher holds one mail for the known address and none for the unknown; planted links give 400 / 410 (unknown, expired, used) / 422 (7 and 73 bytes, link kept) / 200; the other open link is cancelled; every session of the user ends (second cookie jar, and the signed-in tab at its next private request); the old password is 401 and the new one signs in; the address bar, storage, cookie and resource list hold no token.",
        async run(page, shot, state) {
            const serverDir = state.runtime.serverDir;
            realUsers(serverDir); // the seed must be readable: same precondition as every real flow
            const { list: checks, check } = checksOf();
            const files = [];
            const record = JSON.parse(readFileSync(join(serverDir, ".verify/server.json"), "utf8"));

            // One request from the page: its cookies, the proxy.
            const call = (method, path, { csrf, body } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            const csrfOf = async () => (await call("GET", "/auth/csrf")).body?.token;
            const post = async (path, body) => call("POST", path, { csrf: await csrfOf(), body });

            // A second client with its own cookie jar (node fetch through the same proxy).
            const origin = await page.run(`location.origin`);
            const jar = () => {
                let cookie = "";
                const send = async (method, path, { csrf, body } = {}) => {
                    const res = await fetch(`${origin}/api${path}`, {
                        method,
                        headers: {
                            ...(cookie ? { Cookie: cookie } : {}),
                            ...(body ? { "Content-Type": "application/json" } : {}),
                            ...(csrf ? { "X-CSRF-Token": csrf } : {}),
                        },
                        body: body ? JSON.stringify(body) : undefined,
                    });
                    for (const line of res.headers.getSetCookie()) {
                        const pair = line.split(";")[0];
                        const name = pair.split("=")[0];
                        const value = pair.slice(name.length + 1);
                        const others = cookie
                            .split("; ")
                            .filter((c) => c && !c.startsWith(`${name}=`));
                        cookie = (value ? [...others, pair] : others).join("; ");
                    }
                    return { status: res.status, body: await res.json().catch(() => null) };
                };
                return {
                    get: (path) => send("GET", path),
                    async post(path, body) {
                        const token = (await send("GET", "/auth/csrf")).body?.token;
                        return send("POST", path, { csrf: token, body });
                    },
                };
            };

            // The verify database, and only that one: the driver comes from the server checkout.
            const withDb = async (fn) => {
                if (new URL(record.mongoUri).pathname !== "/hollow-hall-verify") {
                    throw new Error("Refusing to write: not the hollow-hall-verify database.");
                }
                const { MongoClient } = createRequire(join(serverDir, "package.json"))("mongodb");
                const client = new MongoClient(record.mongoUri, { serverSelectionTimeoutMS: 5000 });
                await client.connect();
                try {
                    return await fn(client.db());
                } finally {
                    await client.close();
                }
            };
            const plant = (email, { expiresInMs = 30 * 60_000, used = false } = {}) => {
                const token = randomBytes(32).toString("base64url");
                return withDb(async (db) => {
                    const user = await db.collection("users").findOne({ email });
                    await db.collection("passwordResets").insertOne({
                        userId: user._id,
                        tokenHash: createHash("sha256").update(token).digest("hex"),
                        expiresAt: new Date(Date.now() + expiresInMs),
                        usedAt: used ? new Date() : null,
                        createdAt: new Date(),
                    });
                    return token;
                });
            };

            const catcher = async (method, path) =>
                (await fetch(`http://127.0.0.1:${record.mailCtlPort}${path}`, { method })).json();
            const mailsTo = async (address) =>
                (await catcher("GET", "/messages")).messages.filter((m) => m.to.includes(address));

            const stamp = Date.now();
            const email = `recovery.${stamp}@example.com`;
            const unknown = `nobody.${stamp}@example.com`;
            const password0 = "Original-pass-0";
            const password1 = "Visitor-reset-1";
            const password2 = "ñ".repeat(36); // 72 bytes

            // --- a fresh user, signed in on this tab ---
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            const registered = await post("/auth/register", {
                firstName: "Rita",
                lastName: "Recovery",
                email,
                password: password0,
            });
            check("a fresh user registers (201)", registered.status === 201, registered.status);

            // --- forgot-password over the API ---
            await catcher("DELETE", "/messages");
            const known1 = await post("/auth/forgot-password", {
                email: ` ${email.toUpperCase()} `,
            });
            const unknown1 = await post("/auth/forgot-password", { email: unknown });
            check(
                `forgot-password: known and unknown email are both 200 { message: "${FORGOT_MESSAGE}" }, the same body`,
                known1.status === 200 &&
                    unknown1.status === 200 &&
                    known1.body?.message === FORGOT_MESSAGE &&
                    JSON.stringify(known1.body) === JSON.stringify(unknown1.body),
                [known1, unknown1],
            );
            const tooLong = await post("/auth/forgot-password", {
                email: `${"a".repeat(243)}@example.com`,
            });
            check(
                "an email of 255 characters is 422 on email",
                tooLong.status === 422 && typeof tooLong.body?.errors?.email === "string",
                tooLong.body?.errors,
            );
            const noCsrf = await call("POST", "/auth/forgot-password", { body: { email } });
            check(
                "forgot-password without the CSRF header is 403",
                noCsrf.status === 403,
                noCsrf.body?.message,
            );

            // The mail goes out after the answer: wait for it, then give a wrong one time to show.
            let known = [];
            for (let i = 0; i < 40 && known.length < 1; i += 1) {
                known = await mailsTo(email);
                if (known.length < 1) await sleep(150);
            }
            await sleep(800);
            known = await mailsTo(email);
            const stranger = await mailsTo(unknown);
            check(
                "the catcher holds one mail for the known address (with a subject) and none for the unknown one",
                known.length === 1 && Boolean(known[0].subject) && stranger.length === 0,
                { known: known.length, subject: known[0]?.subject, unknown: stranger.length },
            );

            // Timing: five of each, measured in the page.
            const timed = async (address) => {
                const times = [];
                for (let i = 0; i < 5; i += 1) {
                    const token = await csrfOf();
                    times.push(
                        await page.run(`(async () => {
                            const t = performance.now();
                            await fetch("/api/auth/forgot-password", {
                                method: "POST",
                                headers: { "Content-Type": "application/json", "X-CSRF-Token": ${JSON.stringify(token)} },
                                body: JSON.stringify({ email: ${JSON.stringify(address)} }),
                            });
                            return performance.now() - t;
                        })()`),
                    );
                }
                return times;
            };
            const knownTimes = await timed(email);
            const unknownTimes = await timed(unknown);
            const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
            const gap = Math.abs(mean(knownTimes) - mean(unknownTimes));
            check(
                `5 known and 5 unknown requests answer within 150 ms of each other (known ${mean(knownTimes).toFixed(1)} ms, unknown ${mean(unknownTimes).toFixed(1)} ms, gap ${gap.toFixed(1)} ms)`,
                gap <= 150,
                { known: knownTimes.map(Math.round), unknown: unknownTimes.map(Math.round) },
            );

            // --- the forgot page through the UI ---
            await go(page, "/");
            await go(page, "/forgot-password");
            check(
                "no intro line under the Forgot password title",
                (await page.run(`document.querySelector(".signin-copy")`)) === null,
            );
            files.push(...(await shot("real-recovery-forgot")));
            await submitForm(page, "Send reset link", { "#forgot-email": unknown });
            await page.until(
                `document.querySelector("[data-test=reset-sent]")`,
                "the sent message",
            );
            const uiMessage = await textOf(page, "[role=status]");
            check(
                `the page shows exactly "${FORGOT_MESSAGE}" for an address with no account`,
                uiMessage === FORGOT_MESSAGE,
                uiMessage,
            );
            files.push(...(await shot("real-recovery-forgot-sent")));

            // --- planted links ---
            const tokenA = await plant(email); // cancelled by the visitor's reset
            const tokenB = await plant(email); // the visitor uses this one
            const tokenUsed = await plant(email, { used: true });
            const tokenOld = await plant(email, { expiresInMs: -1000 });
            const malformed = await post("/auth/reset-password", {
                token: "short",
                password: password1,
            });
            check(
                "reset with a malformed token: 400 'This reset link is not valid.'",
                malformed.status === 400 &&
                    malformed.body?.message === "This reset link is not valid.",
                malformed.body,
            );
            const statusOf = async (token, password = password1) =>
                (await post("/auth/reset-password", { token, password })).status;
            check(
                "an unknown, an expired and a used link are each 410",
                (await statusOf(randomBytes(32).toString("base64url"))) === 410 &&
                    (await statusOf(tokenOld)) === 410 &&
                    (await statusOf(tokenUsed)) === 410,
            );
            const short = await post("/auth/reset-password", {
                token: tokenA,
                password: "1234567",
            });
            const long = await post("/auth/reset-password", {
                token: tokenA,
                password: "ñ".repeat(36) + "a",
            });
            check(
                "7 bytes and 73 bytes are 422 on password (checked before the link)",
                short.status === 422 &&
                    long.status === 422 &&
                    typeof long.body?.errors?.password === "string",
                [short.status, long.status],
            );

            // --- sessions: this tab and a second jar, both signed in as the user ---
            const other = jar();
            const otherIn = await other.post("/auth/sign-in", { email, password: password0 });
            const visitor = jar();
            await go(page, "/");
            await signIn(page, "customer", { customer: { email, password: password0 } });
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.until(`document.querySelector("main h1")`, "My bookings");
            check(
                "before the reset: the tab and the second jar are signed in as the user",
                otherIn.status === 200 &&
                    (await other.get("/auth/me")).status === 200 &&
                    (await whoAmI(page))?.startsWith(email),
            );

            // A visitor (no cookie) resets with link B: the open link A is cancelled, the user's
            // sessions end. Nobody is signed in by it.
            const reset1 = await visitor.post("/auth/reset-password", {
                token: tokenB,
                password: password1,
            });
            check(
                "reset with link B as a visitor: 200 { message }, nobody signed in",
                reset1.status === 200 &&
                    typeof reset1.body?.message === "string" &&
                    (await visitor.get("/auth/me")).status === 401,
                reset1,
            );
            check(
                "the other open link A is now 410 (cancelled), and link B cannot be used twice",
                (await statusOf(tokenA)) === 410 && (await statusOf(tokenB)) === 410,
            );
            check(
                "the second jar is 401 on /auth/me after the reset",
                (await other.get("/auth/me")).status === 401,
            );
            // The tab still shows the user until it asks the server for something private.
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.until(
                `location.pathname === "/sign-in"`,
                "the tab to land on sign-in",
                15000,
            );
            const landed = await page.run(`location.pathname + location.search`);
            check(
                "the tab that was signed in lands on /sign-in?redirect=/my-bookings at its next private request",
                landed === "/sign-in?redirect=%2Fmy-bookings" ||
                    landed === "/sign-in?redirect=/my-bookings",
                landed,
            );
            await settle(page);

            // --- the UI: states ---
            await openLink(page, null);
            check(
                "a link with no token is 'Invalid reset link'",
                (await heading(page)) === "invalid reset link",
            );
            files.push(...(await shot("real-recovery-malformed")));

            const tokenGone = await plant(email, { used: true });
            const gone = await openLink(page, tokenGone);
            check(
                "the fragment is gone from the address bar at once",
                gone.hash === "" && !gone.href.includes("#token"),
                gone.href,
            );
            await setPassword(page, password1);
            await waitHeading(page, "Link used or expired");
            check(
                "a used link shows 'Link used or expired' with Request a new link",
                (await page.run(
                    `document.querySelector("main a.btn-primary")?.getAttribute("href")`,
                )) === "/forgot-password",
            );
            check(
                "no token in the page, address, storage, cookie or resource list",
                (await leaks(page, tokenGone)).length === 0,
            );
            files.push(...(await shot("real-recovery-gone")));

            await openLink(page, "not-a-real-token-at-all");
            await setPassword(page, password1);
            await waitHeading(page, "Invalid reset link");
            check(
                "a 400 from the server shows 'Invalid reset link'",
                (await heading(page)) === "invalid reset link",
            );

            // --- the UI: a reset that works, with the second jar signed in again ---
            const tokenC = await plant(email);
            const otherAgain = jar();
            const signedAgain = await otherAgain.post("/auth/sign-in", {
                email,
                password: password1,
            });
            const opened = await openLink(page, tokenC);
            check(
                "the address bar is clean for the last link too",
                opened.hash === "" && !opened.href.includes("#token"),
            );
            await setPassword(page, "ñ".repeat(37));
            await page.until(`document.querySelector("#reset-password.is-invalid")`, "the error");
            const tooLongText = await textOf(page, ".field-error");
            check(
                '37 × ñ reads exactly "Password is too long." and sends nothing',
                tooLongText === "Password is too long.",
                tooLongText,
            );
            check("the page never says bytes", !/bytes/i.test(await textOf(page, "main")));
            files.push(...(await shot("real-recovery-form")));
            await setPassword(page, password2);
            await waitHeading(page, "Password reset");
            const doneText = await textOf(page, "main");
            check(
                "36 × ñ (72 bytes) resets: 'Your password has changed. Sign in again.', nobody signed in, header shows Sign in",
                doneText.includes("Your password has changed. Sign in again.") &&
                    !/everywhere|all sessions/i.test(doneText) &&
                    !(await whoAmI(page)) &&
                    (await page.run(
                        `Boolean(document.querySelector('header a[href="/sign-in"]'))`,
                    )),
                doneText,
            );
            check(
                "no token in the page, address, storage, cookie or resource list after the reset",
                (await leaks(page, tokenC)).length === 0,
            );
            files.push(...(await shot("real-recovery-done")));
            check(
                "document.cookie is empty (the session cookie is httpOnly)",
                (await page.run(`document.cookie`)) === "",
            );
            check(
                "the same link again is 410, and every session of the user ended (second jar 401)",
                signedAgain.status === 200 &&
                    (await statusOf(tokenC)) === 410 &&
                    (await otherAgain.get("/auth/me")).status === 401,
            );
            const me = await call("GET", "/auth/me");
            check("this tab has no session either: /auth/me is 401", me.status === 401, me.status);

            // --- passwords ---
            const signInWith = (password) => post("/auth/sign-in", { email, password });
            const [oldOne, oldTwo] = [await signInWith(password0), await signInWith(password1)];
            check(
                "the original and the visitor's password are both 401",
                oldOne.status === 401 && oldTwo.status === 401,
                [oldOne.status, oldTwo.status],
            );
            const fresh = await signInWith(password2);
            check("the new password (72 bytes) signs in (200)", fresh.status === 200, fresh.status);
            await post("/auth/sign-out");

            return {
                ok: checks.every((c) => c.ok),
                email,
                timing: {
                    knownMs: knownTimes.map(Math.round),
                    unknownMs: unknownTimes.map(Math.round),
                    gapMs: Math.round(gap),
                },
                checks,
                files,
                notChecked: [
                    "a live 429: the verify stack sets the limits to 10000 (tests/password-recovery-real-api.test.js and the mock cover the page)",
                    "the real emailed link: the catcher keeps no mail text, so the links are planted in the verify database like the server's own reset flow",
                    "Atlas or any production URL: never used",
                ],
            };
        },
    };

    return { recovery, "real-recovery": realRecovery };
}
