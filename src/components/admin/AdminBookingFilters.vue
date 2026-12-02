<script setup>
    // The search box and the Event, Date and Status filters. The page owns the state:
    // this only shows it and reports what the organiser changed. The default slot sits beside
    // the search box (the page puts the Export CSV button there).
    import { DATE_FILTERS, STATUS_FILTERS } from "../../utils/adminBookings.js";

    defineProps({
        // The text in the search box (v-model:search).
        search: { type: String, default: "" },
        // { event, date, status }
        filters: { type: Object, required: true },
        // [{ id, title }] for the Event filter.
        events: { type: Array, default: () => [] },
    });
    defineEmits(["update:search", "change"]);
</script>

<template>
    <div class="bookings-filters">
        <div class="filters-top">
            <div class="filters-search">
                <label class="visually-hidden" for="bookings-search">Search bookings</label>
                <input
                    id="bookings-search"
                    class="form-control"
                    type="search"
                    :value="search"
                    placeholder="Search booking no., email or name"
                    autocomplete="off"
                    @input="$emit('update:search', $event.target.value)"
                />
            </div>
            <div v-if="$slots.default" class="filters-action"><slot /></div>
        </div>
        <div class="filters-selects">
            <div class="filters-group">
                <label class="label" for="bookings-event">Event</label>
                <select
                    id="bookings-event"
                    class="form-select"
                    :value="filters.event"
                    @change="$emit('change', { event: $event.target.value })"
                >
                    <option value="">All events</option>
                    <option v-for="event in events" :key="event.id" :value="event.id">
                        {{ event.title }}
                    </option>
                </select>
            </div>
            <div class="filters-group">
                <label class="label" for="bookings-date">Date</label>
                <select
                    id="bookings-date"
                    class="form-select"
                    :value="filters.date"
                    @change="$emit('change', { date: $event.target.value })"
                >
                    <option v-for="item in DATE_FILTERS" :key="item.key" :value="item.key">
                        {{ item.label }}
                    </option>
                </select>
            </div>
            <div class="filters-group">
                <label class="label" for="bookings-status">Status</label>
                <select
                    id="bookings-status"
                    class="form-select"
                    :value="filters.status"
                    @change="$emit('change', { status: $event.target.value })"
                >
                    <option v-for="item in STATUS_FILTERS" :key="item.key" :value="item.key">
                        {{ item.label }}
                    </option>
                </select>
            </div>
        </div>
    </div>
</template>

<style scoped>
    .bookings-filters {
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .filters-top {
        display: flex;
        align-items: flex-start;
        gap: 16px;
    }
    .filters-search {
        flex: 1 1 auto;
        max-width: 640px;
    }
    .filters-action {
        flex: none;
        margin-left: auto;
    }
    .filters-selects {
        display: flex;
        flex-wrap: wrap;
        gap: 16px 24px;
    }
    .filters-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 180px;
    }
    .form-select {
        height: 48px;
        padding: 0 40px 0 16px;
        border: 1px solid var(--ah-rule);
        border-radius: 0;
        background-color: var(--ah-ink);
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='none' stroke='%23ece6dc' stroke-width='1.5' d='m2 5 6 6 6-6'/%3E%3C/svg%3E");
        color: var(--ah-bone);
        color-scheme: dark;
        font: 400 0.8125rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.08em;
    }
    .form-select:focus {
        border-color: var(--ah-signal);
        background-color: var(--ah-stage);
        box-shadow: none;
    }
    @media (max-width: 767.98px) {
        .filters-top {
            flex-direction: column;
            align-items: stretch;
        }
        .filters-action {
            margin-left: 0;
        }
        .filters-action :deep(.btn) {
            width: 100%;
            justify-content: center;
        }
        .filters-group {
            flex: 1 1 100%;
        }
    }
</style>
