import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import AppFooter from "../src/components/layout/AppFooter.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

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

    it("gives the headings the bone class and leaves links without it", async () => {
        const { wrapper } = await mountAt(AppFooter);
        const headings = wrapper.findAll("h2, label.ah-footer-title");
        expect(headings.map((h) => h.text().toUpperCase())).toEqual([
            "VISIT",
            "TICKETS",
            "COMPANY",
            "NEWSLETTER",
        ]);
        for (const heading of headings) expect(heading.classes()).toContain("ah-footer-title");
        for (const link of wrapper.findAll("ul a")) {
            expect(link.classes()).not.toContain("ah-footer-title");
        }
    });

    it("never prefills the newsletter input, signed out or signed in", async () => {
        const out = await mountAt(AppFooter);
        const input = out.wrapper.get("#newsletter-email");
        expect(input.attributes("placeholder")).toBe("EMAIL ADDRESS");
        expect(input.attributes("autocomplete")).toBe("off");
        expect(input.element.value).toBe("");

        const { pinia, router } = await createTestApp();
        await useAuthStore().signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await router.push("/");
        await router.isReady();
        const signedIn = mount(AppFooter, { global: { plugins: [pinia, router] } });
        expect(signedIn.get("#newsletter-email").element.value).toBe("");
    });

    it("joins the input and Join button in one row with no gap", async () => {
        const { wrapper } = await mountAt(AppFooter);
        const row = wrapper.get(".ah-newsletter-row");
        expect(row.find("input").exists()).toBe(true);
        expect(row.find("button[type=submit]").exists()).toBe(true);
        expect(row.classes().filter((c) => c.startsWith("gap"))).toEqual([]);
    });

    it("shows the copyright on the left and N° 0322 in mono on the right", async () => {
        const { wrapper } = await mountAt(AppFooter);
        const spans = wrapper.findAll(".ah-footer-bottom > span");
        expect(spans.map((s) => s.text())).toEqual(["© 2026 HOLLOW HALL", "N° 0322"]);
        expect(spans[1].classes()).toContain("mono");
    });

    it("renders no footer when hide is true", async () => {
        const { pinia, router } = await createTestApp();
        await router.push("/");
        await router.isReady();
        const global = { plugins: [pinia, router] };
        expect(
            mount(AppFooter, { props: { hide: true }, global })
                .find("footer")
                .exists(),
        ).toBe(false);
        expect(mount(AppFooter, { global }).find("footer").exists()).toBe(true);
    });
});
