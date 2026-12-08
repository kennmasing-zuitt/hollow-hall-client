<script setup>
    import { RouterLink } from "vue-router";
    import { backLabel } from "../lib/vip.js";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    // "VIP EXPERIENCES" in hollow type over the event poster (red duotone), with the back link
    // to the event on the image. No photo credit here (Figma).
    const props = defineProps({
        event: { type: Object, required: true },
    });
    const photo = props.event.photo ?? null;
</script>

<template>
    <header class="vip-hero">
        <EventPhoto
            place="poster"
            ratio="1312 / 419"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
        />
        <RouterLink
            class="label vip-hero-back"
            :to="{ name: 'EventDetail', params: { id: event.id } }"
        >
            <span aria-hidden="true">←</span> {{ backLabel(event) }}
        </RouterLink>
        <h1 class="display hollow vip-hero-title">VIP experiences</h1>
    </header>
</template>

<style scoped>
    .vip-hero {
        position: relative;
    }
    .vip-hero-back {
        position: absolute;
        top: 20px;
        left: 24px;
        z-index: 2;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .vip-hero-title {
        position: relative;
        z-index: 2;
        /* 147px at 1440 (Figma), scaled with the viewport below that so the word always fits.
           The -77px overlap is 0.5238em so the ~38% crossing holds at every size. */
        margin: -0.5238em 0 0 32px;
        font-size: min(9.1875rem, calc((100vw - 128px) * 0.112043));
        line-height: 0.85;
        white-space: nowrap;
    }
    @media (max-width: 767.98px) {
        .vip-hero :deep(.photo) {
            aspect-ratio: 342 / 259 !important;
        }
        .vip-hero-back {
            top: 19px;
            left: 20px;
        }
        .vip-hero-title {
            margin: -64px 0 0 8px;
            font-size: 3.875rem;
            line-height: 0.86;
            white-space: normal;
            overflow-wrap: anywhere;
        }
    }
</style>
