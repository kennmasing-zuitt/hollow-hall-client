<script setup>
    import { computed, onBeforeUnmount, onMounted, ref } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import BookingRow from "../../mods/bookings/components/BookingRow.vue";
    import BookingTabs from "../../mods/bookings/components/BookingTabs.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { fetchMyBookings } from "../../mods/bookings/bookings.api.js";
    import { groupBookings, normalizeTab } from "../../mods/bookings/lib/myBookings.js";

    // The signed-in user's bookings. The server decides whose they are; this page only
    // splits them into Upcoming, Past and Cancelled. The tab is kept in the address (?tab=).
    const route = useRoute();
    const router = useRouter();

    const bookings = ref([]);
    const loading = ref(true);
    const failed = ref(false);

    // Only the latest read may change the page: a late answer to an older read, or an answer
    // after the page was left, is dropped.
    let requestId = 0;
    let alive = true;

    async function load() {
        const id = ++requestId;
        loading.value = true;
        failed.value = false;
        try {
            const found = await fetchMyBookings();
            if (!alive || id !== requestId) return;
            bookings.value = found;
        } catch {
            if (!alive || id !== requestId) return;
            bookings.value = [];
            failed.value = true;
        }
        loading.value = false;
    }
    onMounted(load);
    onBeforeUnmount(() => {
        alive = false;
    });

    const groups = computed(() => groupBookings(bookings.value));
    const tab = computed({
        get: () => normalizeTab(route.query.tab),
        set: (value) => router.push({ query: { ...route.query, tab: value } }),
    });
    const tabs = computed(() =>
        [
            ["upcoming", "Upcoming"],
            ["past", "Past"],
            ["cancelled", "Cancelled"],
        ].map(([key, label]) => ({ key, label, count: groups.value[key].length })),
    );
    const rows = computed(() => groups.value[tab.value]);
    const hasAny = computed(() => bookings.value.length > 0);
    const emptyTitle = computed(() => `No ${tab.value} bookings`);
</script>

<template>
    <section class="my-bookings">
        <LoadingState v-if="loading" label="Loading your bookings" />
        <ErrorState
            v-else-if="failed"
            title="We could not load your bookings"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />

        <div v-else-if="!hasAny" class="my-bookings-empty">
            <div class="label">Nothing booked yet /</div>
            <EmptyState
                heading-tag="h1"
                title="No bookings yet"
                message="When you book tickets, they show up here."
            >
                <RouterLink class="btn btn-primary my-bookings-cta" to="/events">
                    Find events
                </RouterLink>
            </EmptyState>
        </div>

        <template v-else>
            <div class="label">Account /</div>
            <h1 class="display page-title page-title--lg my-bookings-title">My bookings</h1>
            <BookingTabs v-model="tab" :tabs="tabs" />

            <div
                id="bookings-panel"
                role="tabpanel"
                tabindex="0"
                :aria-labelledby="`bookings-tab-${tab}`"
            >
                <div v-if="rows.length" class="my-bookings-list">
                    <BookingRow v-for="booking in rows" :key="booking.ref" :booking="booking" />
                </div>
                <EmptyState v-else :title="emptyTitle">
                    <RouterLink class="btn btn-primary my-bookings-cta" to="/events">
                        Find events
                    </RouterLink>
                    <RouterLink
                        v-if="tab === 'upcoming' && groups.past.length"
                        class="label my-bookings-older"
                        :to="{ query: { tab: 'past' } }"
                    >
                        Looking for an older booking? See past →
                    </RouterLink>
                </EmptyState>
            </div>

            <p class="my-bookings-note">
                Tickets are also in your email. Lost one? Open the booking to show the QR at the
                gate.
            </p>
        </template>
    </section>
</template>

<style scoped>
    .my-bookings {
        padding: 64px 0 128px;
    }
    .my-bookings-title {
        margin: 11px 0 32px;
    }
    .my-bookings-list {
        margin-top: 36px;
    }
    .my-bookings-cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 240px;
        height: 56px;
    }
    .my-bookings-older {
        display: block;
        margin-top: 24px;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .my-bookings-older:hover {
        color: var(--ah-signal);
    }
    .my-bookings-note {
        margin: 32px 0 0;
        color: var(--ah-ash);
        font: 400 0.9375rem/1.4 var(--ah-font-sans);
    }
    @media (max-width: 575.98px) {
        .my-bookings {
            padding: 32px 0 96px;
        }
        .my-bookings-cta {
            width: 100%;
        }
    }
</style>
