<script setup>
    import { computed } from "vue";
    import { isSelectable, tierAvailability } from "../../utils/booking.js";
    import PriceText from "../Price.vue";

    // One VIP tier as a radio card. v-model is the chosen tier id.
    // The selected card gets a thin brass line (vip-line), never a fill.
    const props = defineProps({
        tier: { type: Object, required: true },
        // 1-based position among the VIP tiers: "VIP · TIER 1".
        number: { type: Number, default: 1 },
        modelValue: { type: String, default: "" },
        groupId: { type: String, default: "vip-tiers" },
    });
    const emit = defineEmits(["update:modelValue"]);

    const selectable = computed(() => isSelectable(props.tier));
    const selected = computed(() => props.modelValue === props.tier.id);
</script>

<template>
    <label
        class="vip-card"
        :class="{ 'vip-line': selected, 'is-selected': selected, 'is-disabled': !selectable }"
        data-test="vip-tier"
    >
        <input
            class="vip-card-input"
            type="radio"
            :name="groupId"
            :value="tier.id"
            :checked="selected"
            :disabled="!selectable"
            @change="emit('update:modelValue', tier.id)"
        />
        <span class="vip-card-head">
            <span>
                <span class="label vip-label vip-card-kicker">VIP · Tier {{ number }}</span>
                <span class="vip-card-name">{{ tier.name }}</span>
            </span>
            <span class="vip-card-price">
                <span v-if="tier.soldOut" class="chip chip-sold-out">Sold out</span>
                <PriceText v-if="Number.isFinite(tier.price)" :amount="tier.price" />
                <span class="mono vip-card-allin">All-in. Includes general admission.</span>
            </span>
        </span>
        <span v-if="tier.description" class="vip-card-desc">{{ tier.description }}</span>
        <!-- Benefits are plain text. Any icon would be decoration only. -->
        <ul v-if="tier.benefits?.length" class="vip-card-benefits">
            <li v-for="benefit in tier.benefits" :key="benefit">
                <span class="vip-card-tick" aria-hidden="true"></span>{{ benefit }}
            </li>
        </ul>
        <span class="mono vip-card-left">{{ tierAvailability(tier) }}</span>
    </label>
</template>

<style scoped>
    .vip-card {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
        cursor: pointer;
    }
    .vip-card.is-disabled {
        cursor: default;
    }
    .vip-card-input {
        position: absolute;
        inset: 0;
        margin: 0;
        opacity: 0;
        pointer-events: none;
    }
    .vip-card:has(.vip-card-input:focus-visible) {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
    .vip-card-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px 24px;
    }
    .vip-card-kicker {
        display: block;
        margin-bottom: 8px;
    }
    .vip-card-name {
        display: block;
        color: var(--ah-white);
        font: 800 1.75rem/1.1 var(--ah-font-display);
        text-transform: uppercase;
    }
    .is-disabled .vip-card-name {
        color: var(--ah-ash);
    }
    .vip-card-price {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 4px;
        color: var(--ah-white);
        font: 800 1.75rem/1 var(--ah-font-display);
    }
    .vip-card-price :deep(.mono) {
        font: inherit;
        letter-spacing: normal;
    }
    .vip-card-price .vip-card-allin {
        color: var(--ah-ash);
        font: 400 0.8125rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.08em;
    }
    .vip-card-desc {
        color: var(--ah-bone);
    }
    .vip-card-benefits {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 0;
        padding: 0;
        list-style: none;
        color: var(--ah-bone);
    }
    .vip-card-tick {
        display: inline-block;
        width: 6px;
        height: 6px;
        margin-right: 12px;
        background: var(--ah-ash);
        vertical-align: middle;
    }
    .vip-card-left {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    @media (max-width: 767.98px) {
        .vip-card-price {
            align-items: flex-start;
        }
    }
</style>
