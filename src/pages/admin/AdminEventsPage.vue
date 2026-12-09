<script setup>
    // Organiser: the list of events with status, date, sold / capacity and gross.
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminEventRow from "../../mods/admin-events/components/AdminEventRow.vue";
    import AdminListToggle from "../../mods/admin-events/components/AdminListToggle.vue";
    import AdminStatusFilter from "../../components/ui/AdminStatusFilter.vue";
    import ListPagination from "../../components/ui/ListPagination.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { useAdminCreate } from "../../layouts/adminChrome.js";
    import { listAdminEvents } from "../../mods/admin-events/admin-events.api.js";
    import { parseAdminQuery, toAdminQuery } from "../../mods/admin-events/lib/adminEvents.js";
    import { errorKind, serverMessage } from "../../mods/admin-events/lib/serverErrors.js";

    const SEARCH_DELAY_MS = 300;

    const route = useRoute();
    const router = useRouter();

    // The search, the status filter and the page live in the address.
    const state = computed(() => parseAdminQuery(route.query));
    const stateKey = computed(() => JSON.stringify(toAdminQuery(state.value)));

    const status = ref("loading"); // loading | ready | error | forbidden
    const refusal = ref(""); // the server's sentence for a 403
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
        } catch (error) {
            if (!alive || id !== requestId) return;
            // A 401 already sent the user to sign in (api.js); a 403 is not a connection problem.
            const forbidden = errorKind(error) === "forbidden";
            refusal.value = forbidden ? serverMessage(error) : "";
            status.value = forbidden ? "forbidden" : "error";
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
    // The top bar's Create button is red here, and gone when there are no events at all.
    useAdminCreate(() => (isEmpty.value ? "none" : "primary"));
    const footnote = computed(() => {
        const n = result.value.counts.all ?? 0;
        return `${n} ${n === 1 ? "event" : "events"} · Gross includes fees · Refunds shown separately in reports`;
    });
</script>

<template>
    <LoadingState v-if="status === 'loading' && !loaded" label="Loading events" />
    <ErrorState
        v-else-if="status === 'forbidden'"
        title="We could not load the events"
        :message="refusal"
    />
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
        <h1 class="display page-title page-title--admin events-title">Events</h1>
        <!-- On a phone the top bar has no room for Create event, so it sits under the title. -->
        <RouterLink class="btn btn-primary events-create-mobile" :to="{ name: 'AdminEventNew' }">
            + Create event
        </RouterLink>

        <div class="events-tools">
            <div class="events-search">
                <i class="bi bi-search events-search-icon" aria-hidden="true" />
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
            <AdminListToggle class="events-toggle" />
        </div>

        <div v-if="result.items.length" :class="{ 'is-busy': status === 'loading' }">
            <div class="events-columns label" aria-hidden="true">
                <span class="events-col-event">Event</span>
                <span>Date</span>
                <span>Status</span>
                <span>Sold</span>
                <span class="events-col-gross">Gross</span>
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
        <p class="label events-note" data-test="events-note">{{ footnote }}</p>
    </div>
</template>

<style scoped>
    .events-crumb {
        margin-bottom: 8px;
    }
    .events-title {
        margin-bottom: 32px;
    }
    .events-create-mobile {
        display: none;
    }
    .events-tools {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 32px;
    }
    .events-search {
        position: relative;
        flex: 0 1 320px;
        min-width: 220px;
        margin-right: 0;
    }
    .events-search .form-control {
        height: 46px;
        padding-left: 36px;
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        letter-spacing: 0;
    }
    .events-search-icon {
        position: absolute;
        top: 50%;
        left: 16px;
        color: var(--ah-ash);
        font-size: 0.75rem;
        transform: translateY(-50%);
        pointer-events: none;
    }
    .events-toggle {
        margin-left: auto;
    }
    .events-columns {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) 244px 136px 140px 122px 88px;
        align-items: center;
        height: 40px;
        padding: 0 16px;
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    .events-col-event {
        grid-column: 1 / 3;
    }
    .events-col-gross {
        text-align: right;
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
    }
    @media (max-width: 767.98px) {
        .events-title {
            margin-bottom: 24px;
        }
        .events-create-mobile {
            display: flex;
            justify-content: center;
            width: 100%;
            margin-bottom: 24px;
        }
        .events-tools {
            margin-bottom: 8px;
        }
        .events-search {
            flex: 1 0 100%;
            margin-bottom: 6px;
        }
        .events-toggle {
            display: none;
        }
        .events-columns,
        .events-note {
            display: none;
        }
    }
</style>
