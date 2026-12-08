<script setup>
    // A date and time typed as plain mono text ("Mar 3 · 10:00"), with no native picker. It keeps
    // what the person typed and tells the parent the ISO time (+08:00), "now" (when allowed), or
    // null while the text is not a time yet.
    import { computed, ref, watch } from "vue";
    import {
        formatDateTimeText,
        parseDateTimeText,
    } from "../../mods/admin-events/lib/adminEvents.js";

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
    // "unreadable" tells the parent when the text is filled in but is not a time (true/false).
    const emit = defineEmits(["update:modelValue", "unreadable"]);

    const show = (value) => {
        if (value === "now") return "Now";
        return props.long
            ? formatDateTimeText(value, { suffix: " PHT", separator: ", " })
            : formatDateTimeText(value);
    };
    // The last good time: a missing year in the text is read as this time's year, even while the
    // model is null because the text is half typed.
    const isoOf = (value) => (value && value !== "now" ? value : "");
    let anchor = isoOf(props.modelValue);
    const read = (value) => {
        if (props.allowNow && /^now$/i.test(value.trim())) return "now";
        return parseDateTimeText(value, anchor);
    };

    const text = ref(show(props.modelValue));
    // Another save or reset changed the value: show it. Typing that already gave this value stays.
    // While the text is unreadable the model is null and the text stays as typed.
    watch(
        () => props.modelValue,
        (value) => {
            if (isoOf(value)) anchor = value;
            if (read(text.value) !== value) text.value = show(value);
        },
    );

    // Empty is fine (null, or "now" where allowed). Filled in but not a time is a typo.
    const unreadable = computed(() => text.value.trim() !== "" && read(text.value) === null);
    watch(unreadable, (value) => emit("unreadable", value));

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
