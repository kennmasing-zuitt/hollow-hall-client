<script setup>
    import { computed, ref } from "vue";
    import { ticketCount, totalForQuantities } from "../../utils/booking.js";
    import { formatSubBarDate, formatTime } from "../../utils/format.js";
    import PriceText from "../Price.vue";
    import EventFacts from "./EventFacts.vue";
    import TierPicker from "./TierPicker.vue";

    // The ticket-summary panel: facts, a stepper per tier, the total and Book.
    // v-model:quantities is `{ tierId: n }`.
    const props = defineProps({
        event: { type: Object, required: true },
        quantities: { type: Object, default: () => ({}) },
        // True when nothing on this event can be bought.
        soldOut: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:quantities", "book"]);

    // The page watches this button to know when the pinned phone bar is needed.
    const bookButton = ref(null);
    defineExpose({ bookButton });

    const count = computed(() => ticketCount(props.quantities));
    const total = computed(() => totalForQuantities(props.event, props.quantities));
    const canBook = computed(() => count.value > 0 && !props.soldOut);

    // Figma shows the venue name only (no town) in capitals.
    const venueName = computed(() => (props.event.venue ?? "").split(",")[0].trim().toUpperCase());

    const facts = computed(() => [
        { label: "Gates", value: props.event.doorsAt ? formatTime(props.event.doorsAt) : "" },
        { label: "Show", value: formatTime(props.event.startsAt) },
        { label: "Venue", value: venueName.value },
        { label: "Age", value: props.event.ageLimit },
    ]);
</script>

<template>
    <aside class="booking ticket-summary" aria-label="Tickets">
        <div class="label booking-kicker">Admit one / {{ event.title }}</div>
        <div class="booking-date">{{ formatSubBarDate(event.startsAt) }}</div>
        <EventFacts class="booking-facts" :rows="facts" />

        <div class="booking-divider" aria-hidden="true"></div>

        <div class="label booking-choose">Choose tickets /</div>
        <TierPicker
            :tiers="event.tiers ?? []"
            :event-id="String(event.id)"
            :model-value="quantities"
            @update:model-value="emit('update:quantities', $event)"
        />

        <div class="ts-total booking-total">
            <span class="label">Total · {{ count }} {{ count === 1 ? "ticket" : "tickets" }}</span>
            <span class="ts-total-value booking-total-value" data-test="panel-total">
                <PriceText :amount="total" />
            </span>
        </div>

        <button
            ref="bookButton"
            type="button"
            class="btn btn-primary booking-book"
            :disabled="!canBook"
            @click="emit('book')"
        >
            {{ soldOut ? "Sold out" : "Book tickets" }}
        </button>
        <p class="ts-note booking-note">All-in price. You won't be charged yet. Sign in to book.</p>
    </aside>
</template>

<style scoped>
    /* Figma 39-644: panel 600px wide with 40px padding; 24px on a phone (39-842). */
    .booking {
        padding: 40px;
    }
    .booking-date {
        margin: 12px 0 24px;
        color: var(--ah-white);
        font: 800 3.5rem/1 var(--ah-font-display);
        text-transform: uppercase;
    }
    /* Fact rows are 59px tall with a hairline under each, no rule above the first. */
    .booking-facts.facts {
        text-transform: none;
    }
    .booking-facts :deep(.facts-row) {
        align-items: center;
        min-height: 59px;
        padding: 0;
    }
    .booking-facts :deep(.facts-row:first-child) {
        border-top: 0;
    }
    .booking-facts :deep(.facts-label) {
        font: 500 0.75rem/1.2 var(--ah-font-label);
        letter-spacing: 0.32em;
        text-transform: uppercase;
    }
    /* The dashed rule runs edge to edge, so it sits outside the panel padding. */
    .booking-divider {
        margin: 40px -40px;
        border-top: 1px dashed var(--ah-ash);
    }
    .booking-choose {
        margin-bottom: 12px;
    }
    .booking-total {
        margin-top: 24px;
    }
    .booking-book {
        width: 100%;
        height: 56px;
        justify-content: center;
        margin-top: 16px;
        /* Keeps the button clear of the pinned phone bar when it is scrolled into view. */
        scroll-margin-bottom: 96px;
    }
    .booking-note {
        margin: 12px 0 0;
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        white-space: nowrap;
    }
    @media (max-width: 767.98px) {
        .booking {
            padding: 24px;
        }
        .booking-divider {
            margin: 32px -24px;
        }
        .booking-note {
            white-space: normal;
        }
    }
</style>
