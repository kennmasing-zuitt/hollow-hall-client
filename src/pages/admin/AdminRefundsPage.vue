<script setup>
    // Organiser: refunds. Filter by status and retry a failed one. The address holds the status
    // filter and the page. The status shown is always what the server says: a retry puts the
    // refund back to "pending" and it only reads "Refunded" once the payment provider confirms,
    // so the page keeps asking quietly while any refund is pending. A retry that the server
    // accepted is only "started": the list is read again and decides what the row says.
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import AdminRefundRow from "../../mods/admin-refunds/components/AdminRefundRow.vue";
    import AdminStatusFilter from "../../components/ui/AdminStatusFilter.vue";
    import ListPagination from "../../components/ui/ListPagination.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { notify } from "../../lib/notify.js";
    import { listAdminRefunds, retryRefund } from "../../mods/admin-refunds/admin-refunds.api.js";
    import {
        STATUS_FILTERS,
        parseRefundsQuery,
        refundFilterLabel,
        retryMessage,
        toRefundsQuery,
    } from "../../mods/admin-refunds/lib/adminRefunds.js";

    const POLL_MS = 3000;
    const MAX_POLLS = 20; // then stop asking until the organiser does something

    const route = useRoute();
    const router = useRouter();

    // The filter and the page live in the address.
    const state = computed(() => parseRefundsQuery(route.query));
    const query = computed(() => toRefundsQuery(state.value));
    const stateKey = computed(() => JSON.stringify(query.value));

    // The server's sentence for a 403, or "" for any other failure.
    const refusal = (error) =>
        error?.response?.status === 403
            ? String(error.response.data?.message || "Administrators only.")
            : "";

    const status = ref("loading"); // loading | ready | error
    // The server's own sentence for a 403 on the list: trying again cannot help, so no retry.
    const forbidden = ref("");
    const result = ref({
        items: [],
        page: 1,
        totalPages: 1,
        total: 0,
        counts: { all: 0, pending: 0, refunded: 0, failed: 0 },
    });
    const loaded = ref(false);

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;
    let timer = null;
    let polls = 0;

    // `quiet` re-loads the list without a loading state or an error screen.
    async function load({ quiet = false } = {}) {
        const id = ++requestId;
        const wanted = state.value;
        if (!quiet) {
            status.value = "loading";
            polls = 0;
        }
        try {
            const data = await listAdminRefunds(toRefundsQuery(wanted));
            if (!alive || id !== requestId) return;
            forbidden.value = "";
            result.value = data;
            loaded.value = true;
            status.value = "ready";
            // A page number past the end (an old link) moves to the last page.
            if (data.page !== wanted.page) go({ ...wanted, page: data.page });
        } catch (error) {
            if (!alive || id !== requestId || quiet) return;
            // The server refused the page number (too large): start again from the first page.
            if (error?.response?.status === 422 && wanted.page > 1) {
                go({ ...wanted, page: 1 });
                return;
            }
            forbidden.value = refusal(error);
            status.value = "error";
        }
    }

    watch(
        stateKey,
        () => {
            // The route may already be somewhere else while this page leaves.
            if (route.name === "AdminRefunds") load();
        },
        { immediate: true },
    );

    // While any refund is pending, ask the server again every few seconds.
    const hasPending = computed(() => result.value.counts.pending > 0);
    function schedule() {
        clearTimeout(timer);
        timer = null;
        if (!alive || !hasPending.value || status.value !== "ready" || polls >= MAX_POLLS) return;
        timer = setTimeout(async () => {
            polls += 1;
            await load({ quiet: true });
            schedule();
        }, POLL_MS);
    }
    watch([result, status], schedule);

    onBeforeUnmount(() => {
        alive = false;
        clearTimeout(timer);
    });

    function go(next) {
        const wanted = toRefundsQuery(next);
        if (JSON.stringify(wanted) === stateKey.value) return;
        router.replace({ name: "AdminRefunds", query: wanted });
    }

    const setStatus = (key) => go({ ...state.value, status: key, page: 1 });
    const showAll = () => go({});

    // No refunds at all (not just none that match).
    const isEmpty = computed(
        () => status.value === "ready" && !state.value.status && result.value.counts.all === 0,
    );
    const count = computed(() => {
        const n = result.value.total;
        return `${n} ${n === 1 ? "refund" : "refunds"} · newest first`;
    });
    const noMatchTitle = computed(
        () => `No ${refundFilterLabel(state.value.status).toLowerCase()} refunds`,
    );

    // ---- Retry ---------------------------------------------------------------------------

    const busyRefs = ref([]);
    const errors = ref({}); // ref -> the sentence under that row
    // The same list, read synchronously: two clicks in one tick must send one request.
    const sending = new Set();

    async function retry(refundRef) {
        if (sending.has(refundRef)) return;
        sending.add(refundRef);
        busyRefs.value = [...busyRefs.value, refundRef];
        errors.value = { ...errors.value, [refundRef]: "" };
        // A list read that starts after this point is newer than the answer below.
        const readBefore = requestId;
        try {
            const row = await retryRefund(refundRef);
            if (!alive) return;
            // What the server answered (pending), never a status worked out here, and never
            // over a list read that is newer than the request.
            if (requestId === readBefore) {
                result.value = {
                    ...result.value,
                    items: result.value.items.map((item) => (item.ref === refundRef ? row : item)),
                };
            }
            // Accepted, not settled: only a later read can say "Refunded".
            notify().success("Retry started");
            polls = 0;
            load({ quiet: true }); // the counts, the order and the status catch up
        } catch (error) {
            if (!alive) return;
            // Only a row that is still on the page shows the sentence.
            if (result.value.items.some((item) => item.ref === refundRef)) {
                errors.value = { ...errors.value, [refundRef]: retryMessage(error) };
            }
            polls = 0;
            load({ quiet: true });
        } finally {
            sending.delete(refundRef);
            busyRefs.value = busyRefs.value.filter((item) => item !== refundRef);
        }
    }
</script>

<template>
    <LoadingState v-if="status === 'loading' && !loaded" label="Loading refunds" />
    <ErrorState
        v-else-if="status === 'error'"
        title="We could not load the refunds"
        :message="forbidden || 'Check your connection and try again.'"
        :retryable="!forbidden"
        @retry="load"
    />
    <EmptyState
        v-else-if="isEmpty"
        heading-tag="h1"
        title="No refunds yet"
        message="Refunds appear here when a booking is cancelled and paid money goes back to the buyer."
    />
    <div v-else>
        <div class="label refunds-crumb">Organiser / Refunds</div>
        <h1 class="display page-title page-title--admin refunds-title">Refunds</h1>

        <AdminStatusFilter
            :model-value="state.status"
            :counts="result.counts"
            :options="STATUS_FILTERS"
            @update:model-value="setStatus"
        />

        <p class="mono refunds-count" data-test="refunds-count" aria-live="polite">
            {{ count }}
        </p>

        <div v-if="result.items.length" :class="{ 'is-busy': status === 'loading' }">
            <div class="refunds-columns label" aria-hidden="true">
                <span>Booking</span>
                <span>Buyer</span>
                <span>Amount</span>
                <span>Reason</span>
                <span>Status</span>
                <span>Date</span>
                <span></span>
            </div>
            <ul class="refunds-list" aria-label="Refunds">
                <AdminRefundRow
                    v-for="refund in result.items"
                    :key="refund.ref"
                    :refund="refund"
                    :busy="busyRefs.includes(refund.ref)"
                    :error="errors[refund.ref] ?? ''"
                    @retry="retry"
                />
            </ul>
            <ListPagination
                :page="result.page"
                :total-pages="result.totalPages"
                :state="state"
                path="/admin/refunds"
                :make-query="toRefundsQuery"
            />
        </div>
        <EmptyState
            v-else-if="status === 'ready'"
            :title="noMatchTitle"
            message="Try another status to see the rest."
        >
            <button type="button" class="btn btn-primary" @click="showAll">Show all</button>
        </EmptyState>
    </div>
</template>

<style scoped>
    .refunds-crumb {
        margin-bottom: 8px;
    }
    .refunds-title {
        margin: 0 0 32px;
    }
    .refunds-count {
        margin: 32px 0 16px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .refunds-columns {
        display: grid;
        /* The same seven columns as AdminRefundRow. */
        grid-template-columns:
            minmax(160px, 1.3fr) minmax(0, 1.6fr) minmax(90px, 0.8fr) minmax(110px, 1fr)
            minmax(130px, 1.1fr) minmax(150px, 1.3fr) minmax(90px, 0.7fr);
        gap: 16px;
        padding: 12px 8px;
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    .refunds-list {
        margin: 0;
        padding: 0;
    }
    .is-busy {
        opacity: 0.6;
    }
    @media (max-width: 1099.98px) {
        .refunds-columns {
            display: none;
        }
        .refunds-list {
            border-top: 1px solid var(--ah-rule);
        }
    }
</style>
