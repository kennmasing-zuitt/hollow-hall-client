<script setup>
    // The Bookings tools (Figma 80-2463 and 103-3873). Row 1: search, BUYERS / ATTENDEES and the
    // default slot (the page puts Export CSV there). Row 2: the Event, date and Status chips and
    // the `count` slot. The page owns the state: this only shows it and reports what changed.
    import { computed } from "vue";
    import AdminFilterChip from "../../../components/ui/AdminFilterChip.vue";
    import AdminSegmentToggle from "../../../components/ui/AdminSegmentToggle.vue";
    import { DATE_FILTERS, STATUS_FILTERS } from "../lib/adminBookings.js";
    import { useMediaQuery } from "../../../lib/useMediaQuery.js";

    const props = defineProps({
        // The text in the search box (v-model:search).
        search: { type: String, default: "" },
        // BUYERS or ATTENDEES (v-model:mode).
        mode: { type: String, default: "buyers" },
        // { event, date, status }
        filters: { type: Object, required: true },
        // [{ id, title }] for the Event chip.
        events: { type: Array, default: () => [] },
    });
    const emit = defineEmits(["update:search", "update:mode", "change"]);

    const MODES = [
        { key: "buyers", label: "Buyers" },
        { key: "attendees", label: "Attendees" },
    ];

    const eventOptions = computed(() => [
        { key: "", label: "All events" },
        ...props.events.map((event) => ({ key: event.id, label: event.title })),
    ]);
    const optionLabel = (options, key) => options.find((o) => o.key === key)?.label ?? "";

    // The chips read "EVENT: ALL", "LAST 7 DAYS" and "STATUS: ALL" (CSS makes them capitals).
    const eventLabel = computed(() => {
        const title = props.filters.event && optionLabel(eventOptions.value, props.filters.event);
        return `Event: ${title || "All"}`;
    });
    const dateLabel = computed(() => optionLabel(DATE_FILTERS, props.filters.date) || "Any time");
    const statusLabelText = computed(() => {
        const name = props.filters.status && optionLabel(STATUS_FILTERS, props.filters.status);
        return `Status: ${name || "All"}`;
    });

    const isNarrow = useMediaQuery("(max-width: 767.98px)");
</script>

<template>
    <div class="bookings-filters">
        <div class="filters-top">
            <div class="filters-search">
                <i class="bi bi-search filters-search-icon" aria-hidden="true" />
                <label class="visually-hidden" for="bookings-search">Search bookings</label>
                <input
                    id="bookings-search"
                    class="form-control"
                    type="search"
                    :value="search"
                    :placeholder="
                        isNarrow
                            ? 'Booking no., email or name'
                            : 'Search booking no., email or name'
                    "
                    autocomplete="off"
                    @input="emit('update:search', $event.target.value)"
                />
            </div>
            <div class="filters-actions">
                <AdminSegmentToggle
                    :model-value="mode"
                    :options="MODES"
                    label="Show buyers or attendees"
                    @update:model-value="emit('update:mode', $event)"
                />
                <div v-if="$slots.default" class="filters-action"><slot /></div>
            </div>
        </div>
        <div class="filters-chips">
            <div class="chip-row" data-test="chip-row">
                <AdminFilterChip
                    class="chip-event"
                    :label="eventLabel"
                    menu-label="Event"
                    :options="eventOptions"
                    :model-value="filters.event"
                    :active="Boolean(filters.event)"
                    @update:model-value="emit('change', { event: $event })"
                />
                <AdminFilterChip
                    class="chip-date"
                    :label="dateLabel"
                    menu-label="Date"
                    :options="DATE_FILTERS"
                    :model-value="filters.date"
                    :active="filters.date !== 'all'"
                    @update:model-value="emit('change', { date: $event })"
                />
                <AdminFilterChip
                    class="chip-status"
                    :label="statusLabelText"
                    menu-label="Status"
                    :options="STATUS_FILTERS"
                    :model-value="filters.status"
                    :active="Boolean(filters.status)"
                    @update:model-value="emit('change', { status: $event })"
                />
            </div>
            <div v-if="$slots.count" class="filters-count"><slot name="count" /></div>
        </div>
    </div>
</template>

<style scoped>
    .bookings-filters {
        display: flex;
        flex-direction: column;
        gap: 32px;
    }
    .filters-top {
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .filters-search {
        position: relative;
        flex: 1 1 auto;
        min-width: 0;
    }
    .filters-search .form-control {
        height: 46px;
        padding-left: 36px;
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        letter-spacing: 0;
    }
    .filters-search-icon {
        position: absolute;
        top: 50%;
        left: 16px;
        color: var(--ah-ash);
        font-size: 0.75rem;
        transform: translateY(-50%);
        pointer-events: none;
    }
    .filters-actions {
        display: flex;
        flex: none;
        align-items: center;
        gap: 12px;
    }
    .filters-action :deep(.btn) {
        min-width: 200px;
        justify-content: center;
    }
    .filters-chips {
        display: flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: 12px;
    }
    .chip-row {
        display: flex;
        flex: none;
        gap: 10px;
    }
    .filters-count {
        margin-left: auto;
        color: var(--ah-ash);
        font: 400 0.75rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.14em;
        text-transform: uppercase;
        white-space: nowrap;
    }
    @media (max-width: 767.98px) {
        .bookings-filters {
            gap: 16px;
        }
        .filters-top {
            flex-wrap: wrap;
            gap: 16px;
        }
        .filters-search {
            flex: 1 0 100%;
        }
        .filters-actions {
            flex: 1 1 100%;
            justify-content: space-between;
            min-width: 0;
            margin-right: -24px;
            padding-right: 24px;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .filters-action {
            flex: none;
        }
        .filters-action :deep(.btn) {
            min-width: 0;
            width: 100%;
            height: 36px;
            padding: 0 8px;
            justify-content: center;
            white-space: nowrap;
        }
        .filters-chips {
            flex-direction: column;
            align-items: stretch;
            min-width: 0;
            gap: 14px;
        }
        /* One scrolling row, in the Figma order: date, event, status. */
        .chip-row {
            margin-right: -24px;
            padding-right: 24px;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .chip-date {
            order: 1;
        }
        .chip-event {
            order: 2;
        }
        .chip-status {
            order: 3;
        }
        .filters-count {
            margin-left: 0;
            font-size: 0.6875rem;
        }
    }
</style>
