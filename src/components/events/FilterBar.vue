<script setup>
    import { computed } from "vue";
    import { AREA_OPTIONS, PRICE_OPTIONS, WHEN_OPTIONS } from "../../utils/listingQuery.js";
    import ChipSelect from "./ChipSelect.vue";

    const props = defineProps({
        // { when, date, venue, price, category, area }
        filters: { type: Object, required: true },
        // Category names from the API.
        categories: { type: Array, default: () => [] },
        // Makes the field ids unique when the bar is on the page twice (page + sheet).
        idPrefix: { type: String, default: "filter" },
        // The CLEAR link sits at the far right of the page bar. The sheet has its own.
        showClear: { type: Boolean, default: true },
    });
    const emit = defineEmits(["update", "clear"]);

    const categoryOptions = computed(() => [
        { value: "", label: "Any category" },
        ...props.categories.map((name) => ({ value: name, label: name })),
    ]);

    function update(change) {
        emit("update", {
            when: props.filters.when,
            date: props.filters.date,
            venue: props.filters.venue,
            price: props.filters.price,
            category: props.filters.category,
            area: props.filters.area,
            ...change,
        });
    }

    // Pressing the chosen chip again shows every date.
    function chooseWhen(value) {
        update(
            props.filters.when === value ? { when: "any", date: "" } : { when: value, date: "" },
        );
    }
</script>

<template>
    <div class="filter-bar">
        <div class="filter-main">
            <div class="filter-group" role="group" :aria-labelledby="`${idPrefix}-when`">
                <span :id="`${idPrefix}-when`" class="label filter-label">When</span>
                <div class="filter-chips">
                    <button
                        v-for="option in WHEN_OPTIONS"
                        :key="option.value"
                        type="button"
                        class="filter-chip chip-filter"
                        :class="{ 'chip-filter-active': filters.when === option.value }"
                        :aria-pressed="filters.when === option.value ? 'true' : 'false'"
                        @click="chooseWhen(option.value)"
                    >
                        {{ option.label }}
                    </button>
                </div>
            </div>

            <div v-if="filters.when === 'date'" class="filter-group">
                <label :for="`${idPrefix}-date`" class="label filter-label">Date</label>
                <input
                    :id="`${idPrefix}-date`"
                    type="date"
                    class="form-control filter-date"
                    :value="filters.date"
                    @input="update({ date: $event.target.value })"
                />
            </div>

            <div class="filter-group filter-selects">
                <ChipSelect
                    :id="`${idPrefix}-price`"
                    label="Price"
                    :options="PRICE_OPTIONS"
                    :model-value="filters.price"
                    @update:model-value="update({ price: $event })"
                />
                <ChipSelect
                    :id="`${idPrefix}-category`"
                    label="Category"
                    :options="categoryOptions"
                    :model-value="filters.category"
                    @update:model-value="update({ category: $event })"
                />
                <!-- TODO(EBS-n): Metro Manila is the only area until the backend has areas. -->
                <ChipSelect
                    :id="`${idPrefix}-area`"
                    label="Area"
                    :options="AREA_OPTIONS"
                    :model-value="filters.area"
                    @update:model-value="update({ area: $event })"
                />
            </div>
        </div>

        <button v-if="showClear" type="button" class="filter-clear label" @click="emit('clear')">
            Clear
        </button>
    </div>
</template>

<style scoped>
    .filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px 32px;
    }
    .filter-main {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px 36px;
    }
    .filter-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px 8px;
    }
    .filter-selects {
        gap: 12px 10px;
    }
    .filter-label {
        margin: 0;
    }
    .filter-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
    }
    .filter-date {
        width: auto;
        min-width: 180px;
        height: 36px;
        padding: 0 12px;
        border-radius: 0;
        color-scheme: dark;
    }
    .filter-clear {
        padding: 10px 0;
        border: 0;
        background: transparent;
        color: var(--ah-ash);
        transition: color 0.3s ease-out;
    }
    .filter-clear:hover {
        color: var(--ah-signal);
    }
    @media (max-width: 767.98px) {
        .filter-bar {
            flex-direction: column;
            align-items: stretch;
        }
        .filter-main {
            flex-direction: column;
            align-items: stretch;
            gap: 24px;
        }
        .filter-group {
            flex-direction: column;
            align-items: flex-start;
        }
        .filter-selects {
            align-items: stretch;
        }
        .filter-date {
            width: 100%;
        }
        .filter-clear {
            display: none;
        }
    }
</style>
