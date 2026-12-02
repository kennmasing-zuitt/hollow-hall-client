<script setup>
    // Organiser: the list of events with status, date, sold / capacity and gross.
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminEventRow from "../components/admin/AdminEventRow.vue";
    import AdminLayout from "../components/admin/AdminLayout.vue";
    import AdminStatusFilter from "../components/admin/AdminStatusFilter.vue";
    import ListPagination from "../components/events/ListPagination.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { listAdminEvents } from "../services/adminEvents.js";
    import { parseAdminQuery, toAdminQuery } from "../utils/adminEvents.js";

    const SEARCH_DELAY_MS = 300;

    const route = useRoute();
    const router = useRouter();

    // The search, the status filter and the page live in the address.
    const state = computed(() => parseAdminQuery(route.query));
    const stateKey = computed(() => JSON.stringify(toAdminQuery(state.value)));

    const status = ref("loading"); // loading | ready | error
    const result = ref({ items: [], page: 1, totalPages: 1, total: 0, counts: {} });
    // The first answer has arrived. After that, searching keeps the tools on screen.
    const loaded = ref(false);

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;

    async function load() {
        const id = ++requestId;
        const wanted = state.value;
        status.value = "loading";
        try {
            const data = await listAdminEvents(toAdminQuery(wanted));
            if (!alive || id !== requestId) return;
            result.value = data;
            loaded.value = true;
            status.value = "ready";
            // A page number past the end (an old link) moves to the last page.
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
            if (route.name === "AdminEvents") load();
        },
        { immediate: true },
    );

    function go(next) {
        const query = toAdminQuery(next);
        if (JSON.stringify(query) === stateKey.value) return;
        router.replace({ name: "AdminEvents", query });
    }

    // Search: the box keeps its own text; the address follows 300 ms after typing stops.
    const searchText = ref(state.value.q);
    let timer = null;
    const clearTimer = () => {
        clearTimeout(timer);
        timer = null;
    };
    watch(searchText, () => {
        clearTimer();
        if (searchText.value.trim() === state.value.q) return;
        timer = setTimeout(
            () => go({ ...state.value, q: searchText.value, page: 1 }),
            SEARCH_DELAY_MS,
        );
    });
    // Back/forward or Clear changed the address: show its text.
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

    const setStatus = (value) =>
        go({ ...state.value, q: searchText.value, status: value, page: 1 });
    function clearAll() {
        searchText.value = "";
        clearTimer();
        go({});
    }

    const isFiltered = computed(() => Boolean(state.value.q || state.value.status));
    // No events at all (not just none that match).
    const isEmpty = computed(
        () => status.value === "ready" && !state.value.q && (result.value.counts.all ?? 0) === 0,
    );
    const footnote = computed(() => {
        const n = result.value.counts.all ?? 0;
        return `${n} ${n === 1 ? "event" : "events"} · Gross includes fees · Refunds shown separately`;
    });
</script>

<template>
    <AdminLayout>
        <LoadingState v-if="status === 'loading' && !loaded" label="Loading events" />
        <ErrorState
            v-else-if="status === 'error'"
            title="We could not load the events"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />
        <EmptyState
            v-else-if="isEmpty"
            heading-tag="h1"
            title="Create your first event"
            message="Add the details, set ticket tiers and VIP, then publish. You can save a draft at any step."
        >
            <RouterLink class="btn btn-primary" :to="{ name: 'AdminEventNew' }">
                + Create event
            </RouterLink>
        </EmptyState>
        <div v-else>
            <div class="label events-crumb">Organiser / Events</div>
            <div class="events-head">
                <h1 class="display hollow events-title">Events</h1>
                <RouterLink class="btn btn-primary events-create" :to="{ name: 'AdminEventNew' }">
                    + Create event
                </RouterLink>
            </div>

            <div class="events-tools">
                <div class="events-search">
                    <label class="visually-hidden" for="admin-search">Search events</label>
                    <input
                        id="admin-search"
                        v-model="searchText"
                        class="form-control"
                        type="search"
                        placeholder="Search events"
                        autocomplete="off"
                    />
                </div>
                <AdminStatusFilter
                    :model-value="state.status"
                    :counts="result.counts"
                    @update:model-value="setStatus"
                />
            </div>

            <div v-if="result.items.length" :class="{ 'is-busy': status === 'loading' }">
                <div class="events-columns label" aria-hidden="true">
                    <span />
                    <span>Event</span>
                    <span>Date</span>
                    <span>Status</span>
                    <span>Sold</span>
                    <span>Gross</span>
                    <span />
                </div>
                <ul class="events-list" aria-label="Events">
                    <AdminEventRow v-for="event in result.items" :key="event.id" :event="event" />
                </ul>
                <ListPagination
                    :page="result.page"
                    :total-pages="result.totalPages"
                    :state="state"
                    path="/admin/events"
                    :make-query="toAdminQuery"
                />
            </div>
            <EmptyState v-else title="No events match" message="Try another search or status.">
                <button v-if="isFiltered" type="button" class="btn btn-outline" @click="clearAll">
                    Clear search and filters
                </button>
            </EmptyState>
            <p class="mono events-note">{{ footnote }}</p>
        </div>
    </AdminLayout>
</template>

<style scoped>
    .events-crumb {
        margin-bottom: 8px;
    }
    .events-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 24px;
        margin-bottom: 32px;
    }
    .events-title {
        font-size: clamp(2.5rem, 8vw, 4rem);
        line-height: 0.95;
    }
    .events-tools {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
        margin-bottom: 24px;
    }
    .events-search {
        flex: 0 1 320px;
        min-width: 220px;
    }
    .events-columns {
        display: grid;
        grid-template-columns: 48px minmax(0, 2.4fr) 1.4fr 1fr 1.4fr 0.8fr 48px;
        gap: 16px;
        padding: 12px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .events-list {
        margin: 0;
        padding: 0;
    }
    .is-busy {
        opacity: 0.6;
    }
    .events-note {
        margin: 32px 0 0;
        color: var(--ah-ash);
    }
    @media (max-width: 767.98px) {
        .events-create {
            width: 100%;
            justify-content: center;
        }
        .events-search {
            flex: 1 0 100%;
        }
        .events-columns {
            display: none;
        }
    }
</style>
