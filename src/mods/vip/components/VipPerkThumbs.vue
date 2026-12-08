<script setup>
    import { computed } from "vue";
    import { perkCaption, perkSteps } from "../lib/vip.js";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    // "What your wristband opens /": four thumbnails, each with a one-line caption (Figma 97-2846).
    const props = defineProps({
        event: { type: Object, default: null },
    });

    const steps = computed(() => perkSteps(props.event));
</script>

<template>
    <section v-if="steps.length" class="vip-opens">
        <h2 class="label vip-opens-heading">What your wristband opens /</h2>
        <ul class="vip-opens-strip">
            <li v-for="step in steps" :key="step.title">
                <EventPhoto
                    place="thumb"
                    ratio="87 / 50"
                    :src="step.photo?.src ?? ''"
                    :alt="step.photo?.alt ?? ''"
                />
                <span class="label vip-opens-caption">{{ perkCaption(step) }}</span>
            </li>
        </ul>
    </section>
</template>

<style scoped>
    .vip-opens {
        margin-top: 33px;
        /* Lets the grid react to its own column width, not the window (4 x 174 + 3 x 16 = 744 px). */
        container-type: inline-size;
    }
    .vip-opens-heading {
        margin: 0 0 32px;
    }
    .vip-opens-strip {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 174px));
        gap: 16px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .vip-opens-caption {
        display: block;
        margin-top: 8px;
        white-space: nowrap;
    }
    /* Narrower than four full thumbnails: two columns, as on mobile. */
    @container (max-width: 743.98px) {
        .vip-opens-strip {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            row-gap: 20px;
        }
    }
    @media (max-width: 767.98px) {
        .vip-opens {
            margin-top: 32px;
        }
        .vip-opens-caption {
            letter-spacing: 0.15em;
        }
    }
</style>
