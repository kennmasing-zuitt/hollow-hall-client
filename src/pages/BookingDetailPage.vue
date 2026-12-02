<script setup>
    import { RouterLink, useRoute } from "vue-router";
    import BookingOrder from "../components/bookings/BookingOrder.vue";
    import BookingTicket from "../components/bookings/BookingTicket.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { useBookingPoll } from "../utils/useBookingPoll.js";

    // One booking, opened from My bookings. The only input is the reference in the address;
    // everything shown is what the server says now, and a pending booking updates by itself.
    const route = useRoute();
    const { booking, state, gaveUp, load, checkAgain } = useBookingPoll(() =>
        String(route.params.ref),
    );
</script>

<template>
    <section class="booking-detail">
        <RouterLink class="label booking-detail-back" to="/my-bookings">← My bookings</RouterLink>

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

        <div v-else class="row gy-5 booking-detail-body">
            <div class="col-12 col-lg-5">
                <BookingTicket :booking="booking" />
                <div v-if="booking.status === 'pending' && gaveUp" class="booking-detail-wait">
                    <p>Still processing. This is taking longer than usual.</p>
                    <button type="button" class="btn btn-outline" @click="checkAgain">
                        Check again
                    </button>
                </div>
            </div>
            <div class="col-12 col-lg-6 offset-lg-1">
                <BookingOrder :booking="booking" />
                <!-- TODO(EBS-22): cancel and refund status go here ("Need to cancel?" in Figma). -->
                <section data-test="booking-manage-slot"></section>
            </div>
        </div>
    </section>
</template>

<style scoped>
    .booking-detail {
        padding: 48px 0 128px;
    }
    .booking-detail-back {
        display: inline-block;
        margin-bottom: 40px;
        color: var(--ah-ash);
        text-decoration: none;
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
    }
    .booking-detail-wait {
        margin-top: 24px;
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
