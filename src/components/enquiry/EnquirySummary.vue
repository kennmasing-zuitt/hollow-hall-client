<script setup>
    import { computed } from "vue";
    import { formatDateYear } from "../../lib/format.js";
    import EventFacts from "../../mods/events/components/EventFacts.vue";

    // The panel beside the form: what the box includes and the facts of the night.
    // It shows no price: a Skybox is on request.
    const props = defineProps({
        event: { type: Object, required: true },
        tier: { type: Object, required: true },
    });

    const benefits = computed(() => props.tier.benefits ?? []);
    const boxesLeft = computed(() => {
        if (!Number.isFinite(props.tier.boxesLeft)) return "";
        return Number.isFinite(props.tier.boxesTotal)
            ? `${props.tier.boxesLeft} of ${props.tier.boxesTotal}`
            : String(props.tier.boxesLeft);
    });
    const rows = computed(() => [
        { label: "Date", value: formatDateYear(props.event.startsAt) },
        { label: "Boxes left", value: boxesLeft.value },
        { label: "Price", value: "On request" },
    ]);
</script>

<template>
    <aside class="ticket-summary enquiry-summary" aria-label="Skybox summary">
        <div class="label">{{ tier.name }} /</div>
        <ul v-if="benefits.length" class="enquiry-benefits">
            <li v-for="benefit in benefits" :key="benefit">{{ benefit }}</li>
        </ul>
        <div class="enquiry-divider" aria-hidden="true"></div>
        <EventFacts plain :rows="rows" />
        <p v-if="tier.entryNote" class="mono enquiry-age">{{ tier.entryNote }}</p>
    </aside>
</template>

<style scoped>
    /* Figma 97-3445: benefits 15px on a 37px pitch, facts on a 34px pitch with no hairlines. */
    .enquiry-benefits {
        display: flex;
        flex-direction: column;
        gap: 14px;
        margin: 16px 0 0;
        padding: 0;
        list-style: none;
        color: var(--ah-bone);
        font-size: 0.9375rem;
        line-height: 1.5;
    }
    .enquiry-benefits li {
        display: flex;
        gap: 12px;
    }
    .enquiry-benefits li::before {
        content: "+";
        flex: none;
        color: var(--ah-signal);
        font-family: var(--ah-font-mono);
    }
    .enquiry-divider {
        margin: 16px 0 7px;
        border-top: 1px dashed var(--ah-ash);
    }
    .enquiry-summary :deep(.facts-row) {
        min-height: 34px;
    }
    .enquiry-age {
        margin: 8px 0 0;
        color: var(--ah-ash);
    }
</style>
