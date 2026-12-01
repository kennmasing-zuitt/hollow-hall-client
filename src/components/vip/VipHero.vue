<script setup>
    import { formatDate } from "../../utils/format.js";
    import EventPhoto from "../media/EventPhoto.vue";

    // "VIP EXPERIENCES" in hollow type over the event poster (red duotone).
    const props = defineProps({
        event: { type: Object, required: true },
    });
    const photo = props.event.photo ?? null;
</script>

<template>
    <header class="vip-hero">
        <div class="vip-hero-strip">
            <span class="label vip-label">VIP · {{ event.title }}</span>
            <time class="mono vip-hero-date" :datetime="event.startsAt">
                {{ formatDate(event.startsAt) }}
            </time>
        </div>
        <EventPhoto
            place="poster"
            ratio="12 / 5"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
            :credit="photo?.credit ?? null"
        />
        <h1 class="display hollow vip-hero-title">VIP experiences</h1>
    </header>
</template>

<style scoped>
    .vip-hero-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 16px;
        padding: 16px 0;
    }
    .vip-hero-date {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .vip-hero-title {
        position: relative;
        z-index: 2;
        margin-top: -0.42em;
        font-size: clamp(3.5rem, 9vw, 8rem);
        line-height: 0.85;
        overflow-wrap: anywhere;
    }
    @media (max-width: 767.98px) {
        .vip-hero :deep(.photo) {
            aspect-ratio: 4 / 3 !important;
        }
        .vip-hero-title {
            font-size: 4rem;
        }
    }
</style>
