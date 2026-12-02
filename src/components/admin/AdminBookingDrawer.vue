<script setup>
    // The right-hand panel that opens over the Bookings list on wide screens. It sits on a
    // 70% ink scrim (DESIGN.md). Esc, the scrim and Close all close it. Focus moves to Close
    // when it opens and stays inside while it is open; the page scroll is locked.
    import { onBeforeUnmount, onMounted, ref } from "vue";

    defineProps({
        // The booking reference, shown as the title.
        title: { type: String, required: true },
    });
    const emit = defineEmits(["close"]);

    const panel = ref(null);
    const closeButton = ref(null);
    let previousOverflow = "";

    function onKeydown(event) {
        if (event.key === "Escape") {
            emit("close");
            return;
        }
        if (event.key !== "Tab" || !panel.value) return;
        // Tab and Shift+Tab loop inside the panel.
        const items = [
            ...panel.value.querySelectorAll(
                "button:not([disabled]), a[href], textarea:not([disabled]), input:not([disabled])",
            ),
        ];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement);
        const next =
            at === -1 ? (event.shiftKey ? items.length - 1 : 0) : at + (event.shiftKey ? -1 : 1);
        if (at !== -1 && next >= 0 && next < items.length) return;
        event.preventDefault();
        items[(next + items.length) % items.length].focus();
    }

    onMounted(() => {
        previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        document.addEventListener("keydown", onKeydown);
        closeButton.value?.focus();
    });
    onBeforeUnmount(() => {
        document.body.style.overflow = previousOverflow;
        document.removeEventListener("keydown", onKeydown);
    });
</script>

<template>
    <div class="drawer-scrim" data-test="drawer-scrim" @click.self="emit('close')">
        <div
            ref="panel"
            class="drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-title"
        >
            <div class="drawer-head">
                <h2 id="drawer-title" class="mono drawer-title">{{ title }}</h2>
                <button
                    ref="closeButton"
                    type="button"
                    class="label drawer-close"
                    @click="emit('close')"
                >
                    Close <span aria-hidden="true">×</span>
                </button>
            </div>
            <slot />
        </div>
    </div>
</template>

<style scoped>
    .drawer-scrim {
        position: fixed;
        inset: 0;
        z-index: 1070;
        display: flex;
        justify-content: flex-end;
        background: rgb(20 18 18 / 70%);
    }
    .drawer {
        width: 480px;
        max-width: 100%;
        height: 100%;
        padding: 32px;
        overflow-y: auto;
        border-left: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .drawer-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 24px;
    }
    .drawer-title {
        margin: 0;
        color: var(--ah-white);
        font-size: 1.125rem;
    }
    .drawer-close {
        padding: 8px 0;
        border: 0;
        background: transparent;
        color: var(--ah-ash);
        transition: color 0.3s ease-out;
    }
    .drawer-close:hover {
        color: var(--ah-signal);
    }
    .drawer-close:focus-visible {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
</style>
