import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory, createRouter } from "vue-router";
import { routes } from "../src/router.js";

// Mount a component with a fresh Pinia store and an in-memory router.
export async function mountAt(component, path = "/") {
    const pinia = createPinia();
    setActivePinia(pinia);
    const router = createRouter({ history: createMemoryHistory(), routes });
    router.push(path);
    await router.isReady();
    const wrapper = mount(component, { global: { plugins: [pinia, router] } });
    return { wrapper, router, pinia };
}
