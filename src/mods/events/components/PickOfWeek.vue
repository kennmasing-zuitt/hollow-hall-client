<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import arrowUrl from "../../../assets/arrow.svg";
    import { lowestPrice } from "../lib/events.js";
    import DateTime from "../../../components/ui/DateTime.vue";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";
    import PriceText from "../../../components/ui/Price.vue";

    const props = defineProps({
        event: { type: Object, required: true },
    });

    const price = computed(() => lowestPrice(props.event));
    const photo = computed(() => props.event.photo ?? null);
</script>

<template>
    <RouterLink class="pick" :to="{ name: 'EventDetail', params: { id: event.id } }">
        <EventPhoto
            place="pick"
            ratio="1312 / 656"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
            :credit="photo?.credit ?? null"
        >
            <div class="pick-head">
                <span class="chip chip-pick">Pick of the week</span>
                <div class="pick-headline">
                    <!-- Solid white, never hollow: outlines get lost on a colour photo. -->
                    <h2 class="display pick-title">{{ event.title }}</h2>
                    <img class="pick-arrow" :src="arrowUrl" alt="" width="72" height="20" />
                </div>
            </div>
        </EventPhoto>
        <div class="pick-meta">
            <DateTime class="pick-date" :value="event.startsAt" />
            <span class="pick-venue">{{ event.venue }}</span>
            <span v-if="price !== null" class="mono pick-price">
                <template v-if="price > 0">From <PriceText :amount="price" /></template>
                <template v-else>Free</template>
            </span>
            <span class="text-link pick-more">
                See event
                <span class="text-link__arrow" aria-hidden="true"></span>
            </span>
        </div>
    </RouterLink>
</template>

<style scoped>
    .pick {
        display: block;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .pick-head {
        position: absolute;
        top: 32px;
        left: 32px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 16px;
    }
    .pick-headline {
        display: flex;
        align-items: center;
        gap: 20px;
    }
    .pick-title {
        font-size: 96px;
        line-height: 0.8;
        color: var(--ah-white);
    }
    .pick-arrow {
        display: block;
        flex: none;
        position: relative;
        top: -4px;
        width: 76px;
        height: auto;
    }
    .pick-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 8px 48px;
        padding-top: 20px;
    }
    .pick-date {
        color: var(--ah-bone);
    }
    .pick-venue {
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        color: var(--ah-ash);
    }
    .pick-price {
        color: var(--ah-white);
        text-transform: uppercase;
    }
    .pick-more {
        margin-left: auto;
    }
    .pick:hover .pick-more {
        color: var(--ah-signal);
    }
    .pick:hover .pick-more .text-link__arrow {
        transform: translateX(8px);
    }
    /* 1920 and up: the photo is 1920x760, centred and allowed past the page column like the hero.
       The title and the credit stay inside the column. */
    @media (min-width: 1920px) {
        .pick {
            --photo-inset-x: calc(var(--ah-edge) - (100vw - 100%) / 2 + 12px);
        }
        .pick :deep(figure.photo) {
            width: min(1920px, calc(100% + 2 * var(--ah-edge)));
            margin-inline: calc((100% - min(1920px, 100% + 2 * var(--ah-edge))) / 2);
            aspect-ratio: 1920 / 760 !important;
        }
        .pick-head {
            left: max(32px, calc(var(--ah-edge) - (100vw - 100%) / 2 + 32px));
        }
    }
    @media (max-width: 767.98px) {
        .pick :deep(.photo) {
            aspect-ratio: 342 / 300 !important;
        }
        .pick-head {
            top: 16px;
            left: 16px;
            gap: 8px;
        }
        .pick-headline {
            gap: 12px;
        }
        .pick-title {
            font-size: 52px;
        }
        .pick-arrow {
            width: 38px;
        }
        .pick-meta {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
        }
        .pick-more {
            margin-left: 0;
        }
    }
</style>
