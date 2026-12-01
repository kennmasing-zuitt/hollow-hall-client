<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { lowestPrice } from "../../utils/events.js";
    import DateTime from "../DateTime.vue";
    import EventPhoto from "../media/EventPhoto.vue";
    import PriceText from "../Price.vue";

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
            ratio="16 / 7"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
            :credit="photo?.credit ?? null"
        >
            <span class="chip pick-chip">Pick of the week</span>
            <!-- Solid white, never hollow: outlines get lost on a colour photo. -->
            <h2 class="display pick-title">{{ event.title }}</h2>
        </EventPhoto>
        <div class="pick-meta">
            <DateTime class="pick-info" :value="event.startsAt" />
            <span class="mono pick-info">{{ event.venue }}</span>
            <span v-if="price !== null" class="mono pick-info pick-price">
                <template v-if="price > 0">From <PriceText :amount="price" /></template>
                <template v-else>Free</template>
            </span>
            <span class="label pick-more">See event →</span>
        </div>
    </RouterLink>
</template>

<style scoped>
    .pick {
        display: block;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .pick-chip {
        position: absolute;
        top: 16px;
        left: 16px;
    }
    .pick-title {
        position: absolute;
        bottom: 16px;
        left: 16px;
        font-size: 4rem;
        line-height: 0.9;
        color: var(--ah-white);
    }
    .pick-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 8px 32px;
        padding-top: 16px;
    }
    .pick-info {
        color: var(--ah-ash);
    }
    .pick-more {
        margin-left: auto;
        color: var(--ah-bone);
        transition: color 0.3s ease-out;
    }
    .pick:hover .pick-more {
        color: var(--ah-signal);
    }
    @media (max-width: 767.98px) {
        .pick-title {
            bottom: 40px;
            font-size: 2.5rem;
        }
        .pick-more {
            margin-left: 0;
            width: 100%;
        }
    }
</style>
