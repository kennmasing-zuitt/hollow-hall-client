import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { manilaYYMMDD } from "../src/mocks/refs.js";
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

    it("answers 201 with the date made in the reference and the stored mobile", async () => {
        await signIn();
        const { status: code, data } = await api.post("/enquiries", body);
        expect(code).toBe(201);
        expect(data.enquiry.ref).toMatch(/^HHE-\d{6}-\d{4,}$/);
        expect(data.enquiry.ref.slice(4, 10)).toBe(manilaYYMMDD(new Date()));
        expect(data.enquiry).toMatchObject({
            partySize: 6,
            occasion: "company",
            company: "Masing Studio",
            mobile: "+639175550142",
            notes: "",
            status: "new",
            tierName: "Skybox",
            replies: [],
        });
    });

    it("stores blank company and notes as empty text", async () => {
        await signIn();
        const { data } = await api.post("/enquiries", { ...body, company: "  ", notes: undefined });
        expect(data.enquiry).toMatchObject({ company: "", notes: "" });
    });

    it("counts up from one enquiry to the next, never reusing a reference", async () => {
        await signIn();
        const first = (await api.post("/enquiries", body)).data.enquiry.ref;
        const second = (await api.post("/enquiries", body)).data.enquiry.ref;
        expect(Number(second.split("-")[2])).toBe(Number(first.split("-")[2]) + 1);
    });

    it("answers 422 with the server's message when the party is over the box size", async () => {
        await signIn();
        let error;
        try {
            await api.post("/enquiries", { ...body, partySize: 7 });
        } catch (e) {
            error = e;
        }
        expect(error.response.status).toBe(422);
        expect(error.response.data.errors.partySize).toBe("Choose between 1 and 6 guests.");
    });

    it("says the server's text for a bad mobile number", async () => {
        await signIn();
        let error;
        try {
            await api.post("/enquiries", { ...body, mobile: "+1 202 555 0142" });
        } catch (e) {
            error = e;
        }
        expect(error.response.data.errors.mobile).toBe(
            "Enter a Philippine mobile number, for example 0917 555 0142.",
        );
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

    it("forgets the new enquiries after a reset", async () => {
        await signIn();
        const first = (await api.post("/enquiries", body)).data.enquiry.ref;
        resetEnvironment();
        await signIn();
        const again = (await api.post("/enquiries", body)).data.enquiry.ref;
        expect(again).toBe(first);
    });
});
