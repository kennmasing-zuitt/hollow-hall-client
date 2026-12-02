<script setup>
    import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import BookingPanel from "../components/event/BookingPanel.vue";
    import EventFacts from "../components/event/EventFacts.vue";
    import EventPoster from "../components/event/EventPoster.vue";
    import FaqList from "../components/event/FaqList.vue";
    import MobileBookBar from "../components/event/MobileBookBar.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { fetchEvent } from "../services/events.js";
    import {
        chosenLines,
        defaultQuantities,
        selectableTiers,
        ticketCount,
    } from "../utils/booking.js";
    import { isCancelled, lowestPrice } from "../utils/events.js";
    import { hasVip } from "../utils/vip.js";
    import { formatPrice, formatTime } from "../utils/format.js";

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
    const canBook = computed(
        () => !cancelled.value && !soldOut.value && ticketCount(quantities.value) > 0,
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
    // TODO(EBS-39): Checkout step 01 reads several lines. Until then it reads `tier` and `qty`
    // (the first chosen tier) and ignores `lines`.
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
        const gatesShow = [
            e.doorsAt ? formatTime(e.doorsAt) : "",
            e.startsAt ? `Show ${formatTime(e.startsAt)}` : "",
        ]
            .filter(Boolean)
            .join(" · ");
        const from = lowestPrice(e);
        return [
            { label: "From", value: from === null ? "" : formatPrice(from) },
            { label: "Age", value: e.ageLimit },
            { label: "Gates / show", value: gatesShow },
            ...(e.goodToKnow ?? []),
        ];
    });
    const venueLine = computed(() => event.value?.venueAddress || event.value?.city || "");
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
                            v-if="cancelled"
                            title="This event was cancelled"
                            message="Tickets are no longer on sale. Check the events list for new dates."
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
                        <RouterLink
                            v-if="!cancelled && hasVip(event)"
                            class="ghost event-vip"
                            :to="{ name: 'VipEvent', params: { id: event.id } }"
                        >
                            VIP experiences
                        </RouterLink>
                    </div>
                </div>

                <div class="event-main">
                    <section v-if="event.acts?.length" class="event-section">
                        <h2 class="label event-heading">Lineup /</h2>
                        <ul class="display event-acts">
                            <li v-for="act in event.acts" :key="act">{{ act }}</li>
                        </ul>
                        <p v-if="event.guestsNote" class="label event-guests">
                            {{ event.guestsNote }}
                        </p>
                    </section>

                    <section v-if="event.description" class="event-section">
                        <h2 class="label event-heading">About /</h2>
                        <p class="event-about">{{ event.description }}</p>
                    </section>

                    <section class="event-section">
                        <h2 class="label event-heading event-section-label">Good to know /</h2>
                        <EventFacts :rows="goodToKnow" />
                    </section>

                    <section v-if="event.faq?.length" class="event-section">
                        <h2 class="label event-heading event-section-label">Questions /</h2>
                        <FaqList :items="event.faq" />
                    </section>

                    <section class="event-section">
                        <h2 class="label event-heading">Getting here /</h2>
                        <p class="event-venue">{{ event.venue }}</p>
                        <p v-if="venueLine" class="mono event-address">{{ venueLine }}</p>
                    </section>
                </div>
            </div>

            <MobileBookBar
                v-if="!cancelled"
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
    .event-page {
        padding: 0 0 128px;
    }
    .event-state {
        padding: 96px 0;
    }
    .event-all {
        margin-top: 32px;
    }
    .event-vip {
        margin-top: 24px;
    }
    /* Figma 39-644: content 616px (x 64-680), panel 600px (x 776-1376), 96px between. */
    .event-body {
        margin-top: 121px;
    }
    .event-side {
        outline: none;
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
    .event-section {
        margin-bottom: 64px;
    }
    .event-heading {
        margin: 0;
    }
    .event-section-label {
        margin-bottom: 16px;
    }
    .event-acts {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 0;
        margin: 12px 0 0;
        padding: 0;
        font-size: 2.5rem;
        line-height: 1.1;
        list-style: none;
        color: var(--ah-bone);
    }
    /* Red dots between acts, never after the last one. */
    .event-acts li + li::before {
        content: "";
        display: inline-block;
        width: 6px;
        height: 6px;
        margin: 0 16px 0.2em;
        background: var(--ah-primary);
        vertical-align: middle;
    }
    .event-guests {
        margin: 16px 0 0;
    }
    .event-about {
        max-width: 60ch;
        margin: 16px 0 0;
    }
    .event-venue {
        margin: 12px 0 4px;
        color: var(--ah-white);
        font-size: 1.5rem;
        line-height: 1.25;
    }
    .event-address {
        margin: 0;
        color: var(--ah-ash);
    }
    @media (max-width: 767.98px) {
        .event-page {
            padding: 0 0 64px;
        }
        .event-body {
            margin-top: 46px;
        }
        .event-section {
            margin-bottom: 48px;
        }
    }
</style>
