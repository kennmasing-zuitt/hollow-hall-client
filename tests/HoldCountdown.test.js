import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import HoldCountdown from "../src/mods/checkout/components/HoldCountdown.vue";

const START = new Date("2026-12-01T10:00:00.000Z");
const expiresIn = (seconds) => new Date(START.getTime() + seconds * 1000).toISOString();

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(START);
});
afterEach(() => vi.useRealTimers());

async function tick(seconds) {
    for (let i = 0; i < seconds; i++) {
        vi.advanceTimersByTime(1000);
        await nextTick();
    }
}

const time = (wrapper) => wrapper.get("[data-test=hold-time]").text();

describe("HoldCountdown", () => {
    it("shows the label and ticks down each second", async () => {
        const wrapper = mount(HoldCountdown, { props: { expiresAt: expiresIn(20 * 60) } });
        expect(wrapper.text()).toContain("Tickets held for");
        expect(time(wrapper)).toBe("20:00");
        await tick(1);
        expect(time(wrapper)).toBe("19:59");
        await tick(14);
        expect(time(wrapper)).toBe("19:45");
        wrapper.unmount();
    });

    it("uses the server clock offset", () => {
        // The server is 60 s ahead of the browser, so only 19 minutes are left.
        const wrapper = mount(HoldCountdown, {
            props: { expiresAt: expiresIn(20 * 60), offset: 60000 },
        });
        expect(time(wrapper)).toBe("19:00");
        wrapper.unmount();
    });

    it("emits expired one time at 00:00", async () => {
        const wrapper = mount(HoldCountdown, { props: { expiresAt: expiresIn(3) } });
        await tick(2);
        expect(wrapper.emitted("expired")).toBeUndefined();
        await tick(1);
        expect(time(wrapper)).toBe("00:00");
        expect(wrapper.emitted("expired")).toHaveLength(1);
        await tick(5);
        expect(time(wrapper)).toBe("00:00");
        expect(wrapper.emitted("expired")).toHaveLength(1);
        wrapper.unmount();
    });

    it("clears the interval on unmount", () => {
        const clear = vi.spyOn(globalThis, "clearInterval");
        const wrapper = mount(HoldCountdown, { props: { expiresAt: expiresIn(60) } });
        expect(vi.getTimerCount()).toBe(1);
        wrapper.unmount();
        expect(clear).toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("tells screen readers only at 5 minutes and at 1 minute left", async () => {
        const wrapper = mount(HoldCountdown, { props: { expiresAt: expiresIn(302) } });
        const spoken = () => wrapper.get("[aria-live=polite]").text();
        expect(spoken()).toBe("");
        await tick(1);
        expect(spoken()).toBe("");
        await tick(1);
        expect(spoken()).toBe("5 minutes left to finish.");
        await tick(100);
        expect(spoken()).toBe("5 minutes left to finish.");
        await tick(140);
        expect(spoken()).toBe("1 minute left to finish.");
        // The visible time is not a live region, so it is not read every second.
        expect(wrapper.get("[data-test=hold-time]").attributes("aria-live")).toBeUndefined();
        wrapper.unmount();
    });

    it("sets the time in signal mono, 15px, regular weight", () => {
        const css = readFileSync(resolve("src/mods/checkout/components/HoldCountdown.vue"), "utf8");
        const rule = css.match(/\.hold-time\s*\{[^}]*\}/)[0];
        expect(rule).toContain("var(--ah-signal)");
        expect(rule).toContain("0.9375rem");
        expect(rule).toContain("font-weight: 400");
    });
});
