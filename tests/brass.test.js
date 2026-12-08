import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import VipPage from "../src/pages/public/VipPage.vue";
import VipTicketsPage from "../src/pages/public/VipTicketsPage.vue";
import { useVipPageTest } from "./vipHelpers.js";

const BRASS_CLASSES = [".vip-label", ".vip-line"];
const brassNodes = (wrapper) => wrapper.findAll(BRASS_CLASSES.join(","));

function checkNoBrassOnButtons(wrapper) {
    const nodes = brassNodes(wrapper);
    expect(nodes.length).toBeGreaterThan(0);
    for (const node of nodes) {
        expect(node.element.tagName).not.toBe("BUTTON");
        expect(node.classes()).not.toContain("btn");
        expect(node.element.closest("button, .btn")).toBeNull();
    }
    for (const button of wrapper.findAll("button, .btn")) {
        expect(button.element.querySelector(BRASS_CLASSES.join(","))).toBeNull();
    }
}

describe("brass is only for VIP labels and lines", () => {
    const vipPage = useVipPageTest(VipPage, (id) => `/events/${id}/vip`);
    const ticketsPage = useVipPageTest(
        VipTicketsPage,
        (id) => `/events/${id}/vip/tickets?tier=vip`,
    );

    it("VipPage: brass classes are on labels and lines, not on buttons", async () => {
        const { wrapper } = await vipPage();
        checkNoBrassOnButtons(wrapper);
        for (const node of wrapper.findAll(".vip-label")) {
            expect(node.classes()).toContain("label");
        }
        expect(wrapper.get("[data-test=vip-book]").classes()).toContain("btn-primary");
    });

    it("VipTicketsPage: brass classes are on labels and lines, not on buttons", async () => {
        const { wrapper } = await ticketsPage();
        checkNoBrassOnButtons(wrapper);
        expect(wrapper.get("[data-test=vip-continue]").classes()).toContain("btn-primary");
    });
});

// Every rule in the site CSS and in component <style> blocks that uses brass.
function sourceFiles(dir) {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return /\.(css|vue)$/.test(name) ? [path] : [];
    });
}

describe("brass in CSS", () => {
    const rules = sourceFiles("src").flatMap((file) =>
        [
            ...readFileSync(file, "utf8")
                .replace(/\/\*[\s\S]*?\*\//g, "")
                .matchAll(/([^{}]+)\{([^{}]*)\}/g),
        ].map((match) => ({
            file,
            selector: match[1].trim(),
            body: match[2],
        })),
    );
    const brassRules = rules.filter((rule) => rule.body.includes("var(--ah-brass)"));

    it("finds the brass rules", () => {
        expect(brassRules.length).toBeGreaterThan(0);
    });

    it("has no brass in a .btn or button rule", () => {
        const bad = brassRules.filter((rule) => /\.btn|button/i.test(rule.selector));
        expect(bad).toEqual([]);
    });

    // The one brass use outside the VIP screens is the VIP item in the nav bar.
    it("uses brass only in the .vip-label and .vip-line rules and the nav-bar VIP item", () => {
        const others = brassRules.filter(
            (rule) =>
                !/^(\.vip-label|\.vip-line)$/.test(rule.selector) &&
                !rule.selector.split(",").every((part) => part.includes(".ah-nav-vip")),
        );
        expect(others).toEqual([]);
    });
});
