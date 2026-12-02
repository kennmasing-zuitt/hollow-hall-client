<script setup>
    import { computed } from "vue";
    import { maxQtyFor, totalFor } from "../../utils/booking.js";
    import { formatDate, formatTime } from "../../utils/format.js";
    import PriceText from "../Price.vue";
    import EventFacts from "./EventFacts.vue";
    import QtyStepper from "./QtyStepper.vue";
    import TierPicker from "./TierPicker.vue";

    // The ticket-summary panel: facts, one tier, one quantity, the total and Book.
    const props = defineProps({
        event: { type: Object, required: true },
        tierId: { type: String, default: "" },
        qty: { type: Number, default: 1 },
        // True when nothing on this event can be bought.
        soldOut: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:tierId", "update:qty", "book"]);

    const tier = computed(() => props.event.tiers?.find((t) => t.id === props.tierId) ?? null);
    const total = computed(() => totalFor(tier.value, props.qty));
    const canBook = computed(() => Boolean(tier.value) && !props.soldOut);

    const facts = computed(() => [
        { label: "Gates", value: props.event.doorsAt ? formatTime(props.event.doorsAt) : "" },
        { label: "Show", value: formatTime(props.event.startsAt) },
        { label: "Venue", value: props.event.venue },
        { label: "Age", value: props.event.ageLimit },
    ]);
</script>

<template>
    <aside class="booking ticket-summary" aria-label="Tickets">
        <div class="label booking-kicker">Admit one / {{ event.title }}</div>
        <div class="booking-date">{{ formatDate(event.startsAt) }}</div>
        <EventFacts class="booking-facts" :rows="facts" />

        <div class="booking-divider" aria-hidden="true"></div>

        <div class="label booking-choose">Choose tickets /</div>
        <TierPicker
            :tiers="event.tiers ?? []"
            :event-id="String(event.id)"
            :model-value="tierId"
            @update:model-value="emit('update:tierId', $event)"
        />
        <div v-if="!soldOut" class="booking-qty">
            <span class="label">Quantity</span>
            <QtyStepper
                :model-value="qty"
                :max="maxQtyFor(tier)"
                :disabled="!tier"
                @update:model-value="emit('update:qty', $event)"
            />
        </div>

        <div v-if="tier" class="ts-total booking-total">
            <span class="label">Total · {{ qty }} {{ qty === 1 ? "ticket" : "tickets" }}</span>
            <span class="ts-total-value booking-total-value" data-test="panel-total">
                <PriceText :amount="total" />
            </span>
        </div>

        <!-- On a phone the pinned bar books instead, so there is one red button in view. -->
        <button
            type="button"
            class="btn btn-primary booking-book d-none d-md-flex"
            :disabled="!canBook"
            @click="emit('book')"
        >
            {{ soldOut ? "Sold out" : "Book tickets" }}
        </button>
        <p class="ts-note mono booking-note">
            All-in price. Fees included. You will be asked to sign in before you pay.
        </p>
    </aside>
</template>

<style scoped>
    .booking-date {
        margin: 12px 0 20px;
        color: var(--ah-white);
        font: 800 2.5rem/1 var(--ah-font-display);
        text-transform: uppercase;
    }
    .booking-divider {
        margin: 24px 0;
        border-top: 1px dashed var(--ah-ash);
    }
    .booking-choose {
        margin-bottom: 12px;
    }
    .booking-qty {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-top: 16px;
    }
    .booking-total {
        margin-top: 24px;
    }
    .booking-book {
        width: 100%;
        justify-content: center;
        margin-top: 20px;
    }
</style>
