<script setup>
    // Organiser: the Skybox enquiry inbox. Read an enquiry and reply to it. The address holds
    // the status filter, the page and the open enquiry: /admin/enquiries and
    // /admin/enquiries/:ref. Details open in a drawer on wide screens and full screen on narrow
    // ones. Enquiries only: buyer messages come later.
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminBookingDrawer from "../../components/ui/AdminBookingDrawer.vue";
    import AdminEnquiryDetails from "../../mods/admin-enquiries/components/AdminEnquiryDetails.vue";
    import AdminEnquiryRow from "../../mods/admin-enquiries/components/AdminEnquiryRow.vue";
    import AdminStatusFilter from "../../components/ui/AdminStatusFilter.vue";
    import ListPagination from "../../components/ui/ListPagination.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { notify } from "../../lib/notify.js";
    import {
        fetchAdminEnquiry,
        listAdminEnquiries,
        replyToEnquiry,
    } from "../../mods/admin-enquiries/admin-enquiries.api.js";
    import {
        NOT_SENT_MESSAGE,
        STATUS_FILTERS,
        UNKNOWN_REPLY_MESSAGE,
        enquiryStatusLabel,
        parseEnquiriesQuery,
        replyOutcome,
        toEnquiriesQuery,
    } from "../../mods/admin-enquiries/lib/adminEnquiries.js";
    import { useMediaQuery } from "../../lib/useMediaQuery.js";

    const route = useRoute();
    const router = useRouter();

    // The filter and the page live in the address.
    const state = computed(() => parseEnquiriesQuery(route.query));
    const query = computed(() => toEnquiriesQuery(state.value));
    const stateKey = computed(() => JSON.stringify(query.value));
    const onThisPage = () => route.name === "AdminEnquiries" || route.name === "AdminEnquiryDetail";

    // The server's sentence for a 403, or "" for any other failure.
    const refusal = (error) =>
        error?.response?.status === 403
            ? String(error.response.data?.message || "Administrators only.")
            : "";

    // ---- The list ----------------------------------------------------------------------

    const status = ref("loading"); // loading | ready | error
    // The server's own sentence for a 403 on the list: trying again cannot help, so no retry.
    const forbidden = ref("");
    const result = ref({
        items: [],
        page: 1,
        totalPages: 1,
        total: 0,
        counts: { all: 0, new: 0, replied: 0 },
    });
    // The first answer has arrived. After that, changing the filter keeps the tools on screen.
    const loaded = ref(false);

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;

    // `quiet` re-loads the list after a reply without a loading state or an error screen.
    async function load({ quiet = false } = {}) {
        const id = ++requestId;
        const wanted = state.value;
        if (!quiet) status.value = "loading";
        try {
            const data = await listAdminEnquiries(toEnquiriesQuery(wanted));
            if (!alive || id !== requestId) return;
            forbidden.value = "";
            result.value = data;
            loaded.value = true;
            status.value = "ready";
            // A page number past the end (an old link) moves to the last page.
            if (data.page !== wanted.page) go({ ...wanted, page: data.page });
        } catch (error) {
            if (!alive || id !== requestId || quiet) return;
            forbidden.value = refusal(error);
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
    onBeforeUnmount(() => {
        alive = false;
    });

    // Change the list address, keeping the open enquiry (if any).
    function go(next) {
        const wanted = toEnquiriesQuery(next);
        if (JSON.stringify(wanted) === stateKey.value) return;
        router.replace({ name: route.name, params: route.params, query: wanted });
    }

    const setStatus = (key) => go({ ...state.value, status: key, page: 1 });
    const showAll = () => go({});

    // No enquiries at all (not just none that match).
    const isEmpty = computed(
        () => status.value === "ready" && !state.value.status && result.value.counts.all === 0,
    );
    const count = computed(() => {
        const n = result.value.total;
        return `${n} ${n === 1 ? "enquiry" : "enquiries"} · newest first`;
    });
    const noMatchTitle = computed(
        () => `No ${enquiryStatusLabel(state.value.status).toLowerCase()} enquiries`,
    );

    // ---- One enquiry -------------------------------------------------------------------

    const isNarrow = useMediaQuery("(max-width: 767.98px)");
    const openRef = computed(() => (route.name === "AdminEnquiryDetail" ? route.params.ref : ""));

    const detail = ref({ status: "loading", enquiry: null }); // loading | ready | error | missing
    const detailForbidden = ref("");
    // The reply box: whether a send is under way, and the message to show under it.
    const sending = ref(false);
    const replyError = ref("");
    let detailId = 0;

    async function loadDetail() {
        const wanted = openRef.value;
        const id = ++detailId;
        if (!wanted) return;
        detail.value = { status: "loading", enquiry: null };
        detailForbidden.value = "";
        replyError.value = "";
        try {
            const enquiry = await fetchAdminEnquiry(wanted);
            if (!alive || id !== detailId) return;
            detail.value = { status: "ready", enquiry };
        } catch (error) {
            if (!alive || id !== detailId) return;
            detailForbidden.value = refusal(error);
            detail.value = {
                status: error?.response?.status === 404 ? "missing" : "error",
                enquiry: null,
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

    // Back to the list as it was: the same filter and page.
    const listRoute = computed(() => ({ name: "AdminEnquiries", query: query.value }));
    const closeDetail = () => router.push(listRoute.value);

    // ---- The reply ---------------------------------------------------------------------

    // The reply this page just sent, by its text: the server sends no id for a reply and keys
    // it by the trimmed text itself. The last match is the newest.
    const replyFor = (enquiry, message) =>
        [...(enquiry?.replies ?? [])].reverse().find((reply) => reply.message === message);

    // Read the enquiry again after an outcome we cannot tell from the answer alone.
    async function readAgain(ref) {
        try {
            return await fetchAdminEnquiry(ref);
        } catch {
            return null;
        }
    }

    async function sendReply(message, done) {
        const wanted = openRef.value;
        if (!wanted || sending.value) return;
        sending.value = true;
        replyError.value = "";
        const opened = detailId;
        // The box of another enquiry (or a reloaded one) is never touched by a late answer.
        const here = () => alive && openRef.value === wanted && detailId === opened;
        const show = (enquiry) => {
            if (here() && enquiry) detail.value = { status: "ready", enquiry };
        };
        // The saved reply decides what the organiser is told: nothing is claimed from the 201.
        const settle = (enquiry) => {
            const state = replyFor(enquiry, message)?.deliveryStatus;
            show(enquiry);
            if (state === "sent") {
                if (here()) done(true);
                notify().success("Reply sent");
            } else if (state === "queued") {
                if (here()) done(true);
                notify().open({
                    type: "info",
                    message: "Reply saved. Delivery is not confirmed yet.",
                    icon: false,
                });
            } else if (here()) {
                replyError.value = state === "failed" ? NOT_SENT_MESSAGE : UNKNOWN_REPLY_MESSAGE;
            }
        };
        try {
            settle(await replyToEnquiry(wanted, message));
        } catch (error) {
            const outcome = replyOutcome(error);
            if (outcome.kind === "unknown") {
                // The reply may be saved. Look before telling anyone it was not.
                const enquiry = await readAgain(wanted);
                if (replyFor(enquiry, message)?.deliveryStatus === "sent") settle(enquiry);
                else {
                    show(enquiry);
                    if (here()) replyError.value = outcome.message;
                }
            } else {
                // The text stays in the box so nothing is lost.
                if (here()) replyError.value = outcome.message;
                // A 502 or 409 changed the saved replies: show them as the server has them.
                if (outcome.kind !== "validation") show(await readAgain(wanted));
            }
        } finally {
            sending.value = false;
            // The row and the counts come from the server, not from a guess.
            if (alive) load({ quiet: true });
        }
    }
</script>

<template>
    <!-- Narrow screens: the details replace the list. -->
    <div v-if="openRef && isNarrow" data-test="enquiry-screen">
        <RouterLink class="label enquiries-back" :to="listRoute">← Enquiries</RouterLink>
        <div class="screen-head">
            <h1 class="mono screen-ref">{{ openRef }}</h1>
        </div>
        <LoadingState v-if="detail.status === 'loading'" label="Loading enquiry" />
        <ErrorState
            v-else-if="detail.status === 'error'"
            title="We could not load this enquiry"
            :message="detailForbidden || 'Check your connection and try again.'"
            :retryable="!detailForbidden"
            @retry="loadDetail"
        />
        <EmptyState
            v-else-if="detail.status === 'missing'"
            title="Enquiry not found"
            message="This enquiry number does not exist. It may have been typed wrong."
        />
        <AdminEnquiryDetails
            v-else
            :enquiry="detail.enquiry"
            :reply-error="replyError"
            :sending="sending"
            @reply="sendReply"
        />
    </div>

    <template v-else>
        <LoadingState v-if="status === 'loading' && !loaded" label="Loading enquiries" />
        <ErrorState
            v-else-if="status === 'error'"
            title="We could not load the enquiries"
            :message="forbidden || 'Check your connection and try again.'"
            :retryable="!forbidden"
            @retry="load"
        />
        <EmptyState
            v-else-if="isEmpty"
            heading-tag="h1"
            title="No enquiries yet"
            message="Skybox enquiries appear here as soon as a buyer sends one."
        />
        <div v-else>
            <div class="label enquiries-crumb">Organiser / Enquiries</div>
            <h1 class="display page-title page-title--admin enquiries-title">Enquiries</h1>

            <AdminStatusFilter
                :model-value="state.status"
                :counts="result.counts"
                :options="STATUS_FILTERS"
                @update:model-value="setStatus"
            />

            <p class="mono enquiries-count" data-test="enquiries-count" aria-live="polite">
                {{ count }}
            </p>

            <div v-if="result.items.length" :class="{ 'is-busy': status === 'loading' }">
                <div class="enquiries-columns label" aria-hidden="true">
                    <span>Reference</span>
                    <span>Event</span>
                    <span>Name</span>
                    <span>Party size</span>
                    <span>Date received</span>
                    <span>Status</span>
                </div>
                <ul class="enquiries-list" aria-label="Enquiries">
                    <AdminEnquiryRow
                        v-for="enquiry in result.items"
                        :key="enquiry.ref"
                        :enquiry="enquiry"
                        :query="query"
                    />
                </ul>
                <ListPagination
                    :page="result.page"
                    :total-pages="result.totalPages"
                    :state="state"
                    path="/admin/enquiries"
                    :make-query="toEnquiriesQuery"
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

        <!-- Wide screens: the drawer opens over the list. -->
        <AdminBookingDrawer v-if="openRef" :title="openRef" @close="closeDetail">
            <LoadingState v-if="detail.status === 'loading'" label="Loading enquiry" />
            <ErrorState
                v-else-if="detail.status === 'error'"
                title="We could not load this enquiry"
                :message="detailForbidden || 'Check your connection and try again.'"
                :retryable="!detailForbidden"
                @retry="loadDetail"
            />
            <EmptyState
                v-else-if="detail.status === 'missing'"
                title="Enquiry not found"
                message="This enquiry number does not exist. It may have been typed wrong."
            />
            <AdminEnquiryDetails
                v-else
                :enquiry="detail.enquiry"
                :reply-error="replyError"
                :sending="sending"
                @reply="sendReply"
            />
        </AdminBookingDrawer>
    </template>
</template>

<style scoped>
    .enquiries-crumb {
        margin-bottom: 8px;
    }
    .enquiries-title {
        margin: 0 0 32px;
    }
    .enquiries-count {
        margin: 32px 0 16px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .enquiries-columns {
        display: grid;
        /* The same six columns as AdminEnquiryRow. */
        grid-template-columns:
            minmax(160px, 1.4fr) minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(70px, 0.6fr)
            minmax(150px, 1.3fr) minmax(90px, 0.8fr);
        gap: 16px;
        padding: 12px 8px;
        border-top: 1px solid var(--ah-rule);
        border-bottom: 1px solid var(--ah-rule);
    }
    .enquiries-list {
        margin: 0;
        padding: 0;
    }
    .is-busy {
        opacity: 0.6;
    }
    .enquiries-back {
        display: inline-block;
        margin-bottom: 16px;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .enquiries-back:hover {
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
        .enquiries-columns {
            display: none;
        }
        .enquiries-list {
            border-top: 1px solid var(--ah-rule);
        }
    }
</style>
