<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { isSoldOut, lowestPrice } from "../../utils/events.js";
    import { formatDate, formatPrice, formatTime } from "../../utils/format.js";
    import EventPhoto from "../media/EventPhoto.vue";
    import StatBlock from "../StatBlock.vue";

    const props = defineProps({
        event: { type: Object, required: true },
    });

    const to = computed(() => ({ name: "EventDetail", params: { id: props.event.id } }));
    const price = computed(() => lowestPrice(props.event));
    const soldOut = computed(() => isSoldOut(props.event));
    const photo = computed(() => props.event.photo ?? null);
</script>

<template>
    <section class="hero" aria-label="Featured event">
        <div class="hero-media">
            <div class="hero-label label">Featured · {{ event.venue }}</div>
            <EventPhoto
                place="hero"
                ratio="12 / 5"
                :src="photo?.src ?? ''"
                :alt="photo?.alt ?? ''"
                :credit="photo?.credit ?? null"
            />
        </div>
        <h1 class="display hollow hero-title">
            <RouterLink :to="to">{{ event.title }}</RouterLink>
        </h1>
        <div class="hero-strip">
            <div class="hero-stats">
                <StatBlock label="Date">
                    <time :datetime="event.startsAt">{{ formatDate(event.startsAt) }}</time>
                </StatBlock>
                <StatBlock v-if="event.doorsAt" label="Doors">
                    <time :datetime="event.doorsAt">{{ formatTime(event.doorsAt) }}</time>
                </StatBlock>
                <StatBlock v-if="price !== null" label="From">
                    {{ price > 0 ? formatPrice(price) : "Free" }}
                </StatBlock>
                <StatBlock label="Venue" quiet>{{ event.venue }}</StatBlock>
            </div>
            <!-- On a phone this becomes the full-width bar pinned to the bottom. -->
            <RouterLink class="btn btn-primary hero-book" :to="to">
                {{ soldOut ? "See event" : "Book tickets" }}
            </RouterLink>
        </div>
    </section>
</template>

<style scoped>
    .hero-media {
        position: relative;
    }
    .hero-label {
        position: absolute;
        top: 12px;
        left: 12px;
        z-index: 3;
        color: var(--ah-bone);
    }
    .hero-title {
        position: relative;
        z-index: 2;
        /* The title crosses the photo's bottom edge: about 40% of its height. */
        margin-top: -0.42em;
        font-size: clamp(4rem, 11vw, 10rem);
        line-height: 0.85;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
    }
    .hero-title a {
        color: inherit;
        text-decoration: none;
    }
    .hero-strip {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 32px;
        margin-top: 32px;
    }
    .hero-stats {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 24px 48px;
        min-width: 0;
    }
    .hero-book {
        flex: none;
    }
    @media (max-width: 767.98px) {
        /* On a phone the label sits above the photo so it never meets the credit line. */
        .hero-label {
            position: static;
            margin: 16px 0 12px;
        }
        .hero-media :deep(.photo) {
            aspect-ratio: 4 / 3 !important;
        }
        .hero-title {
            font-size: 5.5rem;
        }
        .hero-strip {
            display: block;
        }
        .hero-stats {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 24px;
        }
        .hero-book {
            position: fixed;
            right: 0;
            bottom: 0;
            left: 0;
            z-index: 40;
            justify-content: center;
        }
    }
</style>
