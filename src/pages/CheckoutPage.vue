<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CheckoutSteps from "../components/checkout/CheckoutSteps.vue";
    import HoldCountdown from "../components/checkout/HoldCountdown.vue";
    import PurchaserDetails from "../components/checkout/PurchaserDetails.vue";
    import ReviewSummary from "../components/checkout/ReviewSummary.vue";
    import TimesUpDialog from "../components/checkout/TimesUpDialog.vue";
    import DateTime from "../components/DateTime.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { notify } from "../notify.js";
    import { createHold, fetchHold, releaseHold } from "../services/checkout.js";
    import { clampQty, tierType, tierTypeLabel } from "../utils/booking.js";
    import { clockOffset } from "../utils/hold.js";

    const route = useRoute();
    const router = useRouter();

    const state = ref("loading"); // loading | ready | expired | unavailable | error
    const loadingLabel = ref("Holding your tickets");
    const problem = ref("");
    const hold = ref(null);
    const offset = ref(0);
    const busy = ref(false);

    const eventId = computed(() => String(route.params.id));
    const pageTitle = computed(() => hold.value?.event.title ?? "");

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;
    onBeforeUnmount(() => {
        alive = false;
    });

    const REASONS = {
        404: "We could not find those tickets.",
        409: "Those tickets are not available any more.",
        422: "That number of tickets is not available.",
    };

    // Turns the server's answer into the page state. 401 is handled by the API client.
    function fail(error) {
        const status = error.response?.status;
        if (REASONS[status]) {
            problem.value = error.response?.data?.message || REASONS[status];
            state.value = "unavailable";
        } else {
            problem.value = "We could not hold your tickets. Check your connection and try again.";
            state.value = "error";
        }
    }

    function show(data) {
        hold.value = data;
        offset.value = clockOffset(data.serverNow);
        state.value = data.status === "expired" ? "expired" : "ready";
    }

    // Makes a new hold and puts its id in the address, so a reload finds the same hold.
    async function startHold(choice) {
        const id = ++requestId;
        state.value = "loading";
        loadingLabel.value = "Holding your tickets";
        try {
            const data = await createHold({ eventId: eventId.value, ...choice });
            if (!alive || id !== requestId) return;
            if (data.status !== "active") throw new Error("The hold is not active.");
            show(data);
            await router.replace({ query: { ...route.query, hold: data.id } });
        } catch (error) {
            if (!alive || id !== requestId) return;
            fail(error);
        }
    }

    // With ?hold the page reads that hold. It never makes a second one.
    async function openHold(holdId) {
        const id = ++requestId;
        state.value = "loading";
        loadingLabel.value = "Loading your order";
        try {
            const data = await fetchHold(holdId);
            if (!alive || id !== requestId) return;
            if (data.status === "released") {
                problem.value = "These tickets were given back.";
                state.value = "unavailable";
                return;
            }
            show(data);
        } catch (error) {
            if (!alive || id !== requestId) return;
            fail(error);
        }
    }

    function load() {
        const holdId = String(route.query.hold ?? "");
        if (holdId) return openHold(holdId);
        return startHold({
            tierId: String(route.query.tier ?? ""),
            qty: clampQty(route.query.qty),
        });
    }

    // Only a new event, tier or quantity reloads. Adding ?hold to the address does not, and
    // leaving the page (route changes before this component goes away) must not make a hold.
    watch(
        [() => route.params.id, () => route.query.tier, () => route.query.qty],
        () => {
            if (route.name === "Checkout") load();
        },
        { immediate: true },
    );

    // The old hold is dropped from the address and a new one is made with the same choice.
    async function holdAgain() {
        const choice = { tierId: hold.value.tier.id, qty: hold.value.qty };
        const query = { ...route.query };
        delete query.hold;
        await router.replace({ query });
        await startHold(choice);
    }

    async function cancel() {
        if (busy.value) return;
        busy.value = true;
        try {
            await releaseHold(hold.value.id);
            await router.push({ name: "EventDetail", params: { id: eventId.value } });
        } catch {
            notify().error("We could not cancel. Try again.");
        } finally {
            busy.value = false;
        }
    }

    function continueToPayment() {
        if (state.value !== "ready") return;
        // TODO(EBS-20): the payment step. This is a placeholder page for now.
        router.push({
            name: "CheckoutPayment",
            params: { id: eventId.value },
            query: { hold: hold.value.id },
        });
    }
</script>

<template>
    <section class="checkout">
        <LoadingState v-if="state === 'loading'" :label="loadingLabel" />

        <EmptyState
            v-else-if="state === 'unavailable'"
            heading-tag="h1"
            title="Tickets not available"
            :message="problem"
        >
            <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: eventId } }">
                Back to the event
            </RouterLink>
        </EmptyState>

        <ErrorState
            v-else-if="state === 'error'"
            title="Checkout did not load"
            :message="problem"
            retryable
            @retry="load"
        />

        <template v-else>
            <div :inert="state === 'expired' ? '' : undefined">
                <div class="checkout-strip">
                    <div class="checkout-event">
                        <div class="label">{{ pageTitle }}</div>
                        <div class="mono checkout-when">
                            <DateTime :value="hold.event.startsAt" /> · {{ hold.event.venue }}
                        </div>
                    </div>
                    <CheckoutSteps :current="1" />
                    <HoldCountdown
                        :expires-at="hold.expiresAt"
                        :offset="offset"
                        @expired="state = 'expired'"
                    />
                </div>

                <div class="checkout-body">
                    <h1 class="display hollow checkout-title">Review your tickets</h1>

                    <section class="checkout-block" aria-labelledby="tickets-heading">
                        <h2 id="tickets-heading" class="label">Your tickets /</h2>
                        <div class="checkout-tier" data-test="checkout-tier">
                            <div v-if="tierType(hold.tier) === 'vip'" class="label vip-label">
                                VIP lane
                            </div>
                            <div v-else class="label checkout-type">
                                {{ tierTypeLabel(hold.tier) }}
                            </div>
                            <div class="checkout-tier-name">{{ hold.tier.name }}</div>
                            <div class="mono checkout-qty">
                                {{ hold.qty }} {{ hold.qty === 1 ? "ticket" : "tickets" }}
                            </div>
                            <ul v-if="hold.tier.inclusions?.length" class="checkout-inclusions">
                                <li v-for="item in hold.tier.inclusions" :key="item">{{ item }}</li>
                            </ul>
                            <p class="mono checkout-hold-note" data-test="hold-note">
                                We hold these tickets for {{ hold.holdMinutes }} minutes.
                            </p>
                        </div>
                    </section>

                    <PurchaserDetails class="checkout-block" :purchaser="hold.purchaser" />

                    <ReviewSummary class="checkout-block" :lines="hold.lines" :total="hold.total" />

                    <div class="checkout-actions">
                        <button
                            type="button"
                            class="btn btn-primary checkout-continue"
                            @click="continueToPayment"
                        >
                            Continue to payment
                        </button>
                        <p class="checkout-note">You won't be charged yet.</p>
                        <button
                            type="button"
                            class="checkout-cancel"
                            :disabled="busy"
                            @click="cancel"
                        >
                            Cancel and give the tickets back
                        </button>
                    </div>
                </div>
            </div>

            <TimesUpDialog
                v-if="state === 'expired'"
                :hold-minutes="hold.holdMinutes"
                :qty="hold.qty"
                :tier-name="hold.tier.name"
                :event-id="eventId"
                @again="holdAgain"
            />
        </template>
    </section>
</template>

<style scoped>
    .checkout {
        padding-bottom: 128px;
    }
    .checkout-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        justify-content: space-between;
        gap: 24px 48px;
        padding: 32px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .checkout-when {
        margin-top: 8px;
        text-transform: uppercase;
    }
    .checkout-body {
        max-width: 720px;
        margin-top: 48px;
    }
    .checkout-title {
        margin-bottom: 48px;
        font-size: clamp(2.5rem, 8vw, 5rem);
        line-height: 1;
    }
    .checkout-block {
        margin-bottom: 48px;
    }
    .checkout-tier {
        margin-top: 16px;
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .checkout-type {
        color: var(--ah-ash);
    }
    .checkout-hold-note {
        margin: 12px 0 0;
        color: var(--ah-ash);
    }
    .checkout-tier-name {
        color: var(--ah-white);
        font-size: 1.75rem;
        line-height: 1.2;
    }
    .checkout-qty {
        margin-top: 4px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .checkout-inclusions {
        margin: 16px 0 0;
        padding: 0;
        list-style: none;
    }
    .checkout-inclusions li {
        padding: 8px 0;
        border-top: 1px solid var(--ah-rule);
    }
    .checkout-continue {
        justify-content: center;
        width: 100%;
    }
    .checkout-note {
        margin: 16px 0 0;
        color: var(--ah-ash);
    }
    .checkout-cancel {
        margin-top: 32px;
        padding: 0;
        border: 0;
        background: none;
        color: var(--ah-signal);
        font: 500 0.75rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-decoration: underline;
        text-underline-offset: 4px;
        text-transform: uppercase;
    }
    .checkout-cancel:hover {
        color: var(--ah-bone);
    }
    .checkout-cancel:disabled {
        color: var(--ah-ash);
    }
</style>
