import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { setMockReplyOutcome } from "../src/mocks/enquiries.js";
import { REPLY_MAX } from "../src/mods/admin-enquiries/lib/adminEnquiries.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const signInAdmin = () => signIn(mockUsers[1]);
const any = { validateStatus: () => true };
const list = async (params = {}) => (await api.get("/admin/enquiries", { params, ...any })).data;
const refs = (data) => data.items.map((item) => item.ref);

beforeEach(resetEnvironment);

describe("admin enquiry routes: who may call them", () => {
    it("answers 401 when signed out", async () => {
        expect((await api.get("/admin/enquiries", any)).status).toBe(401);
        expect((await api.get("/admin/enquiries/HHE-1", any)).status).toBe(401);
        expect(
            (await api.post("/admin/enquiries/HHE-1/replies", { message: "x" }, any)).status,
        ).toBe(401);
    });

    it("answers 403 to a customer", async () => {
        await signIn(mockUsers[0]);
        expect((await api.get("/admin/enquiries", any)).status).toBe(403);
        expect((await api.get("/admin/enquiries/HHE-1", any)).status).toBe(403);
        expect(
            (await api.post("/admin/enquiries/HHE-1/replies", { message: "x" }, any)).status,
        ).toBe(403);
    });
});

describe("GET /admin/enquiries", () => {
    it("lists 12 a page, newest first, with the counts", async () => {
        await signInAdmin();
        const first = await list();
        expect(first).toMatchObject({ page: 1, pageSize: 12, total: 14, totalPages: 2 });
        expect(first.items).toHaveLength(12);
        const second = await list({ page: 2 });
        expect(second.items).toHaveLength(2);

        const all = [...first.items, ...second.items];
        const times = all.map((item) => Date.parse(item.createdAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
        expect(new Set(refs({ items: all })).size).toBe(14);

        const { counts } = first;
        expect(counts.all).toBe(14);
        expect(counts.new + counts.replied).toBe(14);
        expect(counts.new).toBe(all.filter((item) => item.status === "new").length);
        expect(counts.new).toBeGreaterThan(0);
        expect(counts.replied).toBeGreaterThan(0);
    });

    it("gives each item the fields the page needs", async () => {
        await signInAdmin();
        const [item] = (await list()).items;
        expect(item.ref).toMatch(/^HHE-\d{6}-00(79|8\d|9[0-2])$/);
        expect(item).toMatchObject({
            name: "Ana Reyes",
            partySize: 6,
            status: "new",
            tierName: "Skybox",
            event: { id: "1", title: "WAKAS AT SIMULA" },
        });
        expect(item.event.startsAt).toBeTruthy();
        expect(item.createdAt).toBeTruthy();
    });

    it("filters by status and ignores a bad status", async () => {
        await signInAdmin();
        const news = await list({ status: "new" });
        const replied = await list({ status: "replied" });
        expect(news.total).toBe(news.counts.new);
        expect(replied.total).toBe(replied.counts.replied);
        expect(news.items.every((item) => item.status === "new")).toBe(true);
        expect(replied.items.every((item) => item.status === "replied")).toBe(true);
        // The counts do not change with the filter.
        expect(news.counts).toEqual(replied.counts);
        expect((await list({ status: "nope" })).total).toBe(14);
    });

    it("keeps the page inside the range", async () => {
        await signInAdmin();
        expect((await list({ page: 99 })).page).toBe(2);
        expect((await list({ page: "x" })).page).toBe(1);
    });
});

describe("GET /admin/enquiries/:ref", () => {
    it("returns the notes, contact details and replies", async () => {
        await signInAdmin();
        const { items } = await list();
        const { data } = await api.get(`/admin/enquiries/${items[0].ref}`);
        expect(data.enquiry).toMatchObject({
            ref: items[0].ref,
            name: "Ana Reyes",
            email: "ana.reyes@example.com",
            occasion: "friends",
            company: "",
            mobile: "",
            replies: [],
        });
        expect(data.enquiry.notes).toContain("Birthday");

        const replied = (await list({ status: "replied" })).items[0];
        const one = (await api.get(`/admin/enquiries/${replied.ref}`)).data.enquiry;
        expect(one.replies).toHaveLength(1);
        expect(one.replies[0]).toMatchObject({ by: "Hollow Hall Admin" });
    });

    it("answers 404 for a reference that does not exist", async () => {
        await signInAdmin();
        expect((await api.get("/admin/enquiries/HHE-000000-0000", any)).status).toBe(404);
    });
});

describe("POST /admin/enquiries/:ref/replies", () => {
    const reply = (ref, message) => api.post(`/admin/enquiries/${ref}/replies`, { message }, any);

    it("answers 404 for an unknown reference", async () => {
        await signInAdmin();
        expect((await reply("HHE-000000-0000", "Hello")).status).toBe(404);
    });

    it("answers 422 for an empty or too long reply and changes nothing", async () => {
        await signInAdmin();
        const { ref } = (await list({ status: "new" })).items[0];
        for (const message of ["", "   ", "a".repeat(REPLY_MAX + 1)]) {
            const res = await reply(ref, message);
            expect(res.status).toBe(422);
            expect(res.data.errors.message).toBeTruthy();
        }
        const one = (await api.get(`/admin/enquiries/${ref}`)).data.enquiry;
        expect(one).toMatchObject({ status: "new", replies: [] });
    });

    it("answers 201, sets Replied, adds the reply and the list shows it", async () => {
        await signInAdmin();
        const before = await list();
        const { ref } = (await list({ status: "new" })).items[0];

        const res = await reply(ref, "  We can hold a box for you.  ");
        expect(res.status).toBe(201);
        expect(res.data.enquiry.status).toBe("replied");
        expect(res.data.enquiry.replies.at(-1)).toMatchObject({
            message: "We can hold a box for you.",
            by: "Hollow Hall Admin",
        });
        expect(Number.isNaN(Date.parse(res.data.enquiry.replies.at(-1).sentAt))).toBe(false);
        expect(res.data.enquiry.replies.at(-1)).toMatchObject({
            deliveryStatus: "sent",
            toEmail: "ana.reyes@example.com",
        });

        const one = (await api.get(`/admin/enquiries/${ref}`)).data.enquiry;
        expect(one.status).toBe("replied");

        const after = await list();
        expect(after.items.find((item) => item.ref === ref).status).toBe("replied");
        expect(after.counts.new).toBe(before.counts.new - 1);
        expect(after.counts.replied).toBe(before.counts.replied + 1);
    });
});

describe("a reply and its delivery (v1.3.0)", () => {
    const reply = (ref, message) => api.post(`/admin/enquiries/${ref}/replies`, { message }, any);
    const read = async (ref) => (await api.get(`/admin/enquiries/${ref}`)).data.enquiry;

    it("seeded replies are sent and carry the buyer's address", async () => {
        await signInAdmin();
        const seeded = (await list({ status: "replied" })).items[0];
        expect(seeded.replies[0]).toMatchObject({
            deliveryStatus: "sent",
            toEmail: seeded.email,
        });
        expect(Number.isNaN(Date.parse(seeded.replies[0].sentAt))).toBe(false);
    });

    it("a failed send is a 502, saved as failed with no date, and the enquiry stays New", async () => {
        await signInAdmin();
        const { ref } = (await list({ status: "new" })).items[0];
        setMockReplyOutcome("failed");
        const res = await reply(ref, "No mail");
        expect(res.status).toBe(502);
        expect(res.data).toEqual({
            message: "The reply is saved but the email was not sent. Try again.",
        });
        const one = await read(ref);
        expect(one.status).toBe("new");
        expect(one.replies).toHaveLength(1);
        expect(one.replies[0]).toMatchObject({ deliveryStatus: "failed", sentAt: null });

        // The same text again, mail back: the failed entry is the one that becomes sent.
        setMockReplyOutcome("sent");
        expect((await reply(ref, "No mail")).status).toBe(201);
        const again = await read(ref);
        expect(again.status).toBe("replied");
        expect(again.replies).toHaveLength(1);
        expect(again.replies[0].deliveryStatus).toBe("sent");
        expect(again.replies[0].sentAt).not.toBeNull();
    });

    it("a queued reply has no date and does not make the enquiry Replied", async () => {
        await signInAdmin();
        const { ref } = (await list({ status: "new" })).items[0];
        setMockReplyOutcome("queued");
        const res = await reply(ref, "Wait");
        expect(res.status).toBe(201);
        expect(res.data.enquiry.status).toBe("new");
        expect(res.data.enquiry.replies[0]).toMatchObject({
            deliveryStatus: "queued",
            sentAt: null,
        });
        // The same text while it is queued is 409.
        expect((await reply(ref, "Wait")).status).toBe(409);
    });

    it("the same text already sent is answered again with no second reply", async () => {
        await signInAdmin();
        const { ref } = (await list({ status: "new" })).items[0];
        expect((await reply(ref, "Once")).status).toBe(201);
        expect((await reply(ref, "Once")).status).toBe(201);
        expect((await read(ref)).replies).toHaveLength(1);
    });
});

describe("enquiries from buyers reach the inbox", () => {
    it("shows a new enquiry as New with the buyer's name, and a ref of the day made", async () => {
        await signIn(mockUsers[0]);
        const sent = await api.post("/enquiries", {
            eventId: "1",
            tierId: "skybox",
            partySize: 4,
            occasion: "friends",
            mobile: "0917 555 0142",
            notes: "Near the stage please.",
        });
        expect(sent.data.enquiry.ref).toMatch(/^HHE-\d{6}-\d{4,}$/);
        await api.post("/auth/sign-out");
        await signInAdmin();

        const data = await list();
        expect(data.total).toBe(15);
        expect(data.counts.new).toBeGreaterThan(0);
        const found = data.items.find((item) => item.ref === sent.data.enquiry.ref);
        expect(found).toMatchObject({ status: "new", name: "Kenneth Masing", partySize: 4 });
        // It is the newest, so it comes first.
        expect(data.items[0].ref).toBe(sent.data.enquiry.ref);
    });
});
