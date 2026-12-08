import { beforeEach, describe, expect, it } from "vitest";
import App from "../src/App.vue";
import { routes } from "../src/router/index.js";
import { mountAt } from "./helpers.js";

beforeEach(() => localStorage.clear());

const paths = [
    "/",
    ...routes.map((r) => r.path).filter((p) => !p.includes(":")),
    "/does-not-exist",
].filter((p, i, all) => all.indexOf(p) === i);

describe("one red button per screen", () => {
    for (const path of paths) {
        it(`${path} has at most one .btn-primary`, async () => {
            const { wrapper } = await mountAt(App, path);
            expect(wrapper.findAll(".btn-primary").length).toBeLessThanOrEqual(1);
        });
    }

    it("/sign-in has exactly one primary button", async () => {
        const { wrapper } = await mountAt(App, "/sign-in");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("has a skip link as the first focusable element", async () => {
        const { wrapper } = await mountAt(App, "/");
        const first = wrapper.get("a, button, input");
        expect(first.classes()).toContain("skip-link");
        expect(first.attributes("href")).toBe("#main");
    });
});
