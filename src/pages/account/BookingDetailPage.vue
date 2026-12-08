<script setup>
    import { computed, nextTick, ref } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import BookingActions from "../../mods/bookings/components/BookingActions.vue";
    import BookingManage from "../../mods/bookings/components/BookingManage.vue";
    import BookingOrder from "../../mods/bookings/components/BookingOrder.vue";
    import BookingTicket from "../../mods/bookings/components/BookingTicket.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import TextLink from "../../components/ui/TextLink.vue";
    import { formatPrice } from "../../lib/format.js";
    import { useBookingPoll } from "../../mods/bookings/composables/useBookingPoll.js";

    // One booking, opened from My bookings. The only input is the reference in the address;
    // everything shown is what the server says now, and a pending booking updates by itself.
    const route = useRoute();
    const { booking, state, gaveUp, load, checkAgain, replace } = useBookingPoll(() =>
        String(route.params.ref),
    );

    // After a cancel the button is gone, so focus moves to the band for keyboard users.
    const band = ref(null);
    async function onCancelled(updated) {
        replace(updated);
        await nextTick();
        band.value?.focus();
    }

    // The line in the cancelled band: where the refund is now.
    const refundLine = computed(() => {
        const refund = booking.value?.refund;
        if (!refund) {
            if (booking.value?.status !== "cancelled") return "";
            const qty = booking.value.qty;
            const tickets = qty === 1 ? "free ticket was" : "free tickets were";
            return `Your ${qty === 1 ? "" : `${qty} `}${tickets} released. Nothing was charged.`;
        }
        const amount = formatPrice(refund.amount);
        if (refund.status === "pending") return `Your refund of ${amount} is being processed.`;
        if (refund.status === "refunded")
            return `${amount} was refunded to your ${booking.value.payment.method}.`;
        return `The refund of ${amount} did not go through.`;
    });
</script>

<template>
    <section class="booking-detail">
        <TextLink class="booking-detail-back" back to="/my-bookings">My bookings</TextLink>

        <LoadingState v-if="state === 'loading'" label="Loading your booking" />

        <EmptyState
            v-else-if="state === 'notFound'"
            heading-tag="h1"
            title="Booking not found"
            message="We could not find that booking in your account."
        >
            <RouterLink class="booking-detail-link" to="/my-bookings">Go to My bookings</RouterLink>
        </EmptyState>

        <ErrorState
            v-else-if="state === 'error'"
            title="We could not load your booking"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />

        <div
            v-if="state === 'ready' && booking.status === 'cancelled'"
            ref="band"
            class="booking-detail-band"
            role="status"
            tabindex="-1"
            data-test="booking-cancelled-band"
        >
            <p class="label booking-detail-band-label">Booking cancelled</p>
            <p v-if="refundLine" class="booking-detail-band-text">{{ refundLine }}</p>
        </div>

        <div v-if="state === 'ready'" class="booking-detail-body">
            <div class="booking-detail-left">
                <BookingTicket :booking="booking" />
                <div v-if="booking.status === 'pending' && gaveUp" class="booking-detail-wait">
                    <p>Still processing. This is taking longer than usual.</p>
                    <button type="button" class="btn btn-outline" @click="checkAgain">
                        Check again
                    </button>
                </div>
            </div>
            <div class="booking-detail-right">
                <BookingOrder :booking="booking" />
                <BookingActions v-if="booking.status === 'confirmed'" :booking="booking" />
                <BookingManage :booking="booking" @cancelled="onCancelled" @refresh="checkAgain" />
            </div>
        </div>
    </section>
</template>

<style scoped>
    .booking-detail {
        padding: 28px 0 128px;
    }
    .booking-detail-back {
        margin-bottom: 56px;
        color: var(--ah-ash);
    }
    .booking-detail-back:hover {
        color: var(--ah-bone);
    }
    .booking-detail-link {
        color: var(--ah-bone);
        font: 500 0.75rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-decoration: underline;
        text-underline-offset: 4px;
        text-transform: uppercase;
    }
    .booking-detail-link:hover {
        color: var(--ah-signal);
        text-decoration: none;
    }
    .booking-detail-band {
        margin: -8px 0 40px;
        padding: 16px 24px;
        border-left: 2px solid var(--ah-ash);
        background: var(--ah-stage);
    }
    .booking-detail-band:focus {
        outline: none;
    }
    .booking-detail-band-label {
        margin: 0 0 4px;
        color: var(--ah-ash);
    }
    .booking-detail-band-text {
        margin: 0;
    }
    .booking-detail-wait {
        margin-top: 24px;
    }
    /* Figma 51-1306: the card is 480 wide, then 96, then 600 (x 64, 640, 1240). Under 992 the
       two columns stack. */
    .booking-detail-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 48px;
    }
    @media (min-width: 992px) {
        .booking-detail-body {
            grid-template-columns: minmax(0, 480px) minmax(0, 600px);
            column-gap: 96px;
        }
    }
    /* Wider than 1440 the card and the panel are centred as one unit in the page column. */
    @media (min-width: 1441px) {
        .booking-detail-body {
            justify-content: center;
        }
    }
    @media (max-width: 767.98px) {
        .booking-detail {
            padding: 24px 0 96px;
        }
        .booking-detail-back {
            margin-bottom: 24px;
        }
    }
</style>
