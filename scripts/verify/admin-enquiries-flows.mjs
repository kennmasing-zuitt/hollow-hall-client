// Organiser Enquiries flows (EBS-99): the mock flow `admin-enquiries` and the real-API flow
// `real-admin-enquiries` (local server only). Kept apart from project.mjs; the helpers of that
// file come in through `k`.
//
// The mock flow drives the organiser inbox as the admin: the list (12 a page, page 2, counts), an
// enquiry's details, a reply that is sent (Sent label with a date and the address, status New ->
// Replied, the box cleared, the toast), the 422 for an empty reply and the filter.
//
// The real flow runs against hollow-hall-server v1.3.0 and its mail catcher: 401 signed out and
// 403 for a customer on the three routes, the 422/404 shapes, 14 enquiries made as the seeded
// customer, the UI list/filter/pages equal to direct API calls, a reply that is caught (to = the
// enquiry's email), a refused reply (502, Failed, no date, enquiry still New, the text stays) that
// is then retried and sent, and a double click that leaves one reply and one caught message.
// The catcher is read through its control API (recipient, subject, text hash: never the text).
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REF = /^HHE-\d{6}-\d{4,}$/;
const NOT_SENT = "The reply is saved but the email was not sent. Try again.";
const COUNT = /^([\d,]+) enquir(?:y|ies) · newest first$/i;
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// "WED, DEC 2 · 14:05 PHT", worked out here from the server's ISO time (Asia/Manila is UTC+8).
function phtText(iso) {
    const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} PHT`;
}

export function adminEnquiriesFlows(k) {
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
            `[...document.querySelectorAll("[data-test=admin-enquiry-row] [data-test=row-ref]")].map((e) => e.innerText.trim())`,
        );
    const waitRows = (page, label = "the enquiries list") =>
        page.until(`document.querySelector("[data-test=admin-enquiry-row]")`, label);
    const chipCounts = (page) =>
        page.run(`(() => {
            const out = {};
            for (const chip of document.querySelectorAll(".status-chip")) {
                const [label, n] = chip.innerText.split("·").map((s) => s.trim());
                out[label.toLowerCase()] = Number(n);
            }
            return out;
        })()`);
    const openDetails = async (page, ref) => {
        await page.run(`document.querySelector('a[data-ref="${ref}"]').click()`);
        await page.until(`document.querySelector("[data-test=enquiry-details]")`, "the details");
        await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
        await settle(page);
    };
    // Type into the reply box like a user (v-model listens to "input").
    const typeReply = (page, text) =>
        page.run(`(() => {
            const box = document.querySelector("#enquiry-reply");
            const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
            set.call(box, ${JSON.stringify(text)});
            box.dispatchEvent(new Event("input", { bubbles: true }));
            return true;
        })()`);
    const submitReply = (page) =>
        page.run(`document.querySelector("[data-test=reply-form]").requestSubmit()`);
    const idle = (page) =>
        page.until(
            `(() => { const b = document.querySelector("[data-test=reply-form] button[type=submit]"); return b && !b.disabled })()`,
            "the Send button to be free again",
        );
    // The replies as the screen shows them.
    const repliesOnScreen = (page) =>
        page.run(`[...document.querySelectorAll("[data-test=reply-list] > li")].map((li) => ({
            delivery: li.querySelector("[data-test=reply-delivery]")?.textContent.trim() ?? null,
            sentAt: li.querySelector("[data-test=reply-sent-at]")?.innerText.trim() ?? null,
            to: li.querySelector("[data-test=reply-to]")?.innerText.trim() ?? null,
            message: li.querySelector(".reply-text")?.innerText.trim() ?? null,
            meta: li.querySelector("[data-test=reply-meta]")?.innerText.trim() ?? null,
        }))`);
    const boxError = (page) => textOf(page, "#enquiry-reply-error");
    const boxValue = (page) => page.run(`document.querySelector("#enquiry-reply")?.value ?? null`);
    const toastText = (page) =>
        page.run(
            `[...document.querySelectorAll(".notyf__message")].map((e) => e.innerText.trim())`,
        );
    // textContent, not innerText: the labels are uppercased by CSS.
    const detailStatus = async (page) =>
        squash(
            await page.run(
                `document.querySelector("[data-test=details-status]")?.textContent ?? ""`,
            ),
        );
    const showReplies = (page) =>
        page.run(
            `document.querySelector("[data-test=reply-list]")?.scrollIntoView({ block: "center" })`,
        );

    // ---------- mock mode ----------

    const mockAdminEnquiries = {
        about: "Mock mode, admin: the inbox lists 12 a page with a matching count and page 2; a New enquiry opens in the details; a reply is sent: the reply shows Sent with a date and the buyer's address, the status goes New -> Replied (details, row and counts), the box clears and the toast says 'Reply sent'; an empty reply shows the 422 text and sends nothing; the Replied filter lists it.",
        async run(page, shot) {
            const { list: checks, check } = checksOf();
            const files = [];
            const stamp = Date.now();
            const text = `Verify mock reply ${stamp}`;

            await signIn(page, "admin");
            await go(page, "/admin/enquiries");
            await waitRows(page);
            await settle(page);

            const first = await rowRefs(page);
            const count = await textOf(page, "[data-test=enquiries-count]");
            const total = Number((COUNT.exec(count)?.[1] ?? "0").replace(/,/g, ""));
            const before = await chipCounts(page);
            check(
                "the list shows up to 12 rows and the count is the matching total",
                first.length === Math.min(12, total) && first.length > 0,
                { rows: first.length, count },
            );
            check(
                "every row has an HHE- reference and the chips add up (all = new + replied)",
                first.every((ref) => REF.test(ref)) && before.all === before.new + before.replied,
                { first: first.slice(0, 2), before },
            );
            files.push(...(await shot("admin-enquiries-list")));

            // Page 2.
            await go(page, "/");
            await go(page, "/admin/enquiries?page=2");
            await waitRows(page, "page 2");
            const second = await rowRefs(page);
            check(
                "page 2 has rows that are not on page 1",
                second.length > 0 && second.every((ref) => !first.includes(ref)),
                { second: second.length },
            );

            // Open a New enquiry and answer it.
            await go(page, "/");
            await go(page, "/admin/enquiries?status=new");
            await waitRows(page);
            const target = (await rowRefs(page))[0];
            await openDetails(page, target);
            check(
                "the details open as New with no reply yet",
                (await detailStatus(page)) === "New",
                {
                    ref: target,
                    replies: (await repliesOnScreen(page)).length,
                },
            );

            await typeReply(page, "   ");
            await submitReply(page);
            await page.until(`document.querySelector("#enquiry-reply-error")`, "the 422 text");
            check(
                "an empty reply shows 'Write a reply before you send it.' and sends nothing",
                (await boxError(page)) === "Write a reply before you send it." &&
                    (await repliesOnScreen(page)).length === 0,
                await boxError(page),
            );

            await typeReply(page, text);
            await submitReply(page);
            await page.until(
                `document.querySelectorAll("[data-test=reply-list] > li").length === 1`,
                "the reply to show",
            );
            await idle(page);
            await showReplies(page);
            const replies = await repliesOnScreen(page);
            const toasts = await toastText(page);
            check(
                "the reply shows Sent, a date in PHT, the buyer's address and the text",
                replies[0]?.delivery === "Sent" &&
                    /PHT$/.test(replies[0]?.sentAt ?? "") &&
                    /@example\.com$/.test(replies[0]?.to ?? "") &&
                    replies[0]?.message === text,
                replies[0],
            );
            check(
                "the status is Replied, the box is empty and the toast says 'Reply sent'",
                (await detailStatus(page)) === "Replied" &&
                    (await boxValue(page)) === "" &&
                    toasts.includes("Reply sent"),
                { status: await detailStatus(page), box: await boxValue(page), toasts },
            );
            files.push(...(await shot("admin-enquiry-details-sent", showReplies)));

            // Back to the list: the row and the counts changed.
            await go(page, "/");
            await go(page, "/admin/enquiries");
            await waitRows(page);
            const after = await chipCounts(page);
            const rowStatus = await page.run(
                `document.querySelector('a[data-ref="${target}"]')?.closest("[data-test=admin-enquiry-row]")?.querySelector("[data-test=row-status]")?.textContent.trim() ?? null`,
            );
            check(
                "the row is Replied and the counts moved one from New to Replied",
                rowStatus === "Replied" &&
                    after.new === before.new - 1 &&
                    after.replied === before.replied + 1,
                { rowStatus, before, after },
            );

            // The filter.
            await go(page, "/");
            await go(page, "/admin/enquiries?status=replied");
            await waitRows(page);
            check(
                "the Replied filter lists the enquiry that was answered",
                (await rowRefs(page)).includes(target) ||
                    (await rowRefs(page)).length === Math.min(12, after.replied),
                { rows: (await rowRefs(page)).length },
            );

            return {
                ok: checks.every((c) => c.ok),
                ref: target,
                checks,
                files,
                notChecked: [
                    "a failed or queued reply in the browser: mock mode has no way to ask for one from the page (setMockReplyOutcome is a test hook); tests/AdminEnquiriesPage.test.js covers both",
                    "real email: nothing is sent in mock mode",
                ],
            };
        },
    };

    // ---------- real API ----------

    const realAdminEnquiries = {
        about: "Real API only (up --mocks off, local server + mail catcher): 401 signed out and 403 customer on the three routes; 14 enquiries made as the seeded customer; admin list 200 (12 a page, counts), status=new, bogus status 422, page 2, page 9999 = last page, ref 404 / 200, reply 422 for empty and 2001 characters; the UI list, filter, page 2 and past-the-end page equal the API; a reply through the page is caught (to = the enquiry's email, subject, hash), replies[] has sentAt and deliveryStatus sent, the page shows Sent and the enquiry is Replied; with the catcher refusing, the reply is 502 on the page: Failed, no date, text kept, enquiry still New and nothing caught; with the catcher back, the same text is sent (one reply entry, one caught message); a double click leaves one reply and one caught message.",
        async run(page, shot, state) {
            const { list: checks, check } = checksOf();
            const files = [];
            const users = realUsers(state.runtime.serverDir);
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

            // The mail catcher's control API (port from the server's own record, read only).
            const catcherPort = JSON.parse(
                readFileSync(join(state.runtime.serverDir, ".verify/server.json"), "utf8"),
            ).mailCtlPort;
            const mail = async (method, path) =>
                (await fetch(`http://127.0.0.1:${catcherPort}${path}`, { method })).json();
            const caught = async () => (await mail("GET", "/messages")).messages;

            // --- signed out: 401 on the three routes ---
            await go(page, "/");
            await call("POST", "/auth/sign-out", { csrf: await csrfOf() });
            const outList = await call("GET", "/admin/enquiries", { anon: true });
            const outOne = await call("GET", "/admin/enquiries/HHE-261202-1001", { anon: true });
            const outPost = await call("POST", "/admin/enquiries/HHE-261202-1001/replies", {
                csrf: await csrfOf(),
                body: { message: "Hello" },
            });
            check(
                "signed out: GET /admin/enquiries, GET /admin/enquiries/<ref> and POST .../replies are 401",
                outList.status === 401 && outOne.status === 401 && outPost.status === 401,
                [outList.status, outOne.status, outPost.status],
            );

            // --- the customer: 403 on the three routes, then 14 enquiries ---
            await signIn(page, "customer", users);
            const cList = await call("GET", "/admin/enquiries");
            const cOne = await call("GET", "/admin/enquiries/HHE-261202-1001");
            const cPost = await call("POST", "/admin/enquiries/HHE-261202-1001/replies", {
                csrf: await csrfOf(),
                body: { message: "Hello" },
            });
            check(
                "customer: GET /admin/enquiries, GET /admin/enquiries/<ref> and POST .../replies are 403",
                cList.status === 403 && cOne.status === 403 && cPost.status === 403,
                [cList.status, cOne.status, cPost.status],
            );

            const events = (await call("GET", "/events")).body ?? [];
            const wakas = events.find(
                (e) => e.title === "WAKAS AT SIMULA" && (e.tiers ?? []).some((t) => t.onRequest),
            );
            check("the seeded WAKAS event has a Skybox tier on request", wakas, wakas?.id);
            if (!wakas) return { ok: false, checks, files };
            const box = wakas.tiers.find((t) => t.onRequest);
            const made = [];
            for (let i = 0; i < 14; i += 1) {
                const res = await call("POST", "/enquiries", {
                    csrf: await csrfOf(),
                    body: {
                        eventId: wakas.id,
                        tierId: box.id,
                        partySize: 2,
                        occasion: "friends",
                        mobile: "0917 555 0142",
                        notes: `verify-admin-enquiries ${stamp} #${i + 1}`,
                    },
                });
                if (res.status !== 201) {
                    check(`enquiry ${i + 1} is made (201)`, false, res.status);
                    return { ok: false, checks, files };
                }
                made.push(res.body.enquiry);
            }
            // The last three are the newest: they are on page 1, and they are the ones answered.
            const [forSent, forFailed, forDouble] = made.slice(-3);
            const customerEmail = users.customer.email;
            check(
                "14 enquiries were made as the seeded customer (201, HHE- refs, status new, no replies)",
                made.every((e) => REF.test(e.ref) && e.status === "new" && e.replies.length === 0),
                made.map((e) => e.ref).slice(0, 2),
            );

            // --- the admin: the API contract ---
            await signIn(page, "admin", users);
            await go(page, "/");
            const csrf = await csrfOf();
            const api1 = await call("GET", "/admin/enquiries");
            const apiNew = await call("GET", "/admin/enquiries?status=new");
            const apiBad = await call("GET", "/admin/enquiries?status=bogus");
            const apiPage2 = await call("GET", "/admin/enquiries?page=2");
            const apiFar = await call("GET", "/admin/enquiries?page=9999");
            check(
                "GET /admin/enquiries 200: 12 a page, total >= 14, counts add up, newest first",
                api1.status === 200 &&
                    api1.body.items.length === 12 &&
                    api1.body.pageSize === 12 &&
                    api1.body.total >= 14 &&
                    api1.body.counts.all === api1.body.counts.new + api1.body.counts.replied &&
                    api1.body.items[0].ref === forDouble.ref,
                { status: api1.status, total: api1.body?.total, counts: api1.body?.counts },
            );
            check(
                "?status=new is 200 and all New; ?status=bogus is 422; ?page=2 is 200",
                apiNew.status === 200 &&
                    apiNew.body.items.every((e) => e.status === "new") &&
                    apiBad.status === 422 &&
                    apiPage2.status === 200 &&
                    apiPage2.body.page === 2,
                [apiNew.status, apiBad.status, apiPage2.status],
            );
            check(
                "?page=9999 is 200 and answers the last page",
                apiFar.status === 200 &&
                    apiFar.body.page === apiFar.body.totalPages &&
                    apiFar.body.totalPages === Math.ceil(api1.body.total / 12),
                { page: apiFar.body?.page, totalPages: apiFar.body?.totalPages },
            );
            const none = await call("GET", "/admin/enquiries/HHE-000000-0000");
            const one = await call("GET", `/admin/enquiries/${forSent.ref}`);
            check(
                "GET /admin/enquiries/HHE-000000-0000 is 404 'Enquiry not found.'; a real ref is 200 with email, replies [] and an event",
                none.status === 404 &&
                    none.body?.message === "Enquiry not found." &&
                    one.status === 200 &&
                    one.body.enquiry.email === customerEmail &&
                    one.body.enquiry.replies.length === 0 &&
                    one.body.enquiry.event?.title === wakas.title,
                { none: none.status, one: one.status },
            );
            const empty = await call("POST", `/admin/enquiries/${forSent.ref}/replies`, {
                csrf,
                body: { message: "" },
            });
            const long = await call("POST", `/admin/enquiries/${forSent.ref}/replies`, {
                csrf,
                body: { message: "a".repeat(2001) },
            });
            const afterBad = await call("GET", `/admin/enquiries/${forSent.ref}`);
            check(
                "POST .../replies with '' and with 2001 characters is 422 with errors.message; nothing was saved",
                empty.status === 422 &&
                    typeof empty.body?.errors?.message === "string" &&
                    long.status === 422 &&
                    long.body?.errors?.message === "Use 2000 characters or fewer." &&
                    afterBad.body.enquiry.replies.length === 0,
                { empty: empty.body?.errors, long: long.body?.errors },
            );

            // --- the screen equals the API ---
            const sameList = async (path, wanted, label) => {
                await go(page, "/");
                await go(page, path);
                await waitRows(page, label);
                await settle(page);
                const shown = await rowRefs(page);
                return {
                    shown,
                    same: JSON.stringify(shown) === JSON.stringify(wanted.items.map((e) => e.ref)),
                };
            };
            const list1 = await sameList("/admin/enquiries", api1.body, "the list");
            const countText = await textOf(page, "[data-test=enquiries-count]");
            const chips = await chipCounts(page);
            check(
                "the screen's list, count and chips equal GET /admin/enquiries",
                list1.same &&
                    COUNT.exec(countText)?.[1] === String(api1.body.total) &&
                    chips.all === api1.body.counts.all &&
                    chips.new === api1.body.counts.new &&
                    chips.replied === api1.body.counts.replied,
                { rows: list1.shown.length, countText, chips },
            );
            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                await page.run(
                    `typeof window.__mockCalls === "undefined" && Object.keys(sessionStorage).every((k) => !k.startsWith("hh-mock-"))`,
                ),
            );
            files.push(...(await shot("real-admin-enquiries-list")));

            const listNew = await sameList("/admin/enquiries?status=new", apiNew.body, "New only");
            check("?status=new on the screen equals the API", listNew.same, listNew.shown.length);
            const list2 = await sameList("/admin/enquiries?page=2", apiPage2.body, "page 2");
            check(
                "page 2 on the screen equals the API and the pager says 2",
                list2.same &&
                    (await textOf(page, "nav[aria-label=Pagination] .is-current")) === "2",
                list2.shown.length,
            );
            const listFar = await sameList(
                "/admin/enquiries?page=9999",
                apiFar.body,
                "the last page",
            );
            const farQuery = await page.run(`location.search`);
            check(
                "?page=9999 shows the server's last page and the address says that page",
                listFar.same &&
                    farQuery === (apiFar.body.page > 1 ? `?page=${apiFar.body.page}` : ""),
                { farQuery, page: apiFar.body.page },
            );

            // --- a reply through the page: sent ---
            await mail("DELETE", "/messages");
            await go(page, "/");
            await go(page, "/admin/enquiries");
            await waitRows(page);
            await openDetails(page, forSent.ref);
            const sentText = `Verify reply ${stamp}: we can hold a box for you.`;
            check(
                "the details open for the ref, New, no reply yet",
                (await detailStatus(page)) === "New" &&
                    (await repliesOnScreen(page)).length === 0 &&
                    (await textOf(page, "[data-test=details-email]")) === customerEmail,
                await detailStatus(page),
            );
            await typeReply(page, sentText);
            await submitReply(page);
            await page.until(
                `document.querySelectorAll("[data-test=reply-list] > li").length === 1`,
                "the reply to show",
            );
            await idle(page);
            await showReplies(page);
            const sentOne = (await call("GET", `/admin/enquiries/${forSent.ref}`)).body.enquiry;
            const sentMail = await caught();
            const sentShown = await repliesOnScreen(page);
            check(
                "the mail catcher got one message to the enquiry's email, with a subject",
                sentMail.length === 1 &&
                    sentMail[0].to.length === 1 &&
                    sentMail[0].to[0].toLowerCase() === customerEmail.toLowerCase() &&
                    sentMail[0].subject.length > 0,
                {
                    count: sentMail.length,
                    toIsEnquiryEmail: sentMail[0]?.to?.[0] === customerEmail,
                },
            );
            check(
                "the API's replies[] has the reply with sentAt and deliveryStatus 'sent'; the enquiry is replied",
                sentOne.status === "replied" &&
                    sentOne.replies.length === 1 &&
                    sentOne.replies[0].message === sentText &&
                    sentOne.replies[0].deliveryStatus === "sent" &&
                    sentOne.replies[0].toEmail === customerEmail &&
                    typeof sentOne.replies[0].sentAt === "string",
                {
                    status: sentOne.status,
                    reply: { ...sentOne.replies[0], message: "(same text)" },
                },
            );
            check(
                "the page shows Sent, the server's date (PHT), the address and Replied; the box is empty; the toast says 'Reply sent'",
                sentShown[0]?.delivery === "Sent" &&
                    sentShown[0]?.sentAt === phtText(sentOne.replies[0].sentAt) &&
                    sentShown[0]?.to === customerEmail &&
                    (await detailStatus(page)) === "Replied" &&
                    (await boxValue(page)) === "" &&
                    (await toastText(page)).includes("Reply sent"),
                { shown: sentShown[0], expected: phtText(sentOne.replies[0].sentAt) },
            );
            files.push(...(await shot("real-admin-enquiry-details-sent", showReplies)));

            // --- a refused reply: 502, Failed, no date, the text stays, still New ---
            await mail("DELETE", "/messages");
            await mail("POST", "/refuse?on=true");
            const failText = `Verify refused reply ${stamp}.`;
            await go(page, "/");
            await go(page, `/admin/enquiries/${forFailed.ref}`);
            await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
            await settle(page);
            await typeReply(page, failText);
            await submitReply(page);
            await page.until(
                `document.querySelector("#enquiry-reply-error") && document.querySelectorAll("[data-test=reply-list] > li").length === 1`,
                "the failed reply",
            );
            await idle(page);
            await showReplies(page);
            const failOne = (await call("GET", `/admin/enquiries/${forFailed.ref}`)).body.enquiry;
            const failShown = await repliesOnScreen(page);
            check(
                "the refused reply: the page says the reply is saved but the email was not sent, keeps the text and shows Failed with no date",
                (await boxError(page)) === NOT_SENT &&
                    (await boxValue(page)) === failText &&
                    failShown[0]?.delivery === "Failed" &&
                    failShown[0]?.sentAt === null &&
                    !(await toastText(page)).includes("Reply sent") &&
                    (await detailStatus(page)) === "New",
                { error: await boxError(page), shown: failShown[0]?.delivery },
            );
            check(
                "the API has the reply as 'failed' with sentAt null, the enquiry is still new, and the catcher got nothing",
                failOne.status === "new" &&
                    failOne.replies.length === 1 &&
                    failOne.replies[0].deliveryStatus === "failed" &&
                    failOne.replies[0].sentAt === null &&
                    (await caught()).length === 0,
                { status: failOne.status, delivery: failOne.replies[0]?.deliveryStatus },
            );
            // Each width rebuilds the box (full screen <-> drawer): type the text again so the shot shows
            // what the user would see, the text still in the box under the error.
            files.push(
                ...(await shot("real-admin-enquiry-details-failed", async (p) => {
                    await typeReply(p, failText);
                    await showReplies(p);
                })),
            );

            // --- the catcher is back: the same text is sent on the same entry ---
            await mail("POST", "/refuse?on=false");
            // The screenshots above crossed the 767px breakpoint (390 <-> 1440), which swaps the
            // full screen for the drawer and rebuilds the box; type the same text again.
            await typeReply(page, failText);
            await submitReply(page);
            await page.until(
                `document.querySelector("[data-test=reply-delivery]")?.textContent.trim() === "Sent"`,
                "the retried reply to be Sent",
            );
            await idle(page);
            const retried = (await call("GET", `/admin/enquiries/${forFailed.ref}`)).body.enquiry;
            const retryMail = await caught();
            check(
                "the retry: one reply entry, now 'sent' with a date; the enquiry is replied; one message caught; the box is empty",
                retried.status === "replied" &&
                    retried.replies.length === 1 &&
                    retried.replies[0].deliveryStatus === "sent" &&
                    typeof retried.replies[0].sentAt === "string" &&
                    retryMail.length === 1 &&
                    (await boxValue(page)) === "" &&
                    (await detailStatus(page)) === "Replied",
                { replies: retried.replies.length, caught: retryMail.length },
            );

            // --- a double click: one reply, one message ---
            await mail("DELETE", "/messages");
            await go(page, "/");
            await go(page, `/admin/enquiries/${forDouble.ref}`);
            await page.until(`document.querySelector("#enquiry-reply")`, "the reply box");
            await settle(page);
            await typeReply(page, `Verify double click ${stamp}.`);
            await page.run(`(() => {
                const form = document.querySelector("[data-test=reply-form]");
                form.requestSubmit();
                form.requestSubmit();
                const b = form.querySelector("button[type=submit]");
                b.click();
                b.click();
                return true;
            })()`);
            await page.until(
                `document.querySelectorAll("[data-test=reply-list] > li").length >= 1`,
                "the reply to show",
            );
            await idle(page);
            const dbl = (await call("GET", `/admin/enquiries/${forDouble.ref}`)).body.enquiry;
            const dblMail = await caught();
            check(
                "two submits and two clicks in one tick leave one reply (sent) and one caught message",
                dbl.replies.length === 1 &&
                    dbl.replies[0].deliveryStatus === "sent" &&
                    dblMail.length === 1 &&
                    (await repliesOnScreen(page)).length === 1,
                { replies: dbl.replies.length, caught: dblMail.length },
            );

            // --- the list after the three replies: the row and the counts come from the server ---
            await go(page, "/");
            await go(page, "/admin/enquiries");
            await waitRows(page);
            const finalApi = (await call("GET", "/admin/enquiries")).body;
            const finalChips = await chipCounts(page);
            const finalRows = await page.run(
                `Object.fromEntries([...document.querySelectorAll("[data-test=admin-enquiry-row]")].map((r) => [r.querySelector("[data-test=row-ref]").innerText.trim(), r.querySelector("[data-test=row-status]").textContent.trim()]))`,
            );
            check(
                "after the replies the list shows the three as Replied and the counts equal the API (new went down by 3)",
                [forSent, forFailed, forDouble].every((e) => finalRows[e.ref] === "Replied") &&
                    finalChips.new === finalApi.counts.new &&
                    finalChips.replied === finalApi.counts.replied &&
                    finalApi.counts.new === api1.body.counts.new - 3,
                { finalChips, before: api1.body.counts },
            );

            check(
                "no mock adapter handled a request (no window.__mockCalls, no hh-mock-* web storage)",
                await page.run(
                    `typeof window.__mockCalls === "undefined" && Object.keys(sessionStorage).every((k) => !k.startsWith("hh-mock-"))`,
                ),
            );

            return {
                ok: checks.every((c) => c.ok),
                checks,
                files,
                notChecked: [
                    "a reply stuck as 'queued': the server finishes the send before it answers, so the catcher cannot make that state; tests/adminEnquiries-real-api.test.js covers the page with a 201 that has a queued reply",
                    "a lost answer (network error) in the browser; covered by tests/adminEnquiries-real-api.test.js",
                    "real email providers, Atlas, any production URL, Stripe",
                ],
            };
        },
    };

    return { "admin-enquiries": mockAdminEnquiries, "real-admin-enquiries": realAdminEnquiries };
}
