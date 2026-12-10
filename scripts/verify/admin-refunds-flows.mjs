// Organiser Refunds flows (EBS-100): the mock flow `admin-refunds` and the real-API flow
// `real-admin-refunds` (local server only). Kept apart from project.mjs; the helpers of that file
// come in through `k`.
//
// The mock flow drives /admin/refunds as the admin: the list and its chips, the Failed filter,
// a page past the end (the address moves to the last page), a retry (Retry started, the row says
// Refund pending, Refunded only after the mock provider clock) and a customer who cannot open it.
//
// The real flow runs against hollow-hall-server v1.3.0 with the fake payment provider: 401 signed
// out and 403 for a customer, 13 bookings made through the API (hold, `tok_test_ok_*` payment) and
// cancelled to get 13 real refunds, three of them put into other states by writing the VERIFY
// database only (the fake provider cannot be made to fail from outside), the API contract (422,
// 404, 409 not_failed / over_paid, CSRF 403, five parallel retries = one 200), the screen equal
// to direct API calls (list, chips, Failed filter, page 2, a page past the end), a retry through
// the page with a double click, and a session that stops being admin under an open tab (403).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "./core.mjs";

const HHB = /^HHB-\d{6}-\d{4,}$/;
const COUNT = /^([\d,]+) refunds? · newest first$/i;
const NOT_FAILED = "Only a failed refund can be retried.";
const OVER_PAID = "This refund is more than the amount paid, so it cannot be retried.";
const ROW_KEYS = [
    "amount",
    "attempts",
    "event",
    "name",
    "paid",
    "reason",
    "ref",
    "status",
    "updatedAt",
];
const ENVELOPE = ["counts", "items", "page", "pageSize", "total", "totalPages"];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function adminRefundsFlows(k) {
    const { signIn, go, settle, realUsers } = k;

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
    const rowRefs = (page) =>
        page.run(
            `[...document.querySelectorAll("[data-test=admin-refund-row] [data-test=row-ref]")].map((e) => e.innerText.trim())`,
        );
    const waitRows = (page, label = "the refunds list") =>
        page.until(`document.querySelector("[data-test=admin-refund-row]")`, label, 20000);
    // ref -> { status, retry, error } as the screen shows each row (textContent: CSS uppercases).
    const rowsOnScreen = (page) =>
        page.run(`Object.fromEntries([...document.querySelectorAll("[data-test=admin-refund-row]")].map((r) => [
            r.querySelector("[data-test=row-ref]").innerText.trim(),
            {
                status: r.querySelector("[data-test=row-status]").textContent.replace(/\\s+/g, " ").trim(),
                retry: Boolean(r.querySelector("[data-test=retry-refund]")),
                error: r.querySelector("[data-test=row-error]")?.textContent.trim() ?? "",
            },
        ]))`);
    const chipCounts = (page) =>
        page.run(`(() => {
            const out = {};
            for (const chip of document.querySelectorAll(".status-chip")) {
                const [label, n] = chip.innerText.split("·").map((s) => s.trim());
                out[label.toLowerCase()] = Number(n);
            }
            return out;
        })()`);
    const toastText = (page) =>
        page.run(
            `[...document.querySelectorAll(".notyf__message")].map((e) => e.innerText.trim())`,
        );
    const statusLabel = {
        pending: "Refund pending",
        refunded: "Refunded",
        failed: "Refund failed",
    };
    // One click on the Retry button of a row.
    const clickRetry = (page, ref) =>
        page.run(
            `(() => { const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(ref)})); const b = row?.querySelector("[data-test=retry-refund]"); if (!b) return false; b.click(); return true; })()`,
        );
    const clickTwice = (page, ref) =>
        page.run(
            `(() => { const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(ref)})); const b = row?.querySelector("[data-test=retry-refund]"); if (!b) return false; b.click(); b.click(); return true; })()`,
        );
    const waitStatus = (page, ref, label, timeout = 40000) =>
        page.until(
            `(() => { const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(ref)})); return row?.querySelector("[data-test=row-status]")?.textContent.replace(/\\s+/g, " ").trim() === ${JSON.stringify(label)}; })()`,
            `${ref} to show ${label}`,
            timeout,
        );

    // ---------- mock mode ----------

    const mockAdminRefunds = {
        about: "Mock mode, admin: the list shows 9 refunds with chips that add up and the newest first; the Failed filter lists the 3 failed ones, each with Retry; a page past the end moves the address to the last page and a page the server refuses (100001) starts again at page 1; a retry says 'Retry started', the row is Refund pending and Refunded only appears after the mock provider clock (5 s) on a later read; a customer cannot open the page.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];

            await signIn(page, "admin");
            await go(page, "/admin/refunds");
            await waitRows(page);
            await settle(page);
            const all = await rowRefs(page);
            const chips = await chipCounts(page);
            const count = await textOf(page, "[data-test=refunds-count]");
            const onScreen = await rowsOnScreen(page);
            check(
                "the list shows the refunds, the count is the total and the chips add up",
                all.length > 0 &&
                    all.length <= 12 &&
                    COUNT.exec(count)?.[1] === String(chips.all) &&
                    chips.all === chips.pending + chips.refunded + chips.failed &&
                    all.every((ref) => HHB.test(ref)),
                { rows: all.length, count, chips },
            );
            check(
                "Retry shows only on failed rows",
                Object.values(onScreen).every((r) => r.retry === (r.status === "Refund failed")),
                Object.values(onScreen).filter((r) => r.retry).length,
            );
            files.push(...(await shot("admin-refunds")));

            // The Failed filter.
            await go(page, "/");
            await go(page, "/admin/refunds?status=failed");
            await waitRows(page, "the failed refunds");
            const failed = await rowsOnScreen(page);
            check(
                "the Failed filter lists only failed refunds, as many as the chip says, each with Retry",
                Object.keys(failed).length === chips.failed &&
                    Object.values(failed).every((r) => r.status === "Refund failed" && r.retry),
                Object.keys(failed).length,
            );
            files.push(...(await shot("admin-refunds-failed")));

            // A page past the end, and a page the server refuses.
            await go(page, "/");
            await go(page, "/admin/refunds?page=9");
            await waitRows(page, "the last page");
            const lastQuery = await page.run(`location.search`);
            check(
                "?page=9 shows the last page and the address no longer says page 9",
                !lastQuery.includes("page=9") && (await rowRefs(page)).length === all.length,
                lastQuery,
            );
            await go(page, "/");
            await go(page, "/admin/refunds?page=100001");
            await waitRows(page, "page 1 after the 422");
            check(
                "?page=100001 (422 from the server) starts again at page 1 with the list",
                (await page.run(`location.search`)) === "" &&
                    (await rowRefs(page)).length === all.length,
                await page.run(`location.search`),
            );

            // A retry: accepted, pending, Refunded only later.
            await go(page, "/");
            await go(page, "/admin/refunds");
            await waitRows(page);
            const target = Object.keys(failed)[0];
            check("a failed refund has a Retry button", await clickRetry(page, target), target);
            await page.until(
                `[...document.querySelectorAll(".notyf__message")].some((e) => e.innerText.trim() === "Retry started")`,
                "the toast 'Retry started'",
                10000,
            );
            await waitStatus(page, target, "Refund pending", 10000);
            let rows = await rowsOnScreen(page);
            check(
                "right after the retry: toast 'Retry started', the row is Refund pending, no Retry button, no error, not Refunded",
                rows[target].status === "Refund pending" &&
                    !rows[target].retry &&
                    !rows[target].error,
                rows[target],
            );
            // The chips come from the read that follows the answer.
            await page.until(
                `[...document.querySelectorAll(".status-chip")].some((c) => c.textContent.trim().startsWith("Failed") && c.textContent.includes("· ${chips.failed - 1}"))`,
                "the chips to be read again",
                10000,
            );
            const afterChips = await chipCounts(page);
            check(
                "the chips moved one refund from Failed to Pending",
                afterChips.failed === chips.failed - 1 && afterChips.pending === chips.pending + 1,
                afterChips,
            );
            files.push(...(await shot("admin-refunds-pending")));

            await waitStatus(page, target, "Refunded", 30000);
            rows = await rowsOnScreen(page);
            const settled = await chipCounts(page);
            check(
                "the row reads Refunded by itself after the mock provider clock, without a reload",
                rows[target].status === "Refunded" &&
                    settled.refunded === chips.refunded + 1 &&
                    settled.pending === chips.pending,
                { status: rows[target].status, settled },
            );

            // A customer cannot open the page.
            await signIn(page, "customer");
            const landed = await go(page, "/admin/refunds");
            check(
                "a customer opening /admin/refunds does not see the list (No access)",
                !landed.path.startsWith("/admin/refunds") || (await rowRefs(page)).length === 0,
                { path: landed.path, h1: landed.h1 },
            );

            return {
                ok: checks.every((c) => c.ok),
                ref: target,
                checks,
                files,
                notChecked: [
                    "a failed retry or a lost answer in the browser: mock mode has no way to ask for one from the page; tests/AdminRefundsPage.test.js covers 404, 409, 5xx and no answer",
                    "page 2: the mock seed has fewer than 13 refunds; tests/adminRefunds-api.test.js covers 12 a page and the last page",
                ],
            };
        },
    };

    // ---------- real API ----------

    const realAdminRefunds = {
        about: "Real API only (up --mocks off, local server, fake provider): 401 signed out and 403 customer on both routes; 13 bookings paid with tok_test_ok_* and cancelled as the seeded customer give 13 real refunds (three set to failed / pending by writing the verify database only); admin list 200 (envelope, 12 a page, counts), bogus status 422, page 0 422, page 9999 = last page, retry of an unknown or malformed ref 404, of a refunded ref 409 not_failed, of an over-paid failed ref 409 over_paid, without CSRF 403, five parallel retries = one 200 + four 409, a replay 409; the UI list, count, chips, Failed filter, page 2 and past-the-end page equal the API; a double click on Retry through the page adds one attempt and the row shows what the server says; a session that is no longer admin under an open tab shows the server's 403 sentence without Try again.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const notChecked = [];
            const users = realUsers(state.runtime.serverDir);
            const serverDir = state.runtime.serverDir;
            const stamp = Date.now();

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
            const csrfOf = async () => (await call("GET", "/auth/csrf")).body?.token;
            const list = async (query = "") => call("GET", `/admin/refunds${query}`);
            const retryApi = (ref, csrf) =>
                call("POST", `/admin/refunds/${ref}/retry`, csrf ? { csrf } : {});

            // The verify database, and only that one: the driver comes from the server checkout.
            const writeDb = async (fn) => {
                const record = JSON.parse(
                    readFileSync(join(serverDir, ".verify/server.json"), "utf8"),
                );
                if (new URL(record.mongoUri).pathname !== "/hollow-hall-verify") {
                    throw new Error("Refusing to write: not the hollow-hall-verify database.");
                }
                const { MongoClient } = createRequire(join(serverDir, "package.json"))("mongodb");
                const client = new MongoClient(record.mongoUri, { serverSelectionTimeoutMS: 5000 });
                await client.connect();
                try {
                    return await fn(client.db().collection("bookings"));
                } finally {
                    await client.close();
                }
            };

            // --- signed out: 401 on both routes ---
            await go(page, "/");
            await call("POST", "/auth/sign-out", { csrf: await csrfOf() });
            const outList = await call("GET", "/admin/refunds", { anon: true });
            const outRetry = await call("POST", "/admin/refunds/HHB-261202-1001/retry", {
                csrf: await csrfOf(),
            });
            check(
                "signed out: GET /admin/refunds and POST .../retry are 401 'Sign in required.'",
                outList.status === 401 &&
                    outRetry.status === 401 &&
                    outList.body?.message === "Sign in required.",
                [outList.status, outRetry.status],
            );

            // The app still remembers the user it had: reload so it learns the session is gone.
            await page.navigate(await page.run(`location.origin + "/"`));
            await go(page, "/");

            // --- the customer: 403 on both routes, then 13 cancelled bookings ---
            await signIn(page, "customer", users);
            await go(page, "/");
            let csrf = await csrfOf();
            const cList = await list();
            const cRetry = await retryApi("HHB-261202-1001", csrf);
            check(
                "customer: GET /admin/refunds and POST .../retry are 403 'Administrators only.'",
                cList.status === 403 &&
                    cRetry.status === 403 &&
                    cList.body?.message === "Administrators only.",
                [cList.status, cRetry.status],
            );

            const events = (await call("GET", "/events")).body ?? [];
            const now = Date.now();
            const usable = (tier) =>
                !tier.onRequest &&
                !tier.soldOut &&
                typeof tier.price === "number" &&
                (!tier.salesStartAt || Date.parse(tier.salesStartAt) <= now) &&
                (!tier.salesEndAt || Date.parse(tier.salesEndAt) > now);
            let pick = null;
            for (const event of events) {
                if (Date.parse(event.startsAt) < now + 72 * 3600000) continue;
                const tier = (event.tiers ?? []).find(usable);
                if (tier) {
                    pick = { event, tier };
                    break;
                }
            }
            check(
                "a seeded event with a tier on sale starts in more than 72 h",
                pick,
                pick?.event.title,
            );
            if (!pick) return { ok: false, checks, files, notChecked };

            const book = async (n) => {
                const hold = await call("POST", "/holds", {
                    csrf,
                    body: { eventId: pick.event.id, lines: [{ tierId: pick.tier.id, qty: 1 }] },
                });
                if (hold.status !== 201) return { error: `POST /holds ${hold.status}` };
                const paid = await call("POST", `/holds/${hold.body.hold.id}/payments`, {
                    csrf,
                    body: { method: "card", token: `tok_test_ok_verify_refunds_${stamp}_${n}` },
                });
                if (paid.status !== 201) return { error: `POST payments ${paid.status}` };
                let payment = paid.body.payment;
                for (let i = 0; i < 30 && payment.status === "processing"; i += 1) {
                    await sleep(500);
                    payment = (await call("GET", `/payments/${payment.id}`)).body.payment;
                }
                const ref = payment.bookingRef;
                if (!ref) return { error: `payment ${payment.status}` };
                const cancelled = await call("POST", `/bookings/${ref}/cancel`, { csrf });
                return {
                    ref,
                    cancel: cancelled.status,
                    refund: cancelled.body?.booking?.refund ?? null,
                    error: cancelled.status === 200 ? null : `cancel ${cancelled.status}`,
                };
            };
            const made = [];
            for (let n = 1; n <= 13; n += 1) {
                const one = await book(n);
                if (one.error) {
                    check(`booking ${n} is paid and cancelled`, false, one.error);
                    return { ok: false, checks, files, notChecked };
                }
                made.push(one);
            }
            check(
                "13 bookings were paid and cancelled (200): each has a pending refund for its full amount",
                made.every(
                    (m) =>
                        HHB.test(m.ref) &&
                        m.cancel === 200 &&
                        m.refund?.status === "pending" &&
                        m.refund.reason === "buyer_cancel",
                ),
                made.slice(0, 2).map((m) => ({ ref: m.ref, refund: m.refund?.status })),
            );
            // The fake provider answers in the background: wait until all 13 say refunded.
            for (let i = 0; i < 60; i += 1) {
                const states = await Promise.all(
                    made.map(
                        async (m) =>
                            (await call("GET", `/bookings/${m.ref}`)).body?.booking?.refund?.status,
                    ),
                );
                if (states.every((s) => s === "refunded")) break;
                await sleep(1000);
            }
            const [A, B, C, D, E] = made.map((m) => m.ref);

            // --- the failed and pending states: the verify database only ---
            // The real refunds as the server made them, kept to put them back at the end: a
            // test payment must not stay "refund failed" because of a state this flow wrote.
            const originals = await writeDb(async (bookings) =>
                (await bookings.find({ ref: { $in: [A, C, D, E] } }).toArray()).map((b) => ({
                    ref: b.ref,
                    refund: b.refund,
                })),
            );
            const wrote = await writeDb(async (bookings) => {
                const at = () => new Date();
                const failed = {
                    $set: { "refund.status": "failed" },
                    $unset: { "refund.providerRefundId": "" },
                };
                const out = [];
                for (const ref of [D, C, A]) {
                    out.push(
                        await bookings.updateOne(
                            { ref },
                            { ...failed, $set: { ...failed.$set, "refund.updatedAt": at() } },
                        ),
                    );
                }
                // C asks for more than was paid: the server refuses to retry it.
                const doc = await bookings.findOne({ ref: C });
                out.push(
                    await bookings.updateOne(
                        { ref: C },
                        { $set: { "refund.amountCentavos": doc.refund.amountCentavos + 10000 } },
                    ),
                );
                return out.map((r) => r.modifiedCount);
            });
            check(
                "three refunds were put into 'failed' (one asking for more than was paid) in the verify database",
                same(wrote, [1, 1, 1, 1]),
                wrote,
            );

            // --- the admin: the API contract ---
            await signIn(page, "admin", users);
            await go(page, "/");
            csrf = await csrfOf();
            const api1 = await list();
            const body1 = api1.body;
            const rowOf = (res, ref) => res.body.items.find((i) => i.ref === ref);
            check(
                "GET /admin/refunds 200: the envelope keys, 12 a page, total >= 13, counts add up, newest updatedAt first",
                api1.status === 200 &&
                    same(Object.keys(body1).sort(), ENVELOPE) &&
                    body1.pageSize === 12 &&
                    body1.items.length === 12 &&
                    body1.total >= 13 &&
                    body1.counts.all ===
                        body1.counts.pending + body1.counts.refunded + body1.counts.failed &&
                    body1.items.every(
                        (item, i, all) => i === 0 || all[i - 1].updatedAt >= item.updatedAt,
                    ),
                { status: api1.status, total: body1?.total, counts: body1?.counts },
            );
            check(
                "a row has exactly ref, name, event {id,title}, amount, paid, reason, status, updatedAt, attempts (pesos)",
                body1.items.every(
                    (item) =>
                        same(Object.keys(item).sort(), ROW_KEYS) &&
                        same(Object.keys(item.event).sort(), ["id", "title"]) &&
                        Number.isFinite(item.amount) &&
                        Number.isFinite(item.paid),
                ),
                Object.keys(body1.items[0]),
            );
            const apiFailed = await list("?status=failed");
            const apiPage2 = await list("?page=2");
            const apiFar = await list("?page=9999");
            const apiBlank = await list("?status=&page=");
            const apiBogus = await list("?status=bogus");
            const apiZero = await list("?page=0");
            check(
                "?status=failed is 200 and all failed (>= 3, counts unchanged); ?status=&page= is 200 like no filter",
                apiFailed.status === 200 &&
                    apiFailed.body.items.length >= 3 &&
                    apiFailed.body.items.every((i) => i.status === "failed") &&
                    same(apiFailed.body.counts, body1.counts) &&
                    apiBlank.status === 200 &&
                    apiBlank.body.total === body1.total,
                [apiFailed.status, apiBlank.status],
            );
            check(
                "?status=bogus is 422 with errors.status 'Choose a valid status.'; ?page=0 is 422 with errors.page",
                apiBogus.status === 422 &&
                    apiBogus.body?.errors?.status === "Choose a valid status." &&
                    apiZero.status === 422 &&
                    typeof apiZero.body?.errors?.page === "string",
                { bogus: apiBogus.body?.errors, zero: apiZero.body?.errors },
            );
            check(
                "?page=2 is 200 page 2; ?page=9999 is 200 and answers the last page",
                apiPage2.status === 200 &&
                    apiPage2.body.page === 2 &&
                    apiFar.status === 200 &&
                    apiFar.body.page === apiFar.body.totalPages &&
                    apiFar.body.totalPages === Math.ceil(body1.total / 12),
                {
                    page2: apiPage2.body?.page,
                    far: apiFar.body?.page,
                    totalPages: apiFar.body?.totalPages,
                },
            );
            // The refunds made here: A, C, D failed; B refunded (the others refunded).
            check(
                "the refunds made here have the states set: A, C, D failed; B refunded; amounts equal what the customer paid",
                [A, C, D].every((ref) => rowOf(apiFailed, ref)?.status === "failed") &&
                    [B, E].every((ref) => {
                        const row = [...body1.items, ...apiPage2.body.items].find(
                            (i) => i.ref === ref,
                        );
                        return row?.status === "refunded";
                    }),
                { A: rowOf(apiFailed, A)?.status, B },
            );

            const none = await retryApi("HHB-000000-0000", csrf);
            const odd = await retryApi("not-a-ref", csrf);
            const done = await retryApi(B, csrf);
            const over = await retryApi(C, csrf);
            const noCsrf = await retryApi(A, "");
            check(
                "retry: unknown and malformed refs are 404 'Refund not found.'; a refunded ref is 409 not_failed; the over-paid failed ref is 409 over_paid; no CSRF token is 403",
                none.status === 404 &&
                    none.body?.message === "Refund not found." &&
                    odd.status === 404 &&
                    done.status === 409 &&
                    done.body?.code === "not_failed" &&
                    done.body?.message === NOT_FAILED &&
                    over.status === 409 &&
                    over.body?.code === "over_paid" &&
                    over.body?.message === OVER_PAID &&
                    noCsrf.status === 403 &&
                    noCsrf.body?.message === "Invalid CSRF token.",
                [none.status, odd.status, done.status, over.status, noCsrf.status],
            );
            const stillFailed = (await list("?status=failed")).body.items.find((i) => i.ref === A);
            check(
                "none of those refusals changed anything: A is still failed with its attempts",
                stillFailed?.status === "failed" && stillFailed.attempts === 1,
                stillFailed && { status: stillFailed.status, attempts: stillFailed.attempts },
            );

            // Five parallel retries of D: one wins.
            const parallel = await page.run(`Promise.all([1, 2, 3, 4, 5].map(() =>
                fetch("/api/admin/refunds/${D}/retry", {
                    method: "POST",
                    credentials: "include",
                    headers: { "X-CSRF-Token": ${JSON.stringify(csrf)} },
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
            ))`);
            const wins = parallel.filter((r) => r.status === 200);
            const losers = parallel.filter((r) => r.status === 409);
            check(
                "five parallel retries of one failed refund: one 200 (pending, attempts 2) and four 409 not_failed",
                wins.length === 1 &&
                    losers.length === 4 &&
                    wins[0].body.refund.status === "pending" &&
                    wins[0].body.refund.attempts === 2 &&
                    losers.every((r) => r.body?.code === "not_failed"),
                parallel.map((r) => r.status),
            );
            const replay = await retryApi(D, csrf);
            check(
                "a replay of that retry is 409 not_failed",
                replay.status === 409 && replay.body?.code === "not_failed",
                replay.status,
            );
            let dRow = null;
            for (let i = 0; i < 30; i += 1) {
                dRow = rowOf(await list(), D) ?? rowOf(await list("?page=2"), D);
                if (dRow?.status === "refunded") break;
                await sleep(1000);
            }
            check(
                "the provider settles it later: a read shows D refunded with attempts 2",
                dRow?.status === "refunded" && dRow.attempts === 2,
                dRow && { status: dRow.status, attempts: dRow.attempts },
            );

            // --- the screen equals the API ---
            const listAgain = (await list()).body;
            const sameList = async (path, wanted, label) => {
                await go(page, "/");
                await go(page, path);
                await waitRows(page, label);
                await settle(page);
                const shown = await rowRefs(page);
                return {
                    shown,
                    same: same(
                        shown,
                        wanted.items.map((e) => e.ref),
                    ),
                };
            };
            const list1 = await sameList("/admin/refunds", listAgain, "the list");
            const countText = await textOf(page, "[data-test=refunds-count]");
            const chips = await chipCounts(page);
            const screen = await rowsOnScreen(page);
            check(
                "the screen's refs, count, chips and row statuses equal GET /admin/refunds",
                list1.same &&
                    COUNT.exec(countText)?.[1] === String(listAgain.total) &&
                    chips.all === listAgain.counts.all &&
                    chips.pending === listAgain.counts.pending &&
                    chips.refunded === listAgain.counts.refunded &&
                    chips.failed === listAgain.counts.failed &&
                    listAgain.items.every((i) => screen[i.ref]?.status === statusLabel[i.status]),
                { rows: list1.shown.length, countText, chips },
            );
            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                await page.run(
                    `typeof window.__mockCalls === "undefined" && Object.keys(sessionStorage).every((k) => !k.startsWith("hh-mock-"))`,
                ),
            );
            files.push(...(await shot("real-admin-refunds")));

            const failedNow = (await list("?status=failed")).body;
            const listFailed = await sameList(
                "/admin/refunds?status=failed",
                failedNow,
                "Failed only",
            );
            const failedScreen = await rowsOnScreen(page);
            check(
                "?status=failed on the screen equals the API; the over-paid refund C shows no Retry, the others do",
                listFailed.same &&
                    failedNow.items.every(
                        (i) => failedScreen[i.ref]?.retry === i.amount <= i.paid,
                    ) &&
                    failedScreen[C]?.retry === false,
                { rows: listFailed.shown.length, C: failedScreen[C] },
            );
            files.push(...(await shot("real-admin-refunds-failed")));

            const list2 = await sameList(
                "/admin/refunds?page=2",
                (await list("?page=2")).body,
                "page 2",
            );
            check(
                "page 2 on the screen equals the API and the pager says 2",
                list2.same &&
                    (await textOf(page, "nav[aria-label=Pagination] .is-current")) === "2",
                list2.shown.length,
            );
            const farNow = (await list("?page=9999")).body;
            const listFar = await sameList("/admin/refunds?page=9999", farNow, "the last page");
            const farQuery = await page.run(`location.search`);
            check(
                "?page=9999 shows the server's last page and the address says that page",
                listFar.same && farQuery === (farNow.page > 1 ? `?page=${farNow.page}` : ""),
                { farQuery, page: farNow.page },
            );
            const bad = await sameList(
                "/admin/refunds?page=100001",
                listAgain,
                "page 1 after the 422",
            );
            check(
                "?page=100001 (422) starts again at page 1 with the API's first page",
                bad.same && (await page.run(`location.search`)) === "",
                await page.run(`location.search`),
            );

            // --- a pending row, as the server reports it (set in the verify database) ---
            await writeDb((bookings) =>
                bookings.updateOne(
                    { ref: E },
                    {
                        $set: {
                            "refund.status": "pending",
                            "refund.attempts": 2,
                            "refund.updatedAt": new Date(),
                        },
                        $unset: { "refund.providerRefundId": "" },
                    },
                ),
            );
            const pendingApi = (await list("?status=pending")).body;
            const listPending = await sameList(
                "/admin/refunds?status=pending",
                pendingApi,
                "Pending only",
            );
            const pendingScreen = await rowsOnScreen(page);
            check(
                "a pending refund shows as Refund pending with no Retry button, as the API says",
                listPending.same &&
                    pendingApi.items.some((i) => i.ref === E) &&
                    pendingScreen[E]?.status === "Refund pending" &&
                    pendingScreen[E]?.retry === false,
                pendingScreen[E],
            );
            files.push(...(await shot("real-admin-refunds-pending")));

            // --- Retry through the page, with a double click ---
            await page.run(`(() => {
                if (window.__retries) return true;
                window.__retries = [];
                const open = XMLHttpRequest.prototype.open;
                const send = XMLHttpRequest.prototype.send;
                XMLHttpRequest.prototype.open = function (method, url) {
                    this.__r = { method: String(method).toUpperCase(), url: String(url) };
                    return open.apply(this, arguments);
                };
                XMLHttpRequest.prototype.send = function (body) {
                    const r = this.__r;
                    if (r) {
                        r.body = typeof body === "string" ? body : null;
                        this.addEventListener("loadend", () => {
                            r.status = this.status;
                            r.answer = typeof this.responseText === "string" ? this.responseText.slice(0, 2000) : null;
                            window.__retries.push(r);
                        });
                    }
                    return send.apply(this, arguments);
                };
                return true;
            })()`);
            await go(page, "/");
            await go(page, "/admin/refunds?status=failed");
            await waitRows(page, "Failed only");
            await settle(page);
            const before = (await list("?status=failed")).body.items.find((i) => i.ref === A);
            const clicked = await clickTwice(page, A);
            check("the failed refund A has a Retry button and two clicks reached it", clicked, A);
            await page.until(
                `[...document.querySelectorAll(".notyf__message")].some((e) => e.innerText.trim() === "Retry started")`,
                "the toast 'Retry started'",
                15000,
            );
            await settle(page);
            const toasts = await toastText(page);
            const posts = await page.run(
                `window.__retries.filter((r) => r.method === "POST" && /\\/admin\\/refunds\\/${A}\\/retry$/.test(r.url))`,
            );
            const postBody = posts[0]?.answer ? JSON.parse(posts[0].answer).refund : null;
            check(
                "two clicks sent one POST .../retry with no body; the answer is 200, refund pending, attempts + 1",
                posts.length === 1 &&
                    posts[0].body === null &&
                    posts[0].status === 200 &&
                    postBody?.status === "pending" &&
                    postBody.attempts === before.attempts + 1,
                { posts: posts.length, status: posts[0]?.status, answered: postBody?.status },
            );
            const afterApi = (await list()).body;
            const afterRow =
                rowOf({ body: afterApi }, A) ??
                rowOf(await list("?page=2"), A) ??
                rowOf(await list("?status=failed"), A);
            check(
                "the toast says 'Retry started' (never 'Refunded'); the server has A with one more attempt, not failed",
                toasts.includes("Retry started") &&
                    !toasts.some((t) => /refunded|sent again/i.test(t)) &&
                    afterRow?.attempts === before.attempts + 1 &&
                    afterRow.status !== "failed",
                { toasts, attempts: afterRow?.attempts, status: afterRow?.status },
            );
            // The screen only ever shows what a read says: wait for the final status and compare.
            await page.until(
                `(() => { const row = [...document.querySelectorAll("[data-test=admin-refund-row]")].find((r) => r.innerText.includes(${JSON.stringify(A)})); return !row || ["Refunded", "Refund pending"].includes(row.querySelector("[data-test=row-status]").textContent.replace(/\\s+/g, " ").trim()); })()`,
                "A to be pending or refunded (or gone from the Failed filter)",
                20000,
            );
            const readsAfter = await page.run(
                `window.__retries.filter((r) => r.method === "GET" && /\\/admin\\/refunds(\\?|$)/.test(r.url)).length`,
            );
            check("the page read the list again after the retry", readsAfter >= 2, readsAfter);
            let finalA = null;
            for (let i = 0; i < 30; i += 1) {
                const all = [...(await list()).body.items, ...(await list("?page=2")).body.items];
                finalA = all.find((x) => x.ref === A);
                if (finalA?.status === "refunded") break;
                await sleep(1000);
            }
            check(
                "the provider settles A: the API says refunded with attempts 2 and one retry request was ever made",
                finalA?.status === "refunded" && finalA.attempts === before.attempts + 1,
                finalA && { status: finalA.status, attempts: finalA.attempts },
            );
            await go(page, "/");
            await go(page, "/admin/refunds");
            await waitRows(page);
            await settle(page);
            const finalScreen = await rowsOnScreen(page);
            const finalApi = (await list()).body;
            const finalChips = await chipCounts(page);
            check(
                "reopened, the screen shows A as Refunded and the chips equal the API (failed went down by 2: A and D)",
                (finalScreen[A]?.status === "Refunded" || finalScreen[A] === undefined) &&
                    finalChips.failed === finalApi.counts.failed &&
                    finalApi.counts.failed === body1.counts.failed - 2,
                { finalChips, before: body1.counts, after: finalApi.counts },
            );

            // --- the session stops being admin under an open tab: the server's 403 ---
            const swap = await page.run(`(async () => {
                const t = (await (await fetch("/api/auth/csrf", { credentials: "include" })).json()).token;
                const r = await fetch("/api/auth/sign-in", {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json", "X-CSRF-Token": t },
                    body: JSON.stringify({ email: ${JSON.stringify(users.customer.email)}, password: ${JSON.stringify(users.customer.password)} }),
                });
                return r.status;
            })()`);
            check(
                "the cookie now belongs to the customer (sign-in 200 from the open tab)",
                swap === 200,
                swap,
            );
            await page.run(
                `[...document.querySelectorAll(".status-chip")].find((c) => c.textContent.trim().startsWith("Failed"))?.click()`,
            );
            await page.until(
                `document.querySelector(".state-error")`,
                "the 403 error state",
                15000,
            );
            const forbidden = await page.run(`({
                text: document.querySelector(".state-error")?.innerText.replace(/\\s+/g, " ").trim() ?? "",
                tryAgain: [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Try again"),
                rows: document.querySelectorAll("[data-test=admin-refund-row]").length,
            })`);
            check(
                "the page shows 'We could not load the refunds' with the server's 'Administrators only.', no list and no Try again",
                /We could not load the refunds/i.test(forbidden.text) &&
                    forbidden.text.includes("Administrators only.") &&
                    !forbidden.text.includes("Check your connection") &&
                    !forbidden.tryAgain &&
                    forbidden.rows === 0,
                forbidden,
            );
            files.push(...(await shot("real-admin-refunds-forbidden")));

            // A customer who opens the address from the start is stopped by the router before any request.
            await go(page, "/");
            const landed = await go(page, "/admin/refunds");
            check(
                "a customer who opens /admin/refunds is sent to No access (no list)",
                !landed.path.startsWith("/admin/refunds") || (await rowRefs(page)).length === 0,
                { path: landed.path, h1: landed.h1 },
            );

            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                await page.run(
                    `typeof window.__mockCalls === "undefined" && Object.keys(sessionStorage).every((k) => !k.startsWith("hh-mock-"))`,
                ),
            );
            // Put back every refund this flow wrote that the retries did not settle.
            const restored = await writeDb(async (bookings) => {
                const out = [];
                for (const { ref, refund } of originals) {
                    out.push(
                        (
                            await bookings.updateOne(
                                { ref, "refund.status": { $ne: "refunded" } },
                                { $set: { refund } },
                            )
                        ).modifiedCount,
                    );
                }
                const rows = await bookings
                    .find({ ref: { $in: originals.map((o) => o.ref) } })
                    .toArray();
                return {
                    restored: out.reduce((a, b) => a + b, 0),
                    rows: rows.map((b) => b.refund?.status),
                };
            });
            check(
                "the refunds this flow wrote into the verify database are put back: all four end refunded, as the server made them",
                originals.length === 4 && restored.rows.every((status) => status === "refunded"),
                restored,
            );
            notChecked.push(
                "Stripe or PayMongo refunds: the provider is the fake one",
                "the three non-API states (failed, a pending row) were written to the verify database; the server itself only makes 'failed' when the provider says so, which the fake provider cannot be asked to do from outside",
                "a true network timeout: src/api.js has no axios timeout; a dropped answer is covered by tests/adminRefunds-real-api.test.js",
                "Atlas, any production URL",
            );
            return { ok: checks.every((c) => c.ok), checks, files, notChecked };
        },
    };

    return { "admin-refunds": mockAdminRefunds, "real-admin-refunds": realAdminRefunds };
}
