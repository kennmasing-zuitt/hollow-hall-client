<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { ORDER_MAX } from "../../mods/bookings/lib/booking.js";
    import { formatClock, formatDateYear, formatTime } from "../../lib/format.js";
    import TierPicker from "../../mods/events/components/TierPicker.vue";

    // The left column of checkout step 01 (Figma 42-827, 43-908): the DATE and TIME rows, then
    // "TICKETS /" and a stepper for every tier. v-model is `{ tierId: n }`, like the event page.
    // `event` is the hold's event: { id, startsAt, doorsAt, tiers }.
    const props = defineProps({
        event: { type: Object, required: true },
        modelValue: { type: Object, default: () => ({}) },
    });
    defineEmits(["update:modelValue"]);

    const date = computed(() => formatDateYear(props.event.startsAt));
    const time = computed(() => {
        const show = `Show ${formatTime(props.event.startsAt)}`;
        return props.event.doorsAt ? `Gates ${formatClock(props.event.doorsAt)} · ${show}` : show;
    });
    const back = computed(() => ({ name: "EventDetail", params: { id: String(props.event.id) } }));
</script>

<template>
    <div class="picker">
        <!-- TODO(EBS-39): there is one show, so CHANGE goes back to the event page. A date or
             time picker comes when an event has more than one show. -->
        <div class="picker-row" data-test="picker-date">
            <span class="label picker-name">Date</span>
            <span class="mono picker-value">{{ date }}</span>
            <RouterLink class="label picker-change" :to="back" aria-label="Change date">
                Change
            </RouterLink>
        </div>
        <div class="picker-row" data-test="picker-time">
            <span class="label picker-name">Time</span>
            <span class="mono picker-value">{{ time }}</span>
            <RouterLink class="label picker-change" :to="back" aria-label="Change time">
                Change
            </RouterLink>
        </div>

        <h2 class="label picker-heading">Tickets /</h2>
        <TierPicker
            :tiers="event.tiers ?? []"
            :event-id="String(event.id)"
            :model-value="modelValue"
            :cap="ORDER_MAX"
            variant="checkout"
            @update:model-value="$emit('update:modelValue', $event)"
        />
        <p class="picker-note" data-test="picker-note">
            Max {{ ORDER_MAX }} tickets per account. VIP holders enter at Gate 1.
        </p>
    </div>
</template>

<style scoped>
    .picker-row {
        display: grid;
        grid-template-columns: 73px minmax(0, 1fr) auto;
        grid-template-areas: "name value change";
        align-items: center;
        min-height: 59px;
        border-bottom: 1px solid var(--ah-rule);
    }
    .picker-name {
        grid-area: name;
    }
    .picker-value {
        grid-area: value;
        color: var(--ah-white);
        font-size: 0.875rem;
    }
    .picker-change {
        grid-area: change;
        color: var(--ah-signal);
        text-decoration: none;
    }
    .picker-change:hover {
        color: var(--ah-bone);
    }
    .picker-heading {
        margin: 33px 0 31px;
    }
    /* Figma: Instrument Sans 14px in ash, 34px under the last row. */
    .picker-note {
        margin: 34px 0 0;
        color: var(--ah-ash);
        font: 400 0.875rem/1.4 var(--ah-font-sans);
    }
    /* Phone: the name sits over the value, CHANGE stays on the right, rows 78px. */
    @media (max-width: 767.98px) {
        .picker-row {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
                "name change"
                "value change";
            row-gap: 6px;
            align-content: center;
            min-height: 78px;
        }
        .picker-change {
            align-self: center;
        }
        .picker-heading {
            margin: 30px 0 28px;
        }
    }
</style>
