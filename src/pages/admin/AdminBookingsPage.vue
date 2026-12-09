<script setup>
    // Organiser: every booking of every buyer. Filter, then open one for details.
    // The address holds the filters, the page and the open booking: /admin/bookings and
    // /admin/bookings/:ref. Details open in a drawer on wide screens and full screen on narrow
    // ones. Reading only: no refunds or messages here. The server (v1.3.0) sends 12 a page, newest
    // first, under "N OF <all time> · NEWEST FIRST". It has no text search (TODO EBS-64 there).
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminBookingDetails from "../../mods/admin-bookings/components/AdminBookingDetails.vue";
    import AdminBookingDrawer from "../../components/ui/AdminBookingDrawer.vue";
    import AdminBookingFilters from "../../mods/admin-bookings/components/AdminBookingFilters.vue";
    import AdminBookingRow from "../../mods/admin-bookings/components/AdminBookingRow.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import ListPagination from "../../components/ui/ListPagination.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { notify } from "../../lib/notify.js";
    import {
        exportAdminBookings,
        fetchAdminBooking,
        listAdminBookings,
    } from "../../mods/admin-bookings/admin-bookings.api.js";
    import {
        bookingsCsvFilename,
        countLabel,
        parseBookingsQuery,
        refusalText,
        toBookingsParams,
        toBookingsQuery,
        toExportParams,
    } from "../../mods/admin-bookings/lib/adminBookings.js";
    import { errorKind, serverMessage } from "../../mods/admin-events/lib/serverErrors.js";
    import { downloadText } from "../../lib/download.js";
    import { useMediaQuery } from "../../lib/useMediaQuery.js";

    const route = useRoute();
    const router = useRouter();

    // The filters and the page live in the address.
    const state = computed(() => parseBookingsQuery(route.query));
    const query = computed(() => toBookingsQuery(state.value));
    const stateKey = computed(() => JSON.stringify(query.value));
    const onThisPage = () => route.name === "AdminBookings" || route.name === "AdminBookingDetail";

    // ---- The list ----------------------------------------------------------------------

    const status = ref("loading"); // loading | ready | error | refused
    // The server's own sentence for a 422 or 403 on the list (no retry helps).
    const refusal = ref("");
    const result = ref({
        items: [],
        page: 1,
        totalPages: 1,
        total: 0,
        events: [],
        allTotal: 0,
    });
    // The first answer has arrived. After that, a filter change keeps the tools on screen.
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
            refusal.value = "";
            status.value = "ready";
        } catch (error) {
            if (!alive || id !== requestId) return;
            // A 401 already sent the user to sign in (api.js).
            const kind = errorKind(error);
            refusal.value =
                kind === "invalid"
                    ? refusalText(error)
                    : kind === "forbidden"
                      ? serverMessage(error)
                      : "";
            status.value = refusal.value ? "refused" : "error";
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

    onBeforeUnmount(() => {
        alive = false;
    });

    const setFilter = (change) => go({ ...state.value, ...change, page: 1 });
    function clearAll() {
        // "Any time", not the default week: an empty week would leave the same empty list.
        go({ date: "all" });
    }

    // No bookings at all (not just none that match): the API says so, whatever the filters are.
    const isEmpty = computed(() => status.value === "ready" && result.value.allTotal === 0);
    // How many bookings match the filters, out of every booking ever made.
    const count = computed(() => countLabel(result.value.total, result.value.allTotal));
    const noMatchMessage = "No booking matches these filters. Try another date or status.";
    const isNarrow = useMediaQuery("(max-width: 767.98px)");

    // ---- Export ------------------------------------------------------------------------

    // The CSV holds every booking that matches the filters (event, status, date), not only this
    // page. The server builds the file; its 422 (too many bookings) is shown as it says it.
    const exporting = ref(false);
    async function exportCsv() {
        if (exporting.value) return;
        exporting.value = true;
        try {
            const csv = await exportAdminBookings(toExportParams(state.value));
            if (!alive) return;
            downloadText(bookingsCsvFilename(), csv);
            notify().success("CSV downloaded");
        } catch (error) {
            if (alive) {
                const text = errorKind(error) === "invalid" ? refusalText(error) : "";
                notify().error(text || "We could not export the bookings. Try again.");
            }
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
            v-else-if="status === 'refused'"
            title="We could not load the bookings"
            :message="refusal"
        />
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

            <AdminBookingFilters :filters="state" :events="result.events" @change="setFilter">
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
                    Clear filters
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
