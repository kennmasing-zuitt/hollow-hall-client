<script setup>
    import { computed } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import BookingFacts from "../components/confirmation/BookingFacts.vue";
    import BookingStatus from "../components/confirmation/BookingStatus.vue";
    import VipInclusions from "../components/confirmation/VipInclusions.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { formatPrice } from "../utils/format.js";
    import { useBookingPoll } from "../utils/useBookingPoll.js";

    // The page after payment. The only input is the reference in the address: the status is
    // always what the server says now, so a refresh shows the same thing.
    const route = useRoute();
    const { booking, state, gaveUp, load, checkAgain } = useBookingPoll(() =>
        String(route.params.ref),
    );

    const status = computed(() => booking.value?.status);
    const amount = computed(() => (booking.value ? formatPrice(booking.value.total) : ""));
    const title = computed(
        () =>
            ({ confirmed: "YOU'RE IN", pending: "PROCESSING", failed: "NOT COMPLETED" })[
                status.value
            ],
    );
</script>

<template>
    <section class="confirmation">
        <LoadingState v-if="state === 'loading'" label="Loading your booking" />

        <EmptyState
            v-else-if="state === 'notFound'"
            heading-tag="h1"
            title="Booking not found"
            message="We could not find that booking in your account."
        >
            <RouterLink class="confirmation-link" to="/my-bookings">Go to My bookings</RouterLink>
        </EmptyState>

        <template v-else-if="state === 'error'">
            <ErrorState
                title="We could not load your booking"
                message="Check your connection and try again."
                retryable
                @retry="load"
            />
            <p class="confirmation-more">
                <RouterLink class="confirmation-link" to="/my-bookings">My bookings</RouterLink>
            </p>
        </template>

        <div v-else class="confirmation-body">
            <BookingStatus :status="status" />
            <h1 class="display hollow confirmation-title">{{ title }}</h1>
            <p class="mono confirmation-order">Order {{ booking.ref }}</p>

            <BookingFacts :booking="booking" />

            <template v-if="status === 'confirmed'">
                <VipInclusions v-if="booking.tier.vip" :tier="booking.tier" />
                <p class="confirmation-email">Tickets sent to {{ booking.email }}</p>
                <RouterLink class="btn btn-primary confirmation-cta" to="/my-bookings">
                    Go to My bookings
                </RouterLink>
                <p class="mono confirmation-quiet" data-test="booking-amount">
                    {{ amount }} paid by {{ booking.payment.method }} · Ref
                    {{ booking.payment.ref }}
                </p>
            </template>

            <template v-else-if="status === 'pending'">
                <p class="mono confirmation-quiet" data-test="booking-amount">
                    {{ amount }} · payment being checked
                </p>
                <template v-if="gaveUp">
                    <p class="confirmation-email">
                        Still processing. This is taking longer than usual.
                    </p>
                    <button type="button" class="btn btn-outline" @click="checkAgain">
                        Check again
                    </button>
                </template>
                <RouterLink class="confirmation-link" to="/my-bookings">My bookings</RouterLink>
            </template>

            <template v-else>
                <p class="confirmation-email">
                    Your payment was not completed, so these tickets are not booked.
                </p>
                <p class="confirmation-more">
                    <RouterLink
                        class="confirmation-link"
                        :to="{ name: 'EventDetail', params: { id: booking.event.id } }"
                    >
                        Back to the event
                    </RouterLink>
                    <RouterLink class="confirmation-link" to="/my-bookings">My bookings</RouterLink>
                </p>
            </template>
        </div>
    </section>
</template>

<style scoped>
    .confirmation {
        padding: 96px 0 128px;
        text-align: center;
    }
    .confirmation-body {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 32px;
    }
    .confirmation-title {
        font-size: 6rem;
        line-height: 0.88;
        letter-spacing: -0.01em;
    }
    .confirmation-order {
        margin: 0;
        text-transform: uppercase;
    }
    .confirmation-email {
        margin: 0;
    }
    .confirmation-cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 320px;
        height: 56px;
    }
    .confirmation-quiet {
        margin: 0;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .confirmation-more {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 16px 32px;
        margin: 0;
    }
    .confirmation-link {
        color: var(--ah-bone);
        font: 500 0.75rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-decoration: underline;
        text-underline-offset: 4px;
        text-transform: uppercase;
    }
    .confirmation-link:hover {
        color: var(--ah-signal);
    }
    @media (max-width: 767.98px) {
        .confirmation {
            padding: 48px 0 96px;
        }
        .confirmation-title {
            font-size: 3.5rem;
        }
        .confirmation-cta {
            width: 100%;
            min-width: 0;
        }
    }
</style>
