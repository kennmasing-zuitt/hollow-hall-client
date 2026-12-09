<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { formatCountdown, remainingMs } from "../lib/hold.js";

    // Counts down to the deadline the server sent. It keeps no deadline of its own, so a
    // reload shows the same time. `offset` is the server clock minus the browser clock (ms).
    const props = defineProps({
        expiresAt: { type: String, required: true },
        offset: { type: Number, default: 0 },
    });
    const emit = defineEmits(["expired"]);

    const now = ref(Date.now());
    const left = computed(() => remainingMs(props.expiresAt, now.value, props.offset));
    const text = computed(() => formatCountdown(left.value));

    // Screen readers hear the time at 5 minutes and at 1 minute left, not every second.
    const spoken = ref("");
    const MARKS = [
        { seconds: 300, text: "5 minutes left to finish." },
        { seconds: 60, text: "1 minute left to finish." },
    ];

    let announcedExpiry = false;
    watch(left, (value, before) => {
        if (value <= 0 && !announcedExpiry) {
            announcedExpiry = true;
            emit("expired");
        }
        const seconds = Math.ceil(value / 1000);
        const was = Math.ceil(before / 1000);
        for (const mark of MARKS) {
            if (was > mark.seconds && seconds <= mark.seconds && value > 0)
                spoken.value = mark.text;
        }
    });

    // A new deadline (a new hold) starts again.
    watch(
        () => props.expiresAt,
        () => {
            announcedExpiry = false;
            spoken.value = "";
            now.value = Date.now();
        },
    );

    // A corrected clock offset: the server said the hold is still active, so the countdown may
    // reach 0 again later and must say so again.
    watch(
        () => props.offset,
        () => {
            announcedExpiry = false;
            now.value = Date.now();
        },
    );

    const timer = setInterval(() => {
        now.value = Date.now();
    }, 1000);
    onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
    <div class="hold-countdown">
        <span class="label">Tickets held for</span>
        <span class="mono hold-time" role="timer" data-test="hold-time">{{ text }}</span>
        <span class="visually-hidden" aria-live="polite">{{ spoken }}</span>
    </div>
</template>

<style scoped>
    .hold-countdown {
        display: flex;
        align-items: baseline;
        gap: 8px;
    }
    /* Figma 42-827: the time is signal mono, about 15px, regular weight. */
    .hold-time {
        color: var(--ah-signal);
        font-size: 0.9375rem;
        font-weight: 400;
    }
</style>
