<script setup>
    // A filter chip with a small menu: "EVENT: ALL ▾" (Figma 80-2463). The menu is a listbox;
    // arrow keys move, Enter or Space picks, Esc and a click outside close it.
    // `active` fills the chip bone (the filter is doing something). The parent owns the value.
    import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";

    const props = defineProps({
        // The text on the chip, without the arrow.
        label: { type: String, required: true },
        // [{ key, label }]
        options: { type: Array, required: true },
        modelValue: { type: String, default: "" },
        active: { type: Boolean, default: false },
        // The name the menu has for a screen reader.
        menuLabel: { type: String, required: true },
    });
    const emit = defineEmits(["update:modelValue"]);

    const open = ref(false);
    const root = ref(null);
    const button = ref(null);
    const focused = ref(0);
    const uid = `chip-${Math.random().toString(36).slice(2, 8)}`;

    const selectedIndex = () =>
        Math.max(
            0,
            props.options.findIndex((o) => o.key === props.modelValue),
        );

    async function openMenu() {
        focused.value = selectedIndex();
        open.value = true;
        await nextTick();
        root.value?.querySelector("[role=listbox]")?.focus();
    }
    function closeMenu(returnFocus = true) {
        open.value = false;
        if (returnFocus) button.value?.focus();
    }
    function toggle() {
        if (open.value) closeMenu();
        else openMenu();
    }
    function pick(option) {
        emit("update:modelValue", option.key);
        closeMenu();
    }
    function onListKeydown(event) {
        const last = props.options.length - 1;
        if (event.key === "ArrowDown") focused.value = Math.min(last, focused.value + 1);
        else if (event.key === "ArrowUp") focused.value = Math.max(0, focused.value - 1);
        else if (event.key === "Home") focused.value = 0;
        else if (event.key === "End") focused.value = last;
        else if (event.key === "Enter" || event.key === " ") pick(props.options[focused.value]);
        else if (event.key === "Escape") closeMenu();
        else if (event.key === "Tab") closeMenu(false);
        else return;
        event.preventDefault();
    }
    const onDocumentClick = (event) => {
        if (open.value && !root.value?.contains(event.target)) closeMenu(false);
    };
    onMounted(() => document.addEventListener("click", onDocumentClick));
    onBeforeUnmount(() => document.removeEventListener("click", onDocumentClick));
</script>

<template>
    <div ref="root" class="filter-chip" data-test="filter-chip">
        <button
            ref="button"
            type="button"
            class="label chip-button"
            :class="{ 'is-active': active }"
            aria-haspopup="listbox"
            :aria-expanded="open"
            @click="toggle"
        >
            {{ label }}<span class="chip-caret" aria-hidden="true">▾</span>
        </button>
        <ul
            v-if="open"
            class="chip-menu"
            role="listbox"
            tabindex="-1"
            :aria-label="menuLabel"
            :aria-activedescendant="`${uid}-${focused}`"
            @keydown="onListKeydown"
        >
            <li
                v-for="(option, index) in options"
                :id="`${uid}-${index}`"
                :key="option.key"
                role="option"
                class="chip-option"
                :class="{ 'is-focused': index === focused }"
                :aria-selected="option.key === modelValue"
                @click="pick(option)"
                @mousemove="focused = index"
            >
                {{ option.label }}
            </li>
        </ul>
    </div>
</template>

<style scoped>
    .filter-chip {
        position: relative;
        flex: none;
    }
    .chip-button {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        height: 36px;
        padding: 0 14px;
        border: 1px solid var(--ah-rule);
        background: transparent;
        color: var(--ah-bone);
        font-size: 0.75rem;
        letter-spacing: 0.3em;
        white-space: nowrap;
    }
    .chip-button:hover {
        border-color: var(--ah-signal);
        color: var(--ah-signal);
    }
    .chip-button.is-active {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .chip-button:focus-visible {
        outline: 2px solid var(--ah-signal);
        outline-offset: 2px;
    }
    .chip-caret {
        font-size: 0.5rem;
        letter-spacing: 0;
    }
    .chip-menu {
        position: absolute;
        z-index: 20;
        top: calc(100% + 4px);
        left: 0;
        min-width: 100%;
        max-height: 320px;
        margin: 0;
        padding: 4px 0;
        overflow-y: auto;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
        list-style: none;
    }
    .chip-menu:focus-visible {
        outline: 0;
    }
    .chip-option {
        padding: 10px 16px;
        color: var(--ah-bone);
        font: 400 0.8125rem/1.3 var(--ah-font-sans);
        white-space: nowrap;
        cursor: pointer;
    }
    .chip-option.is-focused {
        background: var(--ah-haze);
    }
    .chip-option[aria-selected="true"] {
        color: var(--ah-signal);
    }
    @media (max-width: 767.98px) {
        .chip-button {
            height: 32px;
            padding: 0 12px;
        }
        /* The chips scroll sideways, which would cut the menu off: let it sit over the page. */
        .chip-menu {
            position: fixed;
            top: auto;
            right: 24px;
            left: 24px;
            margin-top: 4px;
        }
    }
</style>
