<script setup>
    // Step 2: the ticket tiers. The parent owns the tier list (v-model) and the errors.
    import { ref, watch } from "vue";
    import TierEditor from "./TierEditor.vue";
    import { newTier } from "../../utils/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Array, required: true },
        // Errors by tier id: { [id]: { price: "...", ... } }
        errors: { type: Object, default: () => ({}) },
    });
    const emit = defineEmits(["update:modelValue"]);

    // One tier is open at a time.
    const openId = ref(null);

    // After a failed "Save and continue", open the first tier that has a problem.
    watch(
        () => props.errors,
        (errors) => {
            const first = props.modelValue.find((tier) => errors[tier.id]);
            if (first) openId.value = first.id;
        },
    );

    function add() {
        const tier = newTier();
        emit("update:modelValue", [...props.modelValue, tier]);
        openId.value = tier.id;
    }

    function change(tier) {
        emit(
            "update:modelValue",
            props.modelValue.map((item) => (item.id === tier.id ? tier : item)),
        );
    }

    function remove(id) {
        emit(
            "update:modelValue",
            props.modelValue.filter((tier) => tier.id !== id),
        );
        if (openId.value === id) openId.value = null;
    }
</script>

<template>
    <div class="tiers-step">
        <div class="tiers-head">
            <p class="tiers-copy">
                Add the ticket tiers and VIP tiers for this event. Prices are all-in: fees are
                included.
            </p>
            <button type="button" class="btn btn-outline" @click="add">+ Add tier</button>
        </div>
        <ul v-if="modelValue.length" class="tiers-list">
            <TierEditor
                v-for="tier in modelValue"
                :key="tier.id"
                :model-value="tier"
                :open="openId === tier.id"
                :errors="errors[tier.id] ?? {}"
                @update:model-value="change"
                @toggle="openId = openId === tier.id ? null : tier.id"
                @remove="remove(tier.id)"
            />
        </ul>
        <p v-else class="mono tiers-empty">No tiers yet. Add the first one to set a price.</p>
    </div>
</template>

<style scoped>
    .tiers-step {
        max-width: 720px;
    }
    .tiers-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 16px;
        margin-bottom: 24px;
    }
    .tiers-copy {
        flex: 1 1 280px;
        max-width: 60ch;
        margin: 0;
        color: var(--ah-ash);
    }
    .tiers-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin: 0;
        padding: 0;
    }
    .tiers-empty {
        margin: 0;
        color: var(--ah-ash);
    }
</style>
