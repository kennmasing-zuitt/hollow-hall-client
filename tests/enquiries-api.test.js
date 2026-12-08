import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
const body = {
    eventId: "1",
    tierId: "skybox",
    partySize: 6,
    occasion: "company",
    company: "Masing Studio",
    mobile: "0917 555 0142",
};
const status = async (promise) => {
    try {
        return (await promise).status;
    } catch (error) {
        return error.response?.status;
    }
};
const skybox = () => mockEvents.find((e) => e.id === "1").tiers.find((t) => t.id === "skybox");

beforeEach(resetEnvironment);

describe("POST /enquiries", () => {
    it("answers 401 when signed out", async () => {
        expect(await status(api.post("/enquiries", body))).toBe(401);
    });

    it("answers 201 with a reference like HHE-260418-0093", async () => {
        await signIn();
        const { status: code, data } = await api.post("/enquiries", body);
        expect(code).toBe(201);
        expect(data.enquiry.ref).toMatch(/^HHE-\d{6}-\d{4}$/);
        expect(data.enquiry.ref.endsWith("-0093")).toBe(true);
        expect(data.enquiry).toMatchObject({
            partySize: 6,
            occasion: "company",
            company: "Masing Studio",
            status: "new",
            tierName: "Skybox",
        });
    });

    it("counts up from one enquiry to the next", async () => {
        await signIn();
        await api.post("/enquiries", body);
        const { data } = await api.post("/enquiries", body);
        expect(data.enquiry.ref.endsWith("-0094")).toBe(true);
    });

    it("answers 404 for an unknown event and 409 for a normal tier", async () => {
        await signIn();
        expect(await status(api.post("/enquiries", { ...body, eventId: "nope" }))).toBe(404);
        expect(await status(api.post("/enquiries", { ...body, tierId: "ga" }))).toBe(409);
    });

    it("answers 422 for a bad party size, an unknown occasion or no mobile", async () => {
        await signIn();
        for (const bad of [
            { partySize: 0 },
            { partySize: 9 },
            { occasion: "fax" },
            { mobile: "" },
        ]) {
            let error;
            try {
                await api.post("/enquiries", { ...body, ...bad });
            } catch (e) {
                error = e;
            }
            expect(error.response.status).toBe(422);
            expect(Object.keys(error.response.data.errors)).toHaveLength(1);
        }
    });

    it("does not touch the tier, take a hold or take payment", async () => {
        await signIn();
        const before = JSON.stringify(skybox());
        await api.post("/enquiries", body);
        expect(JSON.stringify(skybox())).toBe(before);
        // No hold exists for the user: the enquiry made none.
        expect(await status(api.get("/holds/hold_none"))).toBe(404);
        expect(sessionStorage.getItem("hh-mock-holds")).toBeNull();
    });

    it("starts the numbering again after a reset", async () => {
        await signIn();
        await api.post("/enquiries", body);
        resetEnvironment();
        await signIn();
        const { data } = await api.post("/enquiries", body);
        expect(data.enquiry.ref.endsWith("-0093")).toBe(true);
    });
});
