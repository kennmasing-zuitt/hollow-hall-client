// Skybox enquiry flows (EBS-95): the mock flow `enquiry` and the real-API flow `real-enquiry`
// (local server only). Kept apart from project.mjs; the helpers of that file come in through `k`.
//
// Both read the form and the sent screen and fail when the copy promises a hold or a payment link.
// The real flow also sends enquiries through the page and through the API against the local
// hollow-hall-server and reads them back as the admin. It registers a fresh customer for each run.
// The 429 (5 enquiries per account per hour) is not reachable here: the server's verify stack sets
// ENQUIRY_RATE_LIMIT_MAX to 10000 (hollow-hall-server scripts/verify/project.mjs), so the client
// proves it in tests/enquiries-real-api.test.js and the server in its own Vitest suite.

const REF = /^HHE-(\d{6})-(\d{4,})$/;
const MOBILE_MESSAGE = "Enter a Philippine mobile number, for example 0917 555 0142.";
const FOOT =
    "Sending this does not reserve a box or take payment. The organiser replies to you by email.";
// What the old copy promised: a 48-hour hold and a payment link. Not a bare "48": that also
// matches the run's email stamp, the ref counter and the mobile.
const PROMISE = /48[ -]?hours?|payment link|secure link|hold(s)? (a box|one)|gcash|maya/i;

// "261209": today in Asia/Manila, worked out here and not by the client's own helper.
function manilaToday() {
    const parts = {};
    for (const { type, value } of new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Manila",
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date())) {
        parts[type] = value;
    }
    return `${parts.year}${parts.month}${parts.day}`;
}

export function enquiryFlows(k) {
    const { signIn, go, settle, click, realUsers, ROUTER } = k;

    const checksOf = () => {
        const list = [];
        const check = (name, ok, detail) => list.push({ check: name, ok: Boolean(ok), detail });
        return { list, check };
    };
    const squash = (text) =>
        String(text ?? "")
            .replace(/\s+/g, " ")
            .trim();
    const textOf = async (page, selector) =>
        squash(
            await page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`),
        );

    // Records what OUR page sends over XHR (axios): method, path, status and the answer.
    const record = (page) =>
        page.run(`(() => {
            if (window.__enq) return true;
            window.__enq = [];
            const open = XMLHttpRequest.prototype.open;
            const send = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.open = function (method, url) {
                this.__r = { method: String(method).toUpperCase(), url: String(url).split("?")[0] };
                return open.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function (body) {
                const r = this.__r;
                if (r) {
                    window.__enq.push(r);
                    this.addEventListener("loadend", () => {
                        r.status = this.status;
                        try { r.body = JSON.parse(this.responseText); } catch { r.body = null; }
                    });
                }
                return send.apply(this, arguments);
            };
            return true;
        })()`);
    const posts = (page) =>
        page.run(
            `window.__enq.filter((r) => r.method === "POST" && /\\/enquiries$/.test(r.url)).map((r) => ({ status: r.status, ref: r.body?.enquiry?.ref ?? null }))`,
        );

    // Types into the enquiry form like a user (v-model listens to "input").
    const fillForm = (page, { mobile, company, notes } = {}) =>
        page.run(`(() => {
            const input = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
            const area = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
            const put = (selector, set, value) => {
                if (value === undefined) return;
                const el = document.querySelector(selector);
                set.call(el, value);
                el.dispatchEvent(new Event("input", { bubbles: true }));
            };
            put("#enquiry-mobile", input, ${JSON.stringify(mobile)});
            put("#enquiry-company", input, ${JSON.stringify(company)});
            put("#enquiry-notes", area, ${JSON.stringify(notes)});
            return true;
        })()`);
    const sendButton = `document.querySelector("main form button[type=submit]")`;
    const waitSent = (page) =>
        page.until(`document.querySelector("[data-test=enquiry-ref]")`, "the sent screen", 20000);

    // What the sent screen prints.
    async function readSent(page) {
        return {
            h1: await textOf(page, "h1"),
            ref: await textOf(page, "[data-test=enquiry-ref]"),
            mobile: await textOf(page, "[data-test=enquiry-mobile]"),
            steps: await page.run(
                `[...document.querySelectorAll(".sent-step")].map((n) => n.innerText.replace(/\\s+/g, " ").trim())`,
            ),
            note: await textOf(page, ".sent-note"),
            main: await textOf(page, "main"),
        };
    }

    // ---------- mock mode ----------

    const mockEnquiry = {
        about: "Mock mode: customer opens the Skybox enquiry for event 1; the foot says the organiser replies by email (no 48-hour hold, no payment link); a bad mobile shows the field error and sends nothing; a good one shows HHE-YYMMDD-NNNN (today in Manila), the stored +639… mobile and two next steps.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            await signIn(page, "customer");
            await go(page, "/");
            await go(page, "/events/1/enquire/skybox");
            await page.until(`document.querySelector("#enquiry-mobile")`, "the enquiry form");
            const form = await textOf(page, "main");
            files.push(...(await shot("enquiry-form")));
            check(
                "the form foot says the organiser replies by email and nothing is reserved or paid",
                (await textOf(page, ".enquiry-foot")) === FOOT,
                await textOf(page, ".enquiry-foot"),
            );
            check("the form promises no 48-hour hold and no payment link", !PROMISE.test(form), {
                found: PROMISE.exec(form)?.[0] ?? null,
            });

            // A bad mobile: the field error, no sent screen.
            await fillForm(page, { mobile: "12345" });
            await click(page, sendButton, "Send enquiry");
            await page.until(`document.querySelector("#enquiry-mobile-error")`, "the mobile error");
            const error = await textOf(page, "#enquiry-mobile-error");
            files.push(...(await shot("enquiry-error")));
            check(
                "a bad mobile shows the server's message on the field and does not send",
                error === MOBILE_MESSAGE &&
                    !(await page.run(`Boolean(document.querySelector("[data-test=enquiry-ref]"))`)),
                { error },
            );

            // A good one, typed as a user would.
            await fillForm(page, { mobile: "0917 555 0142", company: "Verify Studio" });
            await click(page, sendButton, "Send enquiry");
            await waitSent(page);
            const sent = await readSent(page);
            files.push(...(await shot("enquiry-sent")));
            const made = REF.exec(/HHE-\d{6}-\d{4,}/.exec(sent.ref)?.[0] ?? "");
            check(
                "the sent screen shows HHE-YYMMDD-NNNN with YYMMDD = today in Asia/Manila",
                made && made[1] === manilaToday(),
                { ref: sent.ref, today: manilaToday() },
            );
            check(
                "the mobile is shown as stored (+639…), not as typed",
                sent.mobile === "MOBILE +639175550142",
                sent.mobile,
            );
            check(
                "two next steps: availability, then a reply by email; no payment link",
                sent.steps.length === 2 &&
                    /checks availability/i.test(sent.steps[0]) &&
                    /reply by email to/i.test(sent.steps[1]) &&
                    !PROMISE.test(sent.main),
                sent.steps,
            );
            check(
                'the screen keeps "No payment taken · Nothing reserved yet" and does not say an email was sent',
                /no payment taken · nothing reserved yet/i.test(sent.note) &&
                    !/email (was )?sent/i.test(sent.main),
                sent.note,
            );
            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    // ---------- real API ----------

    const realEnquiry = {
        about: "Real API only (up --mocks off, local server, fresh customer per run): the form and sent screen read the contract (HHE-YYMMDD-NNNN of today in Manila, +639… mobile, replies []); one UI enquiry, a double click that makes one row, 422 company/mobile, 409 on the GA tier, 401 signed out; the admin list and detail show the new refs with status new and no reply; a customer cannot read them (403).",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            // One request from the page, so the browser's cookies and the proxy are used.
            const call = (method, path, { csrf, body } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    credentials: "include",
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            const csrfOf = async () => (await call("GET", "/auth/csrf")).body?.token;
            const goHome = async () => {
                await page.navigate(await page.run("location.origin + '/'"));
                await page.until(ROUTER, "the app to mount");
                await settle(page);
            };

            // --- the event: WAKAS has a GA tier and the Skybox ---
            await go(page, "/");
            const list = await call("GET", "/events");
            const wakas = (list.body ?? []).find(
                (e) => e.title === "WAKAS AT SIMULA" && (e.tiers ?? []).some((t) => t.onRequest),
            );
            check("the seeded WAKAS event has a Skybox tier on request", wakas, wakas?.id);
            if (!wakas) return { ok: false, checks, files };
            const box = wakas.tiers.find((t) => t.onRequest);
            const ga = wakas.tiers.find((t) => !t.onRequest);
            const body = {
                eventId: wakas.id,
                tierId: box.id,
                partySize: 2,
                occasion: "friends",
                mobile: "0917 555 0142",
            };

            // --- 401: signed out ---
            await call("POST", "/auth/sign-out", { csrf: await csrfOf() });
            const signedOut = await call("POST", "/enquiries", { csrf: await csrfOf(), body });
            check("POST /enquiries signed out is 401", signedOut.status === 401, {
                status: signedOut.status,
                message: signedOut.body?.message,
            });

            // --- a fresh customer, through the API, then a reload so the app knows who it is ---
            const stamp = Date.now();
            const email = `verify.enquiry+${stamp}@example.com`;
            const register = await call("POST", "/auth/register", {
                csrf: await csrfOf(),
                body: { firstName: "Enid", lastName: "Quiry", email, password: "enquiry-pass-1" },
            });
            check(
                "a fresh customer is registered for this run",
                register.status === 201,
                register.status,
            );
            await goHome();
            await record(page);

            // --- the form ---
            await go(page, `/events/${wakas.id}/enquire/${box.id}`);
            await page.until(`document.querySelector("#enquiry-mobile")`, "the enquiry form");
            const formText = await textOf(page, "main");
            files.push(...(await shot("enquiry-form")));
            check(
                "the form foot says the organiser replies by email and nothing is reserved or paid",
                (await textOf(page, ".enquiry-foot")) === FOOT,
                await textOf(page, ".enquiry-foot"),
            );
            check(
                "the form promises no 48-hour hold and no payment link",
                !PROMISE.test(formText),
                { found: PROMISE.exec(formText)?.[0] ?? null },
            );

            // --- a bad enquiry on the page: the field errors, nothing sent ---
            await fillForm(page, { mobile: "12345", company: "a".repeat(81) });
            await click(page, sendButton, "Send enquiry");
            await page.until(`document.querySelector("#enquiry-mobile-error")`, "the mobile error");
            files.push(...(await shot("enquiry-error")));
            check(
                "a bad mobile and an 81-character company show the field errors and send nothing",
                (await textOf(page, "#enquiry-mobile-error")) === MOBILE_MESSAGE &&
                    (await textOf(page, "#enquiry-company-error")) ===
                        "Use 80 characters or fewer." &&
                    (await posts(page)).length === 0,
                { posts: await posts(page) },
            );

            // --- one enquiry through the page ---
            await fillForm(page, {
                mobile: "0917 555 0142",
                company: "Verify Studio",
                notes: "Birthday.",
            });
            await click(page, sendButton, "Send enquiry");
            await waitSent(page);
            const sent = await readSent(page);
            files.push(...(await shot("enquiry-sent")));
            const first = await posts(page);
            const ref1 = first[0]?.ref;
            const made = REF.exec(ref1 ?? "");
            check(
                "one POST /enquiries answered 201 with HHE-YYMMDD-NNNN, YYMMDD = today in Asia/Manila",
                first.length === 1 && first[0].status === 201 && made && made[1] === manilaToday(),
                { posts: first, today: manilaToday() },
            );
            const apiBody = await page.run(
                `window.__enq.find((r) => r.method === "POST" && /\\/enquiries$/.test(r.url))?.body?.enquiry ?? null`,
            );
            check(
                'the API answer has mobile "+639…0142", status "new", replies [] and the session email',
                apiBody?.mobile === "+639175550142" &&
                    apiBody.status === "new" &&
                    Array.isArray(apiBody.replies) &&
                    apiBody.replies.length === 0 &&
                    apiBody.email === email &&
                    apiBody.company === "Verify Studio",
                apiBody && { ...apiBody, mobile: apiBody.mobile?.replace(/\d{4}$/, "****") },
            );
            check(
                "the sent screen shows the server's ref and the stored mobile, with two steps and no promise of a hold or payment link",
                sent.ref.includes(ref1) &&
                    sent.mobile === `MOBILE ${apiBody?.mobile}` &&
                    sent.steps.length === 2 &&
                    sent.steps[1].includes(email) &&
                    !PROMISE.test(sent.main) &&
                    !/email (was )?sent/i.test(sent.main),
                { ref: sent.ref, steps: sent.steps },
            );

            // --- a double click: one request, one row ---
            await go(page, "/");
            await go(page, `/events/${wakas.id}/enquire/${box.id}`);
            await page.until(`document.querySelector("#enquiry-mobile")`, "the enquiry form again");
            await fillForm(page, { mobile: "+63 917 555 0142", company: "Double Click Ltd" });
            const beforeDouble = (await posts(page)).length;
            await page.run(`(() => {
                const form = document.querySelector("main form");
                form.requestSubmit();
                form.requestSubmit();
                const b = ${sendButton};
                b.click();
                b.click();
                return true;
            })()`);
            await waitSent(page);
            const double = (await posts(page)).slice(beforeDouble);
            const ref2 = double[0]?.ref;
            check(
                "two submits and two clicks in one tick send exactly one POST /enquiries (201)",
                double.length === 1 &&
                    double[0].status === 201 &&
                    REF.test(ref2 ?? "") &&
                    ref2 !== ref1,
                double,
            );

            // --- the API contract, as this customer ---
            const csrf = await csrfOf();
            const longCompany = await call("POST", "/enquiries", {
                csrf,
                body: { ...body, company: "a".repeat(81) },
            });
            check(
                "POST /enquiries with an 81-character company is 422 on company",
                longCompany.status === 422 && typeof longCompany.body?.errors?.company === "string",
                { status: longCompany.status, errors: longCompany.body?.errors },
            );
            const badMobile = await call("POST", "/enquiries", {
                csrf,
                body: { ...body, mobile: "+1 202 555 0142" },
            });
            check(
                "a bad mobile is 422 on mobile with the server's message",
                badMobile.status === 422 && badMobile.body?.errors?.mobile === MOBILE_MESSAGE,
                { status: badMobile.status, errors: badMobile.body?.errors },
            );
            const taken = await call("POST", "/enquiries", {
                csrf,
                body: { ...body, tierId: ga.id },
            });
            check(
                'the GA tier is 409 "This ticket type is not taken by enquiry."',
                taken.status === 409 &&
                    taken.body?.message === "This ticket type is not taken by enquiry.",
                { status: taken.status, message: taken.body?.message },
            );
            const asCustomer = await call("GET", "/admin/enquiries");
            check(
                "the customer cannot read the admin list (403)",
                asCustomer.status === 403,
                asCustomer.status,
            );

            // --- the admin reads what the server stored ---
            await signIn(page, "admin", users);
            await goHome();
            const adminList = await call("GET", "/admin/enquiries?limit=100");
            const items = adminList.body?.items ?? [];
            const mine = items.filter((e) => e.email === email);
            check(
                "GET /admin/enquiries is 200 and lists exactly the two refs sent, status new (the double click made one row)",
                adminList.status === 200 &&
                    mine.length === 2 &&
                    mine.every((e) => e.status === "new") &&
                    mine
                        .map((e) => e.ref)
                        .sort()
                        .join() === [ref1, ref2].sort().join(),
                {
                    status: adminList.status,
                    mine: mine.map((e) => ({ ref: e.ref, status: e.status })),
                },
            );
            const one = await call("GET", `/admin/enquiries/${ref1}`);
            const stored = one.body?.enquiry;
            check(
                "GET /admin/enquiries/:ref returns the same ref, replies [] (submitting sent no message), mobile +639…",
                one.status === 200 &&
                    stored?.ref === ref1 &&
                    Array.isArray(stored.replies) &&
                    stored.replies.length === 0 &&
                    stored.mobile === "+639175550142" &&
                    stored.tierId === box.id,
                { status: one.status, ref: stored?.ref, replies: stored?.replies?.length },
            );
            await go(page, "/admin/enquiries");
            await page.until(`document.querySelector("main")`, "the admin enquiries page");
            const adminText = await textOf(page, "main");
            files.push(...(await shot("admin-enquiries")));
            // Informational: the admin screen belongs to the admin card; a miss is a Known gap.
            check(
                "(info) the admin page lists the new ref",
                true,
                adminText.includes(ref1)
                    ? "listed"
                    : "not on the admin screen: a gap for the admin card, not fixed here",
            );

            // --- no mock handled anything ---
            const leaks = await page.run(
                `({ calls: typeof window.__mockCalls, keys: Object.keys(sessionStorage).filter((k) => k.startsWith("hh-mock-")) })`,
            );
            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                leaks.calls === "undefined" && leaks.keys.length === 0,
                leaks,
            );
            return {
                ok: checks.every((c) => c.ok),
                checks,
                files,
                notChecked: [
                    "real outbound email (the reply step is another card)",
                    "a 422 from the server on the page: the form checks the same rules first, so the API calls above carry the 422 proof",
                    "the 429 rate limit: the local verify server allows 10000 enquiries an hour, so only tests/enquiries-real-api.test.js (a double of the server) covers the page message",
                    "the 403 CSRF retry (covered by tests/enquiries-real-api.test.js)",
                ],
            };
        },
    };

    return { enquiry: mockEnquiry, "real-enquiry": realEnquiry };
}
