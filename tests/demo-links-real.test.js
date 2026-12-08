import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminBookingsNote from "../src/mods/admin-bookings/components/AdminBookingsNote.vue";
import { createHold } from "../src/mods/checkout/checkout.api.js";
import PaymentPage from "../src/pages/account/PaymentPage.vue";
import SignInPage from "../src/pages/public/SignInPage.vue";
import { createTestApp, mountAt, resetEnvironment } from "./helpers.js";

// Real-API mode as the screens see it: `useMocks` is false. Data still comes from the mock
// adapter here (only the flag changes), so the pages can render.
vi.mock("../src/api.js", async (importOriginal) => ({
    ...(await importOriginal()),
    useMocks: false,
}));

beforeEach(resetEnvironment);

describe("demo links are for mock mode only", () => {
    it("sign-in has no demo line and no prefilled email", async () => {
        const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
        expect(wrapper.find(".signin-demo").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Demo:");
        expect(wrapper.get("#signin-email").element.value).toBe("");
    });

    it("the admin bookings note has no demo link", () => {
        const wrapper = mount(AdminBookingsNote, { props: { text: "NEEDS A REPLY: 1 MESSAGE" } });
        expect(wrapper.find("[data-test=demo-no-results]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Demo:");
        expect(wrapper.get("[data-test=needs-reply]").exists()).toBe(true);
    });

    it("the payment page has no demo link, for any method", async () => {
        await api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
        const hold = await createHold({ eventId: "1", tierId: "ga", qty: 1 });
        const { pinia, router } = await createTestApp({ guard: true });
        router.push(`/events/1/checkout/payment?hold=${hold.id}`);
        await router.isReady();
        const wrapper = mount(PaymentPage, { global: { plugins: [pinia, router] } });
        await flushPromises();
        const radios = wrapper.findAll("input[type=radio]");
        expect(radios.length).toBeGreaterThan(1);
        for (const radio of radios) {
            await radio.setValue(true);
            expect(wrapper.find(".payment-demo").exists()).toBe(false);
            expect(wrapper.text()).not.toContain("Demo:");
        }
        wrapper.unmount();
    });
});
