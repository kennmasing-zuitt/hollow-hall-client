<script setup>
    import { storyTime } from "../lib/vip.js";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    // "The VIP night": one row per step. Sides alternate on desktop, stacked on phones.
    defineProps({
        steps: { type: Array, required: true },
    });
</script>

<template>
    <ol class="vip-story">
        <li
            v-for="(step, index) in steps"
            :key="step.title"
            class="vip-step"
            :class="{ 'vip-step--flip': index % 2 === 1 }"
        >
            <div class="vip-step-photo">
                <EventPhoto
                    place="card"
                    :src="step.photo?.src ?? ''"
                    :alt="step.photo?.alt ?? ''"
                    :credit="step.photo?.credit ?? null"
                />
            </div>
            <div class="vip-step-text">
                <span class="mono vip-step-time">{{ storyTime(step.time) }}</span>
                <h3 class="vip-step-title">{{ step.title }}</h3>
                <p class="vip-step-copy">{{ step.text }}</p>
            </div>
        </li>
    </ol>
</template>

<style scoped>
    .vip-story {
        display: flex;
        flex-direction: column;
        gap: 120px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    /* 720 photo, 80 gap, 512 text at the 1312 content width; the tracks scale together below that. */
    .vip-step {
        display: grid;
        grid-template-columns: minmax(0, 720fr) minmax(0, 512fr);
        align-items: center;
        gap: 80px;
    }
    .vip-step--flip {
        grid-template-columns: minmax(0, 512fr) minmax(0, 720fr);
    }
    .vip-step--flip .vip-step-photo {
        grid-column: 2;
        grid-row: 1;
    }
    .vip-step--flip .vip-step-text {
        grid-column: 1;
        grid-row: 1;
    }
    .vip-step-time {
        display: block;
        margin-bottom: 12px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .vip-step-title {
        margin: 0 0 12px;
        color: var(--ah-white);
        font: 800 2.75rem/1 var(--ah-font-display);
        text-transform: uppercase;
    }
    .vip-step-copy {
        margin: 0;
        color: var(--ah-bone);
    }
    @media (max-width: 991.98px) {
        .vip-story {
            gap: 80px;
        }
        .vip-step,
        .vip-step--flip {
            grid-template-columns: minmax(0, 1fr);
            gap: 20px;
        }
        .vip-step .vip-step-photo,
        .vip-step .vip-step-text,
        .vip-step--flip .vip-step-photo,
        .vip-step--flip .vip-step-text {
            grid-column: 1;
            grid-row: auto;
        }
        .vip-step-title {
            font: 500 1.5rem/1.25 var(--ah-font-sans);
            text-transform: none;
        }
    }
</style>
