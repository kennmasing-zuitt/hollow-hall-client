<script setup>
    // A list of short texts shown as bone chips with an x, and a ghost "+ ADD" chip that turns into
    // an inline input. The parent owns the list. `helper` (prop or slot) is a line under the chips.
    import { nextTick, ref, useId } from "vue";

    const props = defineProps({
        modelValue: { type: Array, required: true },
        id: { type: String, required: true },
        // Names the list and the inline input for assistive technology.
        label: { type: String, required: true },
        addText: { type: String, default: "+ Add" },
        helper: { type: String, default: "" },
        max: { type: Number, default: 12 },
    });
    const emit = defineEmits(["update:modelValue"]);

    const helperId = useId();
    const adding = ref(false);
    const text = ref("");
    const input = ref(null);

    async function open() {
        adding.value = true;
        await nextTick();
        input.value?.focus();
    }

    // Adds the typed text (when it is new) and closes the input.
    function commit() {
        const value = text.value.trim();
        text.value = "";
        adding.value = false;
        if (!value || props.modelValue.length >= props.max) return;
        // The same text twice adds nothing.
        if (props.modelValue.some((item) => item.toLowerCase() === value.toLowerCase())) return;
        emit("update:modelValue", [...props.modelValue, value]);
    }

    // Enter adds and stays open for the next one.
    function addAndContinue() {
        const value = text.value.trim();
        commit();
        if (value) open();
    }

    function cancel() {
        text.value = "";
        adding.value = false;
    }

    function remove(index) {
        emit(
            "update:modelValue",
            props.modelValue.filter((_, i) => i !== index),
        );
    }
</script>

<template>
    <div class="chips">
        <ul class="chip-list" :aria-label="`${label} added`">
            <li v-for="(item, index) in modelValue" :key="item" class="chip-item">
                {{ item }}
                <button
                    type="button"
                    class="chip-remove"
                    :aria-label="`Remove ${item}`"
                    @click="remove(index)"
                >
                    <i class="bi bi-x" aria-hidden="true" />
                </button>
            </li>
            <li class="chip-ghost-item">
                <input
                    v-if="adding"
                    :id="id"
                    ref="input"
                    v-model="text"
                    class="chip-input"
                    type="text"
                    maxlength="60"
                    :aria-label="label"
                    :aria-describedby="helper || $slots.helper ? helperId : undefined"
                    @keydown.enter.prevent="addAndContinue"
                    @keydown.esc.prevent="cancel"
                    @blur="commit"
                />
                <button v-else type="button" class="chip-ghost" @click="open">
                    {{ addText }}
                </button>
            </li>
        </ul>
        <p v-if="helper || $slots.helper" :id="helperId" class="chips-helper">
            <slot name="helper">{{ helper }}</slot>
        </p>
    </div>
</template>

<style scoped>
    .chip-list {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .chip-item,
    .chip-ghost,
    .chip-input {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 14px;
        font: 500 0.6875rem/1 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-transform: uppercase;
    }
    .chip-item {
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .chip-remove {
        display: inline-flex;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--ah-ink);
        font-size: 0.875rem;
    }
    .chip-ghost,
    .chip-input {
        border: 1px solid var(--ah-rule);
        background: transparent;
        color: var(--ah-bone);
    }
    .chip-ghost:hover {
        border-color: var(--ah-bone);
    }
    .chip-input {
        width: 160px;
        border-color: var(--ah-signal);
        outline: 0;
    }
    .chips-helper {
        margin: 16px 0 0;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
</style>
