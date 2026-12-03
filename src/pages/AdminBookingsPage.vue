<script setup>
    // Organiser: every booking of every buyer. Search and filter, then open one for details.
    // The address holds the search, filters and the open booking: /admin/bookings and
    // /admin/bookings/:ref. Details open in a drawer on wide screens and full screen on narrow
    // ones. Reading only: no refunds or messages here.
    // Figma (EBS-46): no page numbers. The list shows the first page only (5 rows on a phone),
    // under "N OF <all time> · NEWEST FIRST", with what needs a reply under the table.
    // TODO(EBS-46): the list shows page 1 only until the design says how to reach older bookings.
    // A `page` in an old link is still read, and dropped on the next change.
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminBookingDetails from "../components/admin/AdminBookingDetails.vue";
    import AdminBookingDrawer from "../components/admin/AdminBookingDrawer.vue";
    import AdminBookingFilters from "../components/admin/AdminBookingFilters.vue";
    import AdminBookingRow from "../components/admin/AdminBookingRow.vue";
    import AdminBookingsNote from "../components/admin/AdminBookingsNote.vue";
    import AdminLayout from "../components/admin/AdminLayout.vue";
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
        countLabel,
        needsReplyNote,
        parseBookingsQuery,
        toBookingsParams,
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
    const result = ref({
        items: [],
        page: 1,
        totalPages: 1,
        total: 0,
        events: [],
        allTotal: 0,
        needsReply: { message: 0, enquiry: 0 },
    });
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
            const data = await listAdminBookings(toBookingsParams(wanted));
            if (!alive || id !== requestId) return;
            result.value = data;
            loaded.value = true;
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

    // Buyers or Attendees. TODO(EBS-46): the mock has no attendees, so the list stays on buyers.
    const mode = ref("buyers");

    // "Last 7 days" is a filter too: an empty week is not "no bookings yet".
    const isFiltered = computed(() =>
        Boolean(
            state.value.q || state.value.event || state.value.status || state.value.date !== "all",
        ),
    );
    // No bookings at all (not just none that match).
    const isEmpty = computed(
        () => status.value === "ready" && !isFiltered.value && result.value.total === 0,
    );
    // A phone shows the 5 newest (Figma 103-3873).
    const isNarrow = useMediaQuery("(max-width: 767.98px)");
    const PHONE_ROWS = 5;
    const shownRows = computed(() =>
        isNarrow.value ? result.value.items.slice(0, PHONE_ROWS) : result.value.items,
    );
    const count = computed(() => countLabel(shownRows.value.length, result.value.allTotal));
    const replyNote = computed(() => needsReplyNote(result.value.needsReply));

    // TODO(EBS-46): demo-only. Search for something nothing matches, to show the no-results screen.
    function showNoResults() {
        clearTimer();
        searchText.value = "zzzz";
        go({ ...state.value, q: "zzzz", page: 1 });
    }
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
            const wanted = toBookingsParams({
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
    <AdminLayout create="outline">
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
                <h1 class="display page-title page-title--admin bookings-title">Bookings</h1>

                <AdminBookingFilters
                    v-model:search="searchText"
                    v-model:mode="mode"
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
                    <template #count>
                        <span data-test="bookings-count" aria-live="polite">{{ count }}</span>
                    </template>
                </AdminBookingFilters>
                <!-- TODO(EBS-46): there is no attendees list yet. -->
                <p v-if="mode === 'attendees'" class="visually-hidden" role="status">
                    Attendees are not available yet. The list shows buyers.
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
                            v-for="booking in shownRows"
                            :key="booking.ref"
                            :booking="booking"
                            :query="query"
                        />
                    </ul>
                    <AdminBookingsNote :text="replyNote" @demo-no-results="showNoResults" />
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
    }
    .bookings-columns {
        display: grid;
        margin-top: 32px;
        /* The same seven columns as AdminBookingRow. */
        grid-template-columns:
            minmax(140px, 168fr) minmax(0, 160fr) minmax(0, 206fr) minmax(112px, 136fr)
            minmax(80px, 104fr) minmax(80px, 90fr) minmax(112px, 120fr);
        align-items: center;
        gap: 16px;
        height: 40px;
        padding: 0 16px;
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
    @media (max-width: 767.98px) {
        .bookings-title {
            margin-bottom: 24px;
        }
        .bookings-list {
            margin-top: 20px;
        }
    }
</style>
