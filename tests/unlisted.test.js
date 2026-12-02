import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const admin = mockUsers[1];
const ids = (items) => items.map((event) => event.id);

beforeEach(async () => {
    resetEnvironment();
    await api.post("/auth/sign-in", { email: admin.email, password: MOCK_PASSWORD });
});

describe("Unlisted events (EBS-21)", () => {
    it("are in listings, search and Home while public", async () => {
        expect(ids((await api.get("/events")).data)).toContain("1");
        expect(ids((await api.get("/events/search")).data.items)).toContain("1");
    });

    it("leave the listing, search and Home but their link still works", async () => {
        await api.patch("/admin/events/a1", { visibility: "unlisted" });

        expect(ids((await api.get("/events")).data)).not.toContain("1");
        const search = (await api.get("/events/search")).data;
        expect(ids(search.items)).not.toContain("1");
        expect(
            ids((await api.get("/events/search", { params: { q: "SB19" } })).data.items),
        ).not.toContain("1");
        expect(search.venues).not.toContain("SMDC Festival Grounds");

        const one = await api.get("/events/1");
        expect(one.status).toBe(200);
        expect(one.data.title).toContain("WAKAS AT SIMULA");
    });

    it("never show as the Home pick", async () => {
        await api.patch("/admin/events/a2", { visibility: "unlisted" });
        expect((await api.get("/events/pick")).data.event).toBeNull();
    });

    it("come back when set to Public again", async () => {
        await api.patch("/admin/events/a1", { visibility: "unlisted" });
        await api.patch("/admin/events/a1", { visibility: "public" });
        expect(ids((await api.get("/events")).data)).toContain("1");
    });
});
