import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import TierEditor from "../src/mods/admin-events/components/TierEditor.vue";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

const tier = (extra = {}) => ({
    id: "vip",
    name: "VIP standing",
    type: "vip",
    price: 12500,
    quantity: 1500,
    sold: 1462,
    salesStartAt: "2026-03-03T10:00:00+08:00",
    salesEndAt: "2026-04-17T23:59:00+08:00",
    benefits: ["Front pit", "Gate 1 lane", "VIP bar", "Soundcheck", "Merch pack"],
    waitlist: true,
    ageRule: "7 and up · Under 12 with adult",
    releaseLabel: "Tier 1",
    boxes: null,
    enquiries: 0,
    ...extra,
});

function show(modelValue, props = {}) {
    const wrapper = mount(TierEditor, {
        props: { modelValue, ...props },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    return wrapper;
}
const labels = (wrapper) => wrapper.findAll(".tier-form label").map((l) => l.text());

describe("TierEditor header", () => {
    it("shows the name, a TICKET tag, the sold count, EDIT and the facts on one line", () => {
        const wrapper = show(tier());
        expect(wrapper.get(".tier-name").text()).toBe("VIP standing");
        expect(wrapper.get("[data-test=tier-tag]").text()).toBe("Ticket");
        expect(wrapper.get(".tier-sold").text()).toBe("1,462 sold");
        expect(wrapper.get(".tier-toggle").text()).toContain("Edit");
        expect(wrapper.findAll("[data-test=tier-facts] span").map((s) => s.text())).toEqual([
            "₱12,500",
            "1,500 tickets",
            "Mar 3 - Apr 17",
            "5 perks",
            "Waitlist on",
        ]);
    });

    it("has a drag handle that is only a picture", () => {
        const wrapper = show(tier());
        expect(wrapper.get(".tier-grip").attributes("aria-hidden")).toBe("true");
        expect(wrapper.find("[draggable]").exists()).toBe(false);
    });

    it("says SOLD OUT for a tier with every ticket sold", () => {
        const wrapper = show(tier({ name: "Gold", quantity: 3494, sold: 3494, waitlist: false }));
        expect(wrapper.get(".tier-sold").text()).toBe("Sold out");
        expect(wrapper.get(".tier-sold").classes()).toContain("is-out");
    });

    it("tags a Skybox ENQUIRE with On request, boxes and its bookings and enquiries", () => {
        const wrapper = show(
            tier({
                name: "Skybox",
                type: "enquire",
                price: null,
                quantity: null,
                salesStartAt: null,
                salesEndAt: null,
                boxes: 6,
                booked: 4,
                enquiries: 3,
                benefits: ["a", "b", "c", "d", "e"],
                sold: 0,
            }),
        );
        expect(wrapper.get("[data-test=tier-tag]").text()).toBe("Enquire");
        expect(wrapper.get(".tier-sold").text()).toBe("4 booked · 3 enquiries");
        expect(wrapper.findAll("[data-test=tier-facts] span").map((s) => s.text())).toEqual([
            "On request",
            "6 boxes",
            "—",
            "5 perks",
        ]);
    });

    it("uses no brass class anywhere", () => {
        const wrapper = show(tier(), { open: true });
        expect(wrapper.find(".vip-line, .vip-label").exists()).toBe(false);
    });
});

describe("TierEditor open state", () => {
    it("has a 1px red border class and no brass", () => {
        const wrapper = show(tier(), { open: true });
        expect(wrapper.get("[data-test=tier]").classes()).toContain("is-open");
        expect(wrapper.get("[data-test=tier]").classes()).not.toContain("vip-line");
    });

    it("expands inline with every field of the Figma frame", () => {
        const wrapper = show(tier(), { open: true });
        const text = labels(wrapper);
        for (const label of [
            "Price (all-in)",
            "Quantity",
            "Sales start",
            "Sales end",
            "Age rule",
            "Release label",
            "Open a waitlist when sold out",
        ]) {
            expect(text).toContain(label);
        }
        expect(wrapper.get(".tier-perks-label").text()).toBe("Perks (3-5) /");
        expect(wrapper.text()).toContain("+ Add perk");
        const value = (label) =>
            wrapper.get(
                `#${wrapper
                    .findAll("label")
                    .find((l) => l.text() === label)
                    .attributes("for")}`,
            ).element.value;
        expect(value("Price (all-in)")).toBe("₱12,500");
        expect(value("Quantity")).toBe("1,500");
        expect(value("Sales start")).toBe("Mar 3 · 10:00");
        expect(value("Sales end")).toBe("Apr 17 · 23:59");
        expect(value("Age rule")).toBe("7 and up · Under 12 with adult");
        expect(value("Release label")).toBe("Tier 1");
        expect(wrapper.findAll(".chip-item").map((c) => c.text())).toHaveLength(5);
    });

    it("shows the waitlist as a switch that is on", () => {
        const wrapper = show(tier(), { open: true });
        const sw = wrapper.get("[data-test=waitlist-switch]");
        expect(sw.attributes("role")).toBe("switch");
        expect(sw.element.checked).toBe(true);
    });

    it("a Skybox shows boxes instead of price and quantity, and no waitlist", () => {
        const wrapper = show(tier({ type: "enquire", price: null, quantity: null, boxes: 6 }), {
            open: true,
        });
        const text = labels(wrapper);
        expect(text).toContain("Boxes");
        expect(text).not.toContain("Price (all-in)");
        expect(text).not.toContain("Quantity");
        expect(wrapper.find("[data-test=waitlist-switch]").exists()).toBe(false);
    });

    it("emits the changed tier for price, age rule and release label", async () => {
        const wrapper = show(tier(), { open: true });
        const input = (label) =>
            wrapper.get(
                `#${wrapper
                    .findAll("label")
                    .find((l) => l.text() === label)
                    .attributes("for")}`,
            );
        await input("Price (all-in)").setValue("₱13,000");
        expect(wrapper.emitted("update:modelValue").at(-1)[0].price).toBe(13000);
        await input("Age rule").setValue("18 and up");
        expect(wrapper.emitted("update:modelValue").at(-1)[0].ageRule).toBe("18 and up");
        await input("Release label").setValue("Tier 2");
        expect(wrapper.emitted("update:modelValue").at(-1)[0].releaseLabel).toBe("Tier 2");
        await input("Sales start").setValue("Mar 4 · 09:30");
        expect(wrapper.emitted("update:modelValue").at(-1)[0].salesStartAt).toBe(
            "2026-03-04T09:30:00+08:00",
        );
    });

    it("a sales time that is not a time gives null, so the form can say so", async () => {
        const wrapper = show(tier(), { open: true });
        const id = wrapper
            .findAll("label")
            .find((l) => l.text() === "Sales end")
            .attributes("for");
        await wrapper.get(`#${id}`).setValue("soon");
        expect(wrapper.emitted("update:modelValue").at(-1)[0].salesEndAt).toBeNull();
    });

    it("cannot remove a tier that has sales", () => {
        const wrapper = show(tier(), { open: true });
        const remove = wrapper.findAll("button").find((b) => b.text() === "Remove tier");
        expect(remove.attributes("disabled")).toBeDefined();
    });
});

describe("TierEditor limits and server errors (EBS-97)", () => {
    it("the name takes 60 characters", () => {
        const wrapper = show(tier(), { open: true });
        const name = wrapper
            .findAll("input")
            .find((input) => input.element.value === "VIP standing");
        expect(name.attributes("maxlength")).toBe("60");
    });

    it("shows the error of each field it is given, from the client or the server", () => {
        const wrapper = show(tier(), {
            open: true,
            errors: {
                name: "Use 60 characters or fewer.",
                price: "Price must be above 0.",
                quantity: "Quantity must be 100,000 or fewer.",
                salesStartAt: "Enter a valid date and time.",
                salesEndAt: "Sales must end before the event starts.",
            },
        });
        const text = wrapper.text();
        for (const message of [
            "Use 60 characters or fewer.",
            "Price must be above 0.",
            "Quantity must be 100,000 or fewer.",
            "Enter a valid date and time.",
            "Sales must end before the event starts.",
        ]) {
            expect(text).toContain(message);
        }
    });
});
