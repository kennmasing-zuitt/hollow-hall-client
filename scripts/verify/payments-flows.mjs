// Payment flows (EBS-93): the mock `pay` journey, `real-payments` (local server, fake provider)
// and `real-stripe` (local server in Stripe test mode, Stripe.js Elements in the page).
// Refund flows (EBS-96): the mock `refunds` journey and `real-refunds` (local server, fake
// provider); `real-stripe` also cancels through the page.
// Kept apart from project.mjs; the helpers of that file come in through `k`.
//
// No card number, security code or key is ever written to the output or the evidence: the flows
// type test cards into the page (or into Stripe's iframes), record only what our page sends (the
// request bodies, the headers by name, the web storage) and assert that no 13-19 digit run is in
// any of it. The Stripe publishable key is never read here: the build has it.
import { sleep } from "./core.mjs";

const HHB = /^HHB-\d{6}-\d{4,}$/;
const HHP = /^HHP-\d{6}-\d{4,}$/;
const DIGITS = /\d{13,19}/;
// A server id is 24 hex characters and the seeded ones are all digits: not a card number.
const withoutIds = (text) => String(text).replace(/\b[0-9a-f]{24}\b/g, "<id>");
const hasCardDigits = (text) => DIGITS.test(withoutIds(text));
const KEY_SHAPE = /\b(pk|sk|rk)_(test|live)_[A-Za-z0-9]+/;
const LEASE = "A payment for this hold is in progress.";

export function paymentFlows(k) {
    const { signIn, go, settle, click, button, realUsers, ROUTER } = k;

    const checksOf = () => {
        const list = [];
        const check = (name, ok, detail) => list.push({ check: name, ok: Boolean(ok), detail });
        return { list, check };
    };
    const asText = (value) => JSON.stringify(value ?? null);
    const money = (n) =>
        Number.isInteger(n)
            ? `₱${n.toLocaleString("en-US")}`
            : `₱${n.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

    // ---------- in the page ----------

    // Records what OUR page sends over XHR (axios): method, path, body, header names, the
    // Idempotency-Key, status and answer. Not the iframes of Stripe: those are another page.
    const record = (page) =>
        page.run(`(() => {
            if (window.__xhr) return true;
            window.__xhr = [];
            const open = XMLHttpRequest.prototype.open;
            const send = XMLHttpRequest.prototype.send;
            const header = XMLHttpRequest.prototype.setRequestHeader;
            XMLHttpRequest.prototype.open = function (method, url) {
                this.__r = { method: String(method).toUpperCase(), url: String(url), headers: [] };
                return open.apply(this, arguments);
            };
            XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
                if (this.__r) {
                    this.__r.headers.push(String(name).toLowerCase());
                    if (String(name).toLowerCase() === "idempotency-key") this.__r.key = String(value);
                }
                return header.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function (body) {
                const r = this.__r;
                if (r) {
                    r.body = typeof body === "string" ? body : null;
                    this.addEventListener("loadend", () => {
                        r.status = this.status;
                        r.answer = typeof this.responseText === "string" ? this.responseText.slice(0, 4000) : null;
                        window.__xhr.push(r);
                    });
                }
                return send.apply(this, arguments);
            };
            return true;
        })()`);
    const sent = (page, method, pattern) =>
        page.run(
            `window.__xhr.filter((r) => r.method === ${JSON.stringify(method)} && new RegExp(${JSON.stringify(pattern)}).test(r.url))`,
        );

    // One request from the page with its cookies, through the proxy. `anon` sends no cookie.
    const call = (page, method, path, { csrf, body, headers, anon } = {}) =>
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

    const holdOf = (page) => page.run(`new URLSearchParams(location.search).get("hold")`);
    const storageText = (page) =>
        page.run(
            `JSON.stringify([Object.entries({ ...localStorage }), Object.entries({ ...sessionStorage })])`,
        );

    // The rows of "Pay with": name, disabled, hint.
    const rows = (page) =>
        page.run(`[...document.querySelectorAll(".pay-method")].map((row) => ({
            name: row.querySelector(".pay-name")?.textContent.trim() ?? "",
            disabled: row.querySelector("input").disabled,
            checked: row.querySelector("input").checked,
            hint: row.querySelector(".pay-hint")?.textContent.trim() ?? "",
        }))`);
    const choose = (page, method) =>
        page.run(`document.querySelector('input[name="pay-method"][value="${method}"]').click()`);
    const PAY = `document.querySelector(".pay-summary .btn-primary")`;
    const pressPay = (page) => click(page, PAY, "the Pay button");
    const banner = (page) =>
        page.run(
            `document.querySelector("[data-test=payment-failed]")?.textContent.replace(/\\s+/g, " ").trim() ?? null`,
        );
    const payPath = (eventId, hold) => `/events/${eventId}/checkout/payment?hold=${hold}`;

    // Types into a plain input the way a keyboard does (v-model listens to "input").
    const typeInto = (page, selector, value) =>
        page.run(`(() => {
            const input = document.querySelector(${JSON.stringify(selector)});
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
            input.dispatchEvent(new Event("input", { bubbles: true }));
            return true;
        })()`);
    async function fillStandIn(page, number) {
        await page.waitFor("#card-number", 15000);
        await typeInto(page, "#card-number", number);
        await typeInto(page, "#card-expiry", "0830");
        await typeInto(page, "#card-cvc", "123");
        await typeInto(page, "#card-name", "Verify Buyer");
    }

    // Stripe's fields are cross-origin iframes: click into the one and send the keys to the
    // focused frame through the DevTools input domain.
    async function typeInStripe(page, selector, text) {
        const at = await page.run(`(() => {
            const el = document.querySelector(${JSON.stringify(selector)});
            el.scrollIntoView({ block: "center" });
            const r = el.getBoundingClientRect();
            return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
        })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
            await page.send("Input.dispatchMouseEvent", {
                type,
                x: at.x,
                y: at.y,
                button: "left",
                clickCount: 1,
            });
        }
        await sleep(500);
        await page.send("Input.insertText", { text });
        await sleep(400);
    }
    async function fillStripe(page, number) {
        await page.until(
            `document.querySelectorAll('iframe[name^="__privateStripeFrame"]').length >= 3`,
            "Stripe's three card fields",
            30000,
        );
        await sleep(1200);
        await typeInStripe(page, "#stripe-card-number", number);
        await typeInStripe(page, "#stripe-card-expiry", "1230");
        await typeInStripe(page, "#stripe-card-cvc", "123");
        await typeInto(page, "#card-name", "Verify Buyer");
    }

    // Opens the checkout for `lines`, then the payment step; resolves the hold id.
    async function toPayment(page, eventId, lines) {
        await go(page, "/");
        await go(page, `/events/${eventId}/checkout?lines=${lines}`);
        await page.waitFor('[data-test="hold-time"]', 15000);
        const hold = await holdOf(page);
        await click(page, button("Continue to payment"), "Continue to payment");
        await page.waitFor('input[name="pay-method"]', 15000);
        await settle(page);
        return hold;
    }

    // A seeded event with a tier on sale, starting more than `farHours` from now.
    async function pickTier(page, farHours = 0) {
        const events = (await call(page, "GET", "/events")).body ?? [];
        const now = Date.now();
        const usable = (tier) =>
            !tier.onRequest &&
            !tier.soldOut &&
            typeof tier.price === "number" &&
            (!tier.salesStartAt || Date.parse(tier.salesStartAt) <= now) &&
            (!tier.salesEndAt || Date.parse(tier.salesEndAt) > now);
        for (const event of events) {
            if (Date.parse(event.startsAt) < now + farHours * 3600000) continue;
            const tier = (event.tiers ?? []).find(usable);
            if (tier) return { event, tier };
        }
        return null;
    }

    async function pollBooking(page, ref, until, tries = 60) {
        let booking = null;
        for (let i = 0; i < tries; i += 1) {
            booking = (await call(page, "GET", `/bookings/${ref}`)).body?.booking ?? null;
            if (booking && until(booking)) break;
            await sleep(1000);
        }
        return booking;
    }

    // ---------- mock flow ----------

    const pay = {
        about: "Mocks on: the payment step. Methods (all three on, then Maya off with Coming soon and back), a declined card, two quick presses on Pay make one payment, GCash goes to the provider page and back (nextAction) and ends on the confirmation, and a pending card blocks a ticket change with the server's 409 message.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            await signIn(page, "customer");
            await page.run(
                `${ROUTER}.afterEach((to) => (window.__moves ??= []).push(to.fullPath)); true`,
            );

            const hold = await toPayment(page, "1", "ga:1");
            const at = payPath("1", hold);
            let now = await rows(page);
            check(
                "GCash, Maya and card are on",
                now.length === 3 && now.every((r) => !r.disabled),
                now.map((r) => r.name),
            );
            files.push(...(await shot("pay-1-methods")));

            // The provider stops listing Maya; the row says Coming soon, then turns on by itself.
            await page.run(`sessionStorage.setItem("hh-mock-payment-methods", "gcash,card"); true`);
            await go(page, "/");
            await go(page, at);
            await page.waitFor('input[name="pay-method"]', 15000);
            now = await rows(page);
            check(
                "Maya is off and says Coming soon when the options do not list it",
                now[1].disabled && now[1].hint === "Coming soon" && !now[0].disabled,
                now[1],
            );
            files.push(...(await shot("pay-2-coming-soon")));
            await page.run(`sessionStorage.removeItem("hh-mock-payment-methods"); true`);
            await go(page, "/");
            await go(page, at);
            await page.waitFor('input[name="pay-method"]', 15000);
            now = await rows(page);
            check(
                "Maya turns on again when listed",
                !now[1].disabled && now[1].hint !== "Coming soon",
                now[1],
            );

            // A declined card.
            await choose(page, "card");
            await fillStandIn(page, "4000 0000 0000 0002");
            await pressPay(page);
            await page.until(
                `document.querySelector("[data-test=payment-failed]")`,
                "the failed payment banner",
                20000,
            );
            const failed = await banner(page);
            check(
                "a declined card shows the bank's reason",
                /Card declined by your bank/.test(failed),
                failed,
            );
            files.push(...(await shot("pay-3-declined")));

            // Two quick presses on Pay make one payment; GCash goes to the provider page and back.
            await choose(page, "gcash");
            await page.run(`(() => { const b = ${PAY}; b.click(); b.click(); return true; })()`);
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "Processing payment",
                15000,
            );
            files.push(...(await shot("pay-4-processing")));
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page",
                30000,
            );
            await page.waitFor(".confirmation-body--confirmed", 40000);
            await settle(page);
            const moves = await page.run(`window.__moves`);
            check(
                "GCash went to the provider page with the payment id, and came back to read it",
                moves.some((m) => m.includes("checkout/payment") && m.includes("&return=pay_")),
                moves.filter((m) => m.includes("return=")),
            );
            const made = await page.run(
                `JSON.parse(sessionStorage.getItem("hh-mock-payments") ?? "[]").filter((p) => p.holdId === ${JSON.stringify(hold)})`,
            );
            check(
                "two presses made one payment: one failed card, one GCash",
                made.length === 2 &&
                    made.filter((p) => p.method === "gcash").length === 1 &&
                    made.every((p) => HHP.test(p.ref)),
                made.map((p) => ({ method: p.method, status: p.status, ref: p.ref })),
            );
            const ref = await page.run(`location.pathname.split("/")[2]`);
            check("the confirmation is the server's booking ref", HHB.test(ref), ref);
            files.push(...(await shot("pay-5-confirmation")));

            // A pending card keeps the tickets as they are.
            const second = await toPayment(page, "1", "ga:1");
            await choose(page, "card");
            await fillStandIn(page, "4000 0000 0000 0259");
            await pressPay(page);
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "Processing payment for the pending card",
                15000,
            );
            await go(page, `/events/1/checkout?hold=${second}`);
            await page.waitFor('[data-test="hold-time"]', 15000);
            await page.run(`document.querySelector('button[aria-label^="More"]').click(); true`);
            await page.until(`document.querySelector(".notyf__message")`, "the notice", 8000);
            const notice = await page.run(
                `document.querySelector(".notyf__message").textContent.trim()`,
            );
            check(
                "a ticket change while paying shows the server's message",
                notice === LEASE,
                notice,
            );
            files.push(...(await shot("pay-6-lease")));

            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    // ---------- real API flows ----------

    // The parts both real flows share. `afterPay` runs the provider-specific proof.
    async function realSetup(page, state, { far = 0 } = {}) {
        const users = realUsers(state.runtime.serverDir);
        await signIn(page, "customer", users);
        await go(page, "/");
        await record(page);
        const csrf = (await call(page, "GET", "/auth/csrf")).body?.token;
        const pick = await pickTier(page, far);
        return { csrf, pick };
    }

    // A value on `window` that a reload would lose.
    const window_marker = (page) => page.run(`(window.__verifyMarker = true)`);

    const noMocks = async (page, check) => {
        const leaks = await page.run(
            `({ calls: typeof window.__mockCalls, keys: Object.keys(sessionStorage).filter((k) => k.startsWith("hh-mock-")) })`,
        );
        check(
            "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
            leaks.calls === "undefined" && leaks.keys.length === 0,
            leaks,
        );
    };

    const realPayments = {
        about: "Real API, fake provider: options {provider fake, card+gcash}, Maya is Coming soon; a declined card fails card_declined; a payment ends in a confirmed booking with HHP and HHB refs; the same Idempotency-Key answers 200 with the same payment and a paid hold answers 409; a pending card shows Processing, resumes after leaving, and a ticket change answers 409; GCash goes to fake-pay.invalid and the page reads the payment on the way back.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const { csrf, pick } = await realSetup(page, state);
            check("a seeded event has a tier on sale", pick, pick?.event.title);
            if (!pick) return { ok: false, checks };
            const lines = `${pick.tier.id}:1`;
            const eventId = pick.event.id;

            // Options, rows.
            const hold = await toPayment(page, eventId, lines);
            const options = await call(page, "GET", `/holds/${hold}/payment-options`);
            check(
                "GET payment-options is 200 { provider fake, card + gcash }",
                options.status === 200 &&
                    options.body.provider === "fake" &&
                    options.body.testMode === true &&
                    asText(options.body.methods) === asText(["card", "gcash"]),
                options.body,
            );
            let now = await rows(page);
            check(
                "GCash and Card are on, Maya says Coming soon",
                !now[0].disabled &&
                    now[1].disabled &&
                    now[1].hint === "Coming soon" &&
                    !now[2].disabled,
                now,
            );
            const label = await page.run(
                `document.querySelector("[data-test=pay-secure]")?.textContent`,
            );
            check(
                "the summary names the server's provider label",
                /Test payments/.test(label ?? ""),
                label,
            );
            files.push(...(await shot("real-pay-1-methods")));
            await noMocks(page, check);

            // Decline.
            await choose(page, "card");
            await fillStandIn(page, "4000 0000 0000 0002");
            await pressPay(page);
            await page.until(
                `document.querySelector("[data-test=payment-failed]")`,
                "the failure",
                30000,
            );
            const failed = await banner(page);
            check(
                "a declined card shows the bank's reason",
                /Card declined by your bank/.test(failed),
                failed,
            );
            files.push(...(await shot("real-pay-2-declined")));
            const posts1 = await sent(page, "POST", `/holds/${hold}/payments$`);
            const declinedId = JSON.parse(posts1[0].answer).payment.id;
            const declined = await call(page, "GET", `/payments/${declinedId}`);
            check(
                "GET /payments/:id is 200 failed card_declined with no booking",
                declined.status === 200 &&
                    declined.body.payment.status === "failed" &&
                    declined.body.payment.failureCode === "card_declined" &&
                    !declined.body.payment.bookingRef,
                declined.body.payment,
            );

            // Success after the decline: a new key, one succeeded payment.
            await fillStandIn(page, "4242 4242 4242 4242");
            await pressPay(page);
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "Processing payment",
                15000,
            );
            files.push(...(await shot("real-pay-3-processing")));
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page",
                40000,
            );
            const ref = await page.run(`location.pathname.split("/")[2]`);
            const posts2 = await sent(page, "POST", `/holds/${hold}/payments$`);
            check(
                "two attempts, two different Idempotency-Keys, both 201",
                posts2.length === 2 &&
                    posts2.every((p) => p.status === 201 && p.key) &&
                    posts2[0].key !== posts2[1].key,
                posts2.map((p) => ({ status: p.status, hasKey: Boolean(p.key) })),
            );
            const goodId = JSON.parse(posts2[1].answer).payment.id;
            const good = await call(page, "GET", `/payments/${goodId}`);
            check(
                "GET /payments/:id is 200 succeeded with an HHP ref and the booking ref of the page",
                good.status === 200 &&
                    good.body.payment.status === "succeeded" &&
                    HHP.test(good.body.payment.ref) &&
                    good.body.payment.bookingRef === ref,
                good.body.payment,
            );
            const booking = await pollBooking(page, ref, (b) => b.status === "confirmed", 30);
            check(
                "GET /bookings/:ref is 200 confirmed with an HHB ref",
                booking?.status === "confirmed" && HHB.test(booking.ref),
                { status: booking?.status, ref: booking?.ref },
            );
            await page.waitFor(".confirmation-body--confirmed", 30000);
            files.push(...(await shot("real-pay-4-confirmation")));

            // Replays on the paid hold.
            const again = await call(page, "POST", `/holds/${hold}/payments`, {
                csrf,
                headers: { "Idempotency-Key": posts2[1].key },
                body: { method: "card", token: "tok_test_ok_replay" },
            });
            check(
                "the same Idempotency-Key answers 200 with the same payment",
                again.status === 200 && again.body.payment.id === goodId,
                { status: again.status, same: again.body?.payment?.id === goodId },
            );
            const paidAgain = await call(page, "POST", `/holds/${hold}/payments`, {
                csrf,
                headers: { "Idempotency-Key": `verify-second-${Date.now()}` },
                body: { method: "card", token: "tok_test_ok_second" },
            });
            check(
                'a second payment on the paid hold is 409 "These tickets are already paid for."',
                paidAgain.status === 409 &&
                    paidAgain.body.message === "These tickets are already paid for.",
                paidAgain.body,
            );

            // A pending card: Processing, leave and come back (same payment), ticket change is 409.
            const second = await toPayment(page, eventId, lines);
            await choose(page, "card");
            await fillStandIn(page, "4000 0000 0000 0259");
            await pressPay(page);
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "Processing payment for the pending card",
                20000,
            );
            const pendingPosts = await sent(page, "POST", `/holds/${second}/payments$`);
            const pendingId = JSON.parse(pendingPosts[0].answer).payment.id;
            await go(page, `/events/${eventId}/checkout?hold=${second}`);
            await page.waitFor('[data-test="hold-time"]', 15000);
            await page.run(`document.querySelector('button[aria-label^="More"]').click(); true`);
            await page.until(`document.querySelector(".notyf__message")`, "the notice", 10000);
            const notice = await page.run(
                `document.querySelector(".notyf__message").textContent.trim()`,
            );
            check(
                "a ticket change while paying shows the server's message",
                notice === LEASE,
                notice,
            );
            files.push(...(await shot("real-pay-5-lease")));
            const put = await call(page, "PUT", `/holds/${second}`, {
                csrf,
                body: { lines: [{ tierId: pick.tier.id, qty: 2 }] },
            });
            check(
                "PUT /holds/:id is 409 while the payment is processing",
                put.status === 409 && put.body.message === LEASE,
                put.body,
            );
            await go(page, payPath(eventId, second));
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "the payment found again",
                20000,
            );
            const postsAfter = await sent(page, "POST", `/holds/${second}/payments$`);
            check(
                "coming back to the page finds the same payment and sends no second POST",
                postsAfter.length === 1 &&
                    (await call(page, "GET", `/payments/${pendingId}`)).body.payment.status ===
                        "processing",
                { posts: postsAfter.length },
            );

            // GCash: the server sends the buyer away; the page reads the payment on the way back.
            const third = await toPayment(page, eventId, lines);
            await choose(page, "gcash");
            await pressPay(page);
            let target = null;
            for (let i = 0; i < 40 && !target; i += 1) {
                await sleep(250);
                const history = await page.send("Page.getNavigationHistory");
                target = history.entries
                    .map((e) => e.url)
                    .find((u) => u.startsWith("https://fake-pay.invalid/approve/"));
            }
            check("GCash sends the buyer to the provider page (nextAction.url)", target, target);
            const origin = state.base.replace(/\/$/, "");
            // The way back: the payment page of the same hold (the buyer's own tab).
            await page.navigate(`${origin}${payPath(eventId, third)}`);
            await page.until(`document.querySelector("#app")?.__vue_app__`, "the app", 20000);
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page after the way back",
                40000,
            );
            const walletRef = await page.run(`location.pathname.split("/")[2]`);
            const walletBooking = await pollBooking(
                page,
                walletRef,
                (b) => b.status === "confirmed",
                30,
            );
            const pointers = await page.run(
                `Object.keys(sessionStorage).filter((k) => k === "hh-pending-payment:${third}")`,
            );
            check(
                "back on the page it read the payment: the confirmation is a confirmed GCash booking with an HHP ref, and the pending pointer is cleared",
                HHB.test(walletRef) &&
                    walletBooking?.status === "confirmed" &&
                    /^gcash$/i.test(walletBooking.payment.method) &&
                    HHP.test(walletBooking.payment.ref) &&
                    pointers.length === 0,
                {
                    ref: walletRef,
                    status: walletBooking?.status,
                    method: walletBooking?.payment?.method,
                    payment: walletBooking?.payment?.ref,
                    pointers: pointers.length,
                },
            );
            await page.waitFor(".confirmation-body--confirmed", 30000);
            files.push(...(await shot("real-pay-6-wallet-confirmation")));

            await noMocks(page, check);
            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    const realStripe = {
        about: "Real API, Stripe test mode (up --mocks off --provider stripe): options {provider stripe, card only}, GCash and Maya say Coming soon; Stripe.js card fields (three iframes, no card input of ours); a declined test card fails; a good one ends in one confirmed booking; our POST has only method, token pm_..., newsOptIn; no card digits or key in what the page sent, stored or printed; the booking is cancelled and the server reports the refund as refunded.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const { pick } = await realSetup(page, state, { far: 48 });
            check(
                "a seeded event with a tier on sale starts in more than 48 h",
                pick,
                pick?.event.title,
            );
            if (!pick) return { ok: false, checks };
            const eventId = pick.event.id;

            const hold = await toPayment(page, eventId, `${pick.tier.id}:1`);
            const options = await call(page, "GET", `/holds/${hold}/payment-options`);
            check(
                "GET payment-options is 200 { provider stripe, testMode, card only }",
                options.status === 200 &&
                    options.body.provider === "stripe" &&
                    options.body.testMode === true &&
                    asText(options.body.methods) === asText(["card"]),
                options.body,
            );
            const now = await rows(page);
            check(
                "only Card is on; GCash and Maya say Coming soon",
                now[0].disabled &&
                    now[0].hint === "Coming soon" &&
                    now[1].disabled &&
                    now[1].hint === "Coming soon" &&
                    !now[2].disabled &&
                    now[2].checked,
                now,
            );
            await page.until(
                `document.querySelectorAll('iframe[name^="__privateStripeFrame"]').length >= 3`,
                "Stripe's three card fields",
                30000,
            );
            const ours = await page.run(
                `[...document.querySelectorAll("[data-test=card-fields] input")]
                    .filter((i) => !i.closest(".__PrivateStripeElement"))
                    .map((i) => i.id)`,
            );
            check(
                "the card number, expiry and security code are Stripe iframes; our only input is the name",
                asText(ours) === asText(["card-name"]),
                ours,
            );
            await sleep(1500);
            files.push(...(await shot("stripe-1-card-fields")));

            // Decline.
            await fillStripe(page, "4000000000000002");
            await pressPay(page);
            await page.until(
                `document.querySelector("[data-test=payment-failed]")`,
                "the failure",
                60000,
            );
            const failed = await banner(page);
            check(
                "a declined Stripe test card shows the bank's reason",
                /Card declined by your bank/.test(failed),
                failed,
            );
            files.push(...(await shot("stripe-2-declined")));
            const posts1 = await sent(page, "POST", `/holds/${hold}/payments$`);
            const declinedId = JSON.parse(posts1[0].answer).payment.id;
            const declined = await call(page, "GET", `/payments/${declinedId}`);
            check(
                "GET /payments/:id is failed card_declined, no booking",
                declined.body?.payment?.status === "failed" &&
                    declined.body.payment.failureCode === "card_declined" &&
                    !declined.body.payment.bookingRef,
                declined.body?.payment,
            );

            // Success.
            await fillStripe(page, "4242424242424242");
            await pressPay(page);
            await page.until(
                `document.querySelector("[role=status]")?.textContent.includes("Processing payment")`,
                "Processing payment",
                30000,
            );
            files.push(...(await shot("stripe-3-processing")));
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page",
                90000,
            );
            const ref = await page.run(`location.pathname.split("/")[2]`);
            const posts2 = await sent(page, "POST", `/holds/${hold}/payments$`);
            check(
                "two attempts with two Idempotency-Keys; the first failed, the second succeeded",
                posts2.length === 2 && posts2[0].key !== posts2[1].key,
                posts2.map((p) => p.status),
            );
            const goodId = JSON.parse(posts2[1].answer).payment.id;
            const good = await call(page, "GET", `/payments/${goodId}`);
            check(
                "GET /payments/:id is succeeded with an HHP ref and the page's booking ref",
                good.body?.payment?.status === "succeeded" &&
                    HHP.test(good.body.payment.ref) &&
                    good.body.payment.bookingRef === ref,
                good.body?.payment,
            );
            const booking = await pollBooking(page, ref, (b) => b.status === "confirmed", 60);
            check(
                "one confirmed booking with an HHB ref",
                booking?.status === "confirmed" && HHB.test(booking.ref),
                {
                    status: booking?.status,
                    ref: booking?.ref,
                },
            );
            await page.waitFor(".confirmation-body--confirmed", 60000);
            files.push(...(await shot("stripe-4-confirmation")));

            // What our page sent, kept and printed: no card, no key.
            const bodies = posts2.map((p) => JSON.parse(p.body));
            check(
                "our POST body is only { method, token pm_..., newsOptIn }",
                bodies.every(
                    (b) =>
                        asText(Object.keys(b).sort()) ===
                            asText(["method", "newsOptIn", "token"]) && /^pm_/.test(b.token),
                ),
                bodies.map((b) => Object.keys(b).sort()),
            );
            const traffic = await page.run(
                `window.__xhr.map((r) => ({ url: r.url, body: r.body, answer: r.answer }))`,
            );
            check(
                "no 13-19 digit run in any request or answer of the page",
                !hasCardDigits(asText(traffic)),
            );
            const stored = await storageText(page);
            check(
                "no card digits and no key in web storage",
                !hasCardDigits(stored) && !KEY_SHAPE.test(stored),
            );
            // Stripe's iframe addresses carry the publishable key by design; our own markup does not.
            const html = await page.run(`(() => {
                const copy = document.documentElement.cloneNode(true);
                copy.querySelectorAll("iframe").forEach((frame) => frame.remove());
                return copy.outerHTML;
            })()`);
            check(
                "no key in our own markup (Stripe's iframe addresses are not scanned)",
                !KEY_SHAPE.test(html),
            );

            // The refund: cancel THROUGH THE PAGE and let the server say it is refunded.
            await go(page, "/");
            await go(page, `/bookings/${ref}`);
            await page.waitFor("[data-test=cancel-booking]", 15000);
            await click(
                page,
                "document.querySelector('[data-test=cancel-booking]')",
                "Cancel booking",
            );
            await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
            files.push(...(await shot("stripe-5-cancel-dialog")));
            await click(
                page,
                "document.querySelector('[data-test=cancel-confirm]')",
                "the confirm button",
            );
            await page.waitFor("[data-test=booking-cancelled-band]", 30000);
            const cancels = await sent(page, "POST", `/bookings/${ref}/cancel$`);
            const answered = cancels[0]?.answer ? JSON.parse(cancels[0].answer).booking : null;
            check(
                "the page's POST /bookings/:ref/cancel is 200, cancelled, refund pending for the full amount",
                cancels.length === 1 &&
                    cancels[0].status === 200 &&
                    answered?.status === "cancelled" &&
                    answered.refund?.status === "pending" &&
                    answered.refund.amount === booking.total,
                {
                    posts: cancels.length,
                    status: answered?.status,
                    refund: answered?.refund?.status,
                },
            );
            const refunded = await pollBooking(
                page,
                ref,
                (b) => b.refund?.status === "refunded",
                90,
            );
            check(
                "the server reports the refund as refunded for the full amount",
                refunded?.refund?.status === "refunded" && refunded.refund.amount === booking.total,
                { status: refunded?.refund?.status, amount: refunded?.refund?.amount },
            );
            await page.until(
                `document.querySelector("[data-test=refund-status]")?.textContent.trim() === "Refunded"`,
                "the page to show Refunded",
                60000,
            );
            const after = await page.run(`({
                band: document.querySelector("[data-test=booking-cancelled-band]")?.innerText ?? "",
                cancelButton: Boolean(document.querySelector("[data-test=cancel-booking]")),
                retry: /retry/i.test(document.querySelector("main")?.innerText ?? ""),
            })`);
            check(
                "the page shows Refunded for the server's amount, with no Cancel booking and no retry control",
                after.band.includes(money(booking.total)) && !after.cancelButton && !after.retry,
                { band: after.band.replace(/\s+/g, " "), cancelButton: after.cancelButton },
            );
            files.push(...(await shot("stripe-6-refunded")));

            const result = { ok: checks.every((c) => c.ok), checks, files };
            check("the key is not in this output", !KEY_SHAPE.test(asText(result)));
            result.ok = checks.every((c) => c.ok);
            return result;
        },
    };

    // ---------- refunds (EBS-96) ----------

    // What the booking page shows about the cancel and the refund, read in one go.
    const manageView = (page) =>
        page.run(`(() => {
            const main = document.querySelector("main");
            return {
                cancelButton: Boolean(document.querySelector("[data-test=cancel-booking]")),
                dialog: document.querySelector("[data-test=cancel-booking-dialog]")?.innerText ?? null,
                band: document.querySelector("[data-test=booking-cancelled-band]")?.innerText.replace(/\\s+/g, " ") ?? null,
                refund: document.querySelector("[data-test=refund-status]")?.textContent.trim() ?? null,
                manage: document.querySelector("[data-test=booking-manage]")?.innerText.replace(/\\s+/g, " ") ?? null,
                retry: /retry/i.test(main?.innerText ?? ""),
                text: main?.innerText ?? "",
            };
        })()`);
    const refundIs = (page, label, timeout = 40000) =>
        page.until(
            `document.querySelector("[data-test=refund-status]")?.textContent.trim() === ${JSON.stringify(label)}`,
            `the page to show ${label}`,
            timeout,
        );
    const openDetail = async (page, ref) => {
        await go(page, "/");
        await go(page, `/bookings/${ref}`);
        await page.waitFor("[data-test=booking-manage]", 15000);
    };

    const refunds = {
        about: "Mocks on: a customer pays for a ticket (event 2, more than 24 h away), opens it and cancels: the dialog names the refund, the page shows Booking cancelled with Refund pending, then Refunded by itself once the mock provider settles; no Cancel booking and no retry control afterwards.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            await signIn(page, "customer");
            await toPayment(page, "2", "ga:1");
            await choose(page, "gcash");
            await pressPay(page);
            await page.until(
                `/\\/bookings\\/[^/]+\\/confirmation$/.test(location.pathname)`,
                "the confirmation page",
                30000,
            );
            await page.waitFor(".confirmation-body--confirmed", 40000);
            const ref = await page.run(`location.pathname.split("/")[2]`);
            check("a paid booking exists with an HHB ref", HHB.test(ref), ref);

            await openDetail(page, ref);
            await page.waitFor("[data-test=booking-qr]", 15000);
            let view = await manageView(page);
            check(
                "a paid booking shows Cancel booking and the cutoff, not the old organiser message",
                view.cancelButton &&
                    /you can cancel until/i.test(view.manage) &&
                    !/paid tickets can't be cancelled/i.test(view.manage),
                view.manage,
            );
            files.push(...(await shot("refunds-1-before")));

            await click(
                page,
                "document.querySelector('[data-test=cancel-booking]')",
                "Cancel booking",
            );
            await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
            view = await manageView(page);
            check(
                "the dialog names the refund (Refund: ₱...)",
                /refund: ₱[\d,.]+\./i.test(view.dialog ?? ""),
                view.dialog?.replace(/\s+/g, " "),
            );
            files.push(...(await shot("refunds-2-dialog")));

            await click(
                page,
                "document.querySelector('[data-test=cancel-confirm]')",
                "the confirm button",
            );
            await page.waitFor("[data-test=booking-cancelled-band]", 15000);
            view = await manageView(page);
            check(
                "right after the cancel: Booking cancelled, Refund pending, not Refunded",
                /^booking cancelled/i.test(view.band) &&
                    view.refund === "Refund pending" &&
                    /is being processed/i.test(view.band) &&
                    !/refunded/i.test(view.text),
                { band: view.band, refund: view.refund },
            );
            files.push(...(await shot("refunds-3-pending")));

            await refundIs(page, "Refunded", 40000);
            view = await manageView(page);
            check(
                "the page reaches Refunded by itself (no reload), with the amount and method",
                view.refund === "Refunded" &&
                    /₱[\d,.]+ was refunded to your/i.test(view.band) &&
                    !/refund pending/i.test(view.text),
                view.band,
            );
            check(
                "no Cancel booking and no retry control on a cancelled booking",
                !view.cancelButton && !view.retry,
            );
            files.push(...(await shot("refunds-4-refunded")));
            return { ok: checks.every((c) => c.ok), ref, checks, files };
        },
    };

    const realRefunds = {
        about: "Real API, fake provider (up --mocks off): a paid booking made through POST /holds + /payments; its page offers Cancel booking from the server's cancellable; the cancel through the page is 200 cancelled with the refund pending for the full amount; the page reaches Refunded only after a GET says refunded, without a reload; a second cancel is 409 not_cancellable, HHB-1 is 404, signed out is 401; no Cancel booking and no retry control afterwards.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const notChecked = [];
            const { csrf, pick } = await realSetup(page, state, { far: 48 });
            check(
                "a seeded event with a tier on sale starts in more than 48 h",
                pick,
                pick?.event.title,
            );
            if (!pick) return { ok: false, checks };

            // A paid booking, the way the app makes one: hold, pay, wait for the server.
            const makeBooking = async (event, tier, qty) => {
                const hold = await call(page, "POST", "/holds", {
                    csrf,
                    body: { eventId: event.id, lines: [{ tierId: tier.id, qty }] },
                });
                if (hold.status !== 201) return { error: `POST /holds ${hold.status}` };
                const paid = await call(page, "POST", `/holds/${hold.body.hold.id}/payments`, {
                    csrf,
                    body: { method: "card", token: `tok_test_ok_verify_refunds_${Date.now()}` },
                });
                if (paid.status !== 201) return { error: `POST payments ${paid.status}` };
                let payment = paid.body.payment;
                for (let i = 0; i < 30 && payment.status === "processing"; i += 1) {
                    await sleep(500);
                    payment = (await call(page, "GET", `/payments/${payment.id}`)).body.payment;
                }
                const ref = payment.bookingRef;
                const booking = ref
                    ? await pollBooking(page, ref, (b) => b.status === "confirmed", 30)
                    : null;
                return { ref, booking, error: booking ? null : `payment ${payment.status}` };
            };
            const made = await makeBooking(pick.event, pick.tier, 1);
            check(
                "a paid booking is confirmed with an HHB ref",
                made.booking?.status === "confirmed" && HHB.test(made.ref),
                made.error ?? { ref: made.ref, total: made.booking?.total },
            );
            if (!made.booking) return { ok: false, checks, notChecked };
            const { ref, booking } = made;
            check(
                "GET /bookings/:ref is 200 with cancellable true, a cancelUntil, serverNow and no refund yet",
                booking.cancellable === true &&
                    Boolean(Date.parse(booking.cancelUntil)) &&
                    Boolean(Date.parse(booking.serverNow)) &&
                    booking.refund === null &&
                    booking.total > 0,
                {
                    cancellable: booking.cancellable,
                    cancelUntil: booking.cancelUntil,
                    refund: booking.refund,
                    total: booking.total,
                },
            );

            await window_marker(page);
            await openDetail(page, ref);
            await page.waitFor("[data-test=booking-qr]", 15000);
            let view = await manageView(page);
            check(
                "the page offers Cancel booking because the server says cancellable",
                view.cancelButton && /you can cancel until/i.test(view.manage),
                view.manage,
            );
            files.push(...(await shot("real-refunds-before")));

            await click(
                page,
                "document.querySelector('[data-test=cancel-booking]')",
                "Cancel booking",
            );
            await page.waitFor("[data-test=cancel-booking-dialog]", 10000);
            view = await manageView(page);
            check(
                `the dialog says Refund: ${money(booking.total)}.`,
                (view.dialog ?? "")
                    .toLowerCase()
                    .includes(`refund: ${money(booking.total)}.`.toLowerCase()),
                view.dialog?.replace(/\s+/g, " "),
            );
            files.push(...(await shot("real-refunds-dialog")));
            await click(
                page,
                "document.querySelector('[data-test=cancel-confirm]')",
                "the confirm button",
            );
            await page.waitFor("[data-test=booking-cancelled-band]", 30000);

            const posts = await sent(page, "POST", `/bookings/${ref}/cancel$`);
            const answered = posts[0]?.answer ? JSON.parse(posts[0].answer).booking : null;
            check(
                "the page sent one POST /bookings/:ref/cancel, with no body and the CSRF header",
                posts.length === 1 &&
                    posts[0].body === null &&
                    posts[0].headers.includes("x-csrf-token"),
                { posts: posts.length, body: posts[0]?.body, headers: posts[0]?.headers },
            );
            check(
                "the cancel answer is 200 cancelled, refund pending for the full amount, reason buyer_cancel",
                posts[0]?.status === 200 &&
                    answered?.status === "cancelled" &&
                    Boolean(answered.cancelledAt) &&
                    answered.refund?.status === "pending" &&
                    answered.refund.amount === booking.total &&
                    answered.refund.reason === "buyer_cancel",
                answered && { status: answered.status, refund: answered.refund },
            );
            view = await manageView(page);
            const firstRefund = view.refund;
            files.push(...(await shot("real-refunds-after")));

            await refundIs(page, "Refunded", 60000);
            view = await manageView(page);
            const reads = await sent(page, "GET", `/bookings/${ref}$`);
            const cancelAt = await page.run(
                `window.__xhr.findIndex((r) => r.method === "POST" && /\\/bookings\\/${ref}\\/cancel$/.test(r.url))`,
            );
            const order = await page.run(
                `window.__xhr.map((r, i) => ({ i, m: r.method, u: r.url, refund: (() => { try { return JSON.parse(r.answer).booking?.refund?.status ?? null; } catch { return null; } })() }))
                    .filter((r) => r.m === "GET" && r.u.endsWith("/bookings/${ref}") && r.i > ${cancelAt})`,
            );
            check(
                "right after the cancel the page showed Booking cancelled with Refund pending or Refunded",
                ["Refund pending", "Refunded"].includes(firstRefund),
                firstRefund,
            );
            check(
                "the page reached Refunded only after a GET /bookings/:ref (after the cancel) answered refunded",
                view.refund === "Refunded" && order.some((r) => r.refund === "refunded"),
                { reads: reads.length, afterCancel: order.map((r) => r.refund) },
            );
            const marker = await page.run(`window.__verifyMarker === true`);
            check("the page did not reload between the cancel and Refunded", marker);
            const server = await call(page, "GET", `/bookings/${ref}`);
            check(
                "the server says cancelled, cancellable false, refund refunded for the full amount",
                server.body?.booking?.status === "cancelled" &&
                    server.body.booking.cancellable === false &&
                    server.body.booking.refund?.status === "refunded" &&
                    server.body.booking.refund.amount === booking.total,
                {
                    status: server.body?.booking?.status,
                    refund: server.body?.booking?.refund,
                },
            );
            check(
                `the page says ${money(booking.total)} was refunded to your Card, no Cancel booking, no retry control`,
                view.band
                    .toLowerCase()
                    .includes(`${money(booking.total)} was refunded to your`.toLowerCase()) &&
                    !view.cancelButton &&
                    !view.retry,
                view.band,
            );
            files.push(...(await shot("real-refunds-refunded")));

            // The server's refusals.
            const again = await call(page, "POST", `/bookings/${ref}/cancel`, { csrf });
            check(
                "a second cancel is 409 not_cancellable",
                again.status === 409 && again.body?.code === "not_cancellable",
                again.body,
            );
            const lost = await call(page, "POST", "/bookings/HHB-1/cancel", { csrf });
            check(
                "POST /bookings/HHB-1/cancel is 404 Booking not found.",
                lost.status === 404 && lost.body?.message === "Booking not found.",
                lost.body,
            );
            const noRetry = await call(page, "POST", `/bookings/${ref}/refund`, { csrf });
            check(
                "there is no buyer refund route (POST /bookings/:ref/refund is 404)",
                noRetry.status === 404,
                noRetry.status,
            );

            // Closed: an event less than 24 h away, if the seeded events have one.
            const soon = (await call(page, "GET", "/events")).body?.find((e) => {
                const start = Date.parse(e.startsAt);
                return (
                    start > Date.now() + 3600000 &&
                    start < Date.now() + 23 * 3600000 &&
                    (e.tiers ?? []).some(
                        (t) => !t.onRequest && !t.soldOut && typeof t.price === "number",
                    )
                );
            });
            if (soon) {
                const tier = soon.tiers.find(
                    (t) => !t.onRequest && !t.soldOut && typeof t.price === "number",
                );
                const closed = await makeBooking(soon, tier, 1);
                if (closed.booking) {
                    await openDetail(page, closed.ref);
                    const closedView = await manageView(page);
                    const refused = await call(page, "POST", `/bookings/${closed.ref}/cancel`, {
                        csrf,
                    });
                    check(
                        "inside 24 h: no Cancel booking on the page and the server answers 409 cancel_closed",
                        !closedView.cancelButton &&
                            /too late to cancel/i.test(closedView.manage ?? "") &&
                            refused.status === 409 &&
                            refused.body?.code === "cancel_closed",
                        { cancellable: closed.booking.cancellable, refused: refused.body?.code },
                    );
                } else
                    notChecked.push(
                        `cancel_closed: could not book the near event (${closed.error})`,
                    );
            } else {
                notChecked.push(
                    "cancel_closed on the real stack: no seeded event starts in 1-23 h (unit tests only)",
                );
            }

            await noMocks(page, check);

            // Signed out: a fresh anonymous session gets a token, then both routes say 401.
            await page.run(
                `document.querySelector("#app").__vue_app__.config.globalProperties.$pinia._s.get("auth").signOut().then(() => true)`,
            );
            const anon = (await call(page, "GET", "/auth/csrf")).body?.token;
            const outGet = await call(page, "GET", `/bookings/${ref}`);
            const outPost = await call(page, "POST", `/bookings/${ref}/cancel`, { csrf: anon });
            check(
                "signed out: GET /bookings/:ref and POST /bookings/:ref/cancel are 401",
                outGet.status === 401 && outPost.status === 401,
                { get: outGet.status, post: outPost.status },
            );
            return { ok: checks.every((c) => c.ok), ref, checks, notChecked, files };
        },
    };

    return {
        pay,
        "real-payments": realPayments,
        "real-stripe": realStripe,
        refunds,
        "real-refunds": realRefunds,
    };
}
