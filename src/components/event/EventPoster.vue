<script setup>
    import { computed } from "vue";
    import { isCancelled } from "../../utils/events.js";
    import { formatDate, formatTime } from "../../utils/format.js";
    import EventPhoto from "../media/EventPhoto.vue";

    const props = defineProps({
        event: { type: Object, required: true },
    });

    const photo = computed(() => props.event.photo ?? null);
    const cancelled = computed(() => isCancelled(props.event));
</script>

<template>
    <header class="poster">
        <div class="poster-strip mono">
            <time :datetime="event.startsAt">{{ formatDate(event.startsAt) }}</time>
            <template v-if="event.doorsAt">
                <span aria-hidden="true">·</span>
                <span>
                    Gates <time :datetime="event.doorsAt">{{ formatTime(event.doorsAt) }}</time>
                </span>
            </template>
            <span aria-hidden="true">·</span>
            <span>{{ event.venue }}</span>
            <span v-if="cancelled" class="chip chip-sold-out">Cancelled</span>
        </div>
        <EventPhoto
            place="poster"
            ratio="12 / 5"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
            :credit="photo?.credit ?? null"
        />
        <!-- The one planned overlap: the title crosses the photo's bottom edge. -->
        <h1 class="display hollow poster-title">{{ event.title }}</h1>
    </header>
</template>

<style scoped>
    .poster-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        padding: 16px 0 16px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .poster-title {
        position: relative;
        z-index: 2;
        margin-top: -0.42em;
        font-size: clamp(4rem, 11vw, 10rem);
        line-height: 0.85;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
    }
    @media (max-width: 767.98px) {
        .poster :deep(.photo) {
            aspect-ratio: 4 / 3 !important;
        }
        .poster-title {
            font-size: 5.5rem;
        }
    }
</style>
