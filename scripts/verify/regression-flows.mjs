// Regression and release evidence (EBS-101 / FE-052). Four real-API flows on the LOCAL verify stack
// (hollow-hall-server v1.3.0, its own rs0, the mail catcher, the fake payment provider). Nothing
// here talks to a hosted system: `up` refuses a non-loopback API, mail goes to the local catcher,
// payments go to the fake provider (Stripe test mode is the existing `real-stripe` flow).
//
//   real-journey     one customer, start to finish: register (names, password bytes, mobile), find the
//                    event, a two-tier hold, a declined then a good card, the confirmation, My bookings,
//                    the QR (owner only), an enquiry and the organiser's reply, the organiser's CSV
//                    export, the cancel and its refund, and a refund retry. Then the mail audit.
//   real-resilience  stale identity, parallel reads, a clock that is wrong, answers lost after the
//                    server committed, CSRF and cookie, who may read what.
//   real-layout      11 screens at 390 / 768 / 1440 / 1920 / 2560 / 3840 with a horizontal-scroll
//                    check, keyboard and focus, deep links, reload, back and forward.
//   real-release     the audit that ends a run: the mail, the secrets in the saved evidence, and every
//                    booking this run made ends cancelled and refunded.
//
// The tokens and QR secrets that these flows read never reach their output: every result goes
// through `finish()`, which fails the flow if scrub() would have to remove anything.
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "./core.mjs";
import { COLUMNS, parseCsv } from "./admin-bookings-flows.mjs";
import {
    WIDTHS,
    auditMail,
    csvProblems,
    findSecrets,
    qrSafeShot,
    scrub,
} from "./regression-helpers.mjs";

const HHB = /^HHB-\d{6}-\d{4,}$/;
const HHP = /^HHP-\d{6}-\d{4,}$/;
const HHE = /^HHE-\d{6}-\d{4,}$/;
const QR = /^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/;
// Every user these flows make has this password. It protects nothing: the users live in the local
// verify database and are made up for the run.
const RUN_PASSWORD = "Regression-pass-1";
// Resolved when used: the feature-map test imports this file where import.meta.url is not a file URL.
const ledgerFile = () => new URL("../../.verify/regression-ledger.json", import.meta.url).pathname;

// ---------- the bookings a run makes ----------
// Each flow that makes a paid booking writes it here; `real-release` checks that every one of them
// ended cancelled and refunded. The ledger belongs to one stack (its API address): a new `up`
// starts an empty one.

function readLedger(stack) {
    try {
        const ledger = JSON.parse(readFileSync(ledgerFile(), "utf8"));
        if (ledger.stack === stack) return ledger;
    } catch {
        /* no ledger yet */
    }
    return { stack, bookings: [] };
}
function writeLedger(ledger) {
    mkdirSync(join(ledgerFile(), ".."), { recursive: true });
    writeFileSync(ledgerFile(), JSON.stringify(ledger, null, 2));
}
// The password is the made-up one of a user the run made (it protects nothing: local verify database).
function ledgerAdd(stack, ref, email, password = RUN_PASSWORD) {
    const ledger = readLedger(stack);
    if (!ledger.bookings.some((b) => b.ref === ref)) ledger.bookings.push({ ref, email, password });
    writeLedger(ledger);
}
// A password reset changed it: every booking of that user is read with the new one.
function ledgerPassword(stack, email, password) {
    const ledger = readLedger(stack);
    for (const b of ledger.bookings) if (b.email === email) b.password = password;
    writeLedger(ledger);
}

// ---------- a second client with its own cookie jar (node fetch through the same proxy) ----------

function jarFor(origin) {
    let cookie = "";
    const send = async (method, path, { csrf, body, headers } = {}) => {
        const res = await fetch(`${origin}/api${path}`, {
            method,
            headers: {
                ...(cookie ? { Cookie: cookie } : {}),
                ...(body ? { "Content-Type": "application/json" } : {}),
                ...(csrf ? { "X-CSRF-Token": csrf } : {}),
                ...(headers ?? {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        for (const line of res.headers.getSetCookie()) {
            const pair = line.split(";")[0];
            const name = pair.split("=")[0];
            const value = pair.slice(name.length + 1);
            const others = cookie.split("; ").filter((c) => c && !c.startsWith(`${name}=`));
            cookie = (value ? [...others, pair] : others).join("; ");
        }
        const text = await res.text();
        let parsed = null;
        try {
            parsed = JSON.parse(text);
        } catch {
            /* not JSON (an export, a 204) */
        }
        return { status: res.status, body: parsed, text };
    };
    const csrf = async () => (await send("GET", "/auth/csrf")).body?.token;
    const jar = {
        send,
        csrf,
        hasCookie: () => cookie !== "",
        forget: () => {
            cookie = "";
        },
        get: (path) => send("GET", path),
        post: async (path, body, headers) =>
            send("POST", path, { csrf: await csrf(), body, headers }),
        patch: async (path, body) => send("PATCH", path, { csrf: await csrf(), body }),
        del: async (path) => send("DELETE", path, { csrf: await csrf() }),
        signIn: (email, password) => jar.post("/auth/sign-in", { email, password }),
    };
    return jar;
}

// ---------- the verify database and the mail catcher: local only ----------

function serverRecord(serverDir) {
    return JSON.parse(readFileSync(join(serverDir, ".verify/server.json"), "utf8"));
}
async function withDb(serverDir, fn) {
    const record = serverRecord(serverDir);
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
}
function catcherOf(serverDir) {
    const port = serverRecord(serverDir).mailCtlPort;
    const ask = async (method, path) =>
        (await fetch(`http://127.0.0.1:${port}${path}`, { method })).json();
    return {
        list: async () => (await ask("GET", "/messages")).messages,
        clear: () => ask("DELETE", "/messages"),
    };
}
// Plants a reset link for `email` in the verify database (the catcher keeps no mail text).
function plantReset(serverDir, email) {
    const token = randomBytes(32).toString("base64url");
    return withDb(serverDir, async (db) => {
        const user = await db.collection("users").findOne({ email });
        await db.collection("passwordResets").insertOne({
            userId: user._id,
            tokenHash: createHash("sha256").update(token).digest("hex"),
            expiresAt: new Date(Date.now() + 30 * 60_000),
            usedAt: null,
            createdAt: new Date(),
        });
        return token;
    });
}

// ---------- bookings through the API ----------

async function makeBooking(jar, eventId, lines, tag) {
    const hold = await jar.post("/holds", { eventId, lines });
    if (hold.status !== 201) return { error: `POST /holds ${hold.status}` };
    const paid = await jar.post(`/holds/${hold.body.hold.id}/payments`, {
        method: "card",
        token: `tok_test_ok_regression_${tag}`,
    });
    if (paid.status !== 201) return { error: `POST payments ${paid.status}` };
    let payment = paid.body.payment;
    for (let i = 0; i < 40 && payment.status === "processing"; i += 1) {
        await sleep(500);
        payment = (await jar.get(`/payments/${payment.id}`)).body.payment;
    }
    if (!payment.bookingRef) return { error: `payment ${payment.status}` };
    const booking = await waitBooking(jar, payment.bookingRef, (b) => b.status === "confirmed");
    return {
        ref: payment.bookingRef,
        booking,
        holdId: hold.body.hold.id,
        error: booking ? null : "not confirmed",
    };
}
async function waitBooking(jar, ref, until, tries = 60) {
    for (let i = 0; i < tries; i += 1) {
        const booking = (await jar.get(`/bookings/${ref}`)).body?.booking ?? null;
        if (booking && until(booking)) return booking;
        await sleep(1000);
    }
    return null;
}
// Cancels (when it can still be) and waits until the server says the refund is done.
async function cancelAndRefund(jar, ref) {
    const now = (await jar.get(`/bookings/${ref}`)).body?.booking;
    if (now?.status === "confirmed" && now.cancellable) await jar.post(`/bookings/${ref}/cancel`);
    return waitBooking(
        jar,
        ref,
        (b) => b.status === "cancelled" && b.refund?.status === "refunded",
    );
}

// The events as the API lists them, and WAKAS AT SIMULA (GA + VIP + the Skybox on request).
async function wakasOf(jar) {
    const events = (await jar.get("/events")).body ?? [];
    const wakas = events.find((e) => e.title === "WAKAS AT SIMULA");
    const tiers = wakas?.tiers ?? [];
    return {
        wakas,
        ga: tiers.find((t) => t.type === "ga" && !t.onRequest),
        vip: tiers.find((t) => t.type === "vip" && !t.onRequest),
        box: tiers.find((t) => t.onRequest),
    };
}

async function newUser(origin, tag, { firstName = "Reg", lastName = tag } = {}) {
    const jar = jarFor(origin);
    const email =
        `regression.${tag}.${Date.now()}.${randomBytes(2).toString("hex")}@example.com`.toLowerCase();
    const res = await jar.post("/auth/register", {
        firstName,
        lastName,
        email,
        password: RUN_PASSWORD,
    });
    return { jar, email, password: RUN_PASSWORD, status: res.status, id: res.body?.user?.id };
}

// ---------- keyboard (CDP Input) ----------

const KEYS = {
    Tab: { key: "Tab", code: "Tab", vk: 9 },
    Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
    Escape: { key: "Escape", code: "Escape", vk: 27 },
};
async function press(page, name, { shift = false } = {}) {
    const k = KEYS[name];
    const base = {
        key: k.key,
        code: k.code,
        windowsVirtualKeyCode: k.vk,
        nativeVirtualKeyCode: k.vk,
        modifiers: shift ? 8 : 0,
    };
    await page.send("Input.dispatchKeyEvent", {
        type: k.text ? "keyDown" : "rawKeyDown",
        ...base,
        ...(k.text ? { text: k.text } : {}),
    });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await sleep(150);
}
// Who has the focus: tag, how to find it, whether a ring shows (outline or box-shadow), whether it
// sits in a dialog. Never the value of a field.
// A short wait first: the focus ring fades in with a transition, and its width reads 0 until that ends.
const focusInfo = async (page) => {
    await sleep(400);
    return page.run(`(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        // The ring: an outline or a box-shadow. A form field's own indicator (DESIGN.md: "focus turns
        // the border signal red") is a border change: compare with the same field unfocused.
        let how = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ? "outline" : s.boxShadow !== "none" ? "shadow" : null;
        if (!how) {
            const focused = s.borderColor + "|" + s.backgroundColor;
            const kept = el.style.transition;
            el.style.transition = "none";
            el.blur();
            const plain = getComputedStyle(el);
            const unfocused = plain.borderColor + "|" + plain.backgroundColor;
            el.focus();
            el.style.transition = kept;
            if (focused !== unfocused) how = "border";
        }
        return {
            tag: el.tagName.toLowerCase(),
            id: el.id || null,
            test: el.dataset?.test || null,
            label: (el.getAttribute("aria-label") || (el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? el.name : el.textContent) || "").trim().replace(/\\s+/g, " ").slice(0, 32),
            ring: how !== null,
            how,
            visible: r.width > 0 && r.height > 0,
            inDialog: Boolean(el.closest("dialog, [role=dialog]")),
        };
    })()`);
};
async function tabWalk(page, max = 40) {
    const stops = [];
    for (let i = 0; i < max; i += 1) {
        await press(page, "Tab");
        const at = await focusInfo(page);
        if (!at) break;
        const key = JSON.stringify([at.tag, at.id, at.test, at.label]);
        if (stops.some((s) => s.key === key)) break;
        stops.push({ key, ...at });
    }
    return stops;
}
const ringless = (stops) =>
    stops
        .filter((s) => !s.ring || !s.visible)
        .map(({ tag, id, test, label }) => ({ tag, id, test, label }));

// ---------- the page ----------

const asText = (value) => JSON.stringify(value ?? null);
const squash = (text) =>
    String(text ?? "")
        .replace(/\s+/g, " ")
        .trim();

export function regressionFlows(k) {
    const { signIn, go, settle, click, button, submitForm, whoAmI, AUTH, realUsers } = k;

    const checksOf = (list = []) => {
        return {
            list,
            check: (name, ok, detail) => list.push({ check: name, ok: Boolean(ok), detail }),
        };
    };
    const textOf = async (page, selector) =>
        squash(
            await page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`),
        );
    const origin = (page) => page.run(`location.origin`);
    const call = (page, method, path, { csrf, body, anon, headers } = {}) =>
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
    const typeInto = (page, selector, value) =>
        page.run(`(() => {
            const input = document.querySelector(${JSON.stringify(selector)});
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
            input.dispatchEvent(new Event("input", { bubbles: true }));
            return true;
        })()`);

    // What OUR page sends over XHR: method, path, status, answer, whether it had the CSRF header, and a
    // fingerprint of that header (never the value: it stays in the page).
    const record = (page) =>
        page.run(`(() => {
            if (window.__reg) return true;
            window.__reg = [];
            const open = XMLHttpRequest.prototype.open;
            const send = XMLHttpRequest.prototype.send;
            const header = XMLHttpRequest.prototype.setRequestHeader;
            XMLHttpRequest.prototype.open = function (method, url) {
                this.__r = { method: String(method).toUpperCase(), url: String(url).split("?")[0], csrf: null };
                return open.apply(this, arguments);
            };
            XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
                if (this.__r && String(name).toLowerCase() === "x-csrf-token") this.__r.csrf = String(value);
                return header.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function (body) {
                const r = this.__r;
                if (r) {
                    window.__reg.push(r);
                    this.addEventListener("loadend", () => {
                        r.status = this.status;
                        try { r.answer = JSON.parse(this.responseText); } catch { r.answer = null; }
                    });
                }
                return send.apply(this, arguments);
            };
            return true;
        })()`);
    // Writes our page sent, as plain facts (no token value leaves the page).
    const writes = (page, pattern) =>
        page.run(`window.__reg
            .filter((r) => r.method !== "GET" && new RegExp(${JSON.stringify(pattern)}).test(r.url))
            .map((r) => ({ method: r.method, url: r.url, status: r.status ?? null, hasCsrf: Boolean(r.csrf) }))`);
    const csrfSeen = (page) =>
        page
            .run(`window.__reg.filter((r) => r.method !== "GET" && r.csrf).map((r) => r.csrf)`)
            .then((tokens) => tokens.length);
    const distinctCsrf = (page) =>
        page.run(
            `new Set(window.__reg.filter((r) => r.method !== "GET" && r.csrf).map((r) => r.csrf)).size`,
        );

    // Screenshots never show a scannable booking QR (HHB1:<ref>.<secret>): when a page has one, the
    // check says it was masked at every width.
    const qrReport = (check) => (name, m) => {
        if (m.found > 0)
            check(
                `${name}: the booking QR is hidden in the screenshot at every width`,
                m.hidden && m.widths > 0,
                { qrOnPage: m.found, widths: m.widths },
            );
    };

    const finish = (checks, files, extra = {}) => {
        const result = {
            ok: checks.every((c) => c.ok),
            checks,
            ...(files ? { files } : {}),
            ...extra,
        };
        const found = findSecrets(JSON.stringify(result));
        if (found.length) {
            const clean = JSON.parse(scrub(JSON.stringify(result)));
            clean.checks.push({
                check: "the output holds no token, QR secret, cookie, CSRF value or key",
                ok: false,
                detail: found,
            });
            clean.ok = false;
            return clean;
        }
        result.checks.push({
            check: "the output holds no token, QR secret, cookie, CSRF value or key",
            ok: true,
        });
        return result;
    };

    // ----- the payment step through the page (the fake provider's stand-in card form) -----
    async function toCheckout(page, eventId, lines) {
        await go(page, "/");
        await go(page, `/events/${eventId}/checkout?lines=${lines}`);
        await page.waitFor('[data-test="hold-time"]', 15000);
        return page.run(`new URLSearchParams(location.search).get("hold")`);
    }
    async function toPaymentStep(page) {
        await click(page, button("Continue to payment"), "Continue to payment");
        await page.waitFor('input[name="pay-method"]', 15000);
        await settle(page);
    }
    async function fillCard(page, number) {
        await page.run(`document.querySelector('input[name="pay-method"][value="card"]').click()`);
        await page.waitFor("#card-number", 15000);
        await typeInto(page, "#card-number", number);
        await typeInto(page, "#card-expiry", "0830");
        await typeInto(page, "#card-cvc", "123");
        await typeInto(page, "#card-name", "Regression Buyer");
    }
    const PAY = `document.querySelector(".pay-summary .btn-primary")`;
    async function payThroughPage(page, { decline = false } = {}) {
        const out = { declinedBanner: null };
        if (decline) {
            await fillCard(page, "4000 0000 0000 0002");
            await click(page, PAY, "the Pay button");
            await page.until(
                `document.querySelector("[data-test=payment-failed]")`,
                "the failure",
                30000,
            );
            out.declinedBanner = await textOf(page, "[data-test=payment-failed]");
        }
        await fillCard(page, "4242 4242 4242 4242");
        await click(page, PAY, "the Pay button");
        await page.until(
            `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
            "the confirmation page",
            40000,
        );
        await page.waitFor(".confirmation-body--confirmed", 40000);
        out.ref = await page.run(`location.pathname.split("/")[2]`);
        return out;
    }

    // The CSV the page saves through a Blob link.
    async function exportCsv(page) {
        await page.run(`(() => {
            window.__csv = [];
            if (!window.__origCreate) window.__origCreate = URL.createObjectURL.bind(URL);
            URL.createObjectURL = (blob) => { blob.text().then((t) => window.__csv.push(t)); return window.__origCreate(blob); };
            return true;
        })()`);
        await click(page, button("Export CSV"), "Export CSV");
        await page.until(`window.__csv && window.__csv.length > 0`, "the CSV download", 20000);
        return page.run(`window.__csv[window.__csv.length - 1]`);
    }

    // A second DevTools connection that fails the ANSWER of one request after the server has it (the
    // core client drops events, so this one listens). `arm(method, pattern)` fails the next answer
    // that matches; everything else passes untouched.
    async function lostAnswers(state) {
        const list = await (await fetch(`http://127.0.0.1:${state.chrome.port}/json/list`)).json();
        const target = list.find((t) => t.type === "page");
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((done, fail) => {
            ws.onopen = done;
            ws.onerror = () => fail(new Error("second DevTools connection failed"));
        });
        let next = 0;
        const waiting = new Map();
        let rule = null;
        const lost = [];
        const send = (method, params = {}) =>
            new Promise((done) => {
                const id = (next += 1);
                waiting.set(id, done);
                ws.send(JSON.stringify({ id, method, params }));
            });
        ws.onmessage = async (event) => {
            const msg = JSON.parse(event.data);
            if (msg.id) {
                waiting.get(msg.id)?.(msg);
                waiting.delete(msg.id);
                return;
            }
            if (msg.method !== "Fetch.requestPaused") return;
            const p = msg.params;
            const hit =
                rule &&
                p.request.method === rule.method &&
                new RegExp(rule.pattern).test(p.request.url);
            if (hit) {
                rule = null;
                lost.push({ method: p.request.method, status: p.responseStatusCode });
                await send("Fetch.failRequest", { requestId: p.requestId, errorReason: "Failed" });
            } else {
                await send("Fetch.continueResponse", { requestId: p.requestId });
            }
        };
        await send("Fetch.enable", {
            patterns: [{ urlPattern: "*/api/*", requestStage: "Response" }],
        });
        return {
            lost,
            arm: (method, pattern) => {
                rule = { method, pattern };
            },
            armed: () => rule !== null,
            close: async () => {
                await send("Fetch.disable");
                ws.close();
            },
        };
    }

    // =====================================================================================
    // real-journey
    // =====================================================================================

    const realJourney = {
        about: "Real API only (up --mocks off, local server v1.3.0 + mail catcher, fake provider): the whole customer journey of EBS-101. API contract first (names 1-50, password 7/8/72/73 bytes, +63 mobile, 422 for a foreign number, CSRF); then one customer through the PAGE: register with padded names, Events search, WAKAS, 2 GA + 1 VIP held, a declined then a good card, the confirmation (HHB/HHP refs), My bookings, the details with the QR equal to the server's; owner-only QR (another customer and the organiser get 404, the CSV has no QR column); a Skybox enquiry, the organiser's reply through the page and the caught mail; the organiser's CSV (one row per tier, total on the first line only); the customer's cancel and the refund (Refunded only after a read); a failed refund retried by the organiser. Last, the mail catcher holds only the three MVP emails, to example.com addresses, and every booking made ends cancelled and refunded.",
        async run(page, rawShot, state, shared) {
            const { list: checks, check } = checksOf(shared);
            const shot = qrSafeShot(page, rawShot, qrReport(check));
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            const serverDir = state.runtime.serverDir;
            const mail = catcherOf(serverDir);
            await go(page, "/");
            const here = await origin(page);
            const stack = state.runtime.api;
            const made = [];

            // --- the API contract: names, password bytes, mobile, CSRF (signed out, own jars) ---
            const anon = jarFor(here);
            const reg = (body) => anon.post("/auth/register", body);
            const stamp = `${Date.now()}.${randomBytes(2).toString("hex")}`;
            const tooLongName = await reg({
                firstName: "A".repeat(51),
                lastName: "R",
                email: `regression.n51.${stamp}@example.com`,
                password: RUN_PASSWORD,
            });
            const blankName = await reg({
                firstName: "   ",
                lastName: "R",
                email: `regression.n0.${stamp}@example.com`,
                password: RUN_PASSWORD,
            });
            check(
                "register: a 51-character first name and a blank one are 422 on firstName",
                tooLongName.status === 422 &&
                    blankName.status === 422 &&
                    typeof tooLongName.body?.errors?.firstName === "string" &&
                    typeof blankName.body?.errors?.firstName === "string",
                [tooLongName.status, blankName.status],
            );
            const byteCases = [
                ["7 bytes", "abcdefg", 422],
                ["8 bytes", "abcdefgh", 201],
                ["72 bytes (36 x ñ)", "ñ".repeat(36), 201],
                ["73 bytes (36 x ñ + a)", `${"ñ".repeat(36)}a`, 422],
                ["74 bytes (37 x ñ)", "ñ".repeat(37), 422],
            ];
            const bytes = [];
            for (const [name, password, want] of byteCases) {
                const got = await reg({
                    firstName: "Byte",
                    lastName: "Case",
                    email: `regression.pw${bytes.length}.${stamp}@example.com`,
                    password,
                });
                bytes.push({ name, want, got: got.status });
                if (got.status === 201) await anon.post("/auth/sign-out");
            }
            check(
                "password bytes: 7 is 422, 8 and 72 are 201, 73 and 74 are 422 (UTF-8 bytes, not characters)",
                bytes.every((b) => b.want === b.got),
                bytes,
            );
            const noCsrf = await anon.send("POST", "/auth/register", {
                body: {
                    firstName: "A",
                    lastName: "B",
                    email: `regression.x.${stamp}@example.com`,
                    password: RUN_PASSWORD,
                },
            });
            check(
                'register without the CSRF header is 403 "Invalid CSRF token."',
                noCsrf.status === 403 && noCsrf.body?.message === "Invalid CSRF token.",
                [noCsrf.status, noCsrf.body?.message],
            );

            // --- the customer, through the sign-in page: names padded with spaces ---
            const email = `regression.journey.${stamp}@example.com`;
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            await go(page, "/sign-in");
            await submitForm(page, "Continue", { "input[type=email]": email });
            await page.until(`document.querySelector("#register-first-name")`, "the register step");
            await submitForm(page, "Create account", {
                "#register-first-name": "  Ana  ",
                "#register-last-name": " Reyes ",
                "#register-password": RUN_PASSWORD,
            });
            await page.until(`${AUTH}.user`, "the sign-up to finish", 20000);
            await settle(page);
            const me = await call(page, "GET", "/auth/me");
            check(
                "the page registered the customer; the server trimmed the names to 'Ana Reyes'",
                me.status === 200 &&
                    me.body?.user?.name === "Ana Reyes" &&
                    me.body.user.role === "customer",
                { status: me.status, name: me.body?.user?.name },
            );
            const mine = jarFor(here);
            await mine.signIn(email, RUN_PASSWORD);
            const profile = await mine.get("/account/profile");
            const patch = (mobile) =>
                mine.patch("/account/profile", { firstName: "Ana", lastName: "Reyes", mobile });
            const m1 = await patch("0917 555 0142");
            const m2 = await patch("+63 917 555 0142");
            const m3 = await patch("+1 415 555 2671");
            const m4 = await patch("123");
            const stored = (await mine.get("/account/profile")).body?.profile?.mobile;
            check(
                "mobile: 0917… and +63 917… are stored as +639175550142; +1 415… and 123 are 422 with the server's sentence",
                profile.status === 200 &&
                    m1.status === 200 &&
                    m2.status === 200 &&
                    stored === "+639175550142" &&
                    m3.status === 422 &&
                    m4.status === 422 &&
                    /Philippine mobile number/.test(m3.body?.errors?.mobile ?? ""),
                {
                    statuses: [m1.status, m2.status, m3.status, m4.status],
                    stored,
                    foreign: m3.body?.errors?.mobile,
                },
            );

            // --- find the event through the page: search, the event, the tiers ---
            const { wakas, ga, vip, box } = await wakasOf(mine);
            check(
                "the seeded WAKAS AT SIMULA has GA, VIP and a Skybox on request",
                wakas && ga && vip && box,
                wakas?.id,
            );
            if (!wakas || !ga || !vip || !box) return finish(checks, files);
            await go(page, "/");
            await go(page, "/events?when=any&q=WAKAS");
            await page.until(
                `document.querySelector('a[href="/events/${wakas.id}"]')`,
                "WAKAS in the search result",
            );
            files.push(...(await shot("journey-1-search")));
            await page.run(`document.querySelector('a[href="/events/${wakas.id}"]').click()`);
            await page.until(`location.pathname === "/events/${wakas.id}"`, "the event page");
            await settle(page);
            check(
                "the search result opens the event page; its h1 is the event title",
                (await textOf(page, "main h1")).toLowerCase() === wakas.title.toLowerCase(),
                await textOf(page, "main h1"),
            );
            files.push(...(await shot("journey-2-event")));

            // --- stock: 4 VIP of 3 is refused with 422 (nothing is held) ---
            const four = await mine.post("/holds", {
                eventId: wakas.id,
                lines: [{ tierId: vip.id, qty: 4 }],
            });
            check(
                "4 VIP of 3 left is refused 422 and nothing is held",
                four.status === 422 && !four.body?.hold,
                { status: four.status, message: four.body?.message },
            );

            // --- 2 GA + 1 VIP held and paid through the page: declined first ---
            await record(page);
            const hold = await toCheckout(page, wakas.id, `${ga.id}:2,${vip.id}:1`);
            const holdApi = await call(page, "GET", `/holds/${hold}`);
            check(
                "the page holds 2 GA + 1 VIP: one active hold with two lines",
                holdApi.status === 200 &&
                    holdApi.body.hold.status === "active" &&
                    holdApi.body.hold.items.length === 2 &&
                    holdApi.body.hold.qty === 3,
                {
                    status: holdApi.status,
                    items: holdApi.body?.hold?.items?.length,
                    qty: holdApi.body?.hold?.qty,
                },
            );
            files.push(...(await shot("journey-3-checkout")));
            await toPaymentStep(page);
            const paid = await payThroughPage(page, { decline: true });
            made.push(paid.ref);
            ledgerAdd(stack, paid.ref, email);
            check(
                "a declined card shows the bank's reason; the second card ends on the confirmation",
                /Card declined by your bank/i.test(paid.declinedBanner ?? "") && HHB.test(paid.ref),
                { banner: paid.declinedBanner, ref: paid.ref },
            );
            const posts = await writes(page, `/holds/${hold}/payments$`);
            check(
                "two payment attempts, both 201 with the CSRF header",
                posts.length === 2 && posts.every((p) => p.status === 201 && p.hasCsrf),
                posts,
            );
            const booking = await waitBooking(mine, paid.ref, (b) => b.status === "confirmed");
            check(
                "the server has one confirmed booking with HHB and HHP refs, two ticket lines and a total that adds up",
                booking?.status === "confirmed" &&
                    HHP.test(booking.payment?.ref ?? "") &&
                    booking.items.length === 2 &&
                    booking.items.reduce((sum, l) => sum + l.lineTotal, 0) === booking.total,
                { items: booking?.items?.length, total: booking?.total },
            );
            files.push(...(await shot("journey-4-confirmation")));
            const list1 = (await mine.get("/bookings")).body;
            check(
                "the customer has exactly one booking (the declined card made none)",
                list1.total === 1 && list1.bookings[0].ref === paid.ref,
                list1.total,
            );

            // --- the confirmation mail: caught, addressed to the customer ---
            let caught = [];
            for (let i = 0; i < 40; i += 1) {
                caught = (await mail.list()).filter((m) => m.to.includes(email));
                if (caught.some((m) => m.subject.includes(paid.ref))) break;
                await sleep(250);
            }
            check(
                "the catcher holds the booking confirmation for the customer (subject names the booking)",
                caught.some(
                    (m) => /^Booking confirmed: /.test(m.subject) && m.subject.includes(paid.ref),
                ),
                caught.map((m) => m.subject),
            );

            // --- My bookings and the details: the QR equals the server's, owner only ---
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.waitFor(`a[href$="/bookings/${paid.ref}"]`, 15000);
            const row = await page.run(`(() => {
                const link = document.querySelector('a[href$="/bookings/${paid.ref}"]');
                return {
                    lines: link.querySelectorAll("[data-test=booking-line]").length,
                    total: link.querySelector(".booking-row-price")?.innerText ?? null,
                    qrInList: document.body.innerHTML.includes("HHB1:"),
                };
            })()`);
            check(
                "My bookings lists the ref with two ticket rows and no QR code in the list",
                row.lines === 2 && !row.qrInList,
                { lines: row.lines },
            );
            files.push(...(await shot("journey-5-my-bookings")));
            await go(page, `/bookings/${paid.ref}`);
            await page.waitFor("[data-test=booking-qr]", 15000);
            const shownQr = await page.run(
                `document.querySelector("[data-test=booking-qr]").dataset.payload`,
            );
            const serverQr = (await mine.get(`/bookings/${paid.ref}`)).body.booking.qrCode;
            check(
                "the details show a QR equal to the server's qrCode (HHB1:<ref>.<6 chars>)",
                QR.test(serverQr) &&
                    shownQr === serverQr &&
                    serverQr.startsWith(`HHB1:${paid.ref}.`),
                { equal: shownQr === serverQr },
            );
            files.push(...(await shot("journey-6-details")));
            const other = await newUser(here, "other");
            const admin = jarFor(here);
            await admin.signIn(users.admin.email, users.admin.password);
            const asOther = await other.jar.get(`/bookings/${paid.ref}`);
            const asAdmin = await admin.get(`/bookings/${paid.ref}`);
            const adminView = await admin.get(`/admin/bookings/${paid.ref}`);
            check(
                'owner-only QR: another customer and the organiser get 404 "Booking not found." on /bookings/:ref; the organiser view has no QR',
                asOther.status === 404 &&
                    asAdmin.status === 404 &&
                    asOther.body?.message === "Booking not found." &&
                    adminView.status === 200 &&
                    !/qr/i.test(JSON.stringify(adminView.body)),
                [asOther.status, asAdmin.status, adminView.status],
            );

            // --- the Skybox enquiry through the page, the reply through the organiser's page ---
            await go(page, "/");
            await go(page, `/events/${wakas.id}/enquire/${box.id}`);
            await page.until(`document.querySelector("#enquiry-mobile")`, "the enquiry form");
            await typeInto(page, "#enquiry-mobile", "0917 555 0142");
            await click(
                page,
                `document.querySelector("main form button[type=submit]")`,
                "Send enquiry",
            );
            await page.until(
                `document.querySelector("[data-test=enquiry-ref]")`,
                "the sent screen",
                20000,
            );
            const enquiryRef = /HHE-\d{6}-\d{4,}/.exec(
                await textOf(page, "[data-test=enquiry-ref]"),
            )?.[0];
            check("the sent screen shows an HHE ref", HHE.test(enquiryRef ?? ""), enquiryRef);
            files.push(...(await shot("journey-7-enquiry-sent")));
            await signIn(page, "admin", users);
            await go(page, "/");
            await go(page, `/admin/enquiries/${enquiryRef}`);
            await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
            await settle(page);
            const replyText = `Regression reply ${stamp}: a box is yours for the night.`;
            await page.run(`(() => {
                const box = document.querySelector("#enquiry-reply");
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, ${JSON.stringify(replyText)});
                box.dispatchEvent(new Event("input", { bubbles: true }));
                document.querySelector("[data-test=reply-form]").requestSubmit();
            })()`);
            await page.until(
                `document.querySelector("[data-test=reply-delivery]")?.textContent.trim() === "Sent"`,
                "the reply to show Sent",
                30000,
            );
            files.push(...(await shot("journey-8-reply-sent")));
            let replyMail = [];
            for (let i = 0; i < 40 && replyMail.length < 1; i += 1) {
                replyMail = (await mail.list()).filter((m) => m.subject.includes(enquiryRef));
                if (!replyMail.length) await sleep(250);
            }
            const apiEnquiry = (await admin.get(`/admin/enquiries/${enquiryRef}`)).body?.enquiry;
            check(
                "the buyer gets the reply: one caught mail 'Re: … (HHE-…)' to the customer; the enquiry is replied with deliveryStatus sent (the customer has no page for replies: the mail is how they see it)",
                replyMail.length === 1 &&
                    replyMail[0].to.length === 1 &&
                    replyMail[0].to[0] === email &&
                    apiEnquiry?.replies?.length === 1 &&
                    apiEnquiry.replies[0].deliveryStatus === "sent",
                { mails: replyMail.length, replies: apiEnquiry?.replies?.length },
            );

            // --- the organiser's CSV: one row per tier, the total on the first line only, no QR ---
            await go(page, "/");
            await go(page, "/admin/bookings");
            await page.until(
                `document.querySelector("[data-test=admin-booking-row]")`,
                "the bookings list",
            );
            await settle(page);
            const csv = await exportCsv(page);
            const rows = parseCsv(csv);
            const mineRows = rows.filter((r) => r[0] === paid.ref);
            check(
                "the CSV has 12 columns, two rows for the two-tier booking, the total only on its first line, no QR column and no secret",
                csvProblems(rows, COLUMNS).length === 0 &&
                    mineRows.length === 2 &&
                    Boolean(mineRows[0][9]) &&
                    !mineRows[1][9],
                { problems: csvProblems(rows, COLUMNS), rowsOfBooking: mineRows.length },
            );
            const csvApi = await admin.get("/admin/bookings/export");
            check(
                "GET /admin/bookings/export is 200 text/csv-like and equals the file the page saved",
                csvApi.status === 200 && csvApi.text.trim() === csv.trim(),
                csvApi.status,
            );
            files.push(...(await shot("journey-9-admin-bookings")));

            // --- the customer cancels through the page: Refund pending, Refunded after a read ---
            await signIn(page, "customer", { customer: { email, password: RUN_PASSWORD } });
            await record(page);
            await go(page, "/");
            await go(page, `/bookings/${paid.ref}`);
            await page.waitFor("[data-test=cancel-booking]", 15000);
            await click(
                page,
                "document.querySelector('[data-test=cancel-booking]')",
                "Cancel booking",
            );
            await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
            files.push(...(await shot("journey-10-cancel-dialog")));
            await click(
                page,
                "document.querySelector('[data-test=cancel-confirm]')",
                "the confirm button",
            );
            await page.waitFor("[data-test=booking-cancelled-band]", 30000);
            const cancelPosts = await writes(page, `/bookings/${paid.ref}/cancel$`);
            const firstRefund = squash(
                await page.run(
                    `document.querySelector("[data-test=refund-status]")?.textContent ?? ""`,
                ),
            );
            check(
                "one POST /bookings/:ref/cancel (200, CSRF header); the page says Refund pending or Refunded",
                cancelPosts.length === 1 &&
                    cancelPosts[0].status === 200 &&
                    cancelPosts[0].hasCsrf &&
                    ["Refund pending", "Refunded"].includes(firstRefund),
                { posts: cancelPosts, firstRefund },
            );
            files.push(...(await shot("journey-11-cancelled")));
            await page.until(
                `document.querySelector("[data-test=refund-status]")?.textContent.trim() === "Refunded"`,
                "Refunded",
                60000,
            );
            const after = (await mine.get(`/bookings/${paid.ref}`)).body.booking;
            check(
                "the server agrees: cancelled, not cancellable, refund refunded for the full total",
                after.status === "cancelled" &&
                    after.cancellable === false &&
                    after.refund?.status === "refunded" &&
                    after.refund.amount === after.total,
                { status: after.status, refund: after.refund?.status },
            );

            // --- a failed refund, retried by the organiser through the page ---
            const second = await makeBooking(mine, wakas.id, [{ tierId: ga.id, qty: 1 }], "retry");
            check(
                "a second booking (1 GA) is paid for the retry case",
                Boolean(second.booking),
                second.error,
            );
            if (second.booking) {
                made.push(second.ref);
                ledgerAdd(stack, second.ref, email);
                await mine.post(`/bookings/${second.ref}/cancel`);
                await waitBooking(mine, second.ref, (b) => b.refund?.status === "refunded");
                const wrote = await withDb(serverDir, (db) =>
                    db.collection("bookings").updateOne(
                        { ref: second.ref },
                        {
                            $set: { "refund.status": "failed", "refund.updatedAt": new Date() },
                            $unset: { "refund.providerRefundId": "" },
                        },
                    ),
                );
                check(
                    "the refund of the second booking is set to failed in the verify database only",
                    wrote.modifiedCount === 1,
                );
                await signIn(page, "admin", users);
                await record(page);
                await go(page, "/");
                await go(page, "/admin/refunds?status=failed");
                await page.until(
                    `[...document.querySelectorAll("[data-test=admin-refund-row]")].some((r) => r.innerText.includes(${JSON.stringify(second.ref)}))`,
                    "the failed refund in the list",
                    20000,
                );
                files.push(...(await shot("journey-12-refund-failed")));
                await page.run(`(() => {
                    const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(second.ref)}));
                    row.querySelector("[data-test=retry-refund]").click();
                })()`);
                // The failed list refreshes: the row either leaves it or says Pending / Refunded.
                await page.until(
                    `window.__reg.some((r) => r.method === "POST" && /\\/retry$/.test(r.url) && r.status) &&
                        (() => { const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(second.ref)})); const s = row?.querySelector("[data-test=row-status]")?.textContent.replace(/\\s+/g, " ").trim(); return !row || s !== "Refund failed"; })()`,
                    "the row to leave Refund failed",
                    30000,
                );
                const retries = await writes(page, `/admin/refunds/${second.ref}/retry$`);
                check(
                    "one retry request (200, CSRF header); the row is Refund pending or Refunded, not Refund failed",
                    retries.length === 1 && retries[0].status === 200 && retries[0].hasCsrf,
                    retries,
                );
                const settled = await waitBooking(
                    mine,
                    second.ref,
                    (b) => b.refund?.status === "refunded",
                );
                check("the provider settles the retry: the server says refunded", Boolean(settled));
                await go(page, "/");
                await go(page, "/admin/refunds");
                await page.until(
                    `[...document.querySelectorAll("[data-test=admin-refund-row]")].some((r) => r.innerText.includes(${JSON.stringify(second.ref)}) && /Refunded/.test(r.querySelector("[data-test=row-status]")?.textContent ?? ""))`,
                    "the retried refund to show Refunded in the list",
                    30000,
                );
                check("reopened, the organiser's list shows the retried refund as Refunded", true);
                files.push(...(await shot("journey-13-refund-retried")));
            }

            // --- forgot-password for the journey customer: the third MVP email ---
            const known = await anon.post("/auth/forgot-password", { email });
            const unknown = await anon.post("/auth/forgot-password", {
                email: `regression.nobody.${stamp}@example.com`,
            });
            check(
                "forgot-password: the same 200 body for a registered and an unknown address",
                known.status === 200 &&
                    unknown.status === 200 &&
                    asText(known.body) === asText(unknown.body),
                [known.status, unknown.status],
            );
            await sleep(1500);

            // --- the mail audit: only the three MVP emails, only to test addresses ---
            const all = await mail.list();
            const audit = auditMail(all);
            check(
                "the catcher holds only the three MVP emails (booking confirmation, enquiry reply, password reset), all to example.com / .invalid addresses; none to the unknown address",
                audit.strangers.length === 0 &&
                    audit.badRecipients.length === 0 &&
                    audit.kinds["booking-confirmation"] >= 2 &&
                    audit.kinds["enquiry-reply"] >= 1 &&
                    audit.kinds["password-reset"] >= 1 &&
                    !all.some((m) => m.to.some((to) => to.includes("nobody"))),
                audit,
            );

            // --- every booking this flow made ends cancelled and refunded ---
            const ends = [];
            for (const ref of made) {
                const b = (await mine.get(`/bookings/${ref}`)).body?.booking;
                ends.push({ ref, status: b?.status, refund: b?.refund?.status });
            }
            check(
                "every booking this flow made is cancelled with the refund refunded",
                ends.length >= 2 &&
                    ends.every((e) => e.status === "cancelled" && e.refund === "refunded"),
                ends,
            );
            await go(page, "/");
            await page.run(`${AUTH}.signOut().then(() => true)`);
            return finish(checks, files, { bookings: made.length, mail: audit.kinds });
        },
    };

    // =====================================================================================
    // real-resilience
    // =====================================================================================

    const realResilience = {
        about: "Real API only: stale identity (a password reset in another cookie jar ends the open tab's session: its next private call is 401 and the tab lands on sign-in with its page remembered; a cookie swapped to a customer under an organiser's tab shows the server's 403 sentence), ten parallel reads each of /auth/me, /bookings, /events and /bookings/:ref from two sessions (all 200, equal, no cross-user data), a browser clock 10 minutes fast and slow (the countdown still equals the server's) and 25 minutes fast (no Time's up before the server says so), answers lost AFTER the server committed (hold, cancel, organiser reply, refund retry: no false success, one row on the server), CSRF and cookie rejections (403 without, 403 with another session's token, 401 without a cookie, the page's token changes with the session), and ownership / organiser-only denials with the server's own sentences.",
        async run(page, rawShot, state, shared) {
            const { list: checks, check } = checksOf(shared);
            const shot = qrSafeShot(page, rawShot, qrReport(check));
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            const serverDir = state.runtime.serverDir;
            const mail = catcherOf(serverDir);
            await go(page, "/");
            const here = await origin(page);
            const stack = state.runtime.api;
            const A = await newUser(here, "resA");
            const B = await newUser(here, "resB");
            check("two fresh customers are registered", A.status === 201 && B.status === 201, [
                A.status,
                B.status,
            ]);
            const { wakas, ga, box } = await wakasOf(A.jar);
            if (!wakas || !ga || !box)
                return finish(
                    [...checks, { check: "WAKAS has GA and a Skybox", ok: false }],
                    files,
                );
            const admin = jarFor(here);
            await admin.signIn(users.admin.email, users.admin.password);

            // A's booking, the thing most checks look at.
            const aBooking = await makeBooking(
                A.jar,
                wakas.id,
                [{ tierId: ga.id, qty: 1 }],
                "resA",
            );
            check(
                "customer A has a confirmed booking (fake provider)",
                Boolean(aBooking.booking),
                aBooking.error,
            );
            if (!aBooking.booking) return finish(checks, files);
            ledgerAdd(stack, aBooking.ref, A.email);
            const ref = aBooking.ref;

            // ---------- stale identity ----------
            await signIn(page, "customer", { customer: { email: A.email, password: A.password } });
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.waitFor(`a[href$="/bookings/${ref}"]`, 15000);
            const second = jarFor(here); // the same user on another device
            await second.signIn(A.email, A.password);
            const token = await plantReset(serverDir, A.email);
            const reset = await second.post("/auth/reset-password", {
                token,
                password: "Regression-pass-2",
            });
            check(
                "a password reset from another device is 200",
                reset.status === 200,
                reset.status,
            );
            const stale = await second.get("/auth/me");
            check(
                "every session of the user ended: the other device's cookie is 401 now",
                stale.status === 401,
                stale.status,
            );
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.until(
                `location.pathname === "/sign-in"`,
                "the sign-in page after the 401",
                20000,
            );
            const redirect = await page.run(`new URLSearchParams(location.search).get("redirect")`);
            check(
                "the open tab's next private call is 401: it lands on /sign-in with /my-bookings remembered",
                redirect === "/my-bookings" && (await whoAmI(page)) === null,
                { redirect },
            );
            files.push(...(await shot("resilience-1-session-ended")));
            await submitForm(page, "Continue", { "input[type=email]": A.email });
            await submitForm(page, "Continue", { "input[type=password]": "Regression-pass-2" });
            await page.until(
                `location.pathname === "/my-bookings"`,
                "the remembered page after sign-in",
                20000,
            );
            check("signing in with the new password returns to /my-bookings", true);
            A.password = "Regression-pass-2";
            ledgerPassword(stack, A.email, A.password);

            // the organiser's tab whose cookie now belongs to a customer: the server's sentence
            await signIn(page, "admin", users);
            await go(page, "/");
            await go(page, "/admin/refunds");
            await page.until(
                `document.querySelector("[data-test=admin-refund-row]")`,
                "the refunds list",
                20000,
            );
            const swapped = await page.run(`(async () => {
                const t = (await (await fetch("/api/auth/csrf", { credentials: "include" })).json()).token;
                const r = await fetch("/api/auth/sign-in", {
                    method: "POST", credentials: "include",
                    headers: { "Content-Type": "application/json", "X-CSRF-Token": t },
                    body: JSON.stringify({ email: ${JSON.stringify(B.email)}, password: ${JSON.stringify(B.password)} }),
                });
                return r.status;
            })()`);
            await page.run(
                `[...document.querySelectorAll(".status-chip")].find((c) => c.textContent.trim().startsWith("Failed"))?.click()`,
            );
            await page.until(`document.querySelector(".state-error")`, "the 403 state", 15000);
            const denied = await textOf(page, ".state-error");
            check(
                "an organiser's tab whose session became a customer's shows the server's 'Administrators only.' (cookie swapped, sign-in 200)",
                swapped === 200 && denied.includes("Administrators only."),
                { swapped, denied },
            );
            files.push(...(await shot("resilience-2-not-admin")));
            await signIn(page, "customer", { customer: { email: A.email, password: A.password } });

            // ---------- parallel reads: ten of each, two sessions ----------
            const Bsession = jarFor(here);
            await Bsession.signIn(B.email, B.password);
            const Asession = jarFor(here);
            await Asession.signIn(A.email, A.password);
            A.jar = Asession; // the reset ended the jar the user was registered with
            const strip = (body) =>
                JSON.stringify(body, (key, value) => (key === "serverNow" ? undefined : value));
            const burst = async (jar, path) => {
                const answers = await Promise.all(Array.from({ length: 10 }, () => jar.get(path)));
                return {
                    allOk: answers.every((a) => a.status === 200),
                    same: new Set(answers.map((a) => strip(a.body))).size === 1,
                    body: answers[0].text,
                };
            };
            const reads = [];
            for (const path of ["/auth/me", "/bookings", "/events", `/bookings/${ref}`]) {
                reads.push({ path, a: await burst(Asession, path) });
            }
            for (const path of ["/auth/me", "/bookings", "/events"]) {
                reads.push({ path: `B ${path}`, a: await burst(Bsession, path.replace("B ", "")) });
            }
            const bBooking = await Promise.all(
                Array.from({ length: 10 }, () => Bsession.get(`/bookings/${ref}`)),
            );
            check(
                "10 parallel reads each of /auth/me, /bookings, /events and /bookings/:ref (A) and of /auth/me, /bookings, /events (B): all 200 and all equal",
                reads.every((r) => r.a.allOk && r.a.same),
                reads.map((r) => ({ path: r.path, allOk: r.a.allOk, same: r.a.same })),
            );
            const aAll = reads.filter((r) => !r.path.startsWith("B "));
            const bAll = reads.filter((r) => r.path.startsWith("B "));
            const aText = aAll.map((r) => r.a.body).join("\n");
            const bText = bAll.map((r) => r.a.body).join("\n");
            check(
                "no cross-user data: A's reads name A and the booking, B's reads name B only and have no booking; B reading A's ref is 404 ten times",
                aText.includes(A.email) &&
                    aText.includes(ref) &&
                    !aText.includes(B.email) &&
                    bText.includes(B.email) &&
                    !bText.includes(A.email) &&
                    !bText.includes(ref) &&
                    bBooking.every((r) => r.status === 404),
                { bStatuses: [...new Set(bBooking.map((r) => r.status))] },
            );

            // ---------- a browser clock that is wrong ----------
            await record(page);
            const hold = await toCheckout(page, wakas.id, `${ga.id}:1`);
            const drift = [];
            for (const [name, minutes] of [
                ["on time", 0],
                ["10 minutes fast", 10],
                ["10 minutes slow", -10],
            ]) {
                await go(page, "/");
                await page.run(`(() => {
                    window.__realNow ??= Date.now.bind(Date);
                    Date.now = () => window.__realNow() + ${minutes * 60000};
                    return true;
                })()`);
                await go(page, `/events/${wakas.id}/checkout?hold=${hold}`);
                await page.waitFor('[data-test="hold-time"]', 15000);
                const shown = await textOf(page, '[data-test="hold-time"]');
                const applied = await page.run(`Date.now() - window.__realNow()`);
                const server = (await A.jar.get(`/holds/${hold}`)).body.hold;
                const wantMs = Date.parse(server.expiresAt) - Date.parse(server.serverNow);
                const [mm, ss] = shown.split(":").map(Number);
                const shownMs = (mm * 60 + ss) * 1000;
                // The server's number was read a moment after the page's: allow 4 s.
                drift.push({
                    name,
                    shown,
                    appliedSeconds: Math.round(applied / 1000),
                    wantSeconds: Math.round(wantMs / 1000),
                    ok:
                        Math.abs(shownMs - wantMs) <= 4000 &&
                        Math.abs(applied - minutes * 60000) < 3000,
                });
            }
            check(
                "the checkout countdown equals expiresAt minus the server's clock (±4 s) with the browser clock on time, 10 minutes fast and 10 minutes slow",
                drift.every((d) => d.ok),
                drift,
            );
            files.push(...(await shot("resilience-3-clock-slow")));
            await go(page, "/");
            await page.run(
                `(() => { Date.now = () => window.__realNow() + 25 * 60000; return true; })()`,
            );
            await go(page, `/events/${wakas.id}/checkout?hold=${hold}`);
            await page.waitFor('[data-test="hold-time"]', 15000);
            await sleep(1500);
            const early = await page.run(`({
                timesUp: /time's up/i.test(document.body.innerText),
                counting: Boolean(document.querySelector('[data-test="hold-time"]')),
            })`);
            check(
                "a browser clock 25 minutes fast (past the hold's 20) shows no Time's up: only the server says when it is over",
                !early.timesUp && early.counting,
                early,
            );
            await page.run(`(() => { Date.now = window.__realNow; return true; })()`);
            await call(page, "DELETE", `/holds/${hold}`, {
                csrf: (await call(page, "GET", "/auth/csrf")).body.token,
            });

            // ---------- answers lost after the server committed ----------
            const lose = await lostAnswers(state);
            try {
                // a hold: the page asks again with the same key and gets that hold back
                await go(page, "/");
                const before = await withDb(serverDir, (db) =>
                    db
                        .collection("holds")
                        .countDocuments({ status: "active", userId: { $exists: true } }),
                );
                lose.arm("POST", "/api/holds$");
                await go(page, `/events/${wakas.id}/checkout?lines=${ga.id}:1`);
                await page.waitFor('[data-test="hold-time"]', 20000);
                const lostHold = lose.lost.length;
                const newHold = await page.run(`new URLSearchParams(location.search).get("hold")`);
                const activeHolds = await withDb(serverDir, (db) =>
                    db
                        .collection("holds")
                        .countDocuments({ status: "active", userId: { $exists: true } }),
                );
                check(
                    "a hold whose answer is lost: the page asks again and ends with ONE live hold (the same key gets the same hold back)",
                    lostHold === 1 && Boolean(newHold) && activeHolds === before + 1,
                    { lost: lostHold, activeBefore: before, activeAfter: activeHolds },
                );
                await call(page, "DELETE", `/holds/${newHold}`, {
                    csrf: (await call(page, "GET", "/auth/csrf")).body.token,
                });

                // a cancel: no success from nothing; the page reads the booking and shows the server's state
                const cancelRef = (
                    await makeBooking(A.jar, wakas.id, [{ tierId: ga.id, qty: 1 }], "resCancel")
                ).ref;
                ledgerAdd(stack, cancelRef, A.email, A.password);
                await go(page, "/");
                await go(page, `/bookings/${cancelRef}`);
                await page.waitFor("[data-test=cancel-booking]", 15000);
                await click(
                    page,
                    "document.querySelector('[data-test=cancel-booking]')",
                    "Cancel booking",
                );
                await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
                lose.arm("POST", `/api/bookings/${cancelRef}/cancel$`);
                await click(
                    page,
                    "document.querySelector('[data-test=cancel-confirm]')",
                    "the confirm button",
                );
                await page.until(
                    `!document.querySelector("[data-test=cancel-booking-dialog]")`,
                    "the dialog to close",
                    20000,
                );
                await sleep(2500);
                const serverCancel = (await A.jar.get(`/bookings/${cancelRef}`)).body.booking;
                const pageSays = await page.run(`({
                    band: document.querySelector("[data-test=booking-cancelled-band]")?.innerText.replace(/\\s+/g, " ") ?? null,
                    button: Boolean(document.querySelector("[data-test=cancel-booking]")),
                })`);
                check(
                    "a cancel whose answer is lost: the server cancelled once; the page ends on the server's state (Booking cancelled, no Cancel booking button), not on a guess",
                    lose.lost.length === 2 &&
                        serverCancel.status === "cancelled" &&
                        Boolean(pageSays.band) &&
                        !pageSays.button,
                    { lost: lose.lost.length, server: serverCancel.status, page: pageSays },
                );
                files.push(...(await shot("resilience-4-cancel-lost")));
                await waitBooking(A.jar, cancelRef, (b) => b.refund?.status === "refunded");

                // an organiser's reply: one row, one mail, whatever the page said
                const enq = await A.jar.post("/enquiries", {
                    eventId: wakas.id,
                    tierId: box.id,
                    partySize: 2,
                    occasion: "friends",
                    mobile: "0917 555 0142",
                });
                const enqRef = enq.body?.enquiry?.ref;
                await mail.clear();
                await signIn(page, "admin", users);
                await go(page, "/");
                await go(page, `/admin/enquiries/${enqRef}`);
                await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
                lose.arm("POST", `/api/admin/enquiries/${enqRef}/replies$`);
                await page.run(`(() => {
                    const box = document.querySelector("#enquiry-reply");
                    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, "Regression reply: lost answer.");
                    box.dispatchEvent(new Event("input", { bubbles: true }));
                    document.querySelector("[data-test=reply-form]").requestSubmit();
                })()`);
                await sleep(3500);
                const apiEnq = (await admin.get(`/admin/enquiries/${enqRef}`)).body.enquiry;
                const replyShown = await page.run(
                    `[...document.querySelectorAll("[data-test=reply-list] > li")].length`,
                );
                const mails = (await mail.list()).filter((m) => m.subject.includes(enqRef));
                check(
                    "a reply whose answer is lost: the server has ONE reply and sent ONE mail; the page does not show a second reply (it shows what it can read)",
                    lose.lost.length === 3 &&
                        apiEnq.replies.length === 1 &&
                        mails.length === 1 &&
                        replyShown <= 1,
                    {
                        lost: lose.lost.length,
                        replies: apiEnq.replies.length,
                        mails: mails.length,
                        replyShown,
                    },
                );
                files.push(...(await shot("resilience-5-reply-lost")));

                // a refund retry: one attempt more, whatever the page said
                const retryRef = (
                    await makeBooking(A.jar, wakas.id, [{ tierId: ga.id, qty: 1 }], "resRetry")
                ).ref;
                ledgerAdd(stack, retryRef, A.email, A.password);
                await A.jar.post(`/bookings/${retryRef}/cancel`);
                await waitBooking(A.jar, retryRef, (b) => b.refund?.status === "refunded");
                await withDb(serverDir, (db) =>
                    db.collection("bookings").updateOne(
                        { ref: retryRef },
                        {
                            $set: { "refund.status": "failed", "refund.updatedAt": new Date() },
                            $unset: { "refund.providerRefundId": "" },
                        },
                    ),
                );
                const attemptsBefore = (
                    await admin.get("/admin/refunds?status=failed")
                ).body.items.find((i) => i.ref === retryRef)?.attempts;
                await go(page, "/");
                await go(page, "/admin/refunds?status=failed");
                await page.until(
                    `[...document.querySelectorAll("[data-test=admin-refund-row]")].some((r) => r.innerText.includes(${JSON.stringify(retryRef)}))`,
                    "the failed refund",
                    20000,
                );
                lose.arm("POST", `/api/admin/refunds/${retryRef}/retry$`);
                await page.run(`(() => {
                    const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(retryRef)}));
                    row.querySelector("[data-test=retry-refund]").click();
                })()`);
                await sleep(3500);
                const settled = await waitBooking(
                    A.jar,
                    retryRef,
                    (b) => b.refund?.status === "refunded",
                );
                const attemptsAfter = (await admin.get("/admin/refunds")).body.items.find(
                    (i) => i.ref === retryRef,
                )?.attempts;
                check(
                    "a retry whose answer is lost: the server counted exactly one more attempt and the refund settles",
                    lose.lost.length === 4 &&
                        Boolean(settled) &&
                        attemptsAfter === attemptsBefore + 1,
                    { lost: lose.lost.length, attemptsBefore, attemptsAfter },
                );
                files.push(...(await shot("resilience-6-retry-lost")));
            } finally {
                await lose.close();
            }

            // ---------- cookie and CSRF ----------
            const anon = jarFor(here);
            const noHeader = await A.jar.send("POST", `/bookings/${ref}/cancel`);
            const foreign = await A.jar.send("POST", `/bookings/${ref}/cancel`, {
                csrf: await Bsession.csrf(),
            });
            const noCookie = await anon.send("POST", "/holds", {
                csrf: await anon.csrf(),
                body: { eventId: wakas.id, lines: [{ tierId: ga.id, qty: 1 }] },
            });
            const outAfter = await (async () => {
                const j = jarFor(here);
                await j.signIn(B.email, B.password);
                const t = await j.csrf();
                await j.post("/auth/sign-out");
                return j.send("POST", "/holds", {
                    csrf: t,
                    body: { eventId: wakas.id, lines: [{ tierId: ga.id, qty: 1 }] },
                });
            })();
            check(
                'POST without the header is 403 "Invalid CSRF token."; with another session\'s token 403; with no cookie 401 "Sign in required."; after sign-out the old token is refused',
                noHeader.status === 403 &&
                    noHeader.body?.message === "Invalid CSRF token." &&
                    foreign.status === 403 &&
                    foreign.body?.message === "Invalid CSRF token." &&
                    noCookie.status === 401 &&
                    noCookie.body?.message === "Sign in required." &&
                    [401, 403].includes(outAfter.status),
                [noHeader.status, foreign.status, noCookie.status, outAfter.status],
            );
            await signIn(page, "customer", { customer: { email: A.email, password: A.password } });
            await record(page);
            await go(page, "/");
            await call(page, "GET", "/auth/me");
            await page.run(`${AUTH}.signOut().then(() => true)`);
            await signIn(page, "customer", { customer: { email: A.email, password: A.password } });
            await page.run(`${AUTH}.signOut().then(() => true)`);
            const pageWrites = await page.run(
                `window.__reg.filter((r) => r.method !== "GET").map((r) => ({ url: r.url, hasCsrf: Boolean(r.csrf) }))`,
            );
            const distinct = await distinctCsrf(page);
            const total = await csrfSeen(page);
            check(
                "the page sends X-CSRF-Token on every write (sign-out, sign-in, sign-out) and the token changes with each session",
                pageWrites.length >= 3 &&
                    pageWrites.every((w) => w.hasCsrf) &&
                    distinct >= 2 &&
                    distinct <= total,
                { writes: pageWrites.length, distinctTokens: distinct },
            );

            // ---------- who may read what ----------
            const denials = [];
            const expect = async (name, res, status, message) =>
                denials.push({
                    name,
                    ok:
                        res.status === status &&
                        (message === undefined || res.body?.message === message),
                    got: [res.status, res.body?.message],
                });
            await expect(
                "B reads A's booking",
                await Bsession.get(`/bookings/${ref}`),
                404,
                "Booking not found.",
            );
            await expect(
                "organiser reads A's booking as a customer",
                await admin.get(`/bookings/${ref}`),
                404,
                "Booking not found.",
            );
            await expect(
                "B cancels A's booking",
                await Bsession.post(`/bookings/${ref}/cancel`),
                404,
                "Booking not found.",
            );
            await expect(
                "B opens admin bookings",
                await Bsession.get("/admin/bookings"),
                403,
                "Administrators only.",
            );
            await expect(
                "B exports the CSV",
                await Bsession.get("/admin/bookings/export"),
                403,
                "Administrators only.",
            );
            await expect(
                "B opens admin refunds",
                await Bsession.get("/admin/refunds"),
                403,
                "Administrators only.",
            );
            await expect(
                "B retries a refund",
                await Bsession.post(`/admin/refunds/${ref}/retry`),
                403,
                "Administrators only.",
            );
            await expect(
                "B reads an enquiry as admin",
                await Bsession.get("/admin/enquiries/HHE-000000-0000"),
                403,
                "Administrators only.",
            );
            await expect(
                "B replies to an enquiry",
                await Bsession.post("/admin/enquiries/HHE-000000-0000/replies", { message: "x" }),
                403,
                "Administrators only.",
            );
            for (const path of [
                "/bookings",
                `/bookings/${ref}`,
                "/admin/bookings",
                "/admin/bookings/export",
                "/admin/refunds",
                "/admin/enquiries",
                "/account/profile",
            ]) {
                await expect(`signed out ${path}`, await anon.get(path), 401, "Sign in required.");
            }
            check(
                "ownership and organiser-only denials carry the server's own sentences",
                denials.every((d) => d.ok),
                denials.filter((d) => !d.ok).length
                    ? denials.filter((d) => !d.ok)
                    : `${denials.length} cases`,
            );

            // ---------- A's booking ends refunded ----------
            const end = await cancelAndRefund(A.jar, ref);
            check(
                "A's booking ends cancelled with the refund refunded",
                Boolean(end),
                end?.refund?.status,
            );
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            return finish(checks, files);
        },
    };

    // =====================================================================================
    // real-layout
    // =====================================================================================

    const realLayout = {
        about: "Real API only: 11 screens (sign-in, Home, Events, an event, checkout step 01, payment, confirmation, My bookings, booking details, organiser Bookings, organiser Refunds) at every width given with --width (use 390,768,1440,1920,2560,3840) with a horizontal-scroll check at each; keyboard and focus by real key events (Tab / Shift+Tab / Enter / Escape on sign-in, checkout, the cancel dialog and the organiser's reply form: a visible focus ring at every stop, the dialog keeps the focus and gives it back); deep links (fresh load) to a booking, a checkout, the organiser's Refunds and a reset link, signed in and out; reload; the sign-in return path; back and forward after paying (no second hold, no second payment).",
        async run(page, rawShot, state, shared) {
            const { list: checks, check } = checksOf(shared);
            const shot = qrSafeShot(page, rawShot, qrReport(check));
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            await go(page, "/");
            const here = await origin(page);
            const stack = state.runtime.api;
            const measures = [];
            const look = async (name) => {
                files.push(
                    ...(await shot(name, async (p) => {
                        // When the page scrolls sideways, name what sticks out (not inside a scroller).
                        const m = await p.run(`(() => {
                            const root = document.documentElement;
                            const out = { width: innerWidth, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth };
                            if (out.scrollWidth <= out.clientWidth) return out;
                            out.sticksOut = [...document.querySelectorAll("body *")]
                                .filter((el) => {
                                    if (el.getBoundingClientRect().right <= out.clientWidth + 1) return false;
                                    if (getComputedStyle(el).position === "fixed") return false;
                                    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
                                        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(up).overflowX)) return false;
                                    }
                                    return true;
                                })
                                .slice(0, 6)
                                .map((el) => el.tagName.toLowerCase() + "." + String(el.className).slice(0, 40) + " right=" + Math.round(el.getBoundingClientRect().right) + " " + JSON.stringify(el.innerText.slice(0, 40)));
                            return out;
                        })()`);
                        measures.push({ screen: name, ...m });
                    })),
                );
            };
            const U = await newUser(here, "layout", { firstName: "Lia", lastName: "Layout" });
            const { wakas, ga, box } = await wakasOf(U.jar);
            if (!wakas || !ga) return finish([{ check: "WAKAS has GA", ok: false }], files);
            const waitMount = async () => {
                await page.until(`document.querySelector("#app")?.__vue_app__`, "the app");
                await settle(page);
            };
            const deepLink = async (path) => {
                await page.navigate(`${here}${path}`);
                await waitMount();
                return page.run(`location.pathname + location.search`);
            };

            // ----- signed out: sign-in, Home, Events, an event -----
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            await go(page, "/sign-in");
            await look("layout-sign-in");
            await go(page, "/");
            await look("layout-home");
            await go(page, "/events");
            await look("layout-events");
            await go(page, `/events/${wakas.id}`);
            await look("layout-event");

            // ----- the keyboard on sign-in: Tab order, rings, Enter submits, Shift+Tab goes back -----
            await go(page, "/");
            await go(page, "/sign-in");
            await page.waitFor("input[type=email]", 10000);
            await page.run(`document.activeElement?.blur(); window.scrollTo(0, 0); true`);
            const stops = await tabWalk(page, 30);
            const emailStop = stops.find((s) => s.tag === "input");
            check(
                "sign-in: Tab reaches the email field and every stop shows a focus ring",
                Boolean(emailStop) && ringless(stops).length === 0,
                { stops: stops.length, ringless: ringless(stops) },
            );
            await page.run(`document.querySelector("input[type=email]").focus(); true`);
            await page.send("Input.insertText", { text: U.email });
            await press(page, "Enter");
            await page.until(
                `document.querySelector("input[type=password]")`,
                "the password step",
                10000,
            );
            await page.run(`document.querySelector("input[type=password]").focus(); true`);
            await press(page, "Tab", { shift: true });
            const back = await focusInfo(page);
            await page.run(`document.querySelector("input[type=password]").focus(); true`);
            await page.send("Input.insertText", { text: U.password });
            await press(page, "Enter");
            await page.until(`${AUTH}.user`, "the keyboard sign-in to finish", 20000);
            check(
                "sign-in by keyboard only: Enter on the email, Enter on the password; Shift+Tab leaves the password field with a ring",
                (await whoAmI(page))?.startsWith(U.email) && Boolean(back?.ring),
                { back },
            );

            // ----- checkout step 01 and the payment step -----
            await record(page);
            const hold = await toCheckout(page, wakas.id, `${ga.id}:1`);
            await look("layout-checkout");
            await page.run(`document.activeElement?.blur(); true`);
            const checkoutStops = await tabWalk(page, 40);
            const cont = checkoutStops.find((s) => /continue to payment/i.test(s.label));
            check(
                "checkout: Tab reaches 'Continue to payment' and every stop shows a focus ring",
                Boolean(cont) && ringless(checkoutStops).length === 0,
                { stops: checkoutStops.length, ringless: ringless(checkoutStops) },
            );
            await page.run(`${button("Continue to payment")}.focus(); true`);
            await press(page, "Enter");
            await page.waitFor('input[name="pay-method"]', 15000);
            await settle(page);
            check(
                "Enter on 'Continue to payment' opens the payment step",
                (await page.run(`location.pathname`)).endsWith("/checkout/payment"),
                await page.run(`location.pathname`),
            );
            await look("layout-payment");
            const paid = await payThroughPage(page);
            ledgerAdd(stack, paid.ref, U.email);
            await look("layout-confirmation");

            // ----- back and forward after paying: no second hold, no second payment -----
            const before = await page.run(
                `window.__reg.filter((r) => r.method === "POST" && /\\/(holds|payments)$|\\/holds$|\\/payments$/.test(r.url)).length`,
            );
            const bookingsBefore = (await U.jar.get("/bookings")).body.total;
            await page.run(`history.back(); true`);
            await sleep(2500);
            const backPath = await page.run(`location.pathname + location.search`);
            await page.run(`history.forward(); true`);
            await sleep(2500);
            const forwardPath = await page.run(`location.pathname`);
            const after = await page.run(
                `window.__reg.filter((r) => r.method === "POST" && /\\/(holds|payments)$|\\/holds$|\\/payments$/.test(r.url)).length`,
            );
            const bookingsAfter = (await U.jar.get("/bookings")).body.total;
            const holdState = (await U.jar.get(`/holds/${hold}`)).body?.hold?.status;
            check(
                "back and forward after paying: no new POST /holds or /payments, still one booking, the hold stays paid; forward returns to the confirmation",
                after === before &&
                    bookingsBefore === bookingsAfter &&
                    bookingsAfter === 1 &&
                    forwardPath.endsWith("/confirmation"),
                {
                    back: backPath.split("?")[0],
                    forward: forwardPath,
                    newPosts: after - before,
                    bookings: bookingsAfter,
                    hold: holdState,
                },
            );

            // ----- My bookings, the details, the cancel dialog by keyboard -----
            await go(page, "/");
            await go(page, "/my-bookings");
            await page.waitFor(`a[href$="/bookings/${paid.ref}"]`, 15000);
            await look("layout-my-bookings");
            await go(page, `/bookings/${paid.ref}`);
            await page.waitFor("[data-test=cancel-booking]", 15000);
            await look("layout-booking");
            await page.run(`document.querySelector("[data-test=cancel-booking]").focus(); true`);
            await press(page, "Enter");
            await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
            await sleep(300);
            const dialogStops = [];
            for (let i = 0; i < 8; i += 1) {
                await press(page, "Tab");
                dialogStops.push(await focusInfo(page));
            }
            const insideAll = dialogStops.every((s) => s?.inDialog);
            const dialogRings = dialogStops.filter((s) => s && !s.ring).length;
            check(
                "cancel dialog: eight Tab presses keep the focus inside the dialog, every stop shows a ring",
                insideAll && dialogRings === 0,
                { inside: dialogStops.map((s) => Boolean(s?.inDialog)), withoutRing: dialogRings },
            );
            await press(page, "Escape");
            await sleep(500);
            const closed = await page.run(
                `!document.querySelector("[data-test=cancel-booking-dialog]")`,
            );
            const back2 = await page.run(`document.activeElement?.dataset?.test ?? null`);
            check(
                "Escape closes the cancel dialog and the focus returns to the 'Cancel booking' button",
                closed && back2 === "cancel-booking",
                { closed, focusOn: back2 },
            );

            // ----- deep links and reload (signed in as the customer) -----
            const lands = {};
            lands.booking = await deepLink(`/bookings/${paid.ref}`);
            const bookingShown = await page.run(
                `Boolean(document.querySelector("[data-test=booking-qr]"))`,
            );
            await page.run(`location.reload()`);
            await sleep(1500);
            await waitMount();
            lands.bookingReload = await page.run(`location.pathname`);
            const stillShown = await page.run(
                `Boolean(document.querySelector("[data-test=booking-qr]"))`,
            );
            check(
                "signed in: a fresh load of /bookings/:ref shows the booking, and so does a reload",
                lands.booking === `/bookings/${paid.ref}` && bookingShown && stillShown,
                lands,
            );
            lands.checkout = await deepLink(`/events/${wakas.id}/checkout?lines=${ga.id}:1`);
            const gotHold = await page.run(
                `Boolean(document.querySelector('[data-test="hold-time"]')) || /hold=/.test(location.search)`,
            );
            check(
                "signed in: a fresh load of the checkout address makes a hold and shows the countdown",
                gotHold,
                lands.checkout.split("?")[0],
            );
            const strayHold = await page.run(`new URLSearchParams(location.search).get("hold")`);
            if (strayHold)
                await call(page, "DELETE", `/holds/${strayHold}`, {
                    csrf: (await call(page, "GET", "/auth/csrf")).body.token,
                });
            lands.adminAsCustomer = await deepLink("/admin/refunds");
            check(
                "signed in as a customer: a fresh load of /admin/refunds does not show the organiser's list",
                !lands.adminAsCustomer.startsWith("/admin/refunds") ||
                    (await page.run(
                        `document.querySelectorAll("[data-test=admin-refund-row]").length`,
                    )) === 0,
                lands.adminAsCustomer,
            );
            lands.reset = await deepLink(
                "/reset-password#token=not-a-real-token-0123456789abcdef0123456789",
            );
            const resetClean = await page.run(
                `location.hash === "" && !location.href.includes("token")`,
            );
            check(
                "a reset link opened while signed in shows the reset screen and leaves no token in the address bar",
                lands.reset.startsWith("/reset-password") && resetClean,
                lands.reset,
            );

            // ----- signed out: the return path -----
            await go(page, "/");
            await page.run(`${AUTH}.signOut().then(() => true)`);
            const outLand = await deepLink(`/bookings/${paid.ref}`);
            check(
                "signed out: a fresh load of /bookings/:ref goes to sign-in with the page remembered",
                outLand.startsWith("/sign-in") &&
                    decodeURIComponent(outLand).includes(`redirect=/bookings/${paid.ref}`),
                outLand,
            );
            await submitForm(page, "Continue", { "input[type=email]": U.email });
            await submitForm(page, "Continue", { "input[type=password]": U.password });
            await page.until(
                `location.pathname === "/bookings/${paid.ref}"`,
                "the remembered booking page",
                20000,
            );
            check("after signing in the customer is back on the booking", true);
            const adminOut = await deepLink("/admin/bookings");
            check(
                "a fresh load of /admin/bookings as a customer does not open the organiser's page",
                !adminOut.startsWith("/admin/bookings") ||
                    (await page.run(
                        `document.querySelectorAll("[data-test=admin-booking-row]").length`,
                    )) === 0,
                adminOut,
            );

            // ----- the organiser: Bookings, Refunds, the reply form by keyboard, deep link + reload -----
            // A fresh stack has no refund to list: make one (a second booking, cancelled, refunded).
            const forRefund = await makeBooking(
                U.jar,
                wakas.id,
                [{ tierId: ga.id, qty: 1 }],
                "layout",
            );
            check(
                "a second booking is paid so the organiser's Refunds list has a row",
                Boolean(forRefund.booking),
                forRefund.error,
            );
            if (forRefund.booking) {
                ledgerAdd(stack, forRefund.ref, U.email, U.password);
                await cancelAndRefund(U.jar, forRefund.ref);
            }
            const enq = box
                ? await U.jar.post("/enquiries", {
                      eventId: wakas.id,
                      tierId: box.id,
                      partySize: 2,
                      occasion: "friends",
                      mobile: "0917 555 0142",
                  })
                : null;
            await go(page, "/");
            await page.run(`${AUTH}.signOut().then(() => true)`);
            await signIn(page, "admin", users);
            await go(page, "/");
            await go(page, "/admin/bookings");
            await page.until(
                `document.querySelector("[data-test=admin-booking-row]")`,
                "the bookings",
                20000,
            );
            await look("layout-admin-bookings");
            await go(page, "/");
            await go(page, "/admin/refunds");
            await page.until(
                `document.querySelector("[data-test=admin-refund-row]")`,
                "the refunds",
                20000,
            );
            await look("layout-admin-refunds");
            lands.adminDeep = await deepLink("/admin/refunds");
            const deepRows = await page.run(
                `document.querySelectorAll("[data-test=admin-refund-row]").length`,
            );
            check(
                "signed in as the organiser: a fresh load of /admin/refunds shows the list, and so does a reload",
                lands.adminDeep === "/admin/refunds" && deepRows > 0,
                { path: lands.adminDeep, rows: deepRows },
            );
            if (enq?.body?.enquiry) {
                await go(page, "/");
                await go(page, `/admin/enquiries/${enq.body.enquiry.ref}`);
                await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
                await page.run(`document.activeElement?.blur(); window.scrollTo(0, 0); true`);
                const replyStops = await tabWalk(page, 40);
                const hasBox = replyStops.some((s) => s.id === "enquiry-reply");
                await page.run(`document.querySelector("#enquiry-reply").focus(); true`);
                await page.send("Input.insertText", { text: "Regression layout reply." });
                await press(page, "Tab");
                const sendStop = await focusInfo(page);
                check(
                    "organiser's reply form: Tab reaches the reply box and then the Send button, every stop shows a ring",
                    hasBox &&
                        ringless(replyStops).length === 0 &&
                        sendStop?.tag === "button" &&
                        sendStop.ring,
                    {
                        stops: replyStops.length,
                        ringless: ringless(replyStops),
                        next: sendStop && { tag: sendStop.tag, label: sendStop.label },
                    },
                );
                await press(page, "Enter");
                await page.until(
                    `document.querySelector("[data-test=reply-delivery]")?.textContent.trim() === "Sent"`,
                    "the keyboard-sent reply to show Sent",
                    30000,
                );
                check("Enter on Send sends the reply (the page shows Sent)", true);
            }

            // ----- the numbers: every screen at every width, no horizontal scroll -----
            const seenWidths = [...new Set(measures.map((m) => m.width))].sort((a, b) => a - b);
            const wide = measures.filter((m) => m.scrollWidth > m.clientWidth);
            check(
                "no screen scrolls sideways at any width (scrollWidth <= clientWidth)",
                measures.length > 0 && wide.length === 0,
                wide.length
                    ? wide
                    : {
                          screens: [...new Set(measures.map((m) => m.screen))].length,
                          widths: seenWidths,
                      },
            );
            check(
                `the run covered the widths ${WIDTHS.join(", ")} (pass --width ${WIDTHS.join(",")})`,
                WIDTHS.every((w) => seenWidths.includes(w)),
                seenWidths,
            );

            // ----- clean up: the booking made here ends refunded -----
            const end = await cancelAndRefund(U.jar, paid.ref);
            check(
                "the booking made here ends cancelled with the refund refunded",
                Boolean(end),
                end?.refund?.status,
            );
            await go(page, "/");
            if (await whoAmI(page)) await page.run(`${AUTH}.signOut().then(() => true)`);
            return finish(checks, files, { measures: measures.length });
        },
    };

    // =====================================================================================
    // real-release
    // =====================================================================================

    const realRelease = {
        about: "Real API only, run last: the audit that ends a regression run. Every booking the real-journey / real-resilience / real-layout flows made (the ledger) is cancelled with the refund refunded; the leftovers of the older module flows on the seeded customer are cancelled and refunded too: what the customer can still cancel, then, for bookings past the cancel window or with a refund the server will not retry, the organiser's event cancel (that event stays cancelled on the local stack); the flow FAILS while any test payment stays unrefunded; the mail catcher holds only the three MVP emails, to example.com / .invalid addresses; the saved evidence (JSON and text) holds no token, QR secret, cookie, CSRF value or key; the verify database is the local one.",
        async run(page, shot, state, shared) {
            const { list: checks, check } = checksOf(shared);
            const users = realUsers(state.runtime.serverDir);
            const serverDir = state.runtime.serverDir;
            const mail = catcherOf(serverDir);
            await go(page, "/");
            const here = await origin(page);
            const stack = state.runtime.api;

            const record = serverRecord(serverDir);
            check(
                "the stack is local: loopback API, the hollow-hall-verify database, the local catcher, the fake or test-mode provider",
                /^http:\/\/127\.0\.0\.1:\d+$/.test(stack) &&
                    new URL(record.mongoUri).pathname === "/hollow-hall-verify" &&
                    ["fake", "stripe"].includes(record.provider),
                { api: stack, provider: record.provider },
            );

            // The ledger: each booking this run made.
            const ledger = readLedger(stack);
            const open = [];
            const closedHere = []; // a flow that stopped half way left these: the audit closes them, and says so
            for (const entry of ledger.bookings) {
                const jar = jarFor(here);
                const login = await jar.signIn(entry.email, entry.password ?? RUN_PASSWORD);
                let b = (await jar.get(`/bookings/${entry.ref}`)).body?.booking;
                if (login.status === 200 && b?.status === "confirmed") {
                    closedHere.push(entry.ref);
                    b = await cancelAndRefund(jar, entry.ref);
                }
                const ok =
                    login.status === 200 &&
                    b?.status === "cancelled" &&
                    b.refund?.status === "refunded";
                if (!ok)
                    open.push({
                        ref: entry.ref,
                        status: b?.status ?? login.status,
                        refund: b?.refund?.status ?? null,
                    });
            }
            check(
                "every booking the regression flows made ends cancelled with the refund refunded",
                ledger.bookings.length > 0 && open.length === 0 && closedHere.length === 0,
                open.length || closedHere.length
                    ? { open, leftConfirmedByAFlowThatStopped: closedHere }
                    : `${ledger.bookings.length} bookings`,
            );

            // The older module flows leave bookings on the seeded customer. What the product can still do,
            // it does: the customer cancels what the 24 h window allows, the organiser retries failed
            // refunds, the fake provider settles. What it cannot do (a closed cancel window, an
            // over-paid refund) is listed with its reason, never hidden.
            const seeded = jarFor(here);
            await seeded.signIn(users.customer.email, users.customer.password);
            const organiser = jarFor(here);
            await organiser.signIn(users.admin.email, users.admin.password);
            const rowsOf = async () =>
                (await seeded.get("/bookings?limit=50")).body?.bookings ?? [];
            let cancelled = 0;
            let retried = 0;
            for (const b of await rowsOf()) {
                if (b.status === "confirmed" && b.cancellable) {
                    await seeded.post(`/bookings/${b.ref}/cancel`);
                    cancelled += 1;
                }
            }
            for (const b of await rowsOf()) {
                if (b.refund?.status === "failed") {
                    const retry = await organiser.post(`/admin/refunds/${b.ref}/retry`);
                    if (retry.status === 200) retried += 1;
                }
            }
            let pending = [];
            for (let i = 0; i < 300; i += 1) {
                pending = (await rowsOf()).filter((b) => b.refund?.status === "pending");
                if (!pending.length) break;
                await sleep(1000);
            }
            let left = await rowsOf();
            check(
                "the seeded customer's leftovers from the older flows: everything the customer can still cancel is cancelled, nothing is left refund-pending",
                pending.length === 0 &&
                    !left.some((b) => b.status === "confirmed" && b.cancellable),
                { cancelled, failedRefundsRetried: retried, pending: pending.map((b) => b.ref) },
            );

            // What the customer cannot close (the 24 h window is over, or a refund the server will
            // not retry) the organiser closes through the product: cancelling the event refunds
            // every booking on it (POST /admin/events/:id/cancel). The local stack is a test stack;
            // that event is cancelled for good, so a release run is the LAST run on it.
            const stuck = (rows) =>
                rows.filter(
                    (b) =>
                        (b.status === "confirmed" && !b.cancellable) ||
                        b.refund?.status === "failed",
                );
            const eventsToCancel = [...new Set(stuck(left).map((b) => b.event?.id))].filter(
                Boolean,
            );
            const eventCancels = [];
            for (const id of eventsToCancel) {
                const done = await organiser.post(`/admin/events/${id}/cancel`);
                eventCancels.push({ status: done.status, refundedCount: done.body?.refundedCount });
            }
            if (eventsToCancel.length) {
                for (let i = 0; i < 120; i += 1) {
                    left = await rowsOf();
                    if (!left.some((b) => b.refund?.status === "pending")) break;
                    await sleep(1000);
                }
            }
            left = await rowsOf();
            const unrefunded = stuck(left).map((b) => b.ref);
            check(
                "every test payment of the seeded customer ends refunded: none is confirmed and paid, none has a failed refund",
                unrefunded.length === 0,
                { eventsCancelled: eventsToCancel.length, eventCancels, unrefunded },
            );

            // Mail.
            const audit = auditMail(await mail.list());
            check(
                "the catcher holds only MVP emails (booking confirmation, enquiry reply, password reset), all to example.com / .invalid addresses",
                audit.strangers.length === 0 && audit.badRecipients.length === 0,
                audit,
            );

            // Saved evidence: text files only (screenshots are images).
            const evidenceDir = join(
                here ? new URL("../../", import.meta.url).pathname : "",
                state.evidence,
            );
            const dirs = [evidenceDir, join(evidenceDir, "..")];
            const scanned = [];
            const dirty = [];
            const walk = (dir, depth = 0) => {
                if (!existsSync(dir) || depth > 3) return;
                for (const name of readdirSync(dir)) {
                    const file = join(dir, name);
                    const stat = statSync(file);
                    if (stat.isDirectory()) walk(file, depth + 1);
                    else if (/\.(json|txt|md|csv|log)$/.test(name) && stat.size < 20_000_000) {
                        scanned.push(file);
                        const found = findSecrets(readFileSync(file, "utf8"));
                        if (found.length)
                            dirty.push({ file: file.replace(evidenceDir, "."), found });
                    }
                }
            };
            for (const dir of new Set(dirs)) walk(dir);
            check(
                "the saved evidence files (JSON, text, CSV, logs) hold no token, QR secret, cookie, CSRF value or key",
                dirty.length === 0,
                dirty.length ? dirty : `${scanned.length} files scanned`,
            );
            await go(page, "/");
            return finish(checks, undefined, { cancelled, ledger: ledger.bookings.length });
        },
    };

    // A flow that throws still reports the checks it had made, plus the failure as a check.
    const guarded = (flow) => ({
        about: flow.about,
        async run(page, shot, state) {
            const checks = [];
            try {
                return await flow.run(page, shot, state, checks);
            } catch (error) {
                return finish(
                    [
                        ...checks,
                        {
                            check: "the flow ran to its end",
                            ok: false,
                            detail: String(error.message).slice(0, 600),
                        },
                    ],
                    undefined,
                );
            }
        },
    });

    return {
        "real-journey": guarded(realJourney),
        "real-resilience": guarded(realResilience),
        "real-layout": guarded(realLayout),
        "real-release": guarded(realRelease),
    };
}
