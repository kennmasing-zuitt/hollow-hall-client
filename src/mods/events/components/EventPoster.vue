<script setup>
    import { computed } from "vue";
    import { isCancelled } from "../lib/events.js";
    import { formatSubBarDate, formatTime } from "../../../lib/format.js";
    import { splitTitle } from "../lib/heroTitle.js";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";
    import TextLink from "../../../components/ui/TextLink.vue";

    const props = defineProps({
        event: { type: Object, required: true },
        // The id of the ticket panel that CHOOSE TICKETS scrolls to.
        panelId: { type: String, default: "tickets" },
    });

    const photo = computed(() => props.event.photo ?? null);
    const cancelled = computed(() => isCancelled(props.event));
    // A past event can't be booked: no CHOOSE TICKETS link, as for a cancelled one.
    const past = computed(() => props.event.status === "past");
    const lines = computed(() => splitTitle(props.event.title));
    // The server sends `organiser` (hollow-hall-server v1.3.0). No text when it is missing.
    const organiser = computed(() => props.event.organiser || "");

    // Smooth scroll, unless the visitor asked for less motion. Focus lands on the panel.
    function toPanel(clickEvent) {
        const panel = document.getElementById(props.panelId);
        if (!panel) return;
        clickEvent.preventDefault();
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        panel.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
        panel.focus({ preventScroll: true });
    }
</script>

<template>
    <header class="poster">
        <div class="poster-bar mono">
            <div class="poster-info">
                <span class="poster-when">
                    <time :datetime="event.startsAt">{{ formatSubBarDate(event.startsAt) }}</time>
                    <template v-if="event.doorsAt">
                        <span class="poster-dot" aria-hidden="true">·</span>
                        <span class="poster-gates">
                            Gates
                            <time :datetime="event.doorsAt">{{ formatTime(event.doorsAt) }}</time>
                        </span>
                    </template>
                </span>
                <template v-if="event.venue">
                    <span class="poster-dot poster-dot--venue" aria-hidden="true">·</span>
                    <span class="poster-venue">{{ event.venue }}</span>
                </template>
                <span v-if="cancelled" class="chip chip-sold-out">Cancelled</span>
            </div>
            <p v-if="organiser" class="label poster-organiser">{{ organiser }}</p>
        </div>
        <EventPhoto
            class="poster-photo"
            place="poster"
            ratio="1312 / 620"
            credit-position="bottom"
            :src="photo?.src ?? ''"
            :alt="photo?.alt ?? ''"
            :credit="photo?.credit ?? null"
        />
        <!-- The one planned overlap: line 1 sits in the photo, line 2 crosses its bottom edge. -->
        <div class="poster-foot">
            <h1 class="display hollow poster-title">
                <template v-for="(line, index) in lines" :key="index">
                    <span class="poster-line">{{ line }}</span>{{
                        index < lines.length - 1 ? " " : ""
                    }}
                </template>
            </h1>
            <TextLink
                v-if="!cancelled && !past"
                class="poster-choose"
                :href="`#${panelId}`"
                @click="toPanel"
            >
                Choose tickets
            </TextLink>
        </div>
    </header>
</template>

<style scoped>
    /* Figma 39-644: the sub-bar is 66px tall with a 1px rule under it (rule at y 138). */
    .poster-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        height: 66px;
        border-bottom: 1px solid var(--ah-rule);
        text-transform: uppercase;
        color: var(--ah-bone);
    }
    .poster-info {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        min-width: 0;
    }
    .poster-when {
        display: inline-flex;
        align-items: center;
    }
    .poster-dot {
        margin: 0 8px;
    }
    .poster-organiser {
        flex: none;
        margin: 0;
        letter-spacing: 0.31em;
    }
    .poster-bar .chip {
        margin-left: 16px;
    }
    .poster-photo {
        margin-top: 49px;
    }
    /* Figma sets the credit wider than the shared photo credit, 24px in from the right edge. */
    .poster-photo :deep(.photo-credit) {
        right: 24px;
        bottom: 15px;
        letter-spacing: 0.24em;
    }
    .poster-foot {
        position: relative;
        z-index: 2;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 32px;
        /* Cap height 155px (Big Shoulders caps are 0.8em), line pitch 162px at 1440, like the
           Home hero. The cap top of line 1 is 200px above the photo's bottom edge. */
        margin-top: -195px;
    }
    .poster-title {
        margin: 0 0 0 44px;
        font-size: 194px;
        line-height: 162px;
        letter-spacing: -0.02em;
        overflow-wrap: anywhere;
    }
    .poster-line {
        display: block;
    }
    .poster-choose {
        flex: none;
        margin-bottom: 9px;
    }
    /* Figma 39-644 ends this link with a short arrow pointing down, not the long arrow. */
    .poster-choose :deep(.text-link__arrow) {
        width: 12px;
        transform: rotate(90deg);
    }
    .poster-choose:hover :deep(.text-link__arrow) {
        transform: rotate(90deg) translateX(4px);
    }
    /* Not enough room beside the date line below 1100px; the organiser is dropped there. */
    @media (max-width: 1099.98px) {
        .poster-organiser {
            display: none;
        }
    }
    @media (max-width: 1199.98px) {
        .poster-foot {
            margin-top: -13.9vw;
        }
        .poster-title {
            margin-left: 3.05vw;
            font-size: 13.5vw;
            line-height: 11.25vw;
        }
    }
    @media (max-width: 767.98px) {
        .poster-bar {
            display: block;
            height: auto;
            padding: 14px 0;
        }
        .poster-info {
            display: block;
        }
        .poster-when {
            display: flex;
            color: var(--ah-bone);
        }
        .poster-dot--venue {
            display: none;
        }
        .poster-venue {
            display: block;
            margin-top: 6px;
            color: var(--ah-ash);
        }
        .poster-bar .chip {
            margin: 8px 0 0;
        }
        /* Frame 39-842 has no organiser line. */
        .poster-organiser {
            display: none;
        }
        .poster-photo {
            margin-top: 25px;
        }
        /* The photo is the root of EventPhoto, which sets its ratio inline. */
        .poster-photo {
            aspect-ratio: 342 / 440 !important;
        }
        /* Figma 39-842: the credit sits top-left on the portrait photo. */
        .poster-photo :deep(.photo-credit) {
            top: 12px;
            bottom: auto;
            left: 12px;
            right: auto;
            letter-spacing: 0.24em;
            text-align: left;
        }
        .poster-foot {
            margin-top: -88px;
        }
        .poster-title {
            margin-left: 8px;
            font-size: 86px;
            line-height: 73px;
        }
        .poster-choose {
            display: none;
        }
    }
</style>
