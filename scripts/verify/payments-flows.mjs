// Payment flows (EBS-93): the mock `pay` journey, `real-payments` (local server, fake provider)
// and `real-stripe` (local server in Stripe test mode, Stripe.js Elements in the page).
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
            const { csrf, pick } = await realSetup(page, state, { far: 48 });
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

            // The refund: cancel the booking and let the server say it is refunded.
            const cancel = await call(page, "POST", `/bookings/${ref}/cancel`, { csrf });
            check(
                "POST /bookings/:ref/cancel is 200 cancelled with the refund pending",
                cancel.status === 200 &&
                    cancel.body.booking.status === "cancelled" &&
                    cancel.body.booking.refund?.status === "pending",
                { status: cancel.status, refund: cancel.body?.booking?.refund?.status },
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

            const result = { ok: checks.every((c) => c.ok), checks, files };
            check("the key is not in this output", !KEY_SHAPE.test(asText(result)));
            result.ok = checks.every((c) => c.ok);
            return result;
        },
    };

    return { pay, "real-payments": realPayments, "real-stripe": realStripe };
}
