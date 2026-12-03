<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { isSoldOut, lowestPrice } from "../../utils/events.js";
    import { formatDate, formatPrice, formatTime } from "../../utils/format.js";
    import { splitTitle } from "../../utils/heroTitle.js";
    import EventPhoto from "../media/EventPhoto.vue";
    import StatBlock from "../StatBlock.vue";

    const props = defineProps({
        event: { type: Object, required: true },
    });

    const to = computed(() => ({ name: "EventDetail", params: { id: props.event.id } }));
    const price = computed(() => lowestPrice(props.event));
    const soldOut = computed(() => isSoldOut(props.event));
    const photo = computed(() => props.event.photo ?? null);

    // TODO(EBS-29): `tagline` is a guess until the API sends it.
    const label = computed(() =>
        props.event.tagline ? `Featured · ${props.event.tagline} /` : "Featured /",
    );

    const lines = computed(() => splitTitle(props.event.title));

    // The stat strip shows the venue name only ("SMDC Festival Grounds"), not the city.
    const venueName = computed(() => props.event.venue.split(",")[0]);
</script>

<template>
    <section class="hero" aria-label="Featured event">
        <div class="hero-media">
            <div class="hero-label label">{{ label }}</div>
            <EventPhoto
                place="hero"
                ratio="1312 / 520"
                :src="photo?.src ?? ''"
                :alt="photo?.alt ?? ''"
                :credit="photo?.credit ?? null"
            />
        </div>
        <h1 class="display hollow hero-title">
            <RouterLink :to="to">
                <template v-for="(line, index) in lines" :key="index">
                    <span class="hero-line">{{ line }}</span>{{
                        index < lines.length - 1 ? " " : ""
                    }}
                </template>
            </RouterLink>
        </h1>
        <div class="hero-strip">
            <div class="hero-stats">
                <StatBlock label="Date">
                    <time :datetime="event.startsAt">{{ formatDate(event.startsAt) }}</time>
                </StatBlock>
                <StatBlock v-if="event.doorsAt" label="Gates">
                    <time :datetime="event.doorsAt">{{ formatTime(event.doorsAt) }}</time>
                </StatBlock>
                <StatBlock v-if="price !== null" label="From">
                    {{ price > 0 ? formatPrice(price) : "Free" }}
                </StatBlock>
                <StatBlock label="Venue" quiet>{{ venueName }}</StatBlock>
            </div>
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
        top: 24px;
        left: 24px;
        z-index: 3;
        color: var(--ah-bone);
    }
    .hero-title {
        position: relative;
        z-index: 2;
        /* The title crosses the photo's bottom edge: line 1 sits above it, line 2 below.
           Cap height 155px (Big Shoulders caps are 0.8em), line pitch 162px at 1440 (Figma
           61-1820). The cap top of line 1 is 200px above the photo's bottom edge. */
        margin: -200px 0 0 40px;
        font-size: 194px;
        line-height: 162px;
        letter-spacing: 0;
        overflow-wrap: anywhere;
    }
    .hero-title a {
        color: inherit;
        text-decoration: none;
    }
    .hero-line {
        display: block;
    }
    .hero-strip {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 32px;
        margin-top: 40px;
        padding-bottom: 46px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .hero-stats {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 24px 64px;
        min-width: 0;
    }
    .hero-book {
        flex: none;
    }
    /* 1920 and up: the photo is 1920x800 and may run past the page column (it is centred and
       never wider than the window). The label stays inside the column. */
    @media (min-width: 1920px) {
        .hero-media {
            width: min(1920px, calc(100% + 2 * var(--ah-edge)));
            margin-inline: calc((100% - min(1920px, 100% + 2 * var(--ah-edge))) / 2);
            --photo-inset-x: calc(var(--ah-edge) - (100vw - 100%) / 2 + 24px);
        }
        .hero-media :deep(figure.photo) {
            aspect-ratio: 1920 / 800 !important;
        }
        .hero-label {
            left: max(24px, calc(var(--ah-edge) - (100vw - 100%) / 2 + 24px));
        }
    }
    @media (max-width: 1199.98px) {
        .hero-title {
            margin-top: -13.9vw;
            margin-left: 2.8vw;
            font-size: 13.5vw;
            line-height: 11.25vw;
        }
    }
    @media (max-width: 767.98px) {
        /* The credit takes the first line inside the photo, the label sits under it. */
        .hero-label {
            top: 42px;
            left: 24px;
        }
        .hero-media :deep(.photo) {
            aspect-ratio: 342 / 400 !important;
        }
        .hero-title {
            margin: -72px 0 0 8px;
            font-size: 73px;
            line-height: 61px;
        }
        .hero-strip {
            display: block;
            margin-top: 26px;
            padding-bottom: 32px;
        }
        .hero-stats {
            gap: 16px 24px;
        }
        .hero-book {
            display: flex;
            width: 100%;
            margin-top: 20px;
            justify-content: center;
        }
    }
</style>
