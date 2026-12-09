<script setup>
    // Confirm before cancelling an event. Modal on a 70% ink scrim (DESIGN.md).
    import { computed, onMounted, ref } from "vue";

    const props = defineProps({
        // How many bookings get a refund.
        bookingCount: { type: Number, default: 0 },
        busy: { type: Boolean, default: false },
        // Why the last try failed (from the server or a connection text); "" when it did not.
        error: { type: String, default: "" },
    });
    const emit = defineEmits(["confirm", "close"]);

    const root = ref(null);
    const title = ref(null);

    const copy = computed(() => {
        const n = props.bookingCount;
        const refund =
            n === 0
                ? "There are no bookings to refund."
                : n === 1
                  ? "The system starts a refund for the 1 booking."
                  : `The system starts a refund for each of ${n.toLocaleString("en-US")} bookings.`;
        return `${refund} You cannot undo this.`;
    });

    // Focus moves to the title when the dialog opens. Tab stays inside the dialog.
    onMounted(() => title.value?.focus());

    function keepFocusInside(event) {
        const items = [...root.value.querySelectorAll("button:not([disabled])")];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        const next = at === -1 ? (event.shiftKey ? items.length - 1 : 0) : at + step;
        if (at !== -1 && next >= 0 && next < items.length) return;
        event.preventDefault();
        items[(next + items.length) % items.length].focus();
    }
</script>

<template>
    <div class="cancel-scrim" @keydown.esc="!busy && emit('close')">
        <div
            ref="root"
            class="cancel-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-title"
            aria-describedby="cancel-copy"
            @keydown.tab="keepFocusInside"
        >
            <h2 id="cancel-title" ref="title" class="cancel-title" tabindex="-1">
                Cancel this event?
            </h2>
            <p id="cancel-copy" class="cancel-copy">{{ copy }}</p>
            <p v-if="error" class="mono cancel-error" role="alert">{{ error }}</p>
            <div class="cancel-actions">
                <button
                    type="button"
                    class="btn btn-outline"
                    :disabled="busy"
                    @click="emit('close')"
                >
                    Back
                </button>
                <button
                    type="button"
                    class="btn btn-primary"
                    :disabled="busy"
                    @click="emit('confirm')"
                >
                    {{ busy ? "Cancelling" : "Cancel event" }}
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
    .cancel-scrim {
        position: fixed;
        inset: 0;
        z-index: 1080;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: rgb(20 18 18 / 70%);
    }
    .cancel-dialog {
        width: 100%;
        max-width: 520px;
        padding: 40px 32px;
        border-top: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .cancel-title {
        margin: 0;
        font: 500 1.5rem/1.25 var(--ah-font-sans);
        outline: none;
    }
    .cancel-copy {
        max-width: 60ch;
        margin: 16px 0 32px;
    }
    .cancel-error {
        margin: -16px 0 24px;
        color: var(--ah-signal);
    }
    .cancel-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
    }
</style>
