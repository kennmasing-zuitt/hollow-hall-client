<script setup>
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import TextLink from "../../components/ui/TextLink.vue";
    import BookingPanel from "../../mods/events/components/BookingPanel.vue";
    import EventFacts from "../../mods/events/components/EventFacts.vue";
    import EventPoster from "../../mods/events/components/EventPoster.vue";
    import FaqList from "../../mods/events/components/FaqList.vue";
    import GettingHereBand from "../../mods/events/components/GettingHereBand.vue";
    import LineupBlock from "../../mods/events/components/LineupBlock.vue";
    import MobileBookBar from "../../mods/events/components/MobileBookBar.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { fetchEvent } from "../../mods/events/events.api.js";
    import {
        chosenLines,
        defaultQuantities,
        selectableTiers,
        ticketCount,
    } from "../../mods/bookings/lib/booking.js";
    import { isCancelled, lowestPrice } from "../../mods/events/lib/events.js";
    import { hasVip } from "../../mods/vip/lib/vip.js";
    import { formatClock, formatTime } from "../../lib/format.js";

    const route = useRoute();
    const router = useRouter();

    const status = ref("loading"); // loading | ready | error
    const notFound = ref(false);
    const event = ref(null);

    // The ticket choice: a quantity per tier, `{ tierId: n }`.
    const quantities = ref({});

    // Only the latest request may change the page.
    let requestId = 0;
    let alive = true;

    // A link such as /events/1#getting-here arrives while the page is still loading, so the
    // router finds no element to scroll to. Scroll once the sections are on the page.
    async function scrollToHash() {
        const id = route.hash.slice(1);
        if (!id) return;
        await nextTick();
        if (!alive) return;
        document.getElementById(id)?.scrollIntoView?.();
    }

    async function load() {
        const id = ++requestId;
        status.value = "loading";
        notFound.value = false;
        event.value = null;
        try {
            const data = await fetchEvent(String(route.params.id));
            if (!alive || id !== requestId) return;
            event.value = data;
            quantities.value = defaultQuantities(data);
            status.value = "ready";
            await scrollToHash();
        } catch (error) {
            if (!alive || id !== requestId) return;
            notFound.value = error.response?.status === 404;
            status.value = "error";
        }
    }

    watch(
        () => route.params.id,
        () => {
            // The route may already be somewhere else while this page leaves.
            if (route.name === "EventDetail") load();
        },
        { immediate: true },
    );
    onBeforeUnmount(() => {
        alive = false;
    });

    const cancelled = computed(() => Boolean(event.value) && isCancelled(event.value));
    const soldOut = computed(
        () =>
            Boolean(event.value) &&
            (Boolean(event.value.soldOut) || selectableTiers(event.value).length === 0),
    );
    // The server returns a past event by its link, but holds on it are refused: the ticket
    // panel and the phone bar give way to an ended state, as for a cancelled event.
    const past = computed(() => event.value?.status === "past");
    const canBook = computed(
        () => !cancelled.value && !past.value && !soldOut.value && ticketCount(quantities.value) > 0,
    );
    const barAmount = computed(() => lowestPrice(event.value ?? {}) ?? 0);

    // The pinned phone bar shows while the panel's own Book button is out of view, so only one
    // red button is in view at a time. Without IntersectionObserver the bar always shows.
    const panel = ref(null);
    const barVisible = ref(true);
    let observer = null;
    function stopWatching() {
        observer?.disconnect();
        observer = null;
    }
    watch(
        () => panel.value?.bookButton ?? null,
        async (button) => {
            stopWatching();
            if (!button || typeof IntersectionObserver === "undefined") {
                barVisible.value = true;
                return;
            }
            await nextTick();
            // The bar is about 80px high: a button hidden under it counts as out of view.
            observer = new IntersectionObserver(
                (entries) => {
                    barVisible.value = !entries.at(-1).isIntersecting;
                },
                { rootMargin: "0px 0px -80px 0px" },
            );
            observer.observe(button);
        },
        { flush: "post" },
    );
    onBeforeUnmount(stopWatching);

    // Book goes to checkout; the sign-in guard sends guests to Sign in first.
    // `lines` carries every chosen tier (checkout step 01 reads it and keeps the first 6 tickets);
    // `tier` and `qty` (the first chosen tier) stay for links made before.
    function book() {
        if (!canBook.value) return;
        const lines = chosenLines(event.value, quantities.value);
        router.push({
            name: "Checkout",
            params: { id: event.value.id },
            query: {
                tier: lines[0].tier.id,
                qty: String(lines[0].qty),
                lines: lines.map((line) => `${line.tier.id}:${line.qty}`).join(","),
            },
        });
    }

    const goodToKnow = computed(() => {
        const e = event.value;
        if (!e) return [];
        // "15:00 PHT · Show 18:00": the zone is written once, on the doors time.
        const gates = [
            e.doorsAt ? formatTime(e.doorsAt) : "",
            e.startsAt ? `Show ${formatClock(e.startsAt)}` : "",
        ]
            .filter(Boolean)
            .join(" · ");
        return [
            { label: "Age", value: e.ageLimit },
            { label: "Gates", value: gates },
            // The server never sends `goodToKnow` (TODO(EBS-58) there): only mock mode has these rows.
            ...(e.goodToKnow ?? []),
        ];
    });

    // Events without a `lineup` fall back to their `acts`: the first act is the headliner.
    const lineup = computed(() => {
        const e = event.value;
        if (e?.lineup) return e.lineup;
        return e?.acts?.length ? { headliner: e.acts[0], members: e.acts.slice(1) } : null;
    });
    const venueName = computed(() => event.value?.venueName || event.value?.venue || "");
    const venueDetail = computed(
        () => event.value?.venueDetail || event.value?.venueAddress || event.value?.city || "",
    );
</script>

<template>
    <section class="event-page">
        <LoadingState v-if="status === 'loading'" class="event-state" label="Loading event" />
        <div v-else-if="status === 'error'" class="event-state">
            <ErrorState
                :title="notFound ? 'Event not found' : 'Could not load this event'"
                :message="
                    notFound
                        ? 'We could not find that event.'
                        : 'Check your connection and try again.'
                "
                :retryable="!notFound"
                @retry="load"
            />
            <RouterLink v-if="notFound" class="ghost event-all" :to="{ name: 'Events' }">
                All events
            </RouterLink>
        </div>

        <template v-else-if="event">
            <EventPoster :event="event" />

            <div class="event-body">
                <div class="event-side-col">
                    <div id="tickets" class="event-side" tabindex="-1">
                        <EmptyState
                            v-if="cancelled || past"
                            :title="cancelled ? 'This event was cancelled' : 'This event has ended'"
                            :message="
                                cancelled
                                    ? 'Tickets are no longer on sale. Check the events list for new dates.'
                                    : ''
                            "
                        >
                            <RouterLink class="ghost" :to="{ name: 'Events' }"
                                >All events</RouterLink
                            >
                        </EmptyState>
                        <BookingPanel
                            v-else
                            ref="panel"
                            v-model:quantities="quantities"
                            :event="event"
                            :sold-out="soldOut"
                            @book="book"
                        />
                    </div>
                </div>

                <div class="event-main">
                    <LineupBlock
                        v-if="lineup"
                        class="event-section event-lineup"
                        :headliner="lineup.headliner"
                        :members="lineup.members"
                        :note="event.guestsNote"
                    />

                    <section v-if="event.description" class="event-section event-description">
                        <h2 class="label event-heading">About /</h2>
                        <p class="event-about">{{ event.description }}</p>
                        <TextLink
                            v-if="!cancelled && !past && hasVip(event)"
                            class="event-compare"
                            :to="{ name: 'VipEvent', params: { id: event.id } }"
                        >
                            Compare VIP and GA
                        </TextLink>
                    </section>

                    <section class="event-section">
                        <h2 class="label event-heading event-section-label">Good to know /</h2>
                        <EventFacts :rows="goodToKnow" />
                    </section>
                </div>
            </div>

            <section v-if="event.faq?.length" class="event-faq">
                <h2 class="label event-heading event-section-label">Questions /</h2>
                <FaqList :items="event.faq" open-first />
            </section>

            <!-- TODO(EBS-33): Show map and Add to calendar are mock links (no map, no .ics) until
                 the backend and a map provider are chosen. -->
            <GettingHereBand
                class="event-here"
                :name="venueName"
                :detail="venueDetail"
                map-href="#"
                calendar-href="#"
            />

            <MobileBookBar
                v-if="!cancelled && !past"
                label="From"
                :amount="barAmount"
                :visible="barVisible"
                :disabled="!canBook"
                :button-text="soldOut ? 'Sold out' : 'Book tickets'"
                @book="book"
            />
        </template>
    </section>
</template>

<style scoped>
    /* No space under the page: the Getting here band sits right on the footer (Figma 39-644). */
    .event-page {
        padding: 0;
    }
    .event-state {
        padding: 96px 0;
    }
    .event-all {
        margin-top: 32px;
    }
    /* Figma 39-644: content 616px (x 64-680), panel 600px (x 776-1376), 96px between. */
    .event-body {
        margin-top: 121px;
    }
    .event-side {
        outline: none;
    }
    /* One column: the lineup starts 64px under the ticket panel (Figma 39-842). */
    .event-main {
        margin-top: 64px;
    }
    @media (min-width: 992px) {
        .event-body {
            display: grid;
            grid-template-columns: minmax(0, 616fr) minmax(0, 600fr);
            column-gap: clamp(32px, 6.6vw, 96px);
        }
        .event-main {
            grid-column: 1;
            grid-row: 1;
            margin-top: 0;
        }
        .event-side-col {
            grid-column: 2;
            grid-row: 1;
        }
        .event-side {
            position: sticky;
            top: 96px;
        }
    }
    @media (min-width: 1312px) {
        .event-body {
            grid-template-columns: 616px 600px;
            column-gap: 96px;
        }
    }
    /* Wider than 1440 the 1312px block (616 + 96 + 600) is centred as one unit in the page column. */
    @media (min-width: 1441px) {
        .event-body {
            justify-content: center;
        }
    }
    .event-section {
        margin-bottom: 64px;
    }
    .event-heading {
        margin: 0;
    }
    .event-section-label {
        margin-bottom: 16px;
    }
    .event-faq .event-section-label {
        margin-bottom: 0;
    }
    .event-about {
        max-width: 60ch;
        margin: 17px 0 0;
    }
    .event-compare {
        display: inline-flex;
        margin-top: 63px;
    }
    /* Figma 39-644 spacing between the left column sections (y 1355 / 1436 / 1581 / 1659). */
    @media (min-width: 768px) {
        .event-lineup {
            margin-bottom: 66px;
        }
        .event-description {
            margin-bottom: 58px;
        }
    }
    /* Questions and Getting here sit below the grid, the FAQ across the page's full width. */
    .event-faq {
        margin-top: 128px;
    }
    /* The band's rule and the footer's top rule are one line in Figma: overlap them. */
    .event-here {
        margin-top: 128px;
        margin-bottom: -1px;
    }
    @media (max-width: 767.98px) {
        .event-body {
            margin-top: 46px;
        }
        .event-section {
            margin-bottom: 48px;
        }
        /* Figma 39-842 spacing, measured from the frame. */
        .event-lineup {
            margin-bottom: 43px;
        }
        .event-about {
            margin-top: 12px;
        }
        .event-compare {
            margin-top: 40px;
        }
        .event-description {
            margin-bottom: 58px;
        }
        .event-faq,
        .event-here {
            margin-top: 64px;
        }
    }
</style>
