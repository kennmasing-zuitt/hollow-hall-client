<script setup>
    // Step 3: the team's "Pick of the week" highlight (EBS-19). One event at a time. It is a team
    // choice and is never shown as a paid placement. Saving is done by the page, with the draft.
    import { computed, useId } from "vue";
    import FormSection from "../../../components/ui/FormSection.vue";
    import ToggleRow from "../../../components/ui/ToggleRow.vue";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";
    import { canBePicked, PICK_COPY, VISIBILITY_COPY } from "../lib/adminEvents.js";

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
    // "BINI" when another event has the highlight now (the help line says this replaces it).
    const replaces = computed(() =>
        props.currentPick && !isCurrent.value ? props.currentPick.title : "",
    );
    const note = computed(() => (props.modelValue && isCurrent.value ? PICK_COPY.isPick : ""));
</script>

<template>
    <FormSection :label="PICK_COPY.label" class="pick">
        <ToggleRow
            :label="PICK_COPY.switchLabel"
            :model-value="modelValue"
            :disabled="!allowed"
            :aria-describedby="`${id}-help`"
            data-test="pick-switch"
            @update:model-value="emit('update:modelValue', $event)"
        >
            <p :id="`${id}-help`" class="pick-help">
                <span class="pick-help-long">{{ PICK_COPY.help(replaces) }}</span>
                <span class="pick-help-short">{{ PICK_COPY.helpShort(replaces) }}</span>
            </p>
        </ToggleRow>
        <p v-if="reason" class="mono pick-note" data-test="pick-reason">{{ reason }}</p>
        <p v-if="note" class="mono pick-note" role="status" data-test="pick-current">{{ note }}</p>
        <p v-if="warning" class="mono pick-warning" role="status" data-test="pick-warning">
            {{ warning }}
        </p>
        <div v-if="allowed && photo" class="pick-preview" data-test="pick-preview">
            <div class="pick-photo">
                <EventPhoto :src="photo.src" alt="" place="pick" ratio="3 / 2" />
            </div>
            <span class="label pick-caption">{{ PICK_COPY.preview }}</span>
        </div>
    </FormSection>
</template>

<style scoped>
    .pick-help {
        margin: 0;
    }
    .pick-help-short {
        display: none;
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
        align-items: center;
        gap: 16px;
        margin-top: 16px;
    }
    .pick-photo {
        flex: none;
        width: 240px;
    }
    .pick-caption {
        color: var(--ah-ash);
    }

    @media (max-width: 767.98px) {
        .pick-help-long {
            display: none;
        }
        .pick-help-short {
            display: inline;
        }
        .pick-preview {
            flex-direction: column;
            align-items: flex-start;
        }
        .pick-photo {
            width: 100%;
        }
        .pick-caption {
            display: none;
        }
    }
</style>
