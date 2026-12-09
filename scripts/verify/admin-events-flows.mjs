// Organiser events flows (EBS-97): the mock flow `admin-events` and the real-API flow
// `real-admin-events` (local server only). Kept apart from project.mjs; the helpers of that file
// come in through `k`.
//
// The mock flow drives the editor in the mock API: City and Category on Details, the server-style
// 422 under a field, the fifth tier turning "+ Add tier" off, and Cancel event -> dialog -> banner
// -> the list row saying "Refunds started" (a seeded settled one says "Refunded").
//
// The real flow runs against hollow-hall-server v1.3.0 with its own events: 401 and 403 on every
// route, the 422 shapes, publish problems, readback on the public API, Unlisted, the one Pick,
// tier order, waitlist and photo round-trips, a real booking (fake provider) so that "quantity
// below sold" and "cancel with a booking" are real, and the editor screens over the real API.

const MESSAGE_422 = "Check the highlighted fields.";

export function adminEventsFlows(k) {
    const { signIn, go, settle, click, button, realUsers } = k;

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
    // Types into a field like a user (v-model listens to "input"; a select to "change").
    const setValue = (page, selector, value) =>
        page.run(`(() => {
            const el = document.querySelector(${JSON.stringify(selector)});
            if (!el) throw new Error("No field ${selector}");
            const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(value)});
            el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
            return true;
        })()`);
    const valueOf = (page, selector) =>
        page.run(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
    // A leave with unsaved edits asks with window.confirm, which would block headless Chrome.
    const allowLeaving = (page) => page.run(`(window.confirm = () => true, true)`);
    const saveDraft = async (page) => {
        await click(page, button("Save draft"), "Save draft");
        await settle(page);
    };
    const rowText = (page, title) =>
        page.run(`(() => {
            const row = [...document.querySelectorAll("[data-test=admin-event-row]")]
                .find((r) => r.innerText.includes(${JSON.stringify(title)}));
            return row ? row.innerText.replace(/\\s+/g, " ").trim() : null;
        })()`);

    // ---------- mock mode ----------

    const mockAdminEvents = {
        about: "Mock mode, admin: Details shows City and Category; a headliner of 81 characters is refused with the server's 422 text under the field; the Tickets step turns + Add tier off at five; Cancel event on SB19 asks first, then the banner says refunds were started (never refunded) and the list row says Refunds started, while the seeded settled event still says Refunded.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            await signIn(page, "admin");
            await allowLeaving(page);

            await go(page, "/admin/events/a1/details");
            await page.until(`document.querySelector("#event-city")`, "the Details form");
            files.push(...(await shot("admin-events-details")));
            check(
                "Details has City and Category beside the venue, with the seeded values",
                (await valueOf(page, "#event-city")) === "Parañaque" &&
                    (await valueOf(page, "#event-category")) === "P-Pop",
                {
                    city: await valueOf(page, "#event-city"),
                    category: await valueOf(page, "#event-category"),
                },
            );

            await setValue(page, "#event-headliner", "x".repeat(81));
            await saveDraft(page);
            // Wait for the mock's 422 to render: right after Save draft the field error may not be there yet.
            await page
                .until(
                    `document.querySelector(".field-error")?.innerText.trim()`,
                    "the headliner field error",
                )
                .catch(() => {});
            const refused = await textOf(page, ".field-error");
            files.push(...(await shot("admin-events-refused")));
            check(
                "an 81-character headliner is refused: the 422 text shows under the field",
                refused.includes("Use 80 characters or fewer."),
                refused,
            );
            await setValue(page, "#event-headliner", "");

            await go(page, "/admin/events/a1/tickets");
            await page.until(`document.querySelector("[data-test=add-tier]")`, "the Tickets step");
            for (let i = 0; i < 3; i += 1) {
                const before = await page.run(
                    `document.querySelectorAll("[data-test=tier]").length`,
                );
                if (before >= 5) break;
                await page.run(`document.querySelector("[data-test=add-tier]").click()`);
                await settle(page);
            }
            const tiers = await page.run(`document.querySelectorAll("[data-test=tier]").length`);
            const addOff = await page.run(
                `document.querySelector("[data-test=add-tier]").disabled === true`,
            );
            files.push(...(await shot("admin-events-tiers")));
            check("the fifth tier turns + Add tier off", tiers === 5 && addOff, { tiers, addOff });

            await go(page, "/admin/events/a1/publish");
            await page.until(`document.querySelector("[data-test=cancel-event]")`, "Cancel event");
            await click(page, button("Cancel event"), "Cancel event");
            await page.until(`document.querySelector("[role=dialog]")`, "the dialog");
            const dialog = await textOf(page, "[role=dialog]");
            files.push(...(await shot("admin-events-cancel-dialog")));
            check(
                "the dialog says refunds are started for each booking and cannot be undone",
                /starts a refund for each of 9,800 bookings\. You cannot undo this\./.test(
                    dialog,
                ) && !/refunds all/i.test(dialog),
                dialog,
            );
            await click(
                page,
                button("Cancel event", `document.querySelector("[role=dialog]")`),
                "the dialog's Cancel event",
            );
            await page.until(
                `document.querySelector("[data-test=cancelled-banner]")`,
                "the cancelled banner",
            );
            const banner = await textOf(page, "[data-test=cancelled-banner]");
            files.push(...(await shot("admin-events-cancelled")));
            check(
                "the banner says it is cancelled and refunds were started, not that bookings were refunded",
                banner.includes("This event is cancelled. It cannot be changed.") &&
                    banner.includes("Refunds started for 9,800 bookings.") &&
                    !/was refunded/i.test(banner),
                banner,
            );

            await go(page, "/admin/events");
            await page.until(`document.querySelector("[data-test=admin-event-row]")`, "the list");
            const cancelled = await rowText(page, "SB19");
            const settled = await rowText(page, "Manila Music Fest");
            files.push(...(await shot("admin-events-list-cancelled")));
            check(
                'the cancelled SB19 row says "Refunds started", not "Refunded"',
                /Refunds started/.test(cancelled ?? "") && !/Refunded/.test(cancelled ?? ""),
                cancelled,
            );
            check(
                'the seeded event whose refunds are settled still says "Refunded"',
                /Refunded/.test(settled ?? ""),
                settled,
            );
            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    // ---------- real API ----------

    const realAdminEvents = {
        about: "Real API only (up --mocks off, local server): 401 signed out and 403 customer on every admin events route; admin POST 201; PATCH 422 shapes (6 tiers, quantity 100,001, name 61, title 121, acts 13 and 61, category, past start, gates after start, salesEnd before salesStart, text limits) with their keys; publish 422 problems for a missing city; valid PATCH + publish 200 with public readback; Unlisted, one Pick, tier order, waitlist and photo round-trips; a real booking, then quantity below sold 422 and tier removal 409; the editor (City, Category, fifth tier, 422 text, Cancel event dialog and banner); cancel 200 with refundedCount, repeat 409, public status cancelled, and the list row.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            const REF = /^HHB-\d{6}-\d{4,}$/;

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
            const csrfOf = async () => (await call("GET", "/auth/csrf")).body?.token;
            const write = async (method, path, body) =>
                call(method, path, { csrf: await csrfOf(), body });

            // Manila wall clock, like the editor sends it.
            const phtIso = (days, hour) => {
                const at = new Date(Date.now() + 8 * 3600000 + days * 86400000);
                return `${at.toISOString().slice(0, 10)}T${String(hour).padStart(2, "0")}:00:00+08:00`;
            };
            const tier = (id, extra = {}) => ({
                id,
                name: `Tier ${id}`,
                type: "ga",
                price: 500,
                quantity: 50,
                salesStartAt: phtIso(-1, 10),
                salesEndAt: phtIso(20, 10),
                ...extra,
            });
            const stamp = Date.now().toString(36);
            const when = { startsAt: phtIso(30, 20), gatesAt: phtIso(30, 18) };
            const ready = (title, extra = {}) => ({
                title,
                venue: "Verify Hall",
                city: "Quezon City",
                category: "Bands",
                ageLimit: "All ages",
                ...when,
                tiers: [tier("ga-a"), tier("vip-a", { type: "vip", price: 1500, quantity: 20 })],
                ...extra,
            });
            const create = async () => (await write("POST", "/admin/events")).body?.event;
            const readAdmin = async (id) => (await call("GET", `/admin/events/${id}`)).body?.event;
            const refused422 = async (name, id, body, key) => {
                const res = await write("PATCH", `/admin/events/${id}`, body);
                check(
                    `PATCH ${name} is 422 with errors.${key}`,
                    res.status === 422 &&
                        res.body?.message === MESSAGE_422 &&
                        typeof res.body?.errors?.[key] === "string",
                    {
                        status: res.status,
                        message: res.body?.message,
                        error: res.body?.errors?.[key],
                        keys: Object.keys(res.body?.errors ?? {}),
                    },
                );
                return res;
            };

            await go(page, "/");
            await allowLeaving(page);

            // --- 401 signed out and 403 customer, on every route ---
            const ID0 = "65f000000000000000000001";
            const routes = [
                ["GET", "/admin/events"],
                ["GET", "/admin/events/pick"],
                ["GET", `/admin/events/${ID0}`],
                ["POST", "/admin/events"],
                ["PATCH", `/admin/events/${ID0}`],
                ["POST", `/admin/events/${ID0}/publish`],
                ["POST", `/admin/events/${ID0}/cancel`],
            ];
            const outcome = async (anon, csrf) => {
                const found = [];
                for (const [method, path] of routes) {
                    const res = await call(method, path, {
                        anon,
                        csrf,
                        body: method === "PATCH" ? { title: "x" } : undefined,
                    });
                    found.push(`${method} ${path.replace(ID0, ":id")} ${res.status}`);
                }
                return found;
            };
            await call("POST", "/auth/sign-out", { csrf: await csrfOf() });
            // Signed out the server still hands out an anonymous token, so a write gets past the
            // CSRF check and is answered 401 by the sign-in check (a write with no token is 403).
            const anonToken = await csrfOf();
            const signedOut = await outcome(false, anonToken);
            check(
                "signed out: every admin events route is 401",
                signedOut.every((line) => line.endsWith(" 401")),
                signedOut,
            );
            await signIn(page, "customer", users);
            await allowLeaving(page);
            const customerToken = await csrfOf();
            const asCustomer = await outcome(false, customerToken);
            check(
                "customer: every admin events route is 403",
                asCustomer.every((line) => line.endsWith(" 403")),
                asCustomer,
            );

            // --- admin: create, then the 422 shapes ---
            await signIn(page, "admin", users);
            await allowLeaving(page);
            const A = await create();
            check(
                "POST /admin/events is 201 with an empty draft",
                A && A.status === "draft" && A.tiers.length === 0,
                A && { id: A.id, status: A.status },
            );
            if (!A) return { ok: false, checks, files };
            const list = await call("GET", "/admin/events");
            check(
                "GET /admin/events is 200 with items, page, pageSize 12, total, totalPages and counts",
                list.status === 200 &&
                    Array.isArray(list.body?.items) &&
                    list.body.pageSize === 12 &&
                    ["page", "total", "totalPages"].every((key) =>
                        Number.isInteger(list.body[key]),
                    ) &&
                    ["all", "draft", "on_sale", "past", "cancelled"].every((key) =>
                        Number.isInteger(list.body.counts?.[key]),
                    ),
                { status: list.status, pageSize: list.body?.pageSize, counts: list.body?.counts },
            );
            const pick0 = await call("GET", "/admin/events/pick");
            check(
                "GET /admin/events/pick is 200 with { event } (an id and title, or null)",
                pick0.status === 200 && "event" in (pick0.body ?? {}),
                pick0.body,
            );
            const missing = await call("GET", `/admin/events/65f${"0".repeat(16)}fffff`);
            check(
                'an unknown event is 404 "Event not found."',
                missing.status === 404 && missing.body?.message === "Event not found.",
                { status: missing.status, message: missing.body?.message },
            );

            const six = ["a", "b", "c", "d", "e", "f"].map((id) => tier(id));
            await refused422("6 tiers", A.id, { tiers: six }, "tiers");
            await refused422(
                "quantity 100,001",
                A.id,
                { tiers: [tier("a", { quantity: 100001 })] },
                "tiers.0.quantity",
            );
            await refused422(
                "tier name of 61 characters",
                A.id,
                { tiers: [tier("a", { name: "n".repeat(61) })] },
                "tiers.0.name",
            );
            await refused422("title of 121 characters", A.id, { title: "t".repeat(121) }, "title");
            await refused422(
                "13 acts",
                A.id,
                { acts: Array.from({ length: 13 }, (_, i) => `Act ${i}`) },
                "acts",
            );
            await refused422(
                "an act of 61 characters",
                A.id,
                { acts: ["a", "b", "c", "x".repeat(61)] },
                "acts.3",
            );
            await refused422(
                "a category outside the list",
                A.id,
                { category: "Opera" },
                "category",
            );
            await refused422("a start in the past", A.id, { startsAt: phtIso(-2, 20) }, "startsAt");
            await refused422(
                "gates after the start",
                A.id,
                { startsAt: phtIso(30, 20), gatesAt: phtIso(30, 21) },
                "gatesAt",
            );
            await refused422(
                "sales ending before they start",
                A.id,
                { tiers: [tier("a", { salesStartAt: phtIso(5, 10), salesEndAt: phtIso(4, 10) })] },
                "tiers.0.salesEndAt",
            );
            await refused422(
                "11 FAQ entries",
                A.id,
                { faq: Array.from({ length: 11 }, () => ({ q: "Q?", a: "A." })) },
                "faq",
            );
            const over = await write("PATCH", `/admin/events/${A.id}`, {
                headliner: "h".repeat(81),
                presentedBy: "p".repeat(121),
                description: "d".repeat(201),
                venue: "v".repeat(121),
                city: "c".repeat(61),
            });
            check(
                "headliner 81, presentedBy 121, description 201, venue 121 and city 61 are each refused by key",
                over.status === 422 &&
                    ["headliner", "presentedBy", "description", "venue", "city"].every(
                        (key) => typeof over.body?.errors?.[key] === "string",
                    ),
                { status: over.status, keys: Object.keys(over.body?.errors ?? {}) },
            );
            const untouched = await readAdmin(A.id);
            check(
                "refused saves changed nothing",
                untouched.title === "" && untouched.tiers.length === 0 && untouched.city === "",
                { title: untouched.title, tiers: untouched.tiers.length },
            );

            // --- publish problems, then a valid save and publish ---
            const noCity = ready(`Verify no city ${stamp}`, { city: "" });
            const saved0 = await write("PATCH", `/admin/events/${A.id}`, noCity);
            check("a draft without a city saves (200)", saved0.status === 200, saved0.status);
            const notReady = await write("POST", `/admin/events/${A.id}/publish`);
            check(
                'publish without a city is 422 "This event is not ready to publish." with problems naming the city',
                notReady.status === 422 &&
                    notReady.body?.message === "This event is not ready to publish." &&
                    (notReady.body?.problems ?? []).includes("Add the city."),
                { status: notReady.status, problems: notReady.body?.problems },
            );
            const late = await write("PATCH", `/admin/events/${A.id}`, {
                city: "Quezon City",
                tiers: [
                    tier("ga-a", { salesEndAt: phtIso(31, 10) }),
                    tier("vip-a", { type: "vip", price: 1500, quantity: 20 }),
                ],
            });
            const lateKey = late.body?.errors?.["tiers.0.salesEndAt"];
            let afterLate = late;
            if (late.status === 200) {
                afterLate = await write("POST", `/admin/events/${A.id}/publish`);
            }
            check(
                "sales ending after the show start are refused by the server (422 on tiers.0.salesEndAt, or publish problems)",
                (late.status === 422 && typeof lateKey === "string") ||
                    (afterLate.status === 422 &&
                        (afterLate.body?.problems ?? []).some((p) =>
                            /before the event starts/.test(p),
                        )),
                {
                    patch: late.status,
                    key: lateKey,
                    publish: afterLate.status,
                    problems: afterLate.body?.problems,
                },
            );

            const title = `Verify Show ${stamp}`;
            const body = {
                ...ready(title),
                headliner: "Verify Headliner",
                acts: ["Act One", "Act Two"],
                photoId: "band",
                photoCredit: "Verify credit",
            };
            const saved = await write("PATCH", `/admin/events/${A.id}`, body);
            check("a valid PATCH is 200", saved.status === 200, saved.status);
            const read = await readAdmin(A.id);
            check(
                "GET /admin/events/:id returns the flat venue, city and category and the saved tiers",
                read.venue === "Verify Hall" &&
                    read.city === "Quezon City" &&
                    read.category === "Bands" &&
                    typeof read.venue === "string" &&
                    read.tiers.length === 2 &&
                    read.status === "draft",
                {
                    venue: read.venue,
                    city: read.city,
                    category: read.category,
                    tiers: read.tiers.length,
                },
            );
            check(
                "photoId and photoCredit round-trip, and a tier waitlist is saved as sent",
                read.photoId === "band" &&
                    read.photoCredit === "Verify credit" &&
                    read.tiers.every((t) => t.waitlist === false),
                { photoId: read.photoId, photoCredit: read.photoCredit },
            );
            const wl = await write("PATCH", `/admin/events/${A.id}`, {
                tiers: read.tiers.map((t, i) => ({ ...t, waitlist: i === 0 })),
            });
            const afterWl = await readAdmin(A.id);
            check(
                "waitlist true on the first tier survives a PATCH and a GET",
                wl.status === 200 && afterWl.tiers.map((t) => t.waitlist).join() === "true,false",
                afterWl.tiers.map((t) => t.waitlist),
            );
            const reversed = [...afterWl.tiers].reverse();
            await write("PATCH", `/admin/events/${A.id}`, { tiers: reversed });
            const afterOrder = await readAdmin(A.id);
            check(
                "tier order is the array order: reversed tiers read back reversed, sortOrder 1..2",
                afterOrder.tiers.map((t) => t.id).join() === reversed.map((t) => t.id).join() &&
                    afterOrder.tiers.map((t) => t.sortOrder).join() === "1,2",
                afterOrder.tiers.map((t) => [t.id, t.sortOrder]),
            );
            await write("PATCH", `/admin/events/${A.id}`, { tiers: afterWl.tiers });

            const published = await write("POST", `/admin/events/${A.id}/publish`);
            check(
                "publish is 200 and the event is on sale",
                published.status === 200 && published.body?.event?.status === "on_sale",
                { status: published.status, event: published.body?.event?.status },
            );
            const pub = await call("GET", `/events/${A.id}`);
            check(
                "the public GET /events/:id shows the same title, city, tiers and prices",
                pub.status === 200 &&
                    pub.body?.title === title &&
                    pub.body?.city === "Quezon City" &&
                    pub.body?.tiers?.length === 2 &&
                    pub.body.tiers
                        .map((t) => t.price)
                        .sort()
                        .join() === "1500,500",
                {
                    status: pub.status,
                    title: pub.body?.title,
                    prices: (pub.body?.tiers ?? []).map((t) => t.price),
                },
            );
            const inAdmin = (await call("GET", `/admin/events?q=${encodeURIComponent(title)}`))
                .body;
            check(
                "the admin list finds it as on_sale",
                inAdmin?.items?.some((e) => e.id === A.id && e.status === "on_sale"),
                inAdmin?.counts,
            );

            // --- a second event B: Unlisted and the one Pick ---
            const B = await create();
            const titleB = `Verify Second ${stamp}`;
            await write("PATCH", `/admin/events/${B.id}`, ready(titleB, { tiers: [tier("ga-b")] }));
            const publishedB = await write("POST", `/admin/events/${B.id}/publish`);
            check("a second event publishes (200)", publishedB.status === 200, publishedB.status);
            const pickA = await write("PATCH", `/admin/events/${A.id}`, { pick: true });
            const pickedA = (await call("GET", "/admin/events/pick")).body?.event;
            check(
                "pick A: GET /admin/events/pick names A",
                pickA.status === 200 && pickedA?.id === A.id,
                { status: pickA.status, picked: pickedA?.id === A.id ? "A" : pickedA },
            );
            await write("PATCH", `/admin/events/${B.id}`, { pick: true });
            const pickedB = (await call("GET", "/admin/events/pick")).body?.event;
            const aAfter = await readAdmin(A.id);
            check(
                "pick B replaces A: the pick is B and A is no longer picked",
                pickedB?.id === B.id && aAfter.pick === false,
                { picked: pickedB?.id === B.id ? "B" : pickedB, aPick: aAfter.pick },
            );
            await write("PATCH", `/admin/events/${B.id}`, { visibility: "unlisted" });
            const unlisted = await readAdmin(B.id);
            const pickGone = (await call("GET", "/admin/events/pick")).body?.event;
            const publicList = (await call("GET", "/events")).body ?? [];
            const search = (await call("GET", `/events/search?q=${encodeURIComponent(titleB)}`))
                .body;
            const direct = await call("GET", `/events/${B.id}`);
            check(
                "Unlisted: absent from GET /events and /events/search, GET /events/:id is 200, the pick is cleared",
                unlisted.visibility === "unlisted" &&
                    !publicList.some((e) => e.id === B.id) &&
                    !(search?.items ?? []).some((e) => e.id === B.id) &&
                    direct.status === 200 &&
                    pickGone === null,
                {
                    inList: publicList.some((e) => e.id === B.id),
                    inSearch: (search?.items ?? []).some((e) => e.id === B.id),
                    direct: direct.status,
                    pick: pickGone,
                },
            );
            const unlistedPick = await write("PATCH", `/admin/events/${B.id}`, { pick: true });
            check(
                "an unlisted event cannot take the pick (422 on pick)",
                unlistedPick.status === 422 && typeof unlistedPick.body?.errors?.pick === "string",
                { status: unlistedPick.status, errors: unlistedPick.body?.errors },
            );

            // --- a real booking on A (fake provider), so \"sold\" is real ---
            await signIn(page, "customer", users);
            await allowLeaving(page);
            const buyer = await csrfOf();
            const aPublic = (await call("GET", `/events/${A.id}`)).body;
            const gaPublic = aPublic?.tiers?.find((t) => t.id === "ga-a");
            const hold = await call("POST", "/holds", {
                csrf: buyer,
                body: { eventId: A.id, lines: [{ tierId: gaPublic?.id, qty: 2 }] },
            });
            check("POST /holds on A is 201", hold.status === 201, {
                status: hold.status,
                message: hold.body?.message,
            });
            let bookingRef = null;
            if (hold.status === 201) {
                const paid = await call("POST", `/holds/${hold.body.hold.id}/payments`, {
                    csrf: buyer,
                    body: { method: "card", token: "tok_test_ok_verify_admin_events" },
                });
                let payment = paid.body?.payment;
                for (let i = 0; i < 20 && payment?.status === "processing"; i += 1) {
                    await new Promise((r) => setTimeout(r, 500));
                    payment = (await call("GET", `/payments/${payment.id}`)).body?.payment;
                }
                bookingRef = payment?.bookingRef ?? null;
            }
            check(
                "the fake provider confirmed one booking",
                REF.test(bookingRef ?? ""),
                bookingRef,
            );
            await signIn(page, "admin", users);
            await allowLeaving(page);

            const sold = await readAdmin(A.id);
            const gaSold = sold.tiers.find((t) => t.id === "ga-a");
            check(
                "A now shows 2 sold on its GA tier and one booking",
                gaSold?.sold === 2 && sold.bookingCount === 1,
                { sold: gaSold?.sold, bookingCount: sold.bookingCount },
            );
            await refused422(
                "a quantity below the tickets sold",
                A.id,
                { tiers: sold.tiers.map((t) => (t.id === "ga-a" ? { ...t, quantity: 1 } : t)) },
                "tiers.0.quantity",
            );
            const removal = await write("PATCH", `/admin/events/${A.id}`, {
                tiers: sold.tiers.filter((t) => t.id !== "ga-a"),
            });
            check(
                "removing a tier that has sold tickets is 409 with a message",
                removal.status === 409 && typeof removal.body?.message === "string",
                { status: removal.status, message: removal.body?.message },
            );

            // --- the editor over the real API ---
            await go(page, `/admin/events/${A.id}/details`);
            await page.until(`document.querySelector("#event-city")`, "the Details form");
            check(
                "Details shows the server's city and category",
                (await valueOf(page, "#event-city")) === "Quezon City" &&
                    (await valueOf(page, "#event-category")) === "Bands" &&
                    (await valueOf(page, "#event-venue")) === "Verify Hall",
                {
                    city: await valueOf(page, "#event-city"),
                    category: await valueOf(page, "#event-category"),
                },
            );
            files.push(...(await shot("real-admin-events-details")));
            await setValue(page, "#event-headliner", "h".repeat(81));
            await saveDraft(page);
            const fieldError = await textOf(page, ".field-error");
            check(
                "the editor shows the server's 422 text under the headliner field",
                fieldError.includes("Use 80 characters or fewer."),
                fieldError,
            );
            await setValue(page, "#event-headliner", "Verify Headliner");

            await go(page, `/admin/events/${A.id}/tickets`);
            await page.until(`document.querySelector("[data-test=add-tier]")`, "the Tickets step");
            for (let i = 0; i < 4; i += 1) {
                const count = await page.run(
                    `document.querySelectorAll("[data-test=tier]").length`,
                );
                if (count >= 5) break;
                await page.run(`document.querySelector("[data-test=add-tier]").click()`);
                await settle(page);
            }
            const tierCount = await page.run(
                `document.querySelectorAll("[data-test=tier]").length`,
            );
            const addOff = await page.run(
                `document.querySelector("[data-test=add-tier]").disabled === true`,
            );
            files.push(...(await shot("real-admin-events-tiers")));
            check("the fifth tier turns + Add tier off", tierCount === 5 && addOff, {
                tierCount,
                addOff,
            });

            await go(page, `/admin/events/${A.id}/publish`);
            await page.until(`document.querySelector("[data-test=cancel-event]")`, "Cancel event");
            files.push(...(await shot("real-admin-events-publish")));
            await click(page, button("Cancel event"), "Cancel event");
            await page.until(`document.querySelector("[role=dialog]")`, "the dialog");
            const dialog = await textOf(page, "[role=dialog]");
            files.push(...(await shot("real-admin-events-cancel-dialog")));
            check(
                "the dialog names the booking count and says refunds are started",
                /starts a refund for the 1 booking\. You cannot undo this\./.test(dialog) &&
                    !/refunds all/i.test(dialog),
                dialog,
            );
            await click(
                page,
                button("Cancel event", `document.querySelector("[role=dialog]")`),
                "the dialog's Cancel event",
            );
            await page.until(
                `document.querySelector("[data-test=cancelled-banner]")`,
                "the cancelled banner",
            );
            const banner = await textOf(page, "[data-test=cancelled-banner]");
            files.push(...(await shot("real-admin-events-cancelled")));
            const afterCancel = await readAdmin(A.id);
            check(
                "cancel from the editor: the server says cancelled, the banner says refunds were started for what the server counted",
                afterCancel.status === "cancelled" &&
                    banner.includes("This event is cancelled. It cannot be changed.") &&
                    banner.includes(`Refunds started for ${afterCancel.refundedCount} booking`) &&
                    !/was refunded/i.test(banner),
                {
                    status: afterCancel.status,
                    refundedCount: afterCancel.refundedCount,
                    refunded: afterCancel.refunded,
                    banner,
                },
            );

            // --- after the cancel ---
            const again = await write("POST", `/admin/events/${A.id}/cancel`);
            check(
                'a second cancel is 409 "This event is already cancelled."',
                again.status === 409 && again.body?.message === "This event is already cancelled.",
                { status: again.status, message: again.body?.message },
            );
            const edit = await write("PATCH", `/admin/events/${A.id}`, { title: "Changed" });
            const pubAgain = await write("POST", `/admin/events/${A.id}/publish`);
            check(
                "a cancelled event cannot be edited or published (409 each)",
                edit.status === 409 && pubAgain.status === 409,
                { patch: edit.status, publish: pubAgain.status },
            );
            const publicAfter = await call("GET", `/events/${A.id}`);
            check(
                "the public event says cancelled",
                publicAfter.status === 200 && publicAfter.body?.status === "cancelled",
                { status: publicAfter.status, event: publicAfter.body?.status },
            );
            check(
                "refundedCount counts the refunds started (1 booking) and `refunded` is the server's own word",
                afterCancel.refundedCount === 1 && typeof afterCancel.refunded === "boolean",
                { refundedCount: afterCancel.refundedCount, refunded: afterCancel.refunded },
            );
            await go(page, "/");
            await go(page, `/admin/events?q=${encodeURIComponent(title)}`);
            await page.until(`document.querySelector("[data-test=admin-event-row]")`, "the list");
            const row = await rowText(page, title);
            files.push(...(await shot("real-admin-events-list-cancelled")));
            const expected =
                afterCancel.refunded === true && afterCancel.refundedCount > 0
                    ? "Refunded"
                    : "Refunds started";
            check(
                `the list row says "${expected}": what the server's refunded flag and refundedCount allow`,
                (row ?? "").includes(expected) &&
                    (expected === "Refunded" || !/Refunded/.test(row ?? "")),
                { row, refunded: afterCancel.refunded, refundedCount: afterCancel.refundedCount },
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
                    "a refund confirmed by the payment provider (the refund flows of EBS-93/96 drive that; here the row is read from what the server says)",
                    "the 429 / CSRF-retry paths (covered by tests/adminEvents-real-api.test.js against a double of the server)",
                    "a published event that is already past (the server needs a past start, which the API refuses to set)",
                ],
            };
        },
    };

    return { "admin-events": mockAdminEvents, "real-admin-events": realAdminEvents };
}
