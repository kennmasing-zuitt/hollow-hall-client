import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, vi } from "vitest";
import { mountAt, resetEnvironment } from "./helpers.js";

// Shared setup for the VIP page tests: fresh mock server, and unmount after each test.
export function useVipPageTest(component, pathFor) {
    let mounted = [];
    beforeEach(resetEnvironment);
    afterEach(() => {
        vi.restoreAllMocks();
        mounted.forEach((wrapper) => wrapper.unmount());
        mounted = [];
    });
    return async function mountVip(path = pathFor("1"), options = {}) {
        const result = await mountAt(component, path, options);
        mounted.push(result.wrapper);
        await flushPromises();
        return result;
    };
}

// A copy of an event with a second VIP tier, the lounge. The shared mock has only one VIP tier
// that can be bought, so tests that need two build them here.
export function withLounge(event, { soldOut = false } = {}) {
    const copy = structuredClone(event);
    copy.tiers.push({
        id: "vip-lounge",
        name: "VIP lounge",
        type: "vip",
        vip: true,
        price: 9500,
        soldOut,
        sortOrder: 5,
        includesAdmission: true,
        description: "A seat in the raised lounge with a host and a view of all four stages.",
        benefits: ["Reserved lounge seat", "Host and table service (drinks paid)"],
    });
    return copy;
}
