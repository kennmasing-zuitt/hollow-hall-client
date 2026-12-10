// Organiser Bookings flows (EBS-98): the mock flow `admin-bookings` and the real-API flow
// `real-admin-bookings` (local server only). Kept apart from project.mjs; the helpers of that file
// come in through `k`.
//
// The mock flow makes a two-tier booking as a customer (the `book` flow), then drives the organiser
// list as the admin: 12 rows a page, page 2, the "2× GA, 1× VIP" summary, the details with one line
// per tier, the no-match state, and the CSV through the Export button. It also checks that the
// demo leftovers are gone (no search box, no needs-a-reply note, no demo link).
//
// The real flow runs against hollow-hall-server v1.3.0: 401 signed out and 403 for a customer on
// every route, the 422 and 404 shapes, a real two-tier booking (fake provider), the list, page 2,
// details and the export through the UI compared with direct API calls.

const REF = /^HHB-\d{6}-\d{4,}$/;
export const COLUMNS = [
    "Booking",
    "Buyer name",
    "Buyer email",
    "Event",
    "Event date (PHT)",
    "Tier",
    "Qty",
    "Unit price (PHP)",
    "Line total (PHP)",
    "Booking total (PHP)",
    "Status",
    "Booked at (PHT)",
];
const COUNT = /^([\d,]+) OF ([\d,]+) · NEWEST FIRST$/;

// One CSV line into cells (RFC 4180: quotes wrap , " and line breaks, "" is a quote).
export function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') {
                cell += '"';
                i += 1;
            } else if (c === '"') quoted = false;
            else cell += c;
        } else if (c === '"') quoted = true;
        else if (c === ",") {
            row.push(cell);
            cell = "";
        } else if (c === "\r" || c === "\n") {
            if (c === "\r" && text[i + 1] === "\n") i += 1;
            row.push(cell);
            rows.push(row);
            row = [];
            cell = "";
        } else cell += c;
    }
    if (cell || row.length) {
        row.push(cell);
        rows.push(row);
    }
    return rows;
}

const money = (n) =>
    Number.isInteger(n)
        ? `₱${n.toLocaleString("en-US")}`
        : `₱${n.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
// The list summary the client writes for an order line (lib/adminBookings.js ticketsLabel).
const short = (line) =>
    `${line.qty}× ${line.type === "vip" ? "VIP" : line.name === "General admission" ? "GA" : line.name}`;

export function adminBookingsFlows(k) {
    const { signIn, go, settle, click, button, realUsers, makeBooking } = k;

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
            `[...document.querySelectorAll("[data-test=admin-booking-row] [data-test=row-ref]")].map((e) => e.innerText.trim())`,
        );
    const waitRows = (page, label = "the bookings list") =>
        page.until(`document.querySelector("[data-test=admin-booking-row]")`, label);
    // What the page shows besides the rows (the demo leftovers that must be gone).
    const leftovers = (page) =>
        page.run(`(() => {
            const main = document.querySelector("main")?.textContent ?? "";
            return {
                demoText: /Demo/.test(main),
                needsReply: /NEEDS A REPLY/i.test(main),
                demoLink: Boolean(document.querySelector("[data-test=demo-no-results]")),
                search: Boolean(document.querySelector("main input[type=search], #bookings-search")),
                attendeesDisabled: [...document.querySelectorAll("[data-test=segment-toggle] button")]
                    .find((b) => /attendees/i.test(b.textContent))?.disabled === true,
            };
        })()`);
    // Export CSV like a user: the page saves a Blob through a link click. Catch the Blob's text.
    const captureDownload = async (page) => {
        await page.run(`(() => {
            window.__csv = [];
            if (!window.__origCreate) window.__origCreate = URL.createObjectURL.bind(URL);
            URL.createObjectURL = (blob) => {
                blob.text().then((t) => window.__csv.push(t));
                return window.__origCreate(blob);
            };
            return true;
        })()`);
    };
    const exportViaButton = async (page) => {
        await captureDownload(page);
        await click(page, button("Export CSV"), "Export CSV");
        await page.until(`window.__csv && window.__csv.length > 0`, "the CSV download", 20000);
        return page.run(`window.__csv[window.__csv.length - 1]`);
    };
    const openRow = async (page, ref) => {
        await page.run(`document.querySelector('a[data-ref="${ref}"]').click()`);
        await page.until(
            `document.querySelector("[data-test=booking-details]")`,
            "the booking details",
        );
        await settle(page);
    };
    const detailLines = (page) =>
        page.run(
            `[...document.querySelectorAll("[data-test=details-ticket-line]")].map((e) => e.innerText.trim())`,
        );
    const closeDetails = async (page) => {
        await go(page, "/");
        await go(page, "/admin/bookings");
        await waitRows(page);
    };

    // ---------- mock mode ----------

    const mockAdminBookings = {
        about: "Mock mode, admin: a two-tier booking made through the app shows as '2× GA, 1× VIP' in the list and as two lines in the details; the list is 12 rows a page with a matching count and page links, page 2 has other rows, no-match says so, Export CSV downloads the 12-column file with one row per tier and the total on the first line only; there is no search box, no needs-a-reply note, no demo link, and Attendees is off.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];

            const made = await makeBooking(page);
            check("a customer booked 2 GA + 1 VIP through the app", made.ok && REF.test(made.ref), {
                ref: made.ref,
            });
            await signIn(page, "admin");
            await go(page, "/admin/bookings");
            await waitRows(page);
            await settle(page);

            const first = await rowRefs(page);
            const count = await textOf(page, "[data-test=bookings-count]");
            const match = COUNT.exec(count);
            const total = match ? Number(match[1].replace(/,/g, "")) : 0;
            check(
                "the list shows up to 12 rows and the count is the matching total",
                first.length === Math.min(12, total) && first.length > 0,
                { rows: first.length, count },
            );
            check(
                "every row has an HHB- reference",
                first.every((ref) => REF.test(ref)),
                first,
            );
            const gone = await leftovers(page);
            check(
                "no demo text, demo link, needs-a-reply note or search box; Attendees is off",
                !gone.demoText &&
                    !gone.demoLink &&
                    !gone.needsReply &&
                    !gone.search &&
                    gone.attendeesDisabled,
                gone,
            );
            const tickets = await page.run(
                `document.querySelector('a[data-ref="${made.ref}"] [data-test=row-tickets]')?.innerText ?? null`,
            );
            check(
                "the two-tier booking reads 2× GA, 1× VIP in the list",
                tickets === "2× GA, 1× VIP",
                tickets,
            );
            files.push(...(await shot("admin-bookings-list")));

            // Details: one line per tier.
            await openRow(page, made.ref);
            const lines = await detailLines(page);
            check(
                "the details list one line per tier with price each and the line total",
                lines.length === 2 &&
                    /^2 × General admission · ₱[\d,]+ each · ₱[\d,]+$/.test(lines[0]) &&
                    /^1 × .*VIP.* · ₱[\d,]+ each · ₱[\d,]+$/.test(lines[1]),
                lines,
            );
            files.push(...(await shot("admin-bookings-detail")));
            await closeDetails(page);

            // Page 2.
            const hasPage2 = await page.run(
                `Boolean(document.querySelector("nav[aria-label=Pagination] a[aria-label='Page 2']"))`,
            );
            check("the list has page links when more than 12 match", hasPage2 === total > 12, {
                total,
                hasPage2,
            });
            if (hasPage2) {
                await page.run(
                    `document.querySelector("nav[aria-label=Pagination] a[aria-label='Page 2']").click()`,
                );
                await page.until(`location.search.includes("page=2")`, "page 2");
                await waitRows(page, "the rows of page 2");
                await settle(page);
                const second = await rowRefs(page);
                check(
                    "page 2 has other rows and the same count",
                    second.length > 0 &&
                        !second.some((ref) => first.includes(ref)) &&
                        (await textOf(page, "[data-test=bookings-count]")) === count,
                    { second: second.length },
                );
                files.push(...(await shot("admin-bookings-page2")));
            }

            // No match.
            await go(page, "/");
            await go(page, "/admin/bookings?event=nobody");
            await page.until(
                `/No bookings found/i.test(document.querySelector("main")?.textContent)`,
                "the no-match state",
            );
            check(
                "no match says so and the count is 0",
                /^0 OF \d+/.test(await textOf(page, "[data-test=bookings-count]")),
                await textOf(page, "[data-test=bookings-count]"),
            );
            files.push(...(await shot("admin-bookings-no-match")));

            // Export through the button.
            await go(page, "/");
            await go(page, "/admin/bookings");
            await waitRows(page);
            const csv = await exportViaButton(page);
            const table = parseCsv(csv).filter((row) => row.length > 1);
            const mine = table.filter((row) => row[0] === made.ref);
            check(
                "the export has the 12 columns, in the server's order",
                JSON.stringify(table[0]) === JSON.stringify(COLUMNS),
                table[0],
            );
            check(
                "the two-tier booking has one row per tier and its total on the first line only",
                mine.length === 2 && mine[0][9] !== "" && mine[1][9] === "",
                mine,
            );
            check("the export has no QR text", !/qr|HHB1:/i.test(csv));

            return { ok: checks.every((c) => c.ok), ref: made.ref, checks, files };
        },
    };

    // ---------- real API ----------

    const realAdminBookings = {
        about: "Real API only (up --mocks off, local server): 401 signed out and 403 customer on the list, a booking and the export; admin list 200 (items <= 12, total <= allTotal), page 2, 422 for status/date/page/event, 404 for a malformed or unknown reference; a customer's two-tier booking (fake provider) shows in the list as 2× GA, 1× VIP and as two lines in the details; the UI count, rows, page 2 and refs equal direct API calls; the Export button's file has the 12 headers, one row per tier, the total on the first line only and no QR text; a status=confirmed export has only Confirmed rows.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const users = realUsers(state.runtime.serverDir);

            // One request from the page, so the browser's cookies and the proxy are used.
            // `anon` sends no cookie: the signed-out case. `text` keeps the body as text.
            const call = (method, path, { csrf, body, anon, text } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    credentials: ${anon ? '"omit"' : '"include"'},
                    headers: {
                        ${body ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                    ${body ? `body: JSON.stringify(${JSON.stringify(body)}),` : ""}
                }).then(async (r) => ({
                    status: r.status,
                    type: r.headers.get("content-type"),
                    ${text ? "body: await r.text()" : "body: await r.json().catch(() => null)"},
                }))`);
            const csrfOf = async () => (await call("GET", "/auth/csrf")).body?.token;
            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

            // A booking through the server's fake provider, the way the app makes one.
            const bookThroughServer = async (lines, eventId) => {
                const token = await csrfOf();
                const hold = await call("POST", "/holds", {
                    csrf: token,
                    body: { eventId, lines },
                });
                if (hold.status !== 201) return { error: `hold ${hold.status}`, body: hold.body };
                const paid = await call("POST", `/holds/${hold.body.hold.id}/payments`, {
                    csrf: token,
                    body: { method: "card", token: "tok_test_ok_verify_admin_bookings" },
                });
                if (paid.status !== 201) return { error: `pay ${paid.status}`, body: paid.body };
                let payment = paid.body.payment;
                for (let i = 0; i < 30 && payment.status === "processing"; i += 1) {
                    await sleep(500);
                    payment = (await call("GET", `/payments/${payment.id}`)).body.payment;
                }
                return { ref: payment.bookingRef ?? null, status: payment.status };
            };

            // --- signed out ---
            await go(page, "/");
            const out = await call("GET", "/admin/bookings", { anon: true });
            const outOne = await call("GET", "/admin/bookings/HHB-261202-1001", { anon: true });
            const outExport = await call("GET", "/admin/bookings/export", { anon: true });
            check(
                "signed out: GET /admin/bookings, /admin/bookings/<ref> and /export are 401",
                out.status === 401 && outOne.status === 401 && outExport.status === 401,
                [out.status, outOne.status, outExport.status],
            );

            // --- a customer: 403 everywhere, then a real two-tier booking ---
            await signIn(page, "customer", users);
            const cList = await call("GET", "/admin/bookings");
            const cOne = await call("GET", "/admin/bookings/HHB-261202-1001");
            const cExport = await call("GET", "/admin/bookings/export", { text: true });
            check(
                "customer: GET /admin/bookings, /admin/bookings/<ref> and /export are 403",
                cList.status === 403 && cOne.status === 403 && cExport.status === 403,
                [cList.status, cOne.status, cExport.status],
            );

            await go(page, "/");
            const events = (await call("GET", "/events")).body ?? [];
            const now = Date.now();
            const usable = (tier) =>
                !tier.onRequest &&
                !tier.soldOut &&
                typeof tier.price === "number" &&
                (!tier.salesStartAt || Date.parse(tier.salesStartAt) <= now) &&
                (!tier.salesEndAt || Date.parse(tier.salesEndAt) > now);
            const onSale = (e) => (e.tiers ?? []).filter(usable);
            const pick = events.find((e) => onSale(e).length > 1);
            check("a seeded event has two tiers on sale", pick, pick?.title);
            if (!pick) return { ok: false, checks, files };
            const [tierA, tierB] = onSale(pick);
            // Enough bookings for a second page of 12, made first so that the two-tier booking is
            // the newest and is on page 1: the server's own data, through its own API.
            const admin = await signIn(page, "admin", users);
            const existing = (await call("GET", "/admin/bookings?date=all")).body?.total ?? 0;
            await signIn(page, "customer", users);
            const topUp = [];
            for (let i = existing; i < 12; i += 1) {
                topUp.push(await bookThroughServer([{ tierId: tierA.id, qty: 1 }], pick.id));
            }
            check(
                "the server has 12 bookings before the two-tier one, so the list has a page 2",
                topUp.every((b) => REF.test(b.ref ?? "")),
                { existing, made: topUp.length, signedIn: admin.user },
            );
            const made = await bookThroughServer(
                [
                    { tierId: tierA.id, qty: 2 },
                    { tierId: tierB.id, qty: 1 },
                ],
                pick.id,
            );
            check("the fake provider confirmed a two-tier booking", REF.test(made.ref ?? ""), made);
            if (!made.ref) return { ok: false, checks, files };
            await signIn(page, "admin", users);

            // --- the admin API contract ---
            const week = await call("GET", "/admin/bookings?date=7d");
            const wb = week.body ?? {};
            check(
                "admin GET /admin/bookings is 200 with items <= 12, total <= allTotal and the envelope",
                week.status === 200 &&
                    Array.isArray(wb.items) &&
                    wb.items.length <= 12 &&
                    wb.pageSize === 12 &&
                    wb.total <= wb.allTotal &&
                    Array.isArray(wb.events) &&
                    !("needsReply" in wb),
                {
                    status: week.status,
                    total: wb.total,
                    allTotal: wb.allTotal,
                    pageSize: wb.pageSize,
                },
            );
            check(
                "every row ref is HHB-<day>-<4+ digits> and carries items, tier and qty",
                wb.items?.every(
                    (b) =>
                        REF.test(b.ref) &&
                        Array.isArray(b.items) &&
                        b.items.length &&
                        b.tier &&
                        b.qty,
                ),
                wb.items?.map((b) => b.ref),
            );
            const mine = (await call("GET", "/admin/bookings?date=all")).body?.items?.find(
                (b) => b.ref === made.ref,
            );
            check(
                "the new two-tier booking is in the list with two lines (2 + 1)",
                mine?.items?.length === 2 && mine.items[0].qty === 2 && mine.items[1].qty === 1,
                mine?.items?.map((l) => [l.name, l.type, l.qty]),
            );
            const all = (await call("GET", "/admin/bookings?date=all")).body;
            const page2 = await call("GET", "/admin/bookings?date=all&page=2");
            check(
                "?page=2 is 200 and is page 2 when there is one",
                page2.status === 200 && page2.body?.page === (all.totalPages > 1 ? 2 : 1),
                { status: page2.status, page: page2.body?.page, totalPages: all.totalPages },
            );
            const past = await call("GET", "/admin/bookings?date=all&page=999");
            check(
                "a page past the end is the last page (200)",
                past.status === 200 && past.body?.page === all.totalPages,
                { status: past.status, page: past.body?.page, totalPages: all.totalPages },
            );
            for (const [name, path, field] of [
                ["?status=nope", "/admin/bookings?status=nope", "status"],
                ["?date=x", "/admin/bookings?date=x", "date"],
                ["?page=0", "/admin/bookings?page=0", "page"],
                ["?event=zzz", "/admin/bookings?event=zzz", "event"],
            ]) {
                const res = await call("GET", path);
                check(
                    `GET /admin/bookings${name} is 422 with a sentence for ${field}`,
                    res.status === 422 && typeof res.body?.errors?.[field] === "string",
                    { status: res.status, errors: res.body?.errors },
                );
            }
            const exp422 = await call("GET", "/admin/bookings/export?status=nope", { text: true });
            check(
                "GET /admin/bookings/export?status=nope is 422",
                exp422.status === 422,
                exp422.status,
            );
            const malformed = await call("GET", "/admin/bookings/HHB-1");
            const unknown = await call("GET", "/admin/bookings/HHB-000101-9999");
            check(
                'a malformed or unknown reference is 404 "Booking not found."',
                malformed.status === 404 &&
                    unknown.status === 404 &&
                    malformed.body?.message === "Booking not found." &&
                    unknown.body?.message === "Booking not found.",
                [malformed.status, unknown.status],
            );
            const detail = await call("GET", `/admin/bookings/${made.ref}`);
            const detail2 = await call("GET", `/admin/bookings/${made.ref}`);
            check(
                "GET /admin/bookings/<ref> is 200, has both lines and no qrCode; the ref is the list's ref on a second read",
                detail.status === 200 &&
                    detail.body?.booking?.ref === made.ref &&
                    detail2.body?.booking?.ref === made.ref &&
                    detail.body.booking.items.length === 2 &&
                    !("qrCode" in detail.body.booking),
                { status: detail.status },
            );

            // --- the list screen ---
            await go(page, "/");
            await go(page, "/admin/bookings");
            await waitRows(page);
            await settle(page);
            const api = (await call("GET", "/admin/bookings?date=7d")).body;
            const uiRefs = await rowRefs(page);
            const uiCount = await textOf(page, "[data-test=bookings-count]");
            const fmt = (n) => n.toLocaleString("en-US");
            check(
                "the rows are the server's first page, in its order",
                JSON.stringify(uiRefs) === JSON.stringify(api.items.map((b) => b.ref)),
                { ui: uiRefs.length, api: api.items.length },
            );
            check(
                'the count text is "<total> OF <allTotal> · NEWEST FIRST" from the server',
                uiCount === `${fmt(api.total)} OF ${fmt(api.allTotal)} · NEWEST FIRST`,
                { uiCount, total: api.total, allTotal: api.allTotal },
            );
            const uiTickets = await page.run(
                `document.querySelector('a[data-ref="${made.ref}"] [data-test=row-tickets]')?.innerText ?? null`,
            );
            const expectedTickets = (mine?.items ?? []).map(short).join(", ");
            check(
                "the two-tier row reads 2× GA, 1× VIP (one part per line)",
                uiTickets === expectedTickets && /^2× .+, 1× .+$/.test(uiTickets ?? ""),
                { uiTickets, expectedTickets },
            );
            const gone = await leftovers(page);
            check(
                "no demo text, demo link, needs-a-reply note or search box; Attendees is off",
                !gone.demoText &&
                    !gone.demoLink &&
                    !gone.needsReply &&
                    !gone.search &&
                    gone.attendeesDisabled,
                gone,
            );
            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                await page.run(
                    `typeof window.__mockCalls === "undefined" && Object.keys(sessionStorage).every((k) => !k.startsWith("hh-mock-"))`,
                ),
            );
            files.push(...(await shot("real-admin-bookings-list")));

            // --- details ---
            await openRow(page, made.ref);
            const lines = await detailLines(page);
            const expectedLines = (detail.body?.booking?.items ?? []).map(
                (l) => `${l.qty} × ${l.name} · ${money(l.unitPrice)} each · ${money(l.lineTotal)}`,
            );
            check(
                "the details list one line per tier, equal to the server's items",
                lines.length === 2 && JSON.stringify(lines) === JSON.stringify(expectedLines),
                { lines, expectedLines },
            );
            check(
                "the ref in the details equals the ref in the list",
                (await page.run(`location.pathname.split("/").pop()`)) === made.ref,
            );
            files.push(...(await shot("real-admin-bookings-detail")));
            await closeDetails(page);

            // --- page 2 ---
            await go(page, "/");
            await go(page, "/admin/bookings?date=all&page=2");
            await waitRows(page, "page 2");
            await settle(page);
            const apiPage2 = (await call("GET", "/admin/bookings?date=all&page=2")).body;
            check(
                "the screen's page 2 equals the server's page 2 (rows, current page, count)",
                JSON.stringify(await rowRefs(page)) ===
                    JSON.stringify(apiPage2.items.map((b) => b.ref)) &&
                    (await textOf(page, "nav[aria-label=Pagination] .is-current")) ===
                        String(apiPage2.page) &&
                    (await textOf(page, "[data-test=bookings-count]")) ===
                        `${fmt(apiPage2.total)} OF ${fmt(apiPage2.allTotal)} · NEWEST FIRST`,
                { page: apiPage2.page, rows: apiPage2.items.length },
            );
            files.push(...(await shot("real-admin-bookings-page2")));

            // --- no match (a valid id nothing has) ---
            await go(page, "/");
            await go(page, "/admin/bookings?event=000000000000000000000000");
            await page.until(
                `/No bookings found/i.test(document.querySelector("main")?.textContent)`,
                "the no-match state",
            );
            const none = (await call("GET", "/admin/bookings?event=000000000000000000000000")).body;
            check(
                'an event nothing has: the server answers 0 and the screen says "No bookings found"',
                none?.total === 0 &&
                    (await textOf(page, "[data-test=bookings-count]")) ===
                        `0 OF ${fmt(none.allTotal)} · NEWEST FIRST`,
                { total: none?.total, allTotal: none?.allTotal },
            );
            files.push(...(await shot("real-admin-bookings-no-match")));

            // --- the export through the button ---
            await go(page, "/");
            await go(page, "/admin/bookings");
            await waitRows(page);
            const csv = await exportViaButton(page);
            const table = parseCsv(csv).filter((row) => row.length > 1);
            const direct = (await call("GET", "/admin/bookings/export?date=7d", { text: true }))
                .body;
            check("the downloaded file is the server's text, unchanged", csv === direct, {
                bytes: csv.length,
                direct: direct.length,
            });
            check(
                "the file has the 12 headers, in the server's order",
                JSON.stringify(table[0]) === JSON.stringify(COLUMNS),
                table[0],
            );
            // Every booking of the last 7 days, page by page, for the sum of lines.
            const bookings = [];
            for (let p = 1, last = 1; p <= last; p += 1) {
                const part = (await call("GET", `/admin/bookings?date=7d&page=${p}`)).body;
                last = part.totalPages;
                bookings.push(...part.items);
            }
            const dataRows = table.slice(1);
            check(
                "rows == the sum of tier lines over every booking that matches",
                dataRows.length === bookings.reduce((sum, b) => sum + b.items.length, 0),
                { rows: dataRows.length, bookings: bookings.length },
            );
            const byRef = new Map();
            for (const row of dataRows) byRef.set(row[0], [...(byRef.get(row[0]) ?? []), row]);
            check(
                "the booking total is only on the first line of each booking",
                [...byRef.values()].every(
                    (rows) => rows[0][9] !== "" && rows.slice(1).every((row) => row[9] === ""),
                ),
                { bookings: byRef.size },
            );
            check(
                "the two-tier booking has two rows (qty 2 and 1) in the file",
                (byRef.get(made.ref) ?? []).map((row) => row[6]).join(",") === "2,1",
                byRef.get(made.ref),
            );
            check(
                "the file has no qrSecret, QR code or HHB1: text",
                // Look for the QR fields and the QR text, not any "qr": random event titles made by
                // other flows (base36 stamps) can contain those two letters.
                !/qr ?(secret|code)/i.test(csv) && !csv.includes("HHB1:"),
            );

            // --- the export with a status filter ---
            await go(page, "/");
            await go(page, "/admin/bookings?status=confirmed");
            await waitRows(page);
            const confirmedCsv = await exportViaButton(page);
            const confirmedRows = parseCsv(confirmedCsv)
                .filter((row) => row.length > 1)
                .slice(1);
            check(
                "an export with status=confirmed has rows and every row is Confirmed",
                confirmedRows.length > 0 && confirmedRows.every((row) => row[10] === "Confirmed"),
                { rows: confirmedRows.length },
            );

            return {
                ok: checks.every((c) => c.ok),
                ref: made.ref,
                checks,
                files,
                notChecked: [
                    "a booking with a formula-like buyer name on the real server (the name needs a profile edit); the escaping is covered by tests/adminBookings-utils.test.js with the same inputs as the server's cell()",
                    "an export above 10,000 bookings (needs that many bookings); covered by tests/adminBookings-api.test.js and tests/adminBookings-real-api.test.js",
                    "Stripe, Atlas or any production URL",
                ],
            };
        },
    };

    return { "admin-bookings": mockAdminBookings, "real-admin-bookings": realAdminBookings };
}
