<script setup>
    import { computed } from "vue";
    import { AREA_OPTIONS, DEFAULT_AREA, WHEN_OPTIONS } from "../../utils/listingQuery.js";

    // The filters that are on, as bone chips with a ×, for the phone (390 px).
    const props = defineProps({
        // { when, area }
        filters: { type: Object, required: true },
    });
    const emit = defineEmits(["remove"]);

    const chips = computed(() => {
        const list = [];
        const when = WHEN_OPTIONS.find((option) => option.value === props.filters.when);
        if (when) list.push({ key: "when", label: when.label });
        if (props.filters.area && props.filters.area !== "any") {
            const area = AREA_OPTIONS.find((option) => option.value === props.filters.area);
            list.push({ key: "area", label: area?.label ?? DEFAULT_AREA });
        }
        return list;
    });
</script>

<template>
    <ul v-if="chips.length" class="active-chips" aria-label="Active filters">
        <li v-for="chip in chips" :key="chip.key">
            <button
                type="button"
                class="chip-filter chip-filter-active active-chip"
                :aria-label="`Remove ${chip.label}`"
                @click="emit('remove', chip.key)"
            >
                {{ chip.label }}
                <span aria-hidden="true">×</span>
            </button>
        </li>
    </ul>
</template>

<style scoped>
    .active-chips {
        display: flex;
        gap: 10px;
        padding: 0;
        margin: 0;
        list-style: none;
    }
    .active-chip {
        gap: 8px;
    }
</style>
