<script setup>
    import EventCard from "./EventCard.vue";

    // Cancelled events leave the grid and the count. They get their own small block.
    defineProps({
        events: { type: Array, required: true },
    });
</script>

<template>
    <section v-if="events.length" class="cancelled-block" aria-labelledby="cancelled-title">
        <h2 id="cancelled-title" class="label cancelled-title">Also this week · Cancelled /</h2>
        <ul class="cancelled-grid">
            <li v-for="event in events" :key="event.id">
                <EventCard :event="event" dimmed note="REFUNDS SENT AUTOMATICALLY" />
            </li>
        </ul>
    </section>
</template>

<style scoped>
    .cancelled-title {
        margin: 0 0 24px;
        font-size: 0.6875rem;
    }
    .cancelled-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 40px 32px;
        padding: 0;
        margin: 0;
        list-style: none;
    }
    .cancelled-grid > li {
        min-width: 0;
    }
    @media (min-width: 768px) {
        .cancelled-grid {
            grid-template-columns: repeat(2, 1fr);
        }
    }
    @media (min-width: 1104px) {
        .cancelled-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }
</style>
