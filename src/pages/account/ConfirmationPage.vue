<script setup>
    import { computed } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import BookingFacts from "../../mods/bookings/components/BookingFacts.vue";
    import BookingStatus from "../../mods/bookings/components/BookingStatus.vue";
    import ConfirmationLinks from "../../mods/bookings/components/ConfirmationLinks.vue";
    import VipInclusions from "../../mods/bookings/components/VipInclusions.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { formatPrice } from "../../lib/format.js";
    import { useBookingPoll } from "../../mods/bookings/composables/useBookingPoll.js";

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

        <div
            v-else
            class="confirmation-body"
            :class="{ 'confirmation-body--confirmed': status === 'confirmed' }"
        >
            <BookingStatus :status="status" />
            <h1 class="display hollow confirmation-title">{{ title }}</h1>
            <p class="mono confirmation-order">Order {{ booking.ref }}</p>

            <BookingFacts :booking="booking" />

            <template v-if="status === 'confirmed'">
                <VipInclusions v-if="booking.tier.vip" :tier="booking.tier" />
                <p class="confirmation-email" data-test="confirmation-email">
                    Ticket sent to {{ booking.email }}
                    <!-- TODO(EBS-41): changing the address should also resend the ticket; needs the API. -->
                    <RouterLink
                        class="label confirmation-change"
                        to="/account/profile"
                        aria-label="Change email address"
                    >
                        Change
                    </RouterLink>
                </p>
                <RouterLink
                    class="btn btn-primary confirmation-cta"
                    :to="{ name: 'BookingDetail', params: { ref: booking.ref } }"
                >
                    View my tickets
                </RouterLink>
                <ConfirmationLinks :booking="booking" />
                <div class="confirmation-receipt">
                    <p class="mono confirmation-quiet" data-test="booking-amount">
                        {{ amount }} paid by {{ booking.payment.method }} · Ref
                        {{ booking.payment.ref }}
                    </p>
                    <p class="mono confirmation-quiet" data-test="booking-descriptor">
                        Appears on your statement as {{ booking.payment.statementDescriptor }}
                    </p>
                </div>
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
        /* Pending and failed: an even 32px between parts. */
        gap: 32px;
    }
    /* Confirmed: explicit margins, measured from the frame. */
    .confirmation-body--confirmed {
        gap: 0;
    }
    /* Figma 42-1034 (1440): the label's centre is at y 175, the groups sit about 50px apart. */
    .confirmation-title {
        /* 10rem = display-xl. Each gap below is measured from the frame. */
        font-size: 10rem;
        line-height: 0.88;
        letter-spacing: -0.01em;
    }
    .confirmation-order {
        margin: 0;
        font-size: 1rem;
        letter-spacing: 0.05em;
        text-transform: uppercase;
    }
    .confirmation-body--confirmed > .confirmation-title {
        margin-top: 31px;
    }
    .confirmation-body--confirmed > .confirmation-order {
        margin-top: 27px;
    }
    .confirmation-body--confirmed > .booking-facts {
        margin-top: 32px;
    }
    .confirmation-body--confirmed > .confirmation-email {
        margin-top: 32px;
    }
    .confirmation-body--confirmed > .confirmation-cta {
        margin-top: 32px;
    }
    .confirmation-body--confirmed > .confirmation-links {
        margin-top: 32px;
    }
    .confirmation-body--confirmed > .confirmation-receipt {
        margin-top: 29px;
    }
    .confirmation-email {
        margin: 0;
    }
    /* CHANGE: a Jura label in signal red (Figma 42-1034). */
    .confirmation-change {
        margin-left: 10px;
        color: var(--ah-signal);
        text-decoration: none;
    }
    .confirmation-change:hover,
    .confirmation-change:focus-visible {
        color: var(--ah-bone);
    }
    .confirmation-cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 320px;
        height: 56px;
    }
    .confirmation-receipt {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }
    .confirmation-quiet {
        margin: 0;
        color: var(--ah-ash);
        letter-spacing: 0.06em;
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
        text-decoration: none;
    }
    @media (max-width: 767.98px) {
        .confirmation {
            padding: 48px 0 96px;
        }
        .confirmation-title {
            /* Figma 43-1125 is ~230px wide. DESIGN.md says ~5.5rem; Figma wins. */
            font-size: 4.5rem;
        }
        .confirmation-body--confirmed > .confirmation-order {
            margin-top: 29px;
        }
        .confirmation-body--confirmed > .booking-facts {
            margin-top: 33px;
        }
        .confirmation-body--confirmed > .confirmation-email {
            margin-top: 34px;
        }
        .confirmation-body--confirmed > .confirmation-links {
            margin-top: 31px;
        }
        .confirmation-body--confirmed > .confirmation-receipt {
            margin-top: 32px;
        }
        .confirmation-cta {
            width: 100%;
        }
        /* Figma 43-1125: these lines run wider than the page margin (x 10 to 380). They use that
           width but may still wrap, so a long address or act name never widens the page. */
        .confirmation-body--confirmed > .confirmation-email,
        .confirmation-receipt {
            align-self: stretch;
            margin-inline: -14px;
            overflow-wrap: anywhere;
        }
    }
</style>
