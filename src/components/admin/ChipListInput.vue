<script setup>
    // A list of short texts shown as chips, with an input to add more. The parent owns the list.
    import { ref } from "vue";

    const props = defineProps({
        modelValue: { type: Array, required: true },
        id: { type: String, required: true },
        label: { type: String, required: true },
        placeholder: { type: String, default: "" },
        addLabel: { type: String, default: "Add" },
        max: { type: Number, default: 12 },
    });
    const emit = defineEmits(["update:modelValue"]);

    const text = ref("");

    function add() {
        const value = text.value.trim();
        text.value = "";
        if (!value || props.modelValue.length >= props.max) return;
        // The same text twice adds nothing.
        if (props.modelValue.some((item) => item.toLowerCase() === value.toLowerCase())) return;
        emit("update:modelValue", [...props.modelValue, value]);
    }

    function remove(index) {
        emit(
            "update:modelValue",
            props.modelValue.filter((_, i) => i !== index),
        );
    }
</script>

<template>
    <div class="field">
        <label class="label" :for="id">{{ label }}</label>
        <ul v-if="modelValue.length" class="chip-list" :aria-label="`${label} added`">
            <li v-for="(item, index) in modelValue" :key="item" class="chip-item mono">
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
        </ul>
        <div class="chip-add">
            <input
                :id="id"
                v-model="text"
                class="form-control"
                type="text"
                maxlength="60"
                :placeholder="placeholder"
                @keydown.enter.prevent="add"
            />
            <button type="button" class="btn btn-outline" @click="add">{{ addLabel }}</button>
        </div>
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
    .chip-item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 6px 6px 6px 10px;
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .chip-remove {
        display: inline-flex;
        padding: 0 2px;
        border: 0;
        background: transparent;
        color: var(--ah-ink);
    }
    .chip-add {
        display: flex;
        gap: 8px;
    }
    .chip-add .btn {
        flex: none;
    }
</style>
