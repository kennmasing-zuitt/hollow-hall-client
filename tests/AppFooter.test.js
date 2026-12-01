import { describe, expect, it } from "vitest";
import AppFooter from "../src/components/layout/AppFooter.vue";
import { mountAt } from "./helpers.js";

describe("AppFooter", () => {
    it("renders the Visit, Tickets and Company link columns", async () => {
        const { wrapper } = await mountAt(AppFooter);
        const titles = wrapper.findAll("h2").map((h) => h.text());
        expect(titles).toEqual(expect.arrayContaining(["Visit", "Tickets", "Company"]));
        expect(wrapper.findAll("ul a").length).toBeGreaterThanOrEqual(9);
        expect(wrapper.text()).toContain("© 2026 HOLLOW HALL");
    });

    it("has an outlined Join button, not a primary one", async () => {
        const { wrapper } = await mountAt(AppFooter);
        const join = wrapper.get("button[type=submit]");
        expect(join.text()).toBe("Join");
        expect(join.classes()).toContain("btn-outline");
        expect(join.classes()).not.toContain("btn-primary");
    });

    it("labels the newsletter input", async () => {
        const { wrapper } = await mountAt(AppFooter);
        expect(wrapper.get("label[for=newsletter-email]").text()).toBe("Newsletter");
        expect(wrapper.get("#newsletter-email").attributes("type")).toBe("email");
    });

    it("keeps every footer control reachable by keyboard", async () => {
        const { wrapper } = await mountAt(AppFooter);
        for (const el of wrapper.findAll("a, button, input")) {
            expect(el.attributes("tabindex")).not.toBe("-1");
        }
    });
});
