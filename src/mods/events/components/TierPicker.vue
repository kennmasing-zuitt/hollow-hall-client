<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import {
        isSelectable,
        lineMax,
        MAX_QTY,
        orderedTiers,
        tierMeta,
    } from "../../bookings/lib/booking.js";
    import PriceText from "../../../components/ui/Price.vue";
    import QtyStepper from "./QtyStepper.vue";

    // The ticket rows: every tier has its own stepper, and tiers can be mixed.
    // v-model is an object of quantities, `{ tierId: n }`.
    // Sold-out tiers show a chip. "On request" tiers (skybox) link to the enquiry form instead.
    const props = defineProps({
        tiers: { type: Array, required: true },
        modelValue: { type: Object, default: () => ({}) },
        // Where the Enquire link of an "on request" tier goes.
        eventId: { type: String, default: "" },
        // Most tickets one order may hold, all tiers together: 6 on the event page, 4 at checkout.
        cap: { type: Number, default: MAX_QTY },
        // "checkout" is the taller list of Figma 42-827 (78px rows, 17px names).
        variant: { type: String, default: "" },
    });
    const emit = defineEmits(["update:modelValue"]);

    // Tiers in the order the administrator set. Every tier shows, sold out or not.
    const sorted = computed(() => orderedTiers(props.tiers));
    const isSoldOut = (tier) =>
        Boolean(tier.soldOut) || (Number.isFinite(tier.remaining) && tier.remaining <= 0);

    const qtyOf = (tier) => Number(props.modelValue?.[tier.id]) || 0;
    const setQty = (tier, value) =>
        emit("update:modelValue", { ...props.modelValue, [tier.id]: value });
</script>

<template>
    <p v-if="!sorted.length" class="mono tiers-empty">No tickets on sale yet.</p>
    <ul
        v-else
        class="tiers"
        :class="{ 'tiers--checkout': variant === 'checkout' }"
        aria-label="Ticket type"
    >
        <li
            v-for="(tier, index) in sorted"
            :key="tier.id"
            class="tier"
            :class="{
                'tier--request': tier.onRequest,
                'is-disabled': !tier.onRequest && !isSelectable(tier),
            }"
        >
            <span class="tier-main">
                <span class="tier-name">{{ tier.name }}</span>
                <span class="tier-meta mono">{{ tierMeta(tier, index) }}</span>
            </span>

            <template v-if="tier.onRequest">
                <span class="tier-price tier-price--request mono">On request</span>
                <RouterLink
                    class="tier-action tier-enquire label"
                    :to="{ name: 'Enquire', params: { id: eventId, tierId: tier.id } }"
                >
                    Enquire →
                </RouterLink>
            </template>
            <template v-else>
                <span v-if="tier.price === 0" class="tier-price mono">Free</span>
                <PriceText
                    v-else-if="Number.isFinite(tier.price)"
                    class="tier-price"
                    :amount="tier.price"
                />
                <span v-else class="tier-price"></span>
                <span v-if="isSoldOut(tier)" class="tier-action chip chip-sold-out">Sold out</span>
                <QtyStepper
                    v-else
                    class="tier-action tier-stepper"
                    size="sm"
                    :min="0"
                    :max="lineMax(tier, modelValue, cap)"
                    :label="`${tier.name} quantity`"
                    :noun="`${tier.name} tickets`"
                    :disabled="!isSelectable(tier)"
                    :model-value="qtyOf(tier)"
                    @update:model-value="setQty(tier, $event)"
                />
            </template>
        </li>
    </ul>
</template>

<style scoped>
    .tiers {
        display: flex;
        flex-direction: column;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    /* Figma 39-644: rows about 86px tall, name and meta left, price, then the stepper. */
    .tier {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto 118px;
        grid-template-areas: "main price action";
        align-items: center;
        column-gap: 16px;
        min-height: 86px;
        padding: 16px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .tier:first-child {
        border-top: 1px solid var(--ah-rule);
    }
    /* Checkout (Figma 42-827): rows 78px tall, names 17px, no rule above the first row. */
    .tiers--checkout .tier {
        min-height: 78px;
        padding: 0;
    }
    .tiers--checkout .tier:first-child {
        border-top: 0;
    }
    .tiers--checkout .tier-name {
        font-size: 1.0625rem;
    }
    .tiers--checkout .tier-price {
        font-size: 0.9375rem;
        letter-spacing: 0.04em;
    }
    .tiers--checkout .chip {
        font-size: 0.6875rem;
        letter-spacing: 0.2em;
    }
    .tier-main {
        grid-area: main;
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        overflow-wrap: normal;
    }
    .tier-name {
        color: var(--ah-bone);
        font-size: 1rem;
    }
    .is-disabled .tier-name {
        color: var(--ah-ash);
    }
    .tier-meta {
        color: var(--ah-ash);
        font-size: 0.6875rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        overflow-wrap: normal;
    }
    .tier-price {
        grid-area: price;
        justify-self: end;
        color: var(--ah-white);
    }
    .is-disabled .tier-price {
        color: var(--ah-ash);
    }
    .tier-action {
        grid-area: action;
        justify-self: end;
    }
    .tier--request {
        grid-template-columns: minmax(0, 1fr) auto auto;
    }
    .tier-enquire {
        color: var(--ah-signal);
        text-decoration: none;
        white-space: nowrap;
    }
    .tier-enquire:hover {
        color: var(--ah-bone);
    }
    .tiers-empty {
        margin: 0;
        padding: 14px 0;
        color: var(--ah-ash);
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    /* Phone: name and meta on top, then the price left and the stepper right on one line. */
    @media (max-width: 767.98px) {
        .tier,
        .tier--request {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
                "main main"
                "price action";
            row-gap: 12px;
            min-height: 0;
        }
        .tier-price {
            justify-self: start;
        }
        .tiers--checkout .tier {
            padding: 15px 0;
        }
    }
</style>
