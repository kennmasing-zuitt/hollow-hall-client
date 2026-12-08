<script setup>
    // Step 3: who can find the event (EBS-21), and when it goes live. Public events show in listings,
    // search and Home. Unlisted ones are reached only by their link. Saving is done by the page,
    // with the draft.
    import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
    import DateTimeText from "../../../components/ui/DateTimeText.vue";
    import FormSection from "../../../components/ui/FormSection.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import { VISIBILITY_COPY, VISIBILITY_OPTIONS } from "../lib/adminEvents.js";

    defineProps({
        // "public" | "unlisted"
        modelValue: { type: String, default: "public" },
        // The public address of the event, shown when it is unlisted. "" when it has none yet.
        link: { type: String, default: "" },
        // "now" or an ISO time. null while the field is empty or holds text that is not a time.
        goLive: { type: String, default: "now" },
        // ISO time the sales start, or null
        salesStart: { type: String, default: null },
    });
    // "update:invalid" is true while either date holds text that is not a time. The page blocks
    // saving until it is fixed.
    const emit = defineEmits([
        "update:modelValue",
        "update:goLive",
        "update:salesStart",
        "update:invalid",
    ]);

    const id = useId();
    const DATE_ERROR = "Use a date like Mar 3, 10:00.";
    const goLiveBad = ref(false);
    const salesBad = ref(false);
    const goLiveError = computed(() => (goLiveBad.value ? DATE_ERROR : ""));
    const salesError = computed(() => (salesBad.value ? DATE_ERROR : ""));
    watch(
        () => goLiveBad.value || salesBad.value,
        (value) => emit("update:invalid", value),
    );
    // The fields go away with this component, so the page must not stay blocked by them.
    onBeforeUnmount(() => emit("update:invalid", false));
</script>

<template>
    <FormSection :label="VISIBILITY_COPY.label" class="visibility">
        <div class="visibility-options" role="group" :aria-label="VISIBILITY_COPY.label">
            <button
                v-for="option in VISIBILITY_OPTIONS"
                :key="option.value"
                type="button"
                class="visibility-option label"
                :class="{ 'is-on': modelValue === option.value }"
                :aria-pressed="modelValue === option.value ? 'true' : 'false'"
                :data-test="`visibility-${option.value}`"
                @click="emit('update:modelValue', option.value)"
            >
                <span class="visibility-full">{{ option.label }}</span>
                <span v-if="option.short !== option.label" class="visibility-short">{{
                    option.short
                }}</span>
            </button>
        </div>
        <p
            v-if="modelValue === 'unlisted' && link"
            class="mono visibility-link"
            data-test="visibility-link"
        >
            {{ VISIBILITY_COPY.linkLabel }}: {{ link }}
        </p>
        <div class="visibility-dates">
            <FormField :id="`${id}-golive`" label="Go live" :error="goLiveError">
                <template #default="{ id: fieldId, invalid, describedby }">
                    <DateTimeText
                        :id="fieldId"
                        allow-now
                        long
                        placeholder="Now"
                        :invalid="invalid"
                        :describedby="describedby"
                        :model-value="goLive"
                        @update:model-value="emit('update:goLive', $event)"
                        @unreadable="goLiveBad = $event"
                    />
                </template>
            </FormField>
            <FormField
                :id="`${id}-sales`"
                label="Sales start"
                :error="salesError"
                class="visibility-sales"
            >
                <template #default="{ id: fieldId, invalid, describedby }">
                    <DateTimeText
                        :id="fieldId"
                        long
                        :invalid="invalid"
                        :describedby="describedby"
                        :model-value="salesStart"
                        @update:model-value="emit('update:salesStart', $event)"
                        @unreadable="salesBad = $event"
                    />
                </template>
            </FormField>
        </div>
    </FormSection>
</template>

<style scoped>
    .visibility-options {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        margin-bottom: 16px;
    }
    .visibility-option {
        min-height: 34px;
        padding: 0 14px;
        border: 1px solid var(--ah-rule);
        border-radius: 0;
        background: transparent;
        color: var(--ah-bone);
        font-size: 0.6875rem;
    }
    .visibility-option:hover {
        border-color: var(--ah-bone);
    }
    .visibility-option.is-on {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .visibility-short {
        display: none;
    }
    .visibility-link {
        margin: 0 0 16px;
        color: var(--ah-bone);
        overflow-wrap: anywhere;
    }
    .visibility-dates {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
    }
    .visibility-dates .field {
        margin-bottom: 0;
    }
    @media (max-width: 767.98px) {
        .visibility-full:not(:only-child) {
            display: none;
        }
        .visibility-short {
            display: inline;
        }
        .visibility-dates {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
        .visibility-dates .visibility-sales {
            display: none;
        }
    }
</style>
