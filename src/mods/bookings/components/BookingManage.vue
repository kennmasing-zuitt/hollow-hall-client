<script setup>
    // "Need to cancel?" on the booking details page (EBS-22, EBS-42). A paid ticket is not cancelled
    // in the app (Figma 51-1306): it says to message the organiser. A free booking keeps the
    // cancel button while it is allowed (nothing was charged). After a cancel it says what
    // happened. Whole booking only. Times are server time: the page keeps the gap between the
    // server clock and this browser's clock, and checks again each minute.
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink } from "vue-router";
    import DateTime from "../../../components/ui/DateTime.vue";
    import TextLink from "../../../components/ui/TextLink.vue";
    import CancelBookingDialog from "./CancelBookingDialog.vue";
    import RefundStatus from "../../../components/bookings/RefundStatus.vue";
    import { cancelBooking } from "../bookings.api.js";
    import { cancelState } from "../../../utils/cancel.js";
    import { formatPrice } from "../../../lib/format.js";
    import { clockOffset } from "../../checkout/lib/hold.js";

    const TICK_MS = 60000;

    const props = defineProps({
        booking: { type: Object, required: true },
    });
    // "cancelled" carries the updated booking. "refresh" asks the page to read it again.
    const emit = defineEmits(["cancelled", "refresh"]);

    const now = ref(Date.now());
    const received = ref(Date.now());
    const offset = computed(() => clockOffset(props.booking.serverNow, received.value));
    const closedByServer = ref(false); // the server said "cancel_closed" while the page was open

    const state = computed(() => {
        const result = cancelState(props.booking, now.value, offset.value);
        return result === "available" && closedByServer.value ? "closed" : result;
    });
    const upcoming = computed(
        () => Date.parse(props.booking.event.startsAt) > now.value + offset.value,
    );
    const refund = computed(() => props.booking.refund);
    const paid = computed(() => props.booking.total > 0);
    const organiser = computed(() => props.booking.event.organiserName);
    // TODO(EBS-42): the real contact route (or address) of the organiser comes with the API.
    const contactHref = computed(
        () =>
            `mailto:organiser@hollowhall.example?subject=${encodeURIComponent(`Booking ${props.booking.ref}`)}`,
    );

    watch(
        () => props.booking,
        () => {
            received.value = Date.now();
            now.value = Date.now();
        },
    );

    let timer = null;
    function tick() {
        now.value = Date.now();
        timer = setTimeout(tick, TICK_MS);
    }
    timer = setTimeout(tick, TICK_MS);
    onBeforeUnmount(() => clearTimeout(timer));

    const open = ref(false);
    const busy = ref(false);
    const failed = ref(false);
    const trigger = ref(null);

    function show() {
        failed.value = false;
        open.value = true;
    }

    async function close() {
        open.value = false;
        await nextTick();
        trigger.value?.focus();
    }

    async function confirm() {
        busy.value = true;
        failed.value = false;
        try {
            const booking = await cancelBooking(props.booking.ref);
            open.value = false;
            emit("cancelled", booking);
        } catch (error) {
            if (error.response?.status === 409) {
                // Too late, or no longer confirmed: show what the server says now.
                if (error.response.data?.code === "cancel_closed") closedByServer.value = true;
                open.value = false;
                emit("refresh");
            } else {
                failed.value = true;
            }
        } finally {
            busy.value = false;
        }
    }
</script>

<template>
    <section v-if="state !== 'none'" class="booking-manage" data-test="booking-manage">
        <template v-if="state === 'cancelled'">
            <h2 class="label booking-manage-heading">What happened /</h2>
            <p class="booking-manage-text">You cancelled this booking.</p>
            <p v-if="refund" class="booking-manage-refund">
                <RefundStatus :status="refund.status" />
            </p>
            <p v-if="refund?.status === 'failed'" class="booking-manage-text">
                The refund of {{ formatPrice(refund.amount) }} did not go through. The booking stays
                cancelled.
            </p>
            <div class="booking-manage-actions">
                <RouterLink
                    v-if="upcoming"
                    class="btn btn-primary"
                    :to="`/events/${booking.event.id}`"
                >
                    Book again
                </RouterLink>
                <TextLink class="booking-manage-link" to="/events">See other events</TextLink>
            </div>
        </template>

        <template v-else>
            <h2 class="label booking-manage-heading">Need to cancel? /</h2>
            <template v-if="state === 'available' && !paid">
                <p class="booking-manage-text">
                    You can cancel until <DateTime :value="booking.cancelUntil" />. Nothing was
                    charged.
                </p>
                <button
                    ref="trigger"
                    type="button"
                    class="btn btn-outline booking-manage-button"
                    data-test="cancel-booking"
                    @click="show"
                >
                    Cancel booking
                </button>
            </template>
            <template v-else>
                <p class="booking-manage-text" data-test="contact-organiser-text">
                    {{
                        paid
                            ? "Paid tickets can't be cancelled in the app."
                            : "It is too late to cancel in the app."
                    }}
                    Message the organiser<template v-if="organiser">, {{ organiser }},</template>
                    about {{ paid ? "refunds or changes" : "changes" }}. They usually reply within 2
                    working days.
                </p>
                <a
                    class="btn btn-outline booking-manage-button"
                    :href="contactHref"
                    data-test="contact-organiser"
                >
                    Contact organiser
                </a>
            </template>
        </template>

        <CancelBookingDialog
            v-if="open"
            :booking="booking"
            :busy="busy"
            :failed="failed"
            @confirm="confirm"
            @close="close"
        />
    </section>
</template>

<style scoped>
    .booking-manage {
        margin-top: 31px;
        padding-top: 24px;
        border-top: 1px solid var(--ah-rule);
    }
    .booking-manage-heading {
        margin: 0 0 11px;
        color: var(--ah-ash);
    }
    .booking-manage-text {
        margin: 0 0 10px;
        font-size: 0.9375rem;
        line-height: 1.47;
    }
    .booking-manage-button {
        justify-content: center;
        height: 50px;
        padding: 0 29.5px;
        font: 500 0.8125rem/1 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-transform: uppercase;
    }
    .booking-manage-refund {
        margin: 0 0 16px;
    }
    .booking-manage-actions {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 24px;
    }
    .booking-manage-link {
        align-self: flex-start;
    }
    @media (min-width: 576px) {
        .booking-manage-button {
            align-self: flex-start;
        }
    }
    @media (max-width: 575.98px) {
        .booking-manage-button {
            display: flex;
            width: 100%;
        }
    }
</style>
