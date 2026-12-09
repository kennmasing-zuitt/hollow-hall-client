<script setup>
    // Step 2: the ticket tiers. The parent owns the tier list (v-model) and the errors.
    import { computed, ref, watch } from "vue";
    import TierEditor from "./TierEditor.vue";
    import { EDITOR_COPY, EVENT_LIMITS, newTier } from "../lib/adminEvents.js";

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

    const full = computed(() => props.modelValue.length >= EVENT_LIMITS.tiers);

    function add() {
        if (full.value) return;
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

    // The "+ Add tier" link sits in the page's title row, so the page calls this.
    defineExpose({ add, full });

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
        <p class="tiers-copy">{{ EDITOR_COPY.tiersIntro }}</p>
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
        <!-- TODO(EBS-45): bundles (Buddy Pack, Supporter, VIP Pair) are not built yet. -->
        <p class="mono tiers-note">{{ EDITOR_COPY.bundlesNote }}</p>
    </div>
</template>

<style scoped>
    .tiers-copy {
        margin: 0 0 32px;
        color: var(--ah-ash);
    }
    .tiers-list {
        display: flex;
        flex-direction: column;
        gap: 32px;
        margin: 0;
        padding: 0;
    }
    .tiers-empty {
        margin: 0;
        color: var(--ah-ash);
    }
    .tiers-note {
        margin: 32px 0 0;
        color: var(--ah-ash);
        font-size: 0.75rem;
        text-transform: uppercase;
    }
</style>
