<script setup>
    import { computed, ref, watch } from "vue";
    import { api } from "../api.js";
    import DateTime from "./DateTime.vue";
    import PriceText from "./Price.vue";
    import ErrorState from "./state/ErrorState.vue";
    import LoadingState from "./state/LoadingState.vue";

    // The ticket choice, as the checkout link carries it: event, tier and quantity.
    const props = defineProps({
        eventId: { type: String, required: true },
        tierId: { type: String, default: "" },
        qty: { type: [Number, String], default: 1 },
    });

    const state = ref("loading"); // loading | ready | error
    const retryable = ref(true);
    const errorMessage = ref("");
    const event = ref(null);

    const quantity = computed(() => Math.max(1, Math.floor(Number(props.qty)) || 1));
    const tier = computed(() => event.value?.tiers.find((t) => t.id === props.tierId) ?? null);
    const subtotal = computed(() => (tier.value ? tier.value.price * quantity.value : 0));

    async function load() {
        state.value = "loading";
        event.value = null;
        try {
            const { data } = await api.get(`/events/${encodeURIComponent(props.eventId)}`);
            event.value = data;
        } catch (error) {
            retryable.value = error.response?.status !== 404;
            errorMessage.value =
                error.response?.status === 404
                    ? "We could not find that event."
                    : "We could not load your ticket choice. Check your connection and try again.";
            state.value = "error";
            return;
        }
        if (!tier.value) {
            retryable.value = false;
            errorMessage.value = "That ticket type is not available for this event.";
            state.value = "error";
            return;
        }
        state.value = "ready";
    }

    watch(() => [props.eventId, props.tierId], load, { immediate: true });
</script>

<template>
    <aside class="ticket-summary" aria-label="Order summary">
        <LoadingState v-if="state === 'loading'" label="Loading your ticket choice" />
        <ErrorState
            v-else-if="state === 'error'"
            title="Ticket choice not available"
            :message="errorMessage"
            :retryable="retryable"
            @retry="load"
        />
        <template v-else>
            <div class="label">Order summary /</div>
            <div class="ts-lines mono">
                <div class="ts-line">
                    <span>{{ quantity }} × {{ tier.name }}</span>
                    <PriceText :amount="subtotal" />
                </div>
                <div class="ts-line">
                    <span>Delivery · e-ticket</span>
                    <PriceText :amount="0" />
                </div>
            </div>
            <div class="ts-total">
                <span class="label">Total</span>
                <span class="ts-total-value"><PriceText :amount="subtotal" /></span>
            </div>
            <p class="ts-note mono">All-in price. Fees included.</p>
            <p class="ts-note ts-saved mono">
                Saved for you · {{ event.title }} ·
                <DateTime :value="event.startsAt" :with-time="false" />
            </p>
        </template>
    </aside>
</template>
