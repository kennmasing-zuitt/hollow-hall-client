<script setup>
    // Upcoming / Past / Cancelled with counts. Arrow keys move between the tabs.
    import { ref } from "vue";

    const props = defineProps({
        tabs: { type: Array, required: true }, // [{ key, label, count }]
        modelValue: { type: String, required: true },
    });
    const emit = defineEmits(["update:modelValue"]);

    const buttons = ref([]);

    function move(index, step) {
        const next = (index + step + props.tabs.length) % props.tabs.length;
        emit("update:modelValue", props.tabs[next].key);
        buttons.value[next]?.focus();
    }
    function onKey(event, index) {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (step) {
            event.preventDefault();
            move(index, step);
        } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            move(event.key === "Home" ? -1 : props.tabs.length, event.key === "Home" ? 1 : -1);
        }
    }
</script>

<template>
    <div class="booking-tabs" role="tablist" aria-label="Bookings">
        <button
            v-for="(tab, index) in tabs"
            :id="`bookings-tab-${tab.key}`"
            :key="tab.key"
            ref="buttons"
            type="button"
            role="tab"
            class="label booking-tab"
            :class="{ 'is-active': tab.key === modelValue }"
            :aria-selected="tab.key === modelValue"
            aria-controls="bookings-panel"
            :tabindex="tab.key === modelValue ? 0 : -1"
            @click="emit('update:modelValue', tab.key)"
            @keydown="onKey($event, index)"
        >
            {{ tab.label }} · {{ tab.count }}
        </button>
    </div>
</template>

<style scoped>
    .booking-tabs {
        display: flex;
        gap: 32px;
        border-bottom: 1px solid var(--ah-rule);
        overflow-x: auto;
        scrollbar-width: none;
    }
    .booking-tabs::-webkit-scrollbar {
        display: none;
    }
    .booking-tab {
        flex: none;
        padding: 16px 0 13px;
        border: 0;
        border-bottom: 2px solid transparent;
        margin-bottom: -1px;
        background: none;
        white-space: nowrap;
    }
    .booking-tab:hover {
        color: var(--ah-bone);
    }
    .booking-tab.is-active {
        color: var(--ah-bone);
        border-bottom-color: var(--ah-primary); /* #E21638, the red of the frame */
    }
</style>
