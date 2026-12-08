<script setup>
    import { computed } from "vue";
    import { formatPrice } from "../../lib/format.js";

    // File is Price.vue (per plan); the multi-word name keeps eslint happy.
    defineOptions({ name: "PriceText" });

    const props = defineProps({
        amount: { type: Number, required: true },
    });

    const text = computed(() => formatPrice(props.amount));
</script>

<template>
    <span class="mono">{{ text }}</span>
</template>
