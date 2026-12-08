<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { isCancelled } from "../../events/lib/events.js";
    import { hasVip } from "../lib/vip.js";
    import EmptyState from "../../../components/ui/EmptyState.vue";
    import ErrorState from "../../../components/ui/ErrorState.vue";
    import LoadingState from "../../../components/ui/LoadingState.vue";

    // The states every VIP page shares: loading, error, cancelled, and no VIP tiers.
    // The slot shows only when the event can be shown.
    const props = defineProps({
        status: { type: String, required: true },
        notFound: { type: Boolean, default: false },
        event: { type: Object, default: null },
    });
    defineEmits(["retry"]);

    const cancelled = computed(() => Boolean(props.event) && isCancelled(props.event));
    const noVip = computed(() => Boolean(props.event) && !hasVip(props.event));
</script>

<template>
    <LoadingState v-if="status === 'loading'" class="vip-state" label="Loading VIP experiences" />
    <div v-else-if="status === 'error'" class="vip-state">
        <ErrorState
            :title="notFound ? 'Event not found' : 'Could not load this event'"
            :message="
                notFound ? 'We could not find that event.' : 'Check your connection and try again.'
            "
            :retryable="!notFound"
            @retry="$emit('retry')"
        />
        <RouterLink v-if="notFound" class="ghost vip-state-link" :to="{ name: 'Events' }">
            All events
        </RouterLink>
    </div>
    <div v-else-if="event && (cancelled || noVip)" class="vip-state">
        <EmptyState
            v-if="cancelled"
            title="This event was cancelled"
            message="Tickets are no longer on sale. Check the events list for new dates."
        >
            <RouterLink class="ghost" :to="{ name: 'Events' }">All events</RouterLink>
        </EmptyState>
        <EmptyState
            v-else
            title="No VIP for this event"
            message="This event only has general admission."
        >
            <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: event.id } }">
                Back to the event
            </RouterLink>
        </EmptyState>
    </div>
    <slot v-else-if="event" />
</template>

<style scoped>
    .vip-state {
        padding: 96px 0;
    }
    .vip-state-link {
        margin-top: 32px;
    }
</style>
