<script setup>
    import { computed, onBeforeUnmount, ref } from "vue";
    import EventRow from "../../mods/events/components/EventRow.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { fetchUpcomingEvents } from "../../mods/events/events.api.js";
    import { isCancelled } from "../../mods/events/lib/events.js";
    import { hasVip, vipTiers } from "../../mods/vip/lib/vip.js";

    // Upcoming events that sell VIP, each linking to its VIP page.
    const status = ref("loading"); // loading | ready | error
    const events = ref([]);
    let requestId = 0;
    let alive = true;

    async function load() {
        const id = ++requestId;
        status.value = "loading";
        try {
            const data = await fetchUpcomingEvents();
            if (!alive || id !== requestId) return;
            events.value = data.filter((event) => hasVip(event) && !isCancelled(event));
            status.value = "ready";
        } catch {
            if (!alive || id !== requestId) return;
            status.value = "error";
        }
    }
    load();
    onBeforeUnmount(() => {
        alive = false;
    });

    // The lowest VIP price among the tiers a buyer can pick (never the Skybox, which has no price).
    const vipFrom = (event) =>
        Math.min(...vipTiers(event).map((tier) => tier.price).filter(Number.isFinite));
    const rows = computed(() => events.value.map((event) => ({ event, from: vipFrom(event) })));
</script>

<template>
    <section class="vip-index">
        <div class="label vip-label">VIP experiences /</div>
        <h1 class="display vip-index-title">VIP</h1>
        <p class="vip-index-copy">
            Your own gate, a better spot and a bar with a short line. Pick a night.
        </p>

        <LoadingState v-if="status === 'loading'" label="Loading VIP events" />
        <ErrorState
            v-else-if="status === 'error'"
            title="Could not load VIP events"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />
        <EmptyState
            v-else-if="!rows.length"
            title="No VIP events right now"
            message="Check back soon, or browse all events."
        />
        <div v-else class="vip-index-list">
            <EventRow
                v-for="row in rows"
                :key="row.event.id"
                :event="row.event"
                :to="{ name: 'VipEvent', params: { id: row.event.id } }"
                :amount="row.from"
            />
        </div>
    </section>
</template>

<style scoped>
    .vip-index {
        padding: 64px 0 96px;
    }
    .vip-index-title {
        margin: 16px 0 0;
        color: var(--ah-white);
        font-size: clamp(3.5rem, 9vw, 7rem);
        line-height: 0.9;
    }
    .vip-index-copy {
        max-width: 60ch;
        margin: 24px 0 48px;
    }
</style>
