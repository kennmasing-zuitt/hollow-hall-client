import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { api } from "../src/api.js";
import App from "../src/App.vue";
import AdminLayout from "../src/layouts/AdminLayout.vue";
import { useAdminCreate } from "../src/layouts/adminChrome.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import * as service from "../src/mods/admin-events/admin-events.api.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const mounted = [];
const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });

async function settle() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await flushPromises();
}

// The whole app (App.vue picks the layout) at a path.
async function openApp(path) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body });
    mounted.push(wrapper);
    await settle();
    return { wrapper, router };
}

beforeEach(resetEnvironment);
afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
    vi.restoreAllMocks();
});

describe("organiser routes get the admin frame once", () => {
    beforeEach(() => signIn(mockUsers[1]));

    it.each(["/admin/events", "/admin/bookings", "/admin/enquiries", "/admin/refunds"])(
        "%s has one top bar, no public header and no footer",
        async (path) => {
            const { wrapper } = await openApp(path);
            expect(wrapper.findAll("[data-test=admin-bar]")).toHaveLength(1);
            expect(wrapper.findAll("main#main")).toHaveLength(1);
            expect(wrapper.get("main#main").classes()).toEqual(
                expect.arrayContaining(["page", "page-admin"]),
            );
            expect(wrapper.find(".ah-header").exists()).toBe(false);
            expect(wrapper.find(".ah-footer").exists()).toBe(false);
        },
    );

    it("the Reports placeholder has one top bar", async () => {
        const { wrapper } = await openApp("/admin/reports");
        expect(wrapper.findAll("[data-test=admin-bar]")).toHaveLength(1);
        expect(wrapper.text()).toContain("Coming soon");
    });

    it("the Events list shows the red Create button, and none when there are no events", async () => {
        const first = await openApp("/admin/events");
        expect(first.wrapper.get("[data-test=admin-create]").classes()).toContain("btn-primary");

        vi.spyOn(service, "listAdminEvents").mockResolvedValue({
            items: [],
            page: 1,
            pageSize: 12,
            total: 0,
            totalPages: 1,
            counts: { all: 0, on_sale: 0, draft: 0, past: 0, cancelled: 0 },
        });
        const second = await openApp("/admin/events");
        expect(second.wrapper.find("[data-test=admin-create]").exists()).toBe(false);
    });

    it("other organiser pages keep the outlined Create button after leaving the Events list", async () => {
        const { wrapper, router } = await openApp("/admin/events");
        await router.push("/admin/bookings");
        await settle();
        expect(wrapper.get("[data-test=admin-create]").classes()).toContain("btn-outline");
    });
});

describe("public routes", () => {
    it("/events has the header and the footer", async () => {
        const { wrapper } = await openApp("/events");
        expect(wrapper.findAll(".ah-header")).toHaveLength(1);
        expect(wrapper.findAll(".ah-footer")).toHaveLength(1);
        expect(wrapper.find("[data-test=admin-bar]").exists()).toBe(false);
        expect(wrapper.get("main#main").classes()).not.toContain("page-admin");
    });

    it("/events/1/vip/tickets (meta.noFooter) has the header and no footer", async () => {
        const { wrapper } = await openApp("/events/1/vip/tickets");
        expect(wrapper.findAll(".ah-header")).toHaveLength(1);
        expect(wrapper.find(".ah-footer").exists()).toBe(false);
    });

    it("an account placeholder keeps its own section, outside the account section", async () => {
        await signIn(mockUsers[0]);
        const { wrapper } = await openApp("/account/security");
        expect(wrapper.find(".account-page").exists()).toBe(false);
        expect(wrapper.findAll("section.placeholder-page")).toHaveLength(1);
    });
});

describe("account routes", () => {
    beforeEach(() => signIn(mockUsers[0]));

    it.each(["/account", "/account/profile"])(
        "%s has one account section in main",
        async (path) => {
            const { wrapper } = await openApp(path);
            expect(wrapper.findAll(".account-page")).toHaveLength(1);
            expect(wrapper.findAll("main#main .account-page")).toHaveLength(1);
            expect(wrapper.findAll(".ah-header")).toHaveLength(1);
        },
    );
});

describe("the Create button channel (useAdminCreate)", () => {
    const Page = defineComponent({
        setup() {
            useAdminCreate(() => "none");
            return () => h("p", "page");
        },
    });

    async function openLayout() {
        const { pinia, router } = await createTestApp({ guard: false });
        router.push("/admin/events");
        await router.isReady();
        const shown = ref(true);
        const wrapper = mount(
            {
                render: () =>
                    h(AdminLayout, null, { default: () => (shown.value ? h(Page) : null) }),
            },
            { global: { plugins: [pinia, router] }, attachTo: document.body },
        );
        mounted.push(wrapper);
        await nextTick();
        return { wrapper, shown };
    }

    it("the page hides the button while it is open and the layout goes back to outline after", async () => {
        const { wrapper, shown } = await openLayout();
        expect(wrapper.find("[data-test=admin-create]").exists()).toBe(false);
        shown.value = false;
        await nextTick();
        expect(wrapper.get("[data-test=admin-create]").classes()).toContain("btn-outline");
    });

    it("does nothing when the page is not inside the layout", () => {
        const wrapper = mount(Page);
        mounted.push(wrapper);
        expect(wrapper.text()).toBe("page");
    });
});
