<script setup>
    // Step 3: the team's "Pick of the week" highlight (EBS-19). One event at a time. It is a team
    // choice and is never shown as a paid placement. Saving is done by the page, with the draft.
    import { computed, useId } from "vue";
    import EventPhoto from "../media/EventPhoto.vue";
    import { canBePicked, PICK_COPY, VISIBILITY_COPY } from "../../utils/adminEvents.js";

    const props = defineProps({
        modelValue: { type: Boolean, default: false },
        status: { type: String, default: "draft" },
        // { src } of the cover photo, or null
        photo: { type: Object, default: null },
        // { id, title } of the event that has the highlight now, or null when nobody has it
        currentPick: { type: Object, default: null },
        // false when the current pick could not be loaded
        pickKnown: { type: Boolean, default: true },
        eventId: { type: String, default: "" },
        // The event is Unlisted (EBS-21): it cannot have the highlight.
        unlisted: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:modelValue"]);

    const id = useId();
    const allowed = computed(() => canBePicked(props.status) && !props.unlisted);
    const reason = computed(() => {
        if (allowed.value) return "";
        if (props.unlisted) return VISIBILITY_COPY.noPick;
        return props.status === "draft" ? PICK_COPY.draft : PICK_COPY.closed;
    });
    const isCurrent = computed(
        () => Boolean(props.currentPick) && props.currentPick.id === props.eventId,
    );

    // Shown before the save, so the administrator knows who loses the highlight.
    const warning = computed(() => {
        if (!props.modelValue || !allowed.value) return "";
        if (!props.pickKnown) return PICK_COPY.unknownReplace;
        if (props.currentPick && !isCurrent.value)
            return PICK_COPY.replace(props.currentPick.title);
        return "";
    });
    const note = computed(() => (props.modelValue && isCurrent.value ? PICK_COPY.isPick : ""));
</script>

<template>
    <section class="pick" :aria-labelledby="`${id}-heading`">
        <h2 :id="`${id}-heading`" class="label-lg">{{ PICK_COPY.label }} /</h2>
        <div class="pick-row">
            <label class="pick-name" :for="`${id}-switch`">{{ PICK_COPY.switchLabel }}</label>
            <div class="form-check form-switch pick-switch">
                <input
                    :id="`${id}-switch`"
                    class="form-check-input"
                    type="checkbox"
                    role="switch"
                    :checked="modelValue"
                    :disabled="!allowed"
                    :aria-describedby="`${id}-help`"
                    data-test="pick-switch"
                    @change="emit('update:modelValue', $event.target.checked)"
                />
            </div>
        </div>
        <p :id="`${id}-help`" class="pick-help">{{ PICK_COPY.help }}</p>
        <p v-if="reason" class="mono pick-note" data-test="pick-reason">{{ reason }}</p>
        <p v-if="note" class="mono pick-note" role="status" data-test="pick-current">{{ note }}</p>
        <p v-if="warning" class="mono pick-warning" role="status" data-test="pick-warning">
            {{ warning }}
        </p>
        <div v-if="allowed && photo" class="pick-preview" data-test="pick-preview">
            <div class="pick-photo">
                <EventPhoto :src="photo.src" alt="" place="pick" ratio="3 / 2" />
            </div>
            <span class="label">{{ PICK_COPY.preview }}</span>
        </div>
    </section>
</template>

<style scoped>
    .pick {
        max-width: 560px;
        margin-top: 40px;
        padding-top: 32px;
        border-top: 1px solid var(--ah-rule);
    }
    .pick-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        margin-top: 24px;
    }
    .pick-name {
        color: var(--ah-bone);
        font: 500 1.125rem/1.3 var(--ah-font-sans);
    }
    .pick-help {
        margin: 8px 0 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .pick-switch {
        flex: none;
        margin: 0;
        min-height: 0;
    }
    .pick-switch .form-check-input {
        width: 3rem;
        height: 1.5rem;
        margin: 0;
        border-color: var(--ah-rule);
        background-color: var(--ah-stage);
        cursor: pointer;
    }
    .pick-switch .form-check-input:checked {
        border-color: var(--ah-signal);
        background-color: var(--ah-signal);
    }
    .pick-switch .form-check-input:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }
    .pick-note,
    .pick-warning {
        margin: 16px 0 0;
    }
    .pick-note {
        color: var(--ah-ash);
    }
    .pick-warning {
        padding: 12px 16px;
        border: 1px solid var(--ah-signal);
        color: var(--ah-bone);
    }
    .pick-preview {
        display: flex;
        align-items: flex-end;
        gap: 16px;
        margin-top: 24px;
    }
    .pick-photo {
        flex: none;
        width: 240px;
    }
    .pick-preview .label {
        color: var(--ah-ash);
    }

    @media (max-width: 575.98px) {
        .pick-preview {
            flex-direction: column;
            align-items: flex-start;
        }
        .pick-photo {
            width: 100%;
        }
    }
</style>
