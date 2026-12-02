<script setup>
    import { computed } from "vue";
    import { formatDateTime } from "../../utils/format.js";
    import EventFacts from "../event/EventFacts.vue";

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
        { label: "Date", value: formatDateTime(props.event.startsAt) },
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
        <EventFacts :rows="rows" />
        <p v-if="event.ageLimit" class="mono enquiry-age">{{ event.ageLimit }}</p>
    </aside>
</template>

<style scoped>
    .enquiry-benefits {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin: 20px 0 0;
        padding: 0;
        list-style: none;
        color: var(--ah-bone);
    }
    .enquiry-benefits li {
        display: flex;
        gap: 12px;
    }
    .enquiry-benefits li::before {
        content: "+";
        flex: none;
        color: var(--ah-primary);
        font-family: var(--ah-font-mono);
    }
    .enquiry-divider {
        margin: 20px 0;
        border-top: 1px dashed var(--ah-ash);
    }
    .enquiry-age {
        margin: 16px 0 0;
        color: var(--ah-ash);
    }
</style>
