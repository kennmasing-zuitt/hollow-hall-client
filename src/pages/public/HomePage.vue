<script setup>
    import { computed, onBeforeUnmount, onMounted, ref } from "vue";
    import { RouterLink } from "vue-router";
    import EventCard from "../../mods/events/components/EventCard.vue";
    import EventRow from "../../mods/events/components/EventRow.vue";
    import HomeHero from "../../mods/events/components/HomeHero.vue";
    import PickOfWeek from "../../mods/events/components/PickOfWeek.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { fetchPickOfWeek, fetchUpcomingEvents } from "../../mods/events/events.api.js";
    import { groupByWhen, pickHero } from "../../mods/events/lib/events.js";

    // The Events page shows THIS WEEK unless told otherwise, so "all events" links send when=any.
    const ALL_EVENTS = { path: "/events", query: { when: "any" } };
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

    // Figma shows two Tonight cards, one row of three for This week and three Later rows;
    // "See all" has the rest. From 1440px wide This week is one row of four: the page keeps a
    // fourth card and hides it with CSS below that width.
    const TONIGHT_MAX = 2;
    const WEEK_MAX = 4;
    const LATER_MAX = 3;
    const tonightCards = computed(() => sections.value.tonight.slice(0, TONIGHT_MAX));
    const weekCards = computed(() => sections.value.thisWeek.slice(0, WEEK_MAX));
    const laterRows = computed(() => sections.value.laterThisMonth.slice(0, LATER_MAX));
</script>

<template>
    <div class="home">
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
            <RouterLink class="ghost" :to="ALL_EVENTS">All events</RouterLink>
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
                            ? ALL_EVENTS
                            : { path: '/events', query: { category, when: 'any' } }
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
                <div class="home-tonight">
                    <EventCard
                        v-for="event in tonightCards"
                        :key="event.id"
                        :event="event"
                        horizontal
                    />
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
                <div class="home-week">
                    <EventCard v-for="event in weekCards" :key="event.id" :event="event" />
                </div>
            </section>

            <section
                v-if="sections.laterThisMonth.length"
                class="home-section"
                aria-labelledby="h-later"
            >
                <div class="home-head home-head--flush">
                    <h2 id="h-later" class="label-lg">
                        <span class="home-wide">Later this month</span
                        ><span class="home-narrow">This month</span> /
                    </h2>
                    <RouterLink class="label home-all" :to="ALL_EVENTS">
                        All <span class="home-wide">events </span>→
                    </RouterLink>
                </div>
                <div>
                    <EventRow v-for="event in laterRows" :key="event.id" :event="event" compact />
                </div>
            </section>
        </template>
    </div>
</template>

<style scoped>
    .home {
        padding-top: 40px;
        padding-bottom: 128px;
    }
    .home-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 48px;
    }
    .home-chip {
        flex: none;
        padding: 9px 14.2px;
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
        margin-top: 80px;
    }
    .home-chips + .home-section {
        margin-top: 48px;
    }
    .home-narrow {
        display: none;
    }
    .home-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
    }
    /* The rows start right under the heading (Figma 61-1820): each row brings its own padding. */
    .home-head--flush {
        margin-bottom: 0;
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
    .home-tonight,
    .home-week {
        display: grid;
        grid-template-columns: 1fr;
        gap: 40px;
    }
    @media (min-width: 768px) {
        .home-week {
            grid-template-columns: repeat(2, 1fr);
            gap: 32px;
        }
    }
    @media (min-width: 992px) {
        .home-tonight {
            grid-template-columns: repeat(2, 1fr);
            gap: 32px;
        }
    }
    @media (min-width: 1104px) {
        .home-week {
            grid-template-columns: repeat(3, 1fr);
        }
    }
    /* Below 1440px This week shows three cards; the fourth is for the four-column row. */
    @media (max-width: 1439.98px) {
        .home-week > :nth-child(n + 4) {
            display: none;
        }
    }
    /* 1440 and up: Tonight keeps two columns, This week has four (1440: 4 cards of 304px, 32px
       gaps). Empty slots stay empty. */
    @media (min-width: 1440px) {
        .home-tonight {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .home-week {
            grid-template-columns: repeat(4, minmax(0, 1fr));
        }
    }
    /* A phone shows Tonight and This week as one scrolling row of 280px cards,
       so the next card peeks past the edge. */
    @media (max-width: 575.98px) {
        .home-tonight,
        .home-week {
            display: flex;
            gap: 16px;
            margin-right: calc(-1 * var(--ah-edge));
            padding-right: var(--ah-edge);
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            scrollbar-width: none;
        }
        .home-tonight::-webkit-scrollbar,
        .home-week::-webkit-scrollbar {
            display: none;
        }
        .home-tonight > *,
        .home-week > * {
            flex: none;
            width: 280px;
            scroll-snap-align: start;
        }
    }
    @media (max-width: 767.98px) {
        .home {
            padding-top: 25px;
            padding-bottom: 64px;
        }
        .home-section {
            margin-top: 56px;
        }
        .home-chips + .home-section {
            margin-top: 32px;
        }
        .home-chips {
            flex-wrap: nowrap;
            margin-top: 32px;
            margin-right: calc(-1 * var(--ah-edge));
            overflow-x: auto;
            scrollbar-width: none;
        }
        .home-chips::-webkit-scrollbar {
            display: none;
        }
        .home-wide {
            display: none;
        }
        .home-narrow {
            display: inline;
        }
    }
</style>
