<script setup>
    // Step 3: who can find the event (EBS-21). Public events show in listings, search and Home.
    // Unlisted ones are reached only by their link. Saving is done by the page, with the draft.
    import { useId } from "vue";
    import { VISIBILITY_COPY, VISIBILITY_OPTIONS } from "../../utils/adminEvents.js";

    defineProps({
        // "public" | "unlisted"
        modelValue: { type: String, default: "public" },
        // The public address of the event, shown when it is unlisted. "" when it has none yet.
        link: { type: String, default: "" },
    });
    const emit = defineEmits(["update:modelValue"]);

    const id = useId();
</script>

<template>
    <section class="visibility" :aria-labelledby="`${id}-heading`">
        <h2 :id="`${id}-heading`" class="label-lg">{{ VISIBILITY_COPY.label }} /</h2>
        <div class="visibility-options" role="group" :aria-labelledby="`${id}-heading`">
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
                {{ option.label }}
            </button>
        </div>
        <p :id="`${id}-help`" class="visibility-help">{{ VISIBILITY_COPY.help }}</p>
        <p
            v-if="modelValue === 'unlisted' && link"
            class="mono visibility-link"
            data-test="visibility-link"
        >
            {{ VISIBILITY_COPY.linkLabel }}: {{ link }}
        </p>
    </section>
</template>

<style scoped>
    .visibility {
        max-width: 560px;
        margin-top: 40px;
        padding-top: 32px;
        border-top: 1px solid var(--ah-rule);
    }
    .visibility-options {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-top: 24px;
    }
    .visibility-option {
        min-height: 48px;
        padding: 0 20px;
        border: 1px solid var(--ah-rule);
        border-radius: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .visibility-option:hover {
        border-color: var(--ah-bone);
    }
    .visibility-option.is-on {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .visibility-help {
        margin: 16px 0 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .visibility-link {
        margin: 12px 0 0;
        color: var(--ah-bone);
        overflow-wrap: anywhere;
    }
</style>
