<script setup>
    import { storyTime } from "../../utils/vip.js";
    import EventPhoto from "../media/EventPhoto.vue";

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
                <h3 class="display vip-step-title">{{ step.title }}</h3>
                <p class="vip-step-copy">{{ step.text }}</p>
            </div>
        </li>
    </ol>
</template>

<style scoped>
    .vip-story {
        display: flex;
        flex-direction: column;
        gap: 64px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .vip-step {
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        align-items: center;
        gap: 24px;
    }
    .vip-step-photo {
        grid-column: 1 / span 7;
    }
    .vip-step-text {
        grid-column: 9 / span 4;
    }
    .vip-step--flip .vip-step-photo {
        grid-column: 6 / span 7;
        grid-row: 1;
    }
    .vip-step--flip .vip-step-text {
        grid-column: 1 / span 4;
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
        font-size: 2rem;
        line-height: 1.05;
    }
    .vip-step-copy {
        margin: 0;
        color: var(--ah-bone);
    }
    @media (max-width: 991.98px) {
        .vip-story {
            gap: 40px;
        }
        .vip-step {
            grid-template-columns: minmax(0, 1fr);
            gap: 16px;
        }
        .vip-step .vip-step-photo,
        .vip-step .vip-step-text,
        .vip-step--flip .vip-step-photo,
        .vip-step--flip .vip-step-text {
            grid-column: 1;
            grid-row: auto;
        }
    }
</style>
