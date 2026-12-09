// VIP flows (EBS-94): the mock flow `vip` and the real-API flow `real-vip` (local server only).
// Kept apart from project.mjs; the helpers of that file come in through `k`.
//
// Both flows read the three VIP screens and compare what the page prints with what the data says:
// the tier number in the hero ("TIER n"), in its "Three ways in" row and on the tickets page
// ("Tier n") must be the same n. The real flow takes n from GET /events/:id (`sortOrder`).

export function vipFlows(k) {
    const { signIn, go, click, button, realUsers } = k;

    const checksOf = () => {
        const list = [];
        const check = (name, ok, detail) => list.push({ check: name, ok: Boolean(ok), detail });
        return { list, check };
    };

    // The words of a screen, lower case: CSS upper-cases many labels in innerText.
    const main = (page) =>
        page.run(
            `(document.querySelector("main")?.innerText ?? "").replace(/\\s+/g, " ").toLowerCase()`,
        );
    const textOf = (page, selector) =>
        page.run(
            `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").replace(/\\s+/g, " ").trim()`,
        );
    const numberIn = (text, word) => {
        const found = new RegExp(`${word} (\\d+)`, "i").exec(text ?? "");
        return found ? Number(found[1]) : null;
    };

    // What the three screens print for one event. `tierName` is the VIP tier on the page.
    async function readScreens(page, shot, files, eventId, prefix) {
        await go(page, `/events/${eventId}/vip`);
        const hero = await textOf(page, "[data-test=vip-tier-line]");
        const row = await textOf(page, ".vip-row.is-selected .vip-row-meta");
        const rows = await page.run(
            `[...document.querySelectorAll(".vip-row")].map((r) => ({
                name: r.querySelector(".vip-row-name")?.innerText ?? "",
                meta: r.querySelector(".vip-row-meta")?.innerText ?? "",
                action: Boolean(r.querySelector("a, button")),
            }))`,
        );
        const page1 = await main(page);
        files.push(...(await shot(`${prefix}-page`)));
        files.push(
            ...(await shot(`${prefix}-compare`, (p) =>
                p.run(
                    `(document.documentElement.style.scrollBehavior = "auto", document.querySelector("#compare")?.scrollIntoView({ behavior: "instant", block: "start" }), new Promise((r) => setTimeout(r, 400)))`,
                ),
            )),
        );
        await page.run(`scrollTo(0, 0)`);
        const skybox = await page.run(`(() => {
            const box = document.querySelector("[data-test=vip-skybox]");
            return box
                ? { title: box.querySelector("h3")?.innerText ?? "", copy: box.querySelector(".vip-skybox-copy")?.innerText ?? null }
                : null;
        })()`);
        const lists = await page.run(`({
            included: [...document.querySelectorAll("[data-test=vip-included]")].map((n) => n.innerText),
            notIncluded: [...document.querySelectorAll("[data-test=vip-not-included]")].map((n) => n.innerText),
        })`);

        await go(page, `/events/${eventId}/vip/tickets?tier=vip&qty=2`);
        const tickets = await textOf(page, "[data-test=vip-tier-row]");
        const held = await textOf(page, ".vip-tickets-held");
        const summary = await page.run(
            `[...document.querySelectorAll(".vip-summary-line")].map((n) => n.innerText.replace(/\\s+/g, " ").trim())`,
        );
        const page3 = await main(page);
        files.push(...(await shot(`${prefix}-tickets`)));
        return { hero, row, rows, page1, skybox, lists, tickets, held, summary, page3 };
    }

    // Merchandise may still show in a tier's own benefits (the admin wrote it), so only the
    // summary lines are checked for the removed "Merch pack" line.
    const noWaitlistOrMerch = (check, name, screens) =>
        check(
            `${name}: no "Join waitlist" on the three screens, no "Merch pack" line in the summary`,
            !/waitlist/.test(`${screens.page1} ${screens.page3}`) &&
                screens.summary.length === 2 &&
                !screens.summary.some((line) => /merch/i.test(line)) &&
                screens.rows.every((r) => !/sold out/i.test(r.meta) || !r.action),
            { summary: screens.summary },
        );

    // ---------- mock mode ----------

    const mockVip = {
        about: "Mock mode: VIP index, VIP page and VIP tickets for event 1 (VIP standing is TIER 1) and event 6 (TIER 2): the same number in the hero, its row and the tickets page; hold line from the hold constant (30 min); no Merch pack, no Join waitlist; the Skybox pitch is the tier's description.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            await go(page, "/vip");
            const index = await page.run(
                `[...document.querySelectorAll("a.event-row")].map((a) => ({ href: a.getAttribute("href"), text: a.innerText.replace(/\\s+/g, " ") }))`,
            );
            files.push(...(await shot("vip-index")));
            const one = index.find((r) => r.href === "/events/1/vip");
            check(
                "/vip lists event 1 from the VIP standing price, not 0",
                one && /12,500/.test(one.text) && !index.some((r) => /₱\s*0\b/.test(r.text)),
                one,
            );

            for (const [id, n] of [
                ["1", 1],
                ["6", 2],
            ]) {
                const s = await readScreens(page, shot, files, id, `vip-${id}`);
                check(
                    `event ${id}: hero, row and tickets page all say ${n}`,
                    numberIn(s.hero, "tier") === n &&
                        numberIn(s.row, "tier") === n &&
                        numberIn(s.tickets, "tier") === n,
                    { hero: s.hero, row: s.row, tickets: s.tickets },
                );
                check(
                    `event ${id}: hold line says 30 min`,
                    /held for 30 min/i.test(s.held),
                    s.held,
                );
                noWaitlistOrMerch(check, `event ${id}`, s);
                if (id === "1") {
                    check(
                        "event 1: Skybox block shows the tier description and a party of up to 6",
                        s.skybox?.title === "A room above it all, for up to 6" &&
                            /parking for two cars/i.test(s.skybox?.copy ?? ""),
                        s.skybox,
                    );
                    check(
                        "event 1: wristband list is the tier benefits, not-included is the event field",
                        s.lists.included.length >= 4 && s.lists.notIncluded.length === 4,
                        s.lists,
                    );
                    check(
                        "event 1: the sold-out Gold row says SOLD OUT with no action",
                        s.rows.some(
                            (r) => /gold/i.test(r.name) && /sold out/i.test(r.meta) && !r.action,
                        ),
                        s.rows,
                    );
                }
            }
            return { ok: checks.every((c) => c.ok), checks, files };
        },
    };

    // ---------- real API ----------

    const realVip = {
        about: "Real API only (up --mocks off, local server): GET /events and /events/:id answer as the contract says (draft and bad id 404); /vip lists the seeded WAKAS with its VIP price; the VIP page, its row and the tickets page show the same TIER n as the API sortOrder; the hold line says 30 min and POST /holds for 1 VIP ticket answers 201 holdMinutes 30, then DELETE is 204; no write is sent from the three screens except the hold made by Continue.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const users = realUsers(state.runtime.serverDir);
            await signIn(page, "customer", users);
            await go(page, "/");
            // Record what OUR page sends over XHR (axios): method and path only.
            await page.run(`(() => {
                if (window.__vipXhr) return true;
                window.__vipXhr = [];
                const open = XMLHttpRequest.prototype.open;
                XMLHttpRequest.prototype.open = function (method, url) {
                    window.__vipXhr.push({ method: String(method).toUpperCase(), url: String(url).split("?")[0] });
                    return open.apply(this, arguments);
                };
                return true;
            })()`);
            const sent = () => page.run(`window.__vipXhr.slice()`);
            const call = (method, path, { csrf } = {}) =>
                page.run(`fetch("/api${path}", {
                    method: ${JSON.stringify(method)},
                    credentials: "include",
                    headers: {
                        ${method === "POST" ? '"Content-Type": "application/json",' : ""}
                        ${csrf ? `"X-CSRF-Token": ${JSON.stringify(csrf)},` : ""}
                    },
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);
            const post = (path, csrf, body) =>
                page.run(`fetch("/api${path}", {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json", "X-CSRF-Token": ${JSON.stringify(csrf)} },
                    body: ${JSON.stringify(JSON.stringify(body))},
                }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);

            // --- the API, as the page sees it ---
            const list = await call("GET", "/events");
            check(
                "GET /events is 200 and an array",
                list.status === 200 && Array.isArray(list.body),
                {
                    status: list.status,
                    count: list.body?.length,
                },
            );
            const buyable = (e) =>
                e.status !== "cancelled" &&
                (e.tiers ?? []).some((t) => t.vip && !t.onRequest && Number.isFinite(t.price));
            const wakas = (list.body ?? []).find(
                (e) => e.title === "WAKAS AT SIMULA" && buyable(e),
            );
            check("the seeded WAKAS event has a buyable VIP tier", wakas, wakas?.id);
            if (!wakas) return { ok: false, checks };
            const detail = await call("GET", `/events/${wakas.id}`);
            const tier = (detail.body?.tiers ?? []).find((t) => t.vip && !t.onRequest);
            check(
                "GET /events/<WAKAS> is 200; its VIP tier has a positive sortOrder and a price",
                detail.status === 200 &&
                    Number.isInteger(tier?.sortOrder) &&
                    tier.sortOrder >= 1 &&
                    tier.price > 0,
                {
                    status: detail.status,
                    tier: tier && { name: tier.name, sortOrder: tier.sortOrder, price: tier.price },
                },
            );
            const skyboxApi = (detail.body?.tiers ?? []).find((t) => t.onRequest);
            check(
                "the Skybox arrives as vip true, onRequest true, price null",
                skyboxApi?.vip === true && skyboxApi.price === null,
                skyboxApi && {
                    vip: skyboxApi.vip,
                    onRequest: skyboxApi.onRequest,
                    price: skyboxApi.price,
                },
            );
            const draftId = `65f0${"0".repeat(16)}${(0x21).toString(16).padStart(4, "0")}`;
            for (const [name, id] of [
                ["a draft event id", draftId],
                ["a malformed id", "not-an-id"],
            ]) {
                const r = await call("GET", `/events/${id}`);
                check(
                    `GET /events/<${name}> is 404 { message }`,
                    r.status === 404 && Boolean(r.body?.message),
                    {
                        status: r.status,
                        message: r.body?.message,
                    },
                );
            }
            const N = tier?.sortOrder;
            const price = tier?.price;
            const money = `₱${price.toLocaleString("en-US")}`;

            // --- the screens ---
            await go(page, "/vip");
            const index = await page.run(
                `[...document.querySelectorAll("a.event-row")].map((a) => ({ href: a.getAttribute("href"), text: a.innerText.replace(/\\s+/g, " ") }))`,
            );
            files.push(...(await shot("real-vip-index")));
            const row = index.find((r) => r.href === `/events/${wakas.id}/vip`);
            const expectedFrom = Math.min(
                ...(detail.body.tiers ?? [])
                    .filter((t) => t.vip && !t.onRequest && Number.isFinite(t.price))
                    .map((t) => t.price),
            );
            check(
                "/vip lists WAKAS with the VIP standing price, not 0",
                row &&
                    row.text.includes(`₱${expectedFrom.toLocaleString("en-US")}`) &&
                    !index.some((r) => /₱\s*0\b/.test(r.text)),
                { row, expectedFrom },
            );
            const gaOnly = (list.body ?? []).filter((e) => !(e.tiers ?? []).some((t) => t.vip));
            check(
                "/vip leaves out every event with no VIP tier",
                gaOnly.every((e) => !index.some((r) => r.href === `/events/${e.id}/vip`)),
                { events: gaOnly.length },
            );

            const s = await readScreens(page, shot, files, wakas.id, "real-vip");
            check(
                `hero, its row and the tickets page all say ${N} (the API sortOrder)`,
                numberIn(s.hero, "tier") === N &&
                    numberIn(s.row, "tier") === N &&
                    numberIn(s.tickets, "tier") === N,
                { hero: s.hero, row: s.row, tickets: s.tickets, expected: N },
            );
            check("no screen says TIER 0", !/tier 0\b/.test(`${s.page1} ${s.page3}`));
            check("the VIP price on the tickets page is the API price", s.tickets.includes(money), {
                tickets: s.tickets,
                money,
            });
            check(
                "the wristband list is the tier benefits from the API",
                JSON.stringify(s.lists.included) === JSON.stringify(tier.benefits ?? []),
                { page: s.lists.included, api: tier.benefits },
            );
            check(
                "the Skybox block shows the API description (hidden when empty)",
                s.skybox
                    ? (skyboxApi?.description || null) === (s.skybox.copy || null)
                    : !skyboxApi,
                { page: s.skybox, api: skyboxApi?.description },
            );
            check("hold line says 30 min", /held for 30 min/i.test(s.held), s.held);
            noWaitlistOrMerch(check, "WAKAS", s);
            const soldOutRows = s.rows.filter((r) => /sold out/i.test(r.meta));
            check(
                soldOutRows.length
                    ? "sold-out rows show SOLD OUT only"
                    : "no sold-out tier in the seed: sold-out row not exercised (not checked)",
                soldOutRows.every((r) => !r.action),
                soldOutRows,
            );

            await go(page, `/events/${draftId}/vip`);
            const missing = await main(page);
            check(
                "a draft id on the VIP page says Event not found, with no Try again",
                missing.includes("event not found") &&
                    !(await page.run(`Boolean(document.querySelector(".state-error button"))`)),
            );
            files.push(...(await shot("real-vip-not-found")));

            // --- no write from the three screens ---
            const calls = await sent();
            const writes = calls.filter((c) => c.method !== "GET");
            check(
                "the three screens sent no POST, PUT or DELETE (only GET /events and /events/:id)",
                writes.length === 0 &&
                    calls.every((c) => /\/events(\/[^/]+)?$/.test(c.url) || /\/auth\//.test(c.url)),
                { writes, count: calls.length },
            );

            // --- the hold: direct, then through Continue ---
            const csrf = (await call("GET", "/auth/csrf")).body?.token;
            const hold = await post("/holds", csrf, {
                eventId: wakas.id,
                lines: [{ tierId: tier.id, qty: 1 }],
            });
            check(
                "POST /holds for 1 VIP ticket is 201 with holdMinutes 30",
                hold.status === 201 && hold.body?.hold?.holdMinutes === 30,
                { status: hold.status, holdMinutes: hold.body?.hold?.holdMinutes },
            );
            if (hold.status === 201) {
                const gone = await call("DELETE", `/holds/${hold.body.hold.id}`, { csrf });
                check(
                    "DELETE /holds/:id is 204 (stock is given back)",
                    gone.status === 204,
                    gone.status,
                );
            }

            await go(page, `/events/${wakas.id}/vip/tickets?tier=${tier.id}&qty=1`);
            const before = (await sent()).length;
            await click(page, button("Continue to payment"), "Continue to payment");
            await page.waitFor('[data-test="hold-time"]', 20000);
            const after = (await sent()).slice(before);
            const posts = after.filter((c) => c.method !== "GET");
            check(
                "Continue sends exactly one write: the hold (POST /holds)",
                posts.length === 1 && posts[0].method === "POST" && /\/holds$/.test(posts[0].url),
                posts,
            );
            const heldId = await page.run(`new URLSearchParams(location.search).get("hold")`);
            if (heldId) {
                const gone = await call("DELETE", `/holds/${heldId}`, { csrf });
                check(
                    "the hold made by Continue is given back (204)",
                    gone.status === 204,
                    gone.status,
                );
            }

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
                    'the "VIP night" story: the verify seed cannot write vipStory',
                    "a sold-out VIP tier: the seed cannot set sold counters",
                ],
            };
        },
    };

    return { vip: mockVip, "real-vip": realVip };
}
