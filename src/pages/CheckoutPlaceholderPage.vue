<script setup>
    import { computed } from "vue";
    import { useRoute } from "vue-router";
    import TicketSummary from "../components/TicketSummary.vue";

    const route = useRoute();

    const choice = computed(() => ({
        eventId: String(route.params.id),
        tierId: String(route.query.tier ?? ""),
        qty: String(route.query.qty ?? "1"),
    }));
</script>

<template>
    <section class="signin">
        <div class="signin-head">
            <div class="label">Checkout /</div>
            <h1 class="display signin-title">Checkout</h1>
            <!-- TODO(EBS-3): placeholder. The real checkout is a later ticket. -->
            <p class="signin-copy">Coming soon. This is the ticket choice you picked.</p>
        </div>
        <TicketSummary
            class="signin-summary"
            :event-id="choice.eventId"
            :tier-id="choice.tierId"
            :qty="choice.qty"
        />
    </section>
</template>
