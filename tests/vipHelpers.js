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
