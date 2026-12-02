<script setup>
    // A date and time typed as plain mono text ("Mar 3 · 10:00"), with no native picker. It keeps
    // what the person typed and tells the parent the ISO time (+08:00), "now" (when allowed), or
    // null while the text is not a time yet.
    import { ref, watch } from "vue";
    import { formatDateTimeText, parseDateTimeText } from "../../utils/adminEvents.js";

    const props = defineProps({
        id: { type: String, required: true },
        // An ISO time, "now", or null
        modelValue: { type: String, default: null },
        invalid: { type: Boolean, default: false },
        describedby: { type: String, default: undefined },
        allowNow: { type: Boolean, default: false },
        // Show the year and the PHT suffix ("Mar 3, 10:00 PHT") instead of "Mar 3 · 10:00".
        long: { type: Boolean, default: false },
        placeholder: { type: String, default: "Mar 3 · 10:00" },
    });
    const emit = defineEmits(["update:modelValue"]);

    const show = (value) => {
        if (value === "now") return "Now";
        return props.long
            ? formatDateTimeText(value, { suffix: " PHT", separator: ", " })
            : formatDateTimeText(value);
    };
    const read = (value) => {
        if (props.allowNow && /^now$/i.test(value.trim())) return "now";
        return parseDateTimeText(value, props.modelValue === "now" ? "" : (props.modelValue ?? ""));
    };

    const text = ref(show(props.modelValue));
    // Another save or reset changed the value: show it. Typing that already gave this value stays.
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
</script>

<template>
    <input
        :id="id"
        class="form-control"
        :class="{ 'is-invalid': invalid }"
        type="text"
        autocomplete="off"
        :value="text"
        :placeholder="placeholder"
        :aria-invalid="invalid ? 'true' : undefined"
        :aria-describedby="describedby"
        @input="onInput"
    />
</template>
