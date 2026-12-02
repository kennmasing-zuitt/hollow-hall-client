<script setup>
    // Organiser: every booking of every buyer. Search and filter, then open one for details.
    // The address holds the search, filters and page, and the open booking: /admin/bookings
    // and /admin/bookings/:ref. Details open in a drawer on wide screens and full screen on
    // narrow ones. Reading only: no refunds or messages here.
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminBookingDetails from "../components/admin/AdminBookingDetails.vue";
    import AdminBookingDrawer from "../components/admin/AdminBookingDrawer.vue";
    import AdminBookingFilters from "../components/admin/AdminBookingFilters.vue";
    import AdminBookingRow from "../components/admin/AdminBookingRow.vue";
    import AdminLayout from "../components/admin/AdminLayout.vue";
    import ListPagination from "../components/events/ListPagination.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { notify } from "../notify.js";
    import {
        exportAdminBookings,
        fetchAdminBooking,
        listAdminBookings,
    } from "../services/adminBookings.js";
    import {
        bookingsCsvFilename,
        parseBookingsQuery,
        toBookingsQuery,
    } from "../utils/adminBookings.js";
    import { downloadText } from "../utils/download.js";
    import { useMediaQuery } from "../utils/useMediaQuery.js";

    const SEARCH_DELAY_MS = 300;

    const route = useRoute();
    const router = useRouter();

    // The search, the filters and the page live in the address.
    const state = computed(() => parseBookingsQuery(route.query));
    const query = computed(() => toBookingsQuery(state.value));
    const stateKey = computed(() => JSON.stringify(query.value));
    const onThisPage = () => route.name === "AdminBookings" || route.name === "AdminBookingDetail";

    // ---- The list ----------------------------------------------------------------------

    const status = ref("loading"); // loading | ready | error
    const result = ref({ items: [], page: 1, totalPages: 1, total: 0, events: [] });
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
            const data = await listAdminBookings(toBookingsQuery(wanted));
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
            if (onThisPage()) load();
        },
        { immediate: true },
    );

    // Change the list address, keeping the open booking (if any).
    function go(next) {
        const wanted = toBookingsQuery(next);
        if (JSON.stringify(wanted) === stateKey.value) return;
        router.replace({ name: route.name, params: route.params, query: wanted });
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

    const setFilter = (change) => go({ ...state.value, q: searchText.value, ...change, page: 1 });
    function clearAll() {
        searchText.value = "";
        clearTimer();
        go({});
    }

    const isFiltered = computed(() =>
        Boolean(state.value.q || state.value.event || state.value.date || state.value.status),
    );
    // No bookings at all (not just none that match).
    const isEmpty = computed(
        () => status.value === "ready" && !isFiltered.value && result.value.total === 0,
    );
    const count = computed(() => {
        const n = result.value.total;
        return `${n} ${n === 1 ? "booking" : "bookings"} · newest first`;
    });
    const noMatchMessage = computed(() =>
        state.value.q
            ? `Nothing matches "${state.value.q}" with these filters. Check the spelling or widen the filters.`
            : "No booking matches these filters. Try another date or status.",
    );

    // ---- Export ------------------------------------------------------------------------

    // The CSV holds every booking that matches the search and filters, not only this page. The
    // search text is the live text in the box, so the file matches what the organiser typed.
    const exporting = ref(false);
    async function exportCsv() {
        if (exporting.value) return;
        exporting.value = true;
        try {
            const wanted = toBookingsQuery({
                ...state.value,
                q: searchText.value,
                page: 1,
            });
            const csv = await exportAdminBookings(wanted);
            if (!alive) return;
            downloadText(bookingsCsvFilename(), csv);
            notify().success("CSV downloaded");
        } catch {
            if (alive) notify().error("We could not export the bookings. Try again.");
        } finally {
            exporting.value = false;
        }
    }
    const canExport = computed(() => status.value === "ready" && result.value.total > 0);

    // ---- One booking -------------------------------------------------------------------

    const isNarrow = useMediaQuery("(max-width: 767.98px)");
    const openRef = computed(() => (route.name === "AdminBookingDetail" ? route.params.ref : ""));

    const detail = ref({ status: "loading", booking: null }); // loading | ready | error | missing
    let detailId = 0;

    async function loadDetail() {
        const wanted = openRef.value;
        const id = ++detailId;
        if (!wanted) return;
        detail.value = { status: "loading", booking: null };
        try {
            const booking = await fetchAdminBooking(wanted);
            if (!alive || id !== detailId) return;
            detail.value = { status: "ready", booking };
        } catch (error) {
            if (!alive || id !== detailId) return;
            detail.value = {
                status: error?.response?.status === 404 ? "missing" : "error",
                booking: null,
            };
        }
    }

    watch(
        openRef,
        (now, before) => {
            if (now) {
                loadDetail();
                return;
            }
            detailId += 1;
            // The details closed: put the keyboard back on the row that was open.
            if (before) {
                nextTick(() => {
                    const rows = [...document.querySelectorAll("a[data-ref]")];
                    rows.find((row) => row.dataset.ref === before)?.focus();
                });
            }
        },
        { immediate: true },
    );

    // Back to the list as it was: the same search, filters and page.
    const listRoute = computed(() => ({ name: "AdminBookings", query: query.value }));
    const closeDetail = () => router.push(listRoute.value);
</script>

<template>
    <AdminLayout>
        <!-- Narrow screens: the details replace the list. -->
        <div v-if="openRef && isNarrow" data-test="booking-screen">
            <RouterLink class="label bookings-back" :to="listRoute">← Bookings</RouterLink>
            <div class="screen-head">
                <h1 class="mono screen-ref">{{ openRef }}</h1>
            </div>
            <LoadingState v-if="detail.status === 'loading'" label="Loading booking" />
            <ErrorState
                v-else-if="detail.status === 'error'"
                title="We could not load this booking"
                message="Check your connection and try again."
                retryable
                @retry="loadDetail"
            />
            <EmptyState
                v-else-if="detail.status === 'missing'"
                title="Booking not found"
                message="This booking number does not exist. It may have been typed wrong."
            />
            <AdminBookingDetails v-else :booking="detail.booking" />
        </div>

        <template v-else>
            <LoadingState v-if="status === 'loading' && !loaded" label="Loading bookings" />
            <ErrorState
                v-else-if="status === 'error'"
                title="We could not load the bookings"
                message="Check your connection and try again."
                retryable
                @retry="load"
            />
            <EmptyState
                v-else-if="isEmpty"
                heading-tag="h1"
                title="No bookings yet"
                message="Bookings appear here as soon as someone buys a ticket."
            />
            <div v-else>
                <div class="label bookings-crumb">Organiser / Bookings</div>
                <h1 class="display hollow bookings-title">Bookings</h1>

                <AdminBookingFilters
                    v-model:search="searchText"
                    :filters="state"
                    :events="result.events"
                    @change="setFilter"
                >
                    <button
                        type="button"
                        class="btn btn-outline"
                        data-test="export-csv"
                        :disabled="exporting || !canExport"
                        :aria-busy="exporting ? 'true' : undefined"
                        @click="exportCsv"
                    >
                        {{ exporting ? "Exporting…" : "Export CSV" }}
                    </button>
                </AdminBookingFilters>

                <p class="mono bookings-count" data-test="bookings-count" aria-live="polite">
                    {{ count }}
                </p>

                <div v-if="result.items.length" :class="{ 'is-busy': status === 'loading' }">
                    <div class="bookings-columns label" aria-hidden="true">
                        <span>Booking</span>
                        <span>Buyer</span>
                        <span>Event</span>
                        <span>Booked</span>
                        <span>Tickets</span>
                        <span class="col-total">Total</span>
                        <span>Status</span>
                    </div>
                    <ul class="bookings-list" aria-label="Bookings">
                        <AdminBookingRow
                            v-for="booking in result.items"
                            :key="booking.ref"
                            :booking="booking"
                            :query="query"
                        />
                    </ul>
                    <ListPagination
                        :page="result.page"
                        :total-pages="result.totalPages"
                        :state="state"
                        path="/admin/bookings"
                        :make-query="toBookingsQuery"
                    />
                </div>
                <EmptyState
                    v-else-if="status === 'ready'"
                    title="No bookings found"
                    :message="noMatchMessage"
                >
                    <button type="button" class="btn btn-primary" @click="clearAll">
                        Clear search and filters
                    </button>
                </EmptyState>
            </div>

            <!-- Wide screens: the drawer opens over the list. -->
            <AdminBookingDrawer v-if="openRef" :title="openRef" @close="closeDetail">
                <LoadingState v-if="detail.status === 'loading'" label="Loading booking" />
                <ErrorState
                    v-else-if="detail.status === 'error'"
                    title="We could not load this booking"
                    message="Check your connection and try again."
                    retryable
                    @retry="loadDetail"
                />
                <EmptyState
                    v-else-if="detail.status === 'missing'"
                    title="Booking not found"
                    message="This booking number does not exist. It may have been typed wrong."
                />
                <AdminBookingDetails v-else :booking="detail.booking" />
            </AdminBookingDrawer>
        </template>
    </AdminLayout>
</template>

<style scoped>
    .bookings-crumb {
        margin-bottom: 8px;
    }
    .bookings-title {
        margin: 0 0 32px;
        font-size: clamp(2.5rem, 8vw, 4rem);
        line-height: 0.95;
    }
    .bookings-count {
        margin: 32px 0 16px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .bookings-columns {
        display: grid;
        /* The same seven columns as AdminBookingRow. */
        grid-template-columns:
            minmax(150px, 1.3fr) minmax(0, 1.5fr) minmax(0, 1.5fr) minmax(130px, 1.2fr)
            minmax(70px, 0.7fr) minmax(70px, 0.8fr) minmax(100px, 0.9fr);
        gap: 16px;
        padding: 12px 8px;
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    .col-total {
        text-align: right;
    }
    .bookings-list {
        margin: 0;
        padding: 0;
    }
    .is-busy {
        opacity: 0.6;
    }
    .bookings-back {
        display: inline-block;
        margin-bottom: 16px;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .bookings-back:hover {
        color: var(--ah-signal);
    }
    .screen-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
    }
    .screen-ref {
        margin: 0;
        color: var(--ah-white);
        font-size: 1.125rem;
    }
    @media (max-width: 1099.98px) {
        .bookings-columns {
            display: none;
        }
        .bookings-list {
            border-top: 1px solid var(--ah-rule);
        }
    }
</style>
