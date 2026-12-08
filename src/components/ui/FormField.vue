<script setup>
    import { computed } from "vue";

    // One labelled field with its error text directly underneath.
    // A `label` slot may replace the plain label text. The input goes in the default slot and receives { id, invalid, describedby }.
    const props = defineProps({
        id: { type: String, required: true },
        label: { type: String, required: true },
        error: { type: String, default: "" },
        hint: { type: String, default: "" },
    });

    const errorId = computed(() => `${props.id}-error`);
    const hintId = computed(() => `${props.id}-hint`);
    const describedby = computed(() => {
        const ids = [];
        if (props.hint) ids.push(hintId.value);
        if (props.error) ids.push(errorId.value);
        return ids.length ? ids.join(" ") : undefined;
    });
</script>

<template>
    <div class="field">
        <label class="label" :for="id"
            ><slot name="label">{{ label }}</slot></label
        >
        <slot :id="id" :invalid="Boolean(error)" :describedby="describedby" />
        <p v-if="hint" :id="hintId" class="field-hint mono">{{ hint }}</p>
        <p v-if="error" :id="errorId" class="field-error mono">{{ error }}</p>
    </div>
</template>
