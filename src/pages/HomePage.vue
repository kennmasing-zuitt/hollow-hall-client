<script setup>
    import { computed, onBeforeUnmount, onMounted, ref } from "vue";
    import { RouterLink } from "vue-router";
    import EventCard from "../components/events/EventCard.vue";
    import EventRow from "../components/events/EventRow.vue";
    import HomeSearchBand from "../components/home/HomeSearchBand.vue";
    import HomeHero from "../components/home/HomeHero.vue";
    import PickOfWeek from "../components/home/PickOfWeek.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { fetchPickOfWeek, fetchUpcomingEvents } from "../services/events.js";
    import { groupByWhen, pickHero } from "../utils/events.js";

    const CATEGORIES = ["All", "P-Pop", "OPM", "Bands", "Comedy", "Festivals", "Free"];

    const state = ref("loading"); // loading | ready | error
    const events = ref([]);
    const pick = ref(null);
    const now = ref(new Date());

    // Only the latest load may change the page (retry while an old load is running).
    let loadId = 0;
    let alive = true;

    async function load() {
        const id = ++loadId;
        state.value = "loading";
        const [eventsResult, pickResult] = await Promise.allSettled([
            fetchUpcomingEvents(),
            fetchPickOfWeek(),
        ]);
        if (!alive || id !== loadId) return;
        if (eventsResult.status === "rejected") {
            state.value = "error";
            return;
        }
        now.value = new Date();
        events.value = eventsResult.value;
        // Without a pick the block is simply not shown.
        pick.value = pickResult.status === "fulfilled" ? pickResult.value : null;
        state.value = "ready";
    }

    onMounted(load);
    onBeforeUnmount(() => {
        alive = false;
    });

    // The hero is not the pick, so one event never fills both blocks.
    // If the pick is the only choice, it is the hero and the pick block hides.
    const hero = computed(
        () =>
            pickHero(
                events.value.filter((event) => event.id !== pick.value?.id),
                now.value,
            ) ?? pickHero(events.value, now.value),
    );
    const pickEvent = computed(() =>
        pick.value && pick.value.id !== hero.value?.id ? pick.value : null,
    );
    const sections = computed(() => {
        const used = new Set([hero.value?.id, pickEvent.value?.id]);
        return groupByWhen(
            events.value.filter((event) => !used.has(event.id)),
            now.value,
        );
    });
</script>

<template>
    <div class="home">
        <HomeSearchBand />
        <LoadingState v-if="state === 'loading'" label="Loading events" />
        <ErrorState
            v-else-if="state === 'error'"
            title="Could not load events"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />
        <EmptyState
            v-else-if="events.length === 0"
            heading-tag="h1"
            title="Nothing on yet /"
            message="No upcoming events right now. Check back soon."
        >
            <RouterLink class="ghost" to="/events">All events</RouterLink>
        </EmptyState>
        <template v-else>
            <HomeHero v-if="hero" :event="hero" />
            <h1 v-else class="visually-hidden">Events</h1>

            <nav class="home-chips" aria-label="Categories">
                <RouterLink
                    v-for="category in CATEGORIES"
                    :key="category"
                    class="home-chip label"
                    :class="{ 'home-chip--all': category === 'All' }"
                    :to="
                        category === 'All'
                            ? { path: '/events' }
                            : { path: '/events', query: { category } }
                    "
                >
                    {{ category }}
                </RouterLink>
            </nav>

            <section
                v-if="sections.tonight.length"
                class="home-section"
                aria-labelledby="h-tonight"
            >
                <div class="home-head">
                    <h2 id="h-tonight" class="label-lg">Tonight /</h2>
                    <RouterLink class="label home-all" to="/events">See all →</RouterLink>
                </div>
                <div class="row g-4">
                    <div v-for="event in sections.tonight" :key="event.id" class="col-12 col-lg-6">
                        <EventCard :event="event" horizontal />
                    </div>
                </div>
            </section>

            <section v-if="pickEvent" class="home-section" aria-label="Pick of the week">
                <PickOfWeek :event="pickEvent" />
            </section>

            <section v-if="sections.thisWeek.length" class="home-section" aria-labelledby="h-week">
                <div class="home-head">
                    <h2 id="h-week" class="label-lg">This week /</h2>
                    <RouterLink class="label home-all" to="/events">See all →</RouterLink>
                </div>
                <div class="row g-4">
                    <div
                        v-for="event in sections.thisWeek"
                        :key="event.id"
                        class="col-12 col-md-6 col-lg-4"
                    >
                        <EventCard :event="event" />
                    </div>
                </div>
            </section>

            <section
                v-if="sections.laterThisMonth.length"
                class="home-section"
                aria-labelledby="h-later"
            >
                <div class="home-head">
                    <h2 id="h-later" class="label-lg">Later this month /</h2>
                    <RouterLink class="label home-all" to="/events">All events →</RouterLink>
                </div>
                <div>
                    <EventRow
                        v-for="event in sections.laterThisMonth"
                        :key="event.id"
                        :event="event"
                    />
                </div>
            </section>
        </template>
    </div>
</template>

<style scoped>
    .home {
        padding-bottom: 128px;
    }
    .home-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 64px;
    }
    .home-chip {
        padding: 10px 14px;
        border: 1px solid var(--ah-rule);
        color: var(--ah-ash);
        text-decoration: none;
        transition:
            color 0.3s ease-out,
            border-color 0.3s ease-out;
    }
    .home-chip:hover {
        border-color: var(--ah-signal);
        color: var(--ah-signal);
    }
    .home-chip--all {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .home-chip--all:hover {
        border-color: var(--ah-white);
        background: var(--ah-white);
        color: var(--ah-ink);
    }
    .home-section {
        margin-top: 128px;
    }
    .home-chips + .home-section {
        margin-top: 64px;
    }
    .home-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
    }
    .home-head h2 {
        margin: 0;
    }
    .home-all {
        color: var(--ah-bone);
        text-decoration: none;
        transition: color 0.3s ease-out;
    }
    .home-all:hover {
        color: var(--ah-signal);
    }
    @media (max-width: 767.98px) {
        .home {
            padding-bottom: 64px;
        }
        .home-section {
            margin-top: 64px;
        }
        .home-chips {
            margin-top: 40px;
        }
    }
</style>
