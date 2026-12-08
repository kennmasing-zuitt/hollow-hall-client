<script setup>
    // A number typed as plain mono text, shown with its grouping ("₱12,500", "1,500"). It keeps what
    // the person typed until the box loses focus, then shows the tidy form. The parent gets a
    // number, or null while the box is empty or is not a number.
    import { ref, watch } from "vue";

    const props = defineProps({
        id: { type: String, required: true },
        modelValue: { type: Number, default: null },
        prefix: { type: String, default: "" },
        invalid: { type: Boolean, default: false },
        describedby: { type: String, default: undefined },
        inputmode: { type: String, default: "numeric" },
    });
    const emit = defineEmits(["update:modelValue"]);

    const show = (value) =>
        Number.isFinite(value) ? `${props.prefix}${value.toLocaleString("en-US")}` : "";
    // "₱12,500" -> 12500, "1 500" -> 1500, "12.5" -> 12.5, "abc" -> null
    const read = (text) => {
        const cleaned = text.replace(props.prefix, "").replace(/[,\s]/g, "");
        return cleaned !== "" && /^\d*\.?\d+$/.test(cleaned) ? Number(cleaned) : null;
    };

    const text = ref(show(props.modelValue));
    watch(
        () => props.modelValue,
        (value) => {
            if (read(text.value) !== value) text.value = show(value);
        },
    );

    function onInput(event) {
        text.value = event.target.value;
        emit("update:modelValue", read(text.value));
    }
    function onBlur() {
        const value = read(text.value);
        if (value !== null) text.value = show(value);
    }
</script>

<template>
    <input
        :id="id"
        class="form-control"
        :class="{ 'is-invalid': invalid }"
        type="text"
        autocomplete="off"
        :inputmode="inputmode"
        :value="text"
        :aria-invalid="invalid ? 'true' : undefined"
        :aria-describedby="describedby"
        @input="onInput"
        @blur="onBlur"
    />
</template>
