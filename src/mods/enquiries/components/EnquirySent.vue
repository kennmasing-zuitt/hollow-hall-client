<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatDate } from "../../../lib/format.js";

    // The page after a send: the reference and what happens next. Nothing is paid or reserved.
    const props = defineProps({
        enquiry: { type: Object, required: true },
        event: { type: Object, required: true },
    });

    const guests = computed(() => {
        const count = props.enquiry.partySize;
        return `${count} ${count === 1 ? "GUEST" : "GUESTS"}`;
    });
    const steps = computed(() => [
        `Live Nation PH checks availability for ${formatDate(props.event.startsAt)}.`,
        `They reply by email to ${props.enquiry.email}, usually within 2 working days.`,
    ]);
</script>

<template>
    <div class="sent">
        <div class="label sent-status" data-test="enquiry-status">
            <span class="sent-dot" aria-hidden="true"></span>Enquiry sent
        </div>
        <h1 class="display hollow sent-title">We’ll be in touch</h1>
        <p class="mono sent-ref" data-test="enquiry-ref">
            REF {{ enquiry.ref }} · {{ enquiry.tierName.toUpperCase() }} · {{ guests }}
        </p>
        <p v-if="enquiry.mobile" class="mono sent-mobile" data-test="enquiry-mobile">
            MOBILE {{ enquiry.mobile }}
        </p>

        <h2 class="label sent-next">What happens next /</h2>
        <ol class="sent-steps">
            <li v-for="(step, index) in steps" :key="step" class="sent-step">
                <span class="mono sent-num">{{ String(index + 1).padStart(2, "0") }}</span>
                <span>{{ step }}</span>
            </li>
        </ol>

        <RouterLink
            class="btn btn-outline sent-back"
            :to="{ name: 'EventDetail', params: { id: event.id } }"
        >
            Back to the event
        </RouterLink>
        <p class="mono sent-note">No payment taken · Nothing reserved yet</p>
    </div>
</template>

<style scoped>
    .sent {
        max-width: 720px;
    }
    .sent-status {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--ah-bone);
    }
    .sent-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .sent-title {
        margin: 24px 0 24px;
        max-width: 8ch;
        font-size: clamp(3.5rem, 9vw, 7rem);
        line-height: 0.95;
    }
    .sent-ref {
        margin: 0 0 8px;
        color: var(--ah-white);
        font-size: 1rem;
        text-transform: uppercase;
        overflow-wrap: anywhere;
    }
    .sent-mobile {
        margin: 0 0 32px;
        color: var(--ah-bone);
        font-size: 1rem;
        overflow-wrap: anywhere;
    }
    .sent-next {
        margin: 0 0 16px;
    }
    .sent-steps {
        margin: 0 0 32px;
        padding: 0;
        list-style: none;
    }
    .sent-step {
        display: flex;
        gap: 20px;
        padding: 16px 0;
        border-bottom: 1px solid var(--ah-rule);
        color: var(--ah-bone);
    }
    .sent-num {
        flex: none;
        color: var(--ah-signal);
    }
    .sent-note {
        margin: 24px 0 0;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
</style>
