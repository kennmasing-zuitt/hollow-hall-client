<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import {
        isSelectable,
        orderedTiers,
        tierAvailability,
        tierType,
        tierTypeLabel,
    } from "../../utils/booking.js";
    import PriceText from "../Price.vue";

    // Pick one ticket tier. v-model is the tier id.
    // Sold-out tiers are disabled. "On request" tiers (skybox) link to the enquiry form instead.
    const props = defineProps({
        tiers: { type: Array, required: true },
        modelValue: { type: String, default: "" },
        groupId: { type: String, default: "tiers" },
        // Where the Enquire link of an "on request" tier goes.
        eventId: { type: String, default: "" },
    });
    const emit = defineEmits(["update:modelValue"]);

    // Tiers in the order the administrator set. Every tier shows, sold out or not.
    const sorted = computed(() => orderedTiers(props.tiers));
    const isSoldOut = (tier) =>
        Boolean(tier.soldOut) || (Number.isFinite(tier.remaining) && tier.remaining <= 0);

    const LOW_STOCK = 20;
    const isLow = (tier) => Number.isFinite(tier.remaining) && tier.remaining <= LOW_STOCK;
    const pick = (tier) => {
        if (isSelectable(tier)) emit("update:modelValue", tier.id);
    };
</script>

<template>
    <p v-if="!sorted.length" class="mono tiers-empty">No tickets on sale yet.</p>
    <div v-else class="tiers" role="radiogroup" aria-label="Ticket type">
        <template v-for="(tier, index) in sorted" :key="tier.id">
            <div v-if="tier.onRequest" class="tier tier--request">
                <div class="tier-main">
                    <span class="tier-name">{{ tier.name }}</span>
                    <span class="tier-note mono">
                        Tier {{ index + 1 }} · {{ tierTypeLabel(tier) }} ·
                        {{ tierAvailability(tier) }}
                    </span>
                </div>
                <RouterLink
                    class="tier-enquire label"
                    :to="{ name: 'Enquire', params: { id: eventId, tierId: tier.id } }"
                >
                    Enquire
                </RouterLink>
            </div>
            <label
                v-else
                class="tier"
                :class="{
                    'is-selected': modelValue === tier.id,
                    'is-disabled': !isSelectable(tier),
                }"
                :aria-disabled="!isSelectable(tier) ? 'true' : undefined"
            >
                <input
                    class="tier-input"
                    type="radio"
                    :name="groupId"
                    :value="tier.id"
                    :checked="modelValue === tier.id"
                    :disabled="!isSelectable(tier)"
                    @change="pick(tier)"
                />
                <span class="tier-main">
                    <span class="tier-name">{{ tier.name }}</span>
                    <span class="tier-note mono" :class="{ 'tier-note--low': isLow(tier) }">
                        Tier {{ index + 1 }} ·
                        <span :class="{ 'vip-label': tierType(tier) === 'vip' }">{{
                            tierTypeLabel(tier)
                        }}</span>
                        · {{ tierAvailability(tier) }}
                    </span>
                </span>
                <span class="tier-side">
                    <template v-if="isSoldOut(tier)">
                        <span v-if="Number.isFinite(tier.price)" class="tier-price is-muted">
                            <PriceText :amount="tier.price" />
                        </span>
                        <span class="chip chip-sold-out">Sold out</span>
                    </template>
                    <span v-else-if="tier.price === 0" class="tier-price mono">Free</span>
                    <PriceText v-else class="tier-price" :amount="tier.price" />
                </span>
            </label>
        </template>
    </div>
</template>

<style scoped>
    .tiers {
        display: flex;
        flex-direction: column;
    }
    .tier {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 12px 14px 16px;
        border-bottom: 1px solid var(--ah-rule);
        cursor: pointer;
    }
    .tier:first-child {
        border-top: 1px solid var(--ah-rule);
    }
    /* The selected row gets a thin red line on its left edge. */
    .tier.is-selected {
        background: var(--ah-haze);
        box-shadow: inset 2px 0 0 var(--ah-primary);
    }
    .tier.is-disabled {
        cursor: default;
    }
    .tier-input {
        position: absolute;
        inset: 0;
        margin: 0;
        opacity: 0;
        pointer-events: none;
    }
    .tier:has(.tier-input:focus-visible) {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
    .tier-main {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .tier-name {
        color: var(--ah-bone);
    }
    .is-disabled .tier-name {
        color: var(--ah-ash);
    }
    .tier-note {
        color: var(--ah-ash);
        text-transform: uppercase;
        overflow-wrap: anywhere;
    }
    .tier-note--low {
        color: var(--ah-signal);
    }
    .tier-price {
        color: var(--ah-white);
    }
    .tier-price.is-muted {
        color: var(--ah-ash);
    }
    .tier-side {
        display: flex;
        align-items: center;
        gap: 12px;
        flex: none;
    }
    .tiers-empty {
        margin: 0;
        padding: 14px 16px;
        color: var(--ah-ash);
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    .tier--request {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 12px 14px 16px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .tier--request:first-child {
        border-top: 1px solid var(--ah-rule);
    }
    .tier-enquire {
        flex: none;
        color: var(--ah-signal);
        text-decoration: none;
    }
    .tier-enquire:hover {
        color: var(--ah-bone);
    }
</style>
