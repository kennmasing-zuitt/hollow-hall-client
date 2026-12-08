<script setup>
    // Under the table (Figma 80-2463): what is waiting for a reply, and a demo link.
    // `text` is the note ("" shows no note). The link asks the page to search for something
    // nothing matches, so the no-results screen can be seen.
    import { useMocks } from "../../../api.js";

    defineProps({
        text: { type: String, default: "" },
    });
    defineEmits(["demo-no-results"]);
</script>

<template>
    <div class="bookings-note">
        <p v-if="text" class="label note-reply" data-test="needs-reply">{{ text }}</p>
        <!-- TODO(EBS-46): demo-only link, to show the no-results screen. Remove with the real API. -->
        <button
            v-if="useMocks"
            type="button"
            class="label note-demo"
            data-test="demo-no-results"
            @click="$emit('demo-no-results')"
        >
            Demo: search with no results →
        </button>
    </div>
</template>

<style scoped>
    .bookings-note {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 28px;
        margin-top: 28px;
    }
    .note-reply {
        margin: 0;
        color: var(--ah-signal);
        font: 400 0.75rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.12em;
    }
    .note-demo {
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--ah-ash);
        font: 400 0.6875rem/1.4 var(--ah-font-mono);
        letter-spacing: 0.12em;
        text-align: left;
    }
    .note-demo:hover {
        color: var(--ah-signal);
    }
    .note-demo:focus-visible {
        outline: 2px solid var(--ah-signal);
        outline-offset: 2px;
    }
    @media (max-width: 767.98px) {
        .bookings-note {
            gap: 16px;
            margin-top: 16px;
        }
        .note-reply {
            font-size: 0.6875rem;
            letter-spacing: 0.08em;
        }
        .note-demo {
            letter-spacing: 0.08em;
        }
    }
</style>
