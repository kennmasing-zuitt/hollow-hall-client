<script setup>
    import { computed } from "vue";
    import { WHEN_OPTIONS } from "../../utils/listingQuery.js";

    const props = defineProps({
        // { when, date, venue }
        filters: { type: Object, required: true },
        venues: { type: Array, default: () => [] },
        // Makes the field ids unique when the bar is on the page twice (page + sheet).
        idPrefix: { type: String, default: "filter" },
    });
    const emit = defineEmits(["update"]);

    const active = computed(() => Boolean(props.filters.when || props.filters.venue));
    // Keep the chosen venue in the list even if the data does not have it any more.
    const venueOptions = computed(() =>
        props.filters.venue && !props.venues.includes(props.filters.venue)
            ? [props.filters.venue, ...props.venues]
            : props.venues,
    );

    function update(change) {
        emit("update", {
            when: props.filters.when,
            date: props.filters.date,
            venue: props.filters.venue,
            ...change,
        });
    }

    // Pressing the chosen chip again turns it off.
    function chooseWhen(value) {
        update(props.filters.when === value ? { when: "", date: "" } : { when: value, date: "" });
    }
</script>

<template>
    <div class="filter-bar">
        <div class="filter-group" role="group" :aria-labelledby="`${idPrefix}-when`">
            <span :id="`${idPrefix}-when`" class="label filter-label">When</span>
            <div class="filter-chips">
                <button
                    v-for="option in WHEN_OPTIONS"
                    :key="option.value"
                    type="button"
                    class="filter-chip label"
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

        <div class="filter-group">
            <label :for="`${idPrefix}-venue`" class="label filter-label">Venue</label>
            <select
                :id="`${idPrefix}-venue`"
                class="form-select filter-select"
                :value="filters.venue"
                @change="update({ venue: $event.target.value })"
            >
                <option value="">All venues</option>
                <option v-for="venue in venueOptions" :key="venue" :value="venue">
                    {{ venue }}
                </option>
            </select>
        </div>

        <button
            v-if="active"
            type="button"
            class="filter-clear label"
            @click="update({ when: '', date: '', venue: '' })"
        >
            Clear
        </button>
    </div>
</template>

<style scoped>
    .filter-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px 32px;
    }
    .filter-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px 16px;
    }
    .filter-label {
        margin: 0;
    }
    .filter-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
    }
    .filter-chip {
        padding: 10px 14px;
        border: 1px solid var(--ah-rule);
        background: transparent;
        color: var(--ah-bone);
        transition:
            color 0.3s ease-out,
            border-color 0.3s ease-out;
    }
    .filter-chip:hover {
        border-color: var(--ah-signal);
        color: var(--ah-signal);
    }
    .filter-chip[aria-pressed="true"] {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .filter-date,
    .filter-select {
        width: auto;
        min-width: 180px;
        color-scheme: dark;
    }
    .filter-select {
        height: 48px;
        padding: 0 40px 0 16px;
        border: 1px solid var(--ah-rule);
        border-radius: 0;
        background-color: var(--ah-ink);
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='none' stroke='%23ece6dc' stroke-width='1.5' d='m2 5 6 6 6-6'/%3E%3C/svg%3E");
        color: var(--ah-bone);
        font: 400 0.8125rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.08em;
    }
    .filter-select:focus {
        border-color: var(--ah-signal);
        background-color: var(--ah-stage);
        box-shadow: none;
    }
    .filter-clear {
        margin-left: auto;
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
            gap: 28px;
        }
        .filter-group {
            flex-direction: column;
            align-items: flex-start;
        }
        .filter-select,
        .filter-date {
            width: 100%;
        }
        .filter-clear {
            display: none;
        }
    }
</style>
