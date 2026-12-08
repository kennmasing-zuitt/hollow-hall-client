<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import ActiveChips from "../../mods/events/components/ActiveChips.vue";
    import CancelledBlock from "../../mods/events/components/CancelledBlock.vue";
    import ChipSelect from "../../mods/events/components/ChipSelect.vue";
    import EventCard from "../../mods/events/components/EventCard.vue";
    import EventCardSkeleton from "../../mods/events/components/EventCardSkeleton.vue";
    import FeaturedPick from "../../mods/events/components/FeaturedPick.vue";
    import FilterBar from "../../mods/events/components/FilterBar.vue";
    import FilterSheet from "../../mods/events/components/FilterSheet.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import { searchEvents } from "../../mods/events/events.api.js";
    import { isCancelled } from "../../mods/events/lib/events.js";
    import {
        activeFilterCount,
        parseListingQuery,
        SORT_OPTIONS,
        toListingQuery,
        toSearchParams,
    } from "../../mods/events/lib/listingQuery.js";

    const route = useRoute();
    const router = useRouter();

    // All state lives in the URL, so refresh and back/forward show the same results.
    // No `when` in the URL means THIS WEEK. The search box lives in the header band; a ?q= from
    // there (or from Home) still filters the list.
    const state = computed(() => parseListingQuery(route.query));
    const stateKey = computed(() => JSON.stringify(toListingQuery({ ...state.value, page: 1 })));
    const filters = computed(() => ({
        when: state.value.when,
        date: state.value.date,
        venue: state.value.venue,
        price: state.value.price,
        category: state.value.category,
        area: state.value.area,
    }));
    const filterCount = computed(() => activeFilterCount(state.value));
    const anyActive = computed(
        () =>
            Boolean(
                state.value.q || state.value.venue || state.value.price || state.value.category,
            ) || state.value.when !== "any",
    );

    const status = ref("loading"); // loading | ready | error
    const items = ref([]);
    const categories = ref([]);

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;

    // The mock API pages by 12; the page asks for every page and shows them all in one list.
    async function fetchAll(wanted) {
        const params = toSearchParams({ ...wanted, page: 1 });
        const first = await searchEvents(params);
        const all = [...first.items];
        for (let page = 2; page <= (first.totalPages ?? 1); page += 1) {
            const next = await searchEvents({ ...params, page: String(page) });
            all.push(...next.items);
        }
        return { items: all, categories: first.categories ?? [] };
    }

    async function load() {
        const id = ++requestId;
        status.value = "loading";
        try {
            const data = await fetchAll(state.value);
            if (!alive || id !== requestId) return;
            items.value = data.items;
            categories.value = data.categories;
            status.value = "ready";
        } catch {
            if (!alive || id !== requestId) return;
            status.value = "error";
        }
    }

    watch(
        stateKey,
        () => {
            // The route may already be somewhere else while this page leaves.
            if (route.name === "Events") load();
        },
        { immediate: true },
    );

    onBeforeUnmount(() => {
        alive = false;
    });

    // Change the URL. Nothing happens when it would stay the same.
    function go(next) {
        const query = toListingQuery({ ...next, page: 1 });
        if (JSON.stringify(query) === stateKey.value) return;
        router.replace({ path: "/events", query });
    }

    function setFilters(next) {
        go({ ...state.value, ...next });
    }
    function setSort(sort) {
        go({ ...state.value, sort });
    }
    // CLEAR: every date, no other filter, no search text.
    function clearAll() {
        go({ when: "any" });
    }
    // The × on a phone chip: THIS WEEK goes to every date, the area to all areas.
    function removeChip(key) {
        if (key === "when") setFilters({ when: "any", date: "" });
        else if (key === "area") setFilters({ area: "any" });
    }

    // Mobile filter sheet. "Show N events" counts the draft filters before they are applied.
    const sheetOpen = ref(false);
    const previewCount = ref(null);
    let previewId = 0;

    async function previewDraft(draft) {
        const id = ++previewId;
        previewCount.value = null;
        try {
            const data = await fetchAll({ ...state.value, ...draft });
            if (id === previewId && alive) {
                previewCount.value = data.items.filter((event) => !isCancelled(event)).length;
            }
        } catch {
            // The button then says "Show events".
        }
    }
    function applySheet(draft) {
        sheetOpen.value = false;
        setFilters(draft);
    }

    // Cancelled events come out of the grid and the count into their own block.
    const live = computed(() => items.value.filter((event) => !isCancelled(event)));
    const cancelled = computed(() => items.value.filter((event) => isCancelled(event)));
    // The pick leads the list as the featured block (one faded photo on the screen).
    const featured = computed(() => (live.value[0]?.pick ? live.value[0] : null));
    const cards = computed(() => (featured.value ? live.value.slice(1) : live.value));

    const countWord = computed(() => {
        if (status.value === "loading") return "Searching…";
        if (status.value === "error") return "Events";
        const count = live.value.length;
        return `${count} ${count === 1 ? "EVENT" : "EVENTS"} IN METRO MANILA`;
    });
</script>

<template>
    <section class="events-page">
        <header class="events-head">
            <div class="label">What's on /</div>
            <div class="events-title-row">
                <h1 class="display page-title events-count" aria-live="polite">{{ countWord }}</h1>
                <ChipSelect
                    id="events-sort"
                    class="events-sort d-none d-md-inline-flex"
                    variant="plain"
                    label="Sort"
                    :options="SORT_OPTIONS"
                    :model-value="state.sort"
                    @update:model-value="setSort"
                />
            </div>

            <FilterBar
                class="events-filters d-none d-md-flex"
                :filters="filters"
                :categories="categories"
                @update="setFilters"
                @clear="clearAll"
            />

            <div class="events-phone d-md-none">
                <div class="events-phone-buttons">
                    <button
                        type="button"
                        class="btn btn-outline events-filters-open"
                        @click="sheetOpen = true"
                    >
                        {{ filterCount > 0 ? `Filters · ${filterCount}` : "Filters" }}
                    </button>
                    <ChipSelect
                        id="events-sort-phone"
                        class="events-sort-phone"
                        variant="outline"
                        label="Sort"
                        :options="SORT_OPTIONS"
                        :model-value="state.sort"
                        @update:model-value="setSort"
                    />
                </div>
                <ActiveChips :filters="filters" @remove="removeChip" />
            </div>
        </header>

        <FilterSheet
            :open="sheetOpen"
            :filters="filters"
            :categories="categories"
            :count="previewCount"
            @draft="previewDraft"
            @apply="applySheet"
            @close="sheetOpen = false"
        />

        <div class="events-body" :aria-busy="status === 'loading'">
            <EventCardSkeleton v-if="status === 'loading'" />
            <ErrorState
                v-else-if="status === 'error'"
                title="Could not load events"
                message="Check your connection and try again. Your filters are kept."
                retryable
                @retry="load"
            />
            <template v-else>
                <EmptyState
                    v-if="live.length === 0"
                    :title="anyActive ? 'No events match' : 'No events yet'"
                    :message="
                        anyActive
                            ? 'Try a different day, price or category, or clear the filters.'
                            : 'No upcoming events right now. Check back soon.'
                    "
                >
                    <button
                        v-if="anyActive"
                        type="button"
                        class="btn btn-primary"
                        @click="clearAll"
                    >
                        Clear filters
                    </button>
                </EmptyState>
                <section v-if="featured" class="events-featured" aria-label="Pick of the week">
                    <FeaturedPick :event="featured" />
                </section>
                <ul v-if="cards.length" class="events-grid">
                    <li v-for="event in cards" :key="event.id">
                        <EventCard :event="event" />
                    </li>
                </ul>
                <CancelledBlock class="events-cancelled" :events="cancelled" />
            </template>
        </div>
    </section>
</template>

<style scoped>
    .events-page {
        padding: 62px 0 128px;
    }
    /* The head runs edge to edge so its closing rule does too. */
    .events-head {
        margin: 0 calc(-1 * var(--ah-edge)) 42px;
        padding: 0 var(--ah-edge) 33px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .events-title-row {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 24px;
        margin: 4px 0 21px;
    }
    .events-count {
        margin: 0;
    }
    .events-sort {
        flex: none;
        margin-bottom: -9px;
    }
    .events-phone {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin-top: 20px;
    }
    .events-phone-buttons {
        display: flex;
        gap: 10px;
    }
    .events-filters-open {
        flex: 1;
        height: 40px;
        padding: 0 12px;
        justify-content: center;
        font-size: 0.6875rem;
    }
    .events-sort-phone {
        flex: 1;
    }
    .events-featured {
        margin-bottom: 40px;
    }
    .events-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 40px;
        padding: 0;
        margin-bottom: 0;
        list-style: none;
    }
    .events-grid > li {
        display: block;
        min-width: 0;
    }
    .events-cancelled {
        margin-top: 72px;
    }
    @media (min-width: 768px) {
        .events-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 58px 32px;
        }
    }
    /* Three columns at most; fewer cards leave the slot empty and never stretch. */
    @media (min-width: 1104px) {
        .events-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }
    @media (max-width: 767.98px) {
        .events-page {
            padding: 32px 0 64px;
        }
        .events-head {
            margin-bottom: 24px;
            padding-bottom: 16px;
        }
        .events-title-row {
            margin-bottom: 0;
        }
    }
</style>
