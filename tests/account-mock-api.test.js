import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

// Mock mode answers like hollow-hall-server v1.3.0 (EBS-89): the account module.
const call = (method, url, data) => api.request({ method, url, data, validateStatus: () => true });
const MB = 1024 * 1024;

async function signIn() {
    await api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
}
const form = (file) => {
    const body = new FormData();
    if (file) body.append("photo", file);
    return body;
};
const sized = (name, type, size) => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};
const names = { firstName: "Kenneth", lastName: "Masing" };

beforeEach(async () => {
    resetEnvironment();
    await signIn();
});

describe("mock GET /account/profile", () => {
    it("sends the profile with the mobile in its stored form", async () => {
        const { status, data } = await call("get", "/account/profile");
        expect(status).toBe(200);
        expect(Object.keys(data.profile).sort()).toEqual(
            ["city", "email", "firstName", "lastName", "memberSince", "mobile"].sort(),
        );
        expect(data.profile.mobile).toBe("+639175550142");
    });

    it("needs a session", async () => {
        await api.post("/auth/sign-out");
        expect((await call("get", "/account/profile")).status).toBe(401);
    });
});

describe("mock PATCH /account/profile", () => {
    it("stores a 09 number as +639 and recomputes the name", async () => {
        const { status, data } = await call("patch", "/account/profile", {
            firstName: " Ken ",
            lastName: "Masing",
            mobile: "0918 555 0199",
            city: " Taguig ",
        });
        expect(status).toBe(200);
        expect(data.profile).toMatchObject({
            firstName: "Ken",
            mobile: "+639185550199",
            city: "Taguig",
        });
        expect(data.user).toMatchObject({ name: "Ken Masing", email: mockUsers[0].email });
        expect((await call("get", "/account/profile")).data.profile.mobile).toBe("+639185550199");
    });

    it("clears mobile and city with an empty string, and leaves omitted keys alone", async () => {
        let { data } = await call("patch", "/account/profile", { ...names, mobile: "", city: "" });
        expect(data.profile).toMatchObject({ mobile: "", city: "" });
        await call("patch", "/account/profile", { ...names, mobile: "09175550142", city: "Pasig" });
        ({ data } = await call("patch", "/account/profile", names));
        expect(data.profile).toMatchObject({ mobile: "+639175550142", city: "Pasig" });
    });

    it("answers a bad field with 422 { message, errors } and changes nothing", async () => {
        const { status, data } = await call("patch", "/account/profile", {
            firstName: "  ",
            lastName: "a".repeat(51),
            mobile: "12345",
            city: "c".repeat(61),
        });
        expect(status).toBe(422);
        expect(data.message).toBe("Check the highlighted fields.");
        expect(Object.keys(data.errors).sort()).toEqual(
            ["city", "firstName", "lastName", "mobile"].sort(),
        );
        expect((await call("get", "/account/profile")).data.profile.firstName).toBe("Kenneth");
    });

    it("refuses any other key, with that key in errors", async () => {
        for (const [key, text] of [
            ["email", "This field cannot be changed."],
            ["role", "This field cannot be changed."],
            ["name", "This field cannot be changed."],
            ["nickname", "Unknown field."],
        ]) {
            const { status, data } = await call("patch", "/account/profile", {
                ...names,
                [key]: "x",
            });
            expect(status, key).toBe(422);
            expect(data.errors).toEqual({ [key]: text });
        }
        expect((await call("get", "/account/profile")).data.profile.email).toBe(mockUsers[0].email);
    });
});

describe("mock POST /account/profile/photo", () => {
    it("says ok for a PNG or JPG up to 5 MB", async () => {
        for (const file of [
            sized("a.png", "image/png", 10),
            sized("a.jpg", "image/jpeg", 5 * MB),
        ]) {
            const { status, data } = await call("post", "/account/profile/photo", form(file));
            expect(status).toBe(200);
            expect(data).toEqual({ ok: true });
        }
    });

    it("answers 422 { message, errors: { photo } } for a big file, a wrong type and no file", async () => {
        for (const [file, text] of [
            [sized("a.png", "image/png", 5 * MB + 1), "That photo is over 5 MB."],
            [sized("a.txt", "text/plain", 10), "Use a JPG or PNG photo."],
            [null, "Choose a photo to upload."],
        ]) {
            const { status, data } = await call("post", "/account/profile/photo", form(file));
            expect(status).toBe(422);
            expect(data).toEqual({ message: text, errors: { photo: text } });
        }
    });
});
