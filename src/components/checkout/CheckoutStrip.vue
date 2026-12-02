<script setup>
    import { computed } from "vue";
    import { formatDateYear, formatTime } from "../../utils/format.js";
    import CheckoutSteps from "./CheckoutSteps.vue";
    import HoldCountdown from "./HoldCountdown.vue";

    // The strip under the header on the checkout pages (Figma 42-827, 43-908): the event, the
    // three steps and the hold timer, with a hairline across the whole window underneath.
    // Desktop: 118px tall, the event on the left, the steps and the timer on the right.
    // Phone: stacked, the timer on its own row.
    const props = defineProps({
        // { title, acts, startsAt, venue } as the hold sends it.
        event: { type: Object, required: true },
        current: { type: Number, default: 1 },
        expiresAt: { type: String, required: true },
        offset: { type: Number, default: 0 },
    });
    defineEmits(["expired"]);

    // "SB19 · WAKAS AT SIMULA": the first act, then the show.
    const label = computed(() =>
        [props.event.acts?.[0], props.event.title].filter(Boolean).join(" · "),
    );
    // The venue name only, no town (as on the event page).
    const venue = computed(() => (props.event.venue ?? "").split(",")[0].trim());
    // Mixed case on purpose: Figma does not capitalise this line.
    const when = computed(() =>
        [formatDateYear(props.event.startsAt), formatTime(props.event.startsAt), venue.value]
            .filter(Boolean)
            .join(" · "),
    );
</script>

<template>
    <div class="strip">
        <div class="strip-inner">
            <div class="strip-event">
                <div class="label strip-label" data-test="strip-label">{{ label }}</div>
                <div class="mono strip-when" data-test="strip-when">{{ when }}</div>
            </div>
            <div class="strip-right">
                <CheckoutSteps :current="current" />
                <HoldCountdown
                    class="strip-timer"
                    :expires-at="expiresAt"
                    :offset="offset"
                    @expired="$emit('expired')"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
    /* The hairline runs the full width of the window, out of the page margins. */
    .strip {
        margin-inline: calc(50% - 50vw);
        border-bottom: 1px solid var(--ah-rule);
    }
    .strip-inner {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px 48px;
        min-height: 117px;
        padding: 0 var(--ah-margin);
    }
    .strip-when {
        margin-top: 8px;
        color: var(--ah-white);
    }
    .strip-right {
        display: flex;
        align-items: center;
        gap: 46px;
    }
    @media (max-width: 767.98px) {
        .strip-inner {
            flex-direction: column;
            align-items: stretch;
            justify-content: flex-start;
            gap: 17px;
            padding: 24px var(--ah-margin);
        }
        .strip-right {
            flex-direction: column;
            align-items: flex-start;
            gap: 10px;
        }
    }
</style>
