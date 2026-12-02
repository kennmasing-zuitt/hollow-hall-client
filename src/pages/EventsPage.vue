<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import EventCard from "../components/events/EventCard.vue";
    import EventCardSkeleton from "../components/events/EventCardSkeleton.vue";
    import FilterBar from "../components/events/FilterBar.vue";
    import FilterSheet from "../components/events/FilterSheet.vue";
    import ListPagination from "../components/events/ListPagination.vue";
    import PickOfWeek from "../components/home/PickOfWeek.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import { searchEvents } from "../services/events.js";
    import { isCancelled } from "../utils/events.js";
    import { activeFilterCount, parseListingQuery, toListingQuery } from "../utils/listingQuery.js";

    const SEARCH_DELAY_MS = 300;

    const route = useRoute();
    const router = useRouter();

    // All state lives in the URL, so refresh and back/forward show the same results.
    const state = computed(() => parseListingQuery(route.query));
    const stateKey = computed(() => JSON.stringify(toListingQuery(state.value)));
    const filters = computed(() => ({
        when: state.value.when,
        date: state.value.date,
        venue: state.value.venue,
    }));
    const filterCount = computed(() => activeFilterCount(state.value));
    const anyActive = computed(() => Boolean(state.value.q) || filterCount.value > 0);

    const status = ref("loading"); // loading | ready | error
    const result = ref({ items: [], page: 1, totalPages: 1, total: 0 });
    const venues = ref([]);

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;

    async function load() {
        const id = ++requestId;
        const wanted = state.value;
        status.value = "loading";
        try {
            const data = await searchEvents(toListingQuery(wanted));
            if (!alive || id !== requestId) return;
            result.value = data;
            venues.value = data.venues ?? [];
            status.value = "ready";
            // A page number past the end (an old link) is moved to the last page.
            if (data.page !== wanted.page) go({ ...wanted, page: data.page });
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

    // Change the URL. Nothing happens when it would stay the same.
    function go(next) {
        const query = toListingQuery(next);
        if (JSON.stringify(query) === stateKey.value) return;
        router.replace({ path: "/events", query });
    }

    // Search: the text box keeps its own value; the URL follows 300 ms after typing stops.
    const searchText = ref(state.value.q);
    let searchTimer = null;
    const clearTimer = () => {
        clearTimeout(searchTimer);
        searchTimer = null;
    };

    function applySearch() {
        clearTimer();
        // The page only goes back to 1 when the search text really changed.
        const changed = searchText.value.trim() !== state.value.q;
        go({ ...state.value, q: searchText.value, page: changed ? 1 : state.value.page });
    }
    watch(searchText, () => {
        clearTimer();
        // The text already matches the URL (e.g. it was filled from back/forward): nothing to apply.
        if (searchText.value.trim() === state.value.q) return;
        searchTimer = setTimeout(applySearch, SEARCH_DELAY_MS);
    });
    // Back/forward or Clear changed the URL: show its text.
    watch(
        () => state.value.q,
        (q) => {
            if (q !== searchText.value.trim()) {
                clearTimer();
                searchText.value = q;
            }
        },
    );
    onBeforeUnmount(() => {
        alive = false;
        clearTimer();
    });

    function setFilters(next) {
        go({ ...state.value, ...next, q: searchText.value, page: 1 });
    }
    function clearAll() {
        searchText.value = "";
        clearTimer();
        go({});
    }

    // Mobile filter sheet. "Show N events" counts the draft filters before they are applied.
    const sheetOpen = ref(false);
    const previewCount = ref(null);
    let previewId = 0;

    async function previewDraft(draft) {
        const id = ++previewId;
        previewCount.value = null;
        try {
            const data = await searchEvents(toListingQuery({ ...state.value, ...draft, page: 1 }));
            if (id === previewId && alive) previewCount.value = data.total;
        } catch {
            // The button then says "Show events".
        }
    }
    function applySheet(draft) {
        sheetOpen.value = false;
        setFilters(draft);
    }

    // The pick leads page 1 as the featured block (one faded photo on the screen).
    const featured = computed(() => {
        const first = result.value.items[0];
        return result.value.page === 1 && first?.pick && !isCancelled(first) ? first : null;
    });
    const cards = computed(() =>
        featured.value ? result.value.items.slice(1) : result.value.items,
    );

    const countWord = computed(() => {
        if (status.value === "loading") return "Searching…";
        if (status.value === "error") return "Events";
        return `${result.value.total} ${result.value.total === 1 ? "event" : "events"}`;
    });
</script>

<template>
    <section class="events-page">
        <header class="events-head">
            <div class="label-lg">What's on /</div>
            <h1 class="display hollow events-count" aria-live="polite">{{ countWord }}</h1>

            <form class="events-search" role="search" @submit.prevent="applySearch">
                <label for="events-q" class="visually-hidden">Search events or acts</label>
                <input
                    id="events-q"
                    v-model="searchText"
                    type="search"
                    class="form-control"
                    placeholder="Search events or acts"
                    autocomplete="off"
                />
            </form>

            <div class="events-filters">
                <FilterBar
                    class="d-none d-md-flex"
                    :filters="filters"
                    :venues="venues"
                    @update="setFilters"
                />
                <button
                    type="button"
                    class="btn btn-outline d-md-none events-filters-open"
                    @click="sheetOpen = true"
                >
                    {{ filterCount > 0 ? `Filters · ${filterCount}` : "Filters" }}
                </button>
            </div>
        </header>

        <FilterSheet
            :open="sheetOpen"
            :filters="filters"
            :venues="venues"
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
                message="Check your connection and try again. Your search and filters are kept."
                retryable
                @retry="load"
            />
            <EmptyState
                v-else-if="result.items.length === 0"
                :title="anyActive ? 'No events match' : 'No events yet'"
                :message="
                    anyActive
                        ? 'Try a different name, day or venue, or clear the filters.'
                        : 'No upcoming events right now. Check back soon.'
                "
            >
                <button v-if="anyActive" type="button" class="btn btn-primary" @click="clearAll">
                    Clear filters
                </button>
            </EmptyState>
            <template v-else>
                <section v-if="featured" class="events-featured" aria-label="Pick of the week">
                    <PickOfWeek :event="featured" />
                </section>
                <ul v-if="cards.length" class="events-grid">
                    <li v-for="event in cards" :key="event.id">
                        <EventCard :event="event" />
                    </li>
                </ul>
                <ListPagination
                    :page="result.page"
                    :total-pages="result.totalPages"
                    :state="state"
                />
            </template>
        </div>
    </section>
</template>

<style scoped>
    .events-page {
        padding: 64px 0 128px;
    }
    .events-head {
        margin-bottom: 48px;
    }
    .events-count {
        margin: 12px 0 32px;
        font-size: 4rem;
        line-height: 0.95;
    }
    .events-search {
        max-width: 520px;
        margin-bottom: 24px;
    }
    .events-filters-open {
        width: 100%;
        justify-content: center;
    }
    .events-featured {
        margin-bottom: 48px;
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
    @media (min-width: 768px) {
        .events-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 32px;
        }
    }
    @media (min-width: 1104px) {
        .events-grid {
            grid-template-columns: repeat(3, 1fr);
        }
    }
    @media (max-width: 767.98px) {
        .events-page {
            padding: 40px 0 64px;
        }
        .events-count {
            font-size: 2.5rem;
        }
        .events-search {
            max-width: none;
        }
    }
</style>
