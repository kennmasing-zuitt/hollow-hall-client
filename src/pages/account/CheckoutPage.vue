<script setup>
    import { computed, onBeforeUnmount, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CheckoutPicker from "../../mods/checkout/components/CheckoutPicker.vue";
    import CheckoutStrip from "../../mods/checkout/components/CheckoutStrip.vue";
    import CheckoutSummary from "../../mods/checkout/components/CheckoutSummary.vue";
    import TimesUpDialog from "../../mods/checkout/components/TimesUpDialog.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { notify } from "../../lib/notify.js";
    import * as holdApi from "../../mods/checkout/checkout.api.js";
    import {
        clampLines,
        clampQty,
        orderedTiers,
        ORDER_MAX,
        parseLines,
        ticketCount,
    } from "../../mods/bookings/lib/booking.js";
    import { createHoldSession } from "../../mods/checkout/lib/holdSession.js";
    import { linesOfHold } from "../../mods/checkout/lib/hold.js";

    const route = useRoute();
    const router = useRouter();

    // The session owns the hold and every request about it; this page only shows its phase:
    // loading | ready | expired | unavailable | error.
    const session = createHoldSession(holdApi, {
        onNotice: (message) => notify().error(message),
    });
    onBeforeUnmount(() => session.dispose());

    const eventId = computed(() => String(route.params.id));
    const count = computed(() => ticketCount(session.quantities));
    // What the hold holds, for the Time's up dialog: "2 × VIP standing, 1 × General admission".
    const choiceText = computed(() =>
        (session.hold?.items ?? []).map((item) => `${item.qty} × ${item.name}`).join(", "),
    );

    // The tickets in the address: ?lines=vip:1,ga:2 from the event page, or the older
    // ?tier=ga&qty=2. Checkout takes 6 tickets in all: the first 6 are kept.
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

    // Makes a new hold and puts its id in the address, so a reload finds the same hold.
    async function startHold(lines) {
        const hold = await session.start(eventId.value, lines);
        if (hold) await router.replace({ query: { ...route.query, hold: hold.id } });
    }

    // With ?hold the page reads that hold. It never makes a second one.
    function load() {
        const holdId = String(route.query.hold ?? "");
        if (holdId) return session.open(holdId);
        return startHold(linesFromAddress());
    }

    // Try again repeats the last attempt (with the same Idempotency-Key): never a second hold.
    async function retry() {
        const hold = await session.retry();
        if (hold && !route.query.hold) {
            await router.replace({ query: { ...route.query, hold: hold.id } });
        }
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
        const lines = linesOfHold(session.hold);
        const query = { ...route.query };
        delete query.hold;
        await router.replace({ query });
        await startHold(lines.length ? lines : [{ tierId: session.hold.tier.id, qty: 1 }]);
    }

    // A stepper moved. The session sends one request at a time, newest wish last; the server
    // works out the new total and keeps the same deadline.
    function change(next) {
        const lines = orderedTiers(session.hold.event.tiers)
            .map((tier) => ({ tierId: tier.id, qty: Number(next[tier.id]) || 0 }))
            .filter((line) => line.qty > 0);
        return session.change(lines);
    }

    function continueToPayment() {
        if (session.phase !== "ready" || count.value === 0 || session.updating) return;
        router.push({
            name: "CheckoutPayment",
            params: { id: eventId.value },
            query: { hold: session.hold.id },
        });
    }
</script>

<template>
    <section class="checkout">
        <LoadingState
            v-if="session.phase === 'loading' || session.phase === 'idle'"
            :label="session.loadingLabel"
        />

        <EmptyState
            v-else-if="session.phase === 'unavailable'"
            heading-tag="h1"
            title="Tickets not available"
            :message="session.problem"
        >
            <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: eventId } }">
                Back to the event
            </RouterLink>
        </EmptyState>

        <ErrorState
            v-else-if="session.phase === 'error'"
            title="Checkout did not load"
            :message="session.problem"
            retryable
            @retry="retry"
        />

        <template v-else>
            <div :inert="session.phase === 'expired' ? '' : undefined">
                <CheckoutStrip
                    :event="session.hold.event"
                    :current="1"
                    :expires-at="session.hold.expiresAt"
                    :offset="session.offset"
                    @expired="session.confirmExpiry"
                />

                <div class="checkout-body">
                    <h1 class="visually-hidden">Tickets</h1>
                    <div class="checkout-grid">
                        <CheckoutPicker
                            :event="session.hold.event"
                            :model-value="session.quantities"
                            @update:model-value="change"
                        />
                        <CheckoutSummary
                            :lines="session.hold.lines"
                            :total="session.hold.total"
                            :disabled="count === 0 || session.updating"
                            @continue="continueToPayment"
                        />
                    </div>
                </div>
            </div>

            <TimesUpDialog
                v-if="session.phase === 'expired'"
                :hold-minutes="session.hold.holdMinutes"
                :qty="session.hold.qty"
                :tier-name="session.hold.tier.name"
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
