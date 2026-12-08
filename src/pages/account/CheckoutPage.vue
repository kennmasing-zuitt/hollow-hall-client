<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CheckoutPicker from "../../mods/checkout/components/CheckoutPicker.vue";
    import CheckoutStrip from "../../mods/checkout/components/CheckoutStrip.vue";
    import CheckoutSummary from "../../mods/checkout/components/CheckoutSummary.vue";
    import TimesUpDialog from "../../mods/checkout/components/TimesUpDialog.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { notify } from "../../lib/notify.js";
    import { createHold, fetchHold, updateHold } from "../../mods/checkout/checkout.api.js";
    import {
        clampLines,
        clampQty,
        orderedTiers,
        ORDER_MAX,
        parseLines,
        ticketCount,
    } from "../../mods/bookings/lib/booking.js";
    import { clockOffset } from "../../mods/checkout/lib/hold.js";

    const route = useRoute();
    const router = useRouter();

    const state = ref("loading"); // loading | ready | expired | unavailable | error
    const loadingLabel = ref("Holding your tickets");
    const problem = ref("");
    const hold = ref(null);
    const offset = ref(0);
    // What the steppers show, `{ tierId: n }`. It moves at once; the hold follows from the server.
    const quantities = ref({});
    const updating = ref(false);

    const eventId = computed(() => String(route.params.id));
    const count = computed(() => ticketCount(quantities.value));
    // What the hold holds, for the Time's up dialog: "2 × VIP standing, 1 × General admission".
    const choiceText = computed(() =>
        (hold.value?.items ?? []).map((item) => `${item.qty} × ${item.name}`).join(", "),
    );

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
        quantities.value = Object.fromEntries(
            (data.items ?? []).map((item) => [item.tierId, item.qty]),
        );
        state.value = data.status === "expired" ? "expired" : "ready";
    }

    // Makes a new hold and puts its id in the address, so a reload finds the same hold.
    async function startHold(lines) {
        const id = ++requestId;
        state.value = "loading";
        loadingLabel.value = "Holding your tickets";
        try {
            const data = await createHold({ eventId: eventId.value, lines });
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

    // The tickets in the address: ?lines=vip:1,ga:2 from the event page, or the older
    // ?tier=ga&qty=2. The event page allows 6 tickets, checkout 4: the first 4 are kept.
    function linesFromAddress() {
        const lines = parseLines(route.query.lines);
        if (lines.length) return clampLines(lines, ORDER_MAX);
        return [
            {
                tierId: String(route.query.tier ?? ""),
                qty: clampQty(route.query.qty, ORDER_MAX),
            },
        ];
    }

    function load() {
        const holdId = String(route.query.hold ?? "");
        if (holdId) return openHold(holdId);
        return startHold(linesFromAddress());
    }

    // Only a new event or a new choice reloads. Adding ?hold to the address does not, and
    // leaving the page (route changes before this component goes away) must not make a hold.
    watch(
        [
            () => route.params.id,
            () => route.query.tier,
            () => route.query.qty,
            () => route.query.lines,
        ],
        () => {
            if (route.name === "Checkout") load();
        },
        { immediate: true },
    );

    // The old hold is dropped from the address and a new one is made with the same tickets.
    async function holdAgain() {
        const lines = (hold.value.items ?? []).map((item) => ({
            tierId: item.tierId,
            qty: item.qty,
        }));
        const query = { ...route.query };
        delete query.hold;
        await router.replace({ query });
        await startHold(lines.length ? lines : [{ tierId: hold.value.tier.id, qty: 1 }]);
    }

    // A stepper moved. The server works out the new total and keeps the same deadline; requests
    // go one after the other and only the newest answer counts.
    async function change(next) {
        const before = quantities.value;
        quantities.value = next;
        const id = ++requestId;
        updating.value = true;
        const lines = orderedTiers(hold.value.event.tiers)
            .map((tier) => ({ tierId: tier.id, qty: Number(next[tier.id]) || 0 }))
            .filter((line) => line.qty > 0);
        try {
            const data = await updateHold(hold.value.id, lines);
            if (!alive || id !== requestId) return;
            show(data);
        } catch (error) {
            if (!alive || id !== requestId) return;
            if (error.response?.status === 410) {
                state.value = "expired";
            } else {
                quantities.value = before;
                notify().error(
                    error.response?.data?.message || "We could not change your tickets. Try again.",
                );
            }
        } finally {
            if (alive && id === requestId) updating.value = false;
        }
    }

    function continueToPayment() {
        if (state.value !== "ready" || count.value === 0 || updating.value) return;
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
                <CheckoutStrip
                    :event="hold.event"
                    :current="1"
                    :expires-at="hold.expiresAt"
                    :offset="offset"
                    @expired="state = 'expired'"
                />

                <div class="checkout-body">
                    <h1 class="visually-hidden">Tickets</h1>
                    <div class="checkout-grid">
                        <CheckoutPicker
                            :event="hold.event"
                            :model-value="quantities"
                            @update:model-value="change"
                        />
                        <CheckoutSummary
                            :lines="hold.lines"
                            :total="hold.total"
                            :disabled="count === 0 || updating"
                            @continue="continueToPayment"
                        />
                    </div>
                </div>
            </div>

            <TimesUpDialog
                v-if="state === 'expired'"
                :hold-minutes="hold.holdMinutes"
                :qty="hold.qty"
                :tier-name="hold.tier.name"
                :summary="choiceText"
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
    /* Figma 42-827: the list at x 64 to 808, the panel at x 904 to 1344, both from y 255. */
    .checkout-body {
        margin-top: 64px;
    }
    .checkout-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(320px, 440px);
        gap: 24px 96px;
        align-items: start;
        max-width: 1280px;
    }
    @media (max-width: 1199.98px) {
        .checkout-grid {
            column-gap: 48px;
        }
    }
    /* Wider than 1440 the 1280px block (744 + 96 + 440) is centred as one unit in the page column. */
    @media (min-width: 1441px) {
        .checkout-grid {
            grid-template-columns: 744px 440px;
            justify-content: center;
            max-width: none;
        }
    }
    /* Phone (Figma 43-908): one column, the summary last and not pinned. */
    @media (max-width: 767.98px) {
        .checkout {
            padding-bottom: 48px;
        }
        .checkout-body {
            margin-top: 30px;
        }
        .checkout-grid {
            grid-template-columns: minmax(0, 1fr);
            row-gap: 34px;
        }
    }
</style>
