import { AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockAdapter } from "../src/mocks/adapter.js";
import { createBooking, failNextRefund, reloadBookingsFromStorage } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const REFUND_MS = 5000;
const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const signInAdmin = () => signIn(mockUsers[1]);
const list = async (params = {}) =>
    (await api.get("/admin/refunds", { params, validateStatus: () => true })).data;
const retry = (ref, body) =>
    api.post(`/admin/refunds/${ref}/retry`, body, { validateStatus: () => true });
const row = async (ref) => (await list()).items.find((item) => item.ref === ref);

const FAILED = "HHB-260418-0611"; // buyer_cancel, failed
const PENDING_SEED = "HHB-261120-0868"; // late_payment, pending
const REFUNDED = "HHB-260418-0520";

// Cancelled bookings with a refund, to go past one page.
function addRefunds(count) {
    for (let i = 0; i < count; i += 1) {
        createBooking({
            hold: { event: { id: "1" }, tier: { id: "ga" }, qty: 1 },
            userId: mockUsers[0].id,
            status: "cancelled",
        });
    }
}

beforeEach(() => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T04:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("GET /admin/refunds", () => {
    it("answers 401 when signed out and 403 to a customer", async () => {
        expect((await api.get("/admin/refunds", { validateStatus: () => true })).status).toBe(401);
        await signIn(mockUsers[0]);
        expect((await api.get("/admin/refunds", { validateStatus: () => true })).status).toBe(403);
        expect((await retry(FAILED)).status).toBe(403);
    });

    it("lists each refund with reference, amount, reason, status and date", async () => {
        await signInAdmin();
        const data = await list();
        expect(data).toMatchObject({ page: 1, pageSize: 12, total: 9, totalPages: 1 });
        const item = await row(FAILED);
        expect(item).toEqual({
            ref: FAILED,
            name: "Gabe Flores",
            event: { id: "4", title: expect.any(String) },
            amount: expect.any(Number),
            paid: expect.any(Number),
            reason: "buyer_cancel",
            status: "failed",
            updatedAt: expect.any(String),
            attempts: 1,
        });
        expect(item.amount).toBe(item.paid);
        expect(item).not.toHaveProperty("refundAt");
        expect(item).not.toHaveProperty("failRefund");
    });

    it("has every status and every reason in the seeds", async () => {
        await signInAdmin();
        const { items } = await list();
        const pairs = new Set(items.map((item) => `${item.reason}:${item.status}`));
        for (const reason of ["event_cancelled", "late_payment"]) {
            for (const status of ["pending", "refunded", "failed"]) {
                if (reason === "late_payment" && status === "refunded") continue;
                if (reason === "event_cancelled" && status === "pending") continue;
                expect(pairs.has(`${reason}:${status}`)).toBe(true);
            }
        }
        expect(items.map((item) => item.reason)).toContain("buyer_cancel");
        for (const status of ["pending", "refunded", "failed"]) {
            expect(items.map((item) => item.status)).toContain(status);
        }
    });

    it("shows the newest update first", async () => {
        await signInAdmin();
        const times = (await list()).items.map((item) => Date.parse(item.updatedAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
    });

    it("filters by status and counts every status", async () => {
        await signInAdmin();
        const all = await list();
        expect(all.counts).toEqual({ all: 9, pending: 2, refunded: 4, failed: 3 });
        for (const status of ["pending", "refunded", "failed"]) {
            const found = await list({ status });
            expect(found.total).toBe(all.counts[status]);
            expect(found.items.every((item) => item.status === status)).toBe(true);
            // The counts do not change with the filter.
            expect(found.counts).toEqual(all.counts);
        }
    });

    it("answers 422 with the server's sentences for a bad status or page", async () => {
        await signInAdmin();
        const ask = (params) => api.get("/admin/refunds", { params, validateStatus: () => true });
        const bad = await ask({ status: "nope" });
        expect(bad.status).toBe(422);
        expect(bad.data).toEqual({
            message: "Check the highlighted fields.",
            errors: { status: "Choose a valid status." },
        });
        expect((await ask({ page: 0 })).data.errors).toEqual({ page: "Page must be 1 or more." });
        expect((await ask({ page: "x" })).data.errors).toEqual({
            page: "Page must be a whole number.",
        });
        expect((await ask({ page: 1.5 })).data.errors).toEqual({
            page: "Page must be a whole number.",
        });
        expect((await ask({ page: 100001 })).data.errors).toEqual({ page: "Page is too large." });
        expect((await ask({ status: "nope", page: 0 })).data.errors).toEqual({
            status: "Choose a valid status.",
            page: "Page must be 1 or more.",
        });
    });

    it("treats an empty status or page as not set", async () => {
        await signInAdmin();
        const found = await list({ status: "", page: "" });
        expect(found).toMatchObject({ page: 1, total: 9 });
    });

    it("gives 12 a page", async () => {
        await signInAdmin();
        addRefunds(14); // 9 + 14 = 23
        const first = await list();
        expect(first).toMatchObject({ pageSize: 12, total: 23, totalPages: 2 });
        expect(first.items).toHaveLength(12);
        expect((await list({ page: 2 })).items).toHaveLength(11);
        expect((await list({ page: 99 })).page).toBe(2);
        expect((await list({ page: 9 })).items).toHaveLength(11); // past the end = last page
    });
});

describe("POST /admin/refunds/:ref/retry", () => {
    it("needs the CSRF token", async () => {
        await signInAdmin();
        // The client always adds the token, so ask the mock server directly with a wrong one.
        const result = await mockAdapter({
            method: "post",
            url: `/admin/refunds/${FAILED}/retry`,
            headers: new AxiosHeaders({ "X-CSRF-Token": "wrong" }),
            validateStatus: () => true,
        });
        expect(result.status).toBe(403);
        expect((await row(FAILED)).status).toBe("failed");
    });

    it("answers 404 for an unknown booking or one with no refund", async () => {
        await signInAdmin();
        expect((await retry("HHB-000000-0000")).status).toBe(404);
        expect((await retry("HHB-260418-0731")).status).toBe(404); // confirmed, no refund
    });

    it("answers 409 not_failed unless the refund failed", async () => {
        await signInAdmin();
        for (const ref of [PENDING_SEED, REFUNDED]) {
            const result = await retry(ref);
            expect(result.status).toBe(409);
            expect(result.data.code).toBe("not_failed");
        }
        expect((await row(REFUNDED)).attempts).toBe(1);
    });

    it("sends a failed refund back to pending with one more attempt", async () => {
        await signInAdmin();
        const before = await row(FAILED);
        const result = await retry(FAILED);
        expect(result.status).toBe(200);
        expect(result.data.refund).toMatchObject({
            ref: FAILED,
            status: "pending",
            amount: before.amount,
            attempts: 2,
        });
        expect((await row(FAILED)).status).toBe("pending");
        expect((await list()).counts).toMatchObject({ pending: 3, failed: 2 });
        // A second retry while it is pending is refused.
        expect((await retry(FAILED)).status).toBe(409);
    });

    it("ignores an amount sent in the body", async () => {
        await signInAdmin();
        const before = await row(FAILED);
        const result = await retry(FAILED, { amount: before.paid * 10 });
        expect(result.status).toBe(200);
        expect(result.data.refund.amount).toBe(before.amount);
        expect((await row(FAILED)).amount).toBe(before.amount);
        expect((await row(FAILED)).amount).toBeLessThanOrEqual(before.paid);
    });

    it("answers 409 over_paid when the refund is more than was paid", async () => {
        await signInAdmin();
        // Tamper with the stored mock bookings, the way a bad record would look.
        await list(); // the mock loads its seeds
        failNextRefund(FAILED); // saves the bookings to storage (the refund is already failed)
        const bookings = JSON.parse(sessionStorage.getItem("hh-mock-bookings"));
        const booking = bookings.find((b) => b.ref === FAILED);
        booking.refund.amount = booking.total + 500;
        sessionStorage.setItem("hh-mock-bookings", JSON.stringify(bookings));
        reloadBookingsFromStorage();

        const result = await retry(FAILED);
        expect(result.status).toBe(409);
        expect(result.data.code).toBe("over_paid");
        expect((await row(FAILED)).status).toBe("failed");
    });

    it("shows refunded only after the provider clock passes", async () => {
        await signInAdmin();
        await retry(FAILED);
        vi.setSystemTime(Date.now() + REFUND_MS - 1);
        expect((await row(FAILED)).status).toBe("pending");
        vi.setSystemTime(Date.now() + 1);
        const done = await row(FAILED);
        expect(done.status).toBe("refunded");
        expect(done.attempts).toBe(2);
        expect((await list()).counts).toMatchObject({ refunded: 5, failed: 2 });
        // Nothing to retry any more.
        expect((await retry(FAILED)).status).toBe(409);
    });

    it("shows failed again when the provider fails it", async () => {
        await signInAdmin();
        await retry(FAILED);
        failNextRefund(FAILED);
        vi.setSystemTime(Date.now() + REFUND_MS);
        const again = await row(FAILED);
        expect(again.status).toBe("failed");
        expect(again.attempts).toBe(2);
        // And it can be retried once more.
        const second = await retry(FAILED);
        expect(second.status).toBe(200);
        expect(second.data.refund.attempts).toBe(3);
    });

    it("never writes refunded by itself", async () => {
        await signInAdmin();
        await retry(FAILED);
        // Many reads at the same moment never move it past pending.
        for (let i = 0; i < 3; i += 1) expect((await row(FAILED)).status).toBe("pending");
    });
});
