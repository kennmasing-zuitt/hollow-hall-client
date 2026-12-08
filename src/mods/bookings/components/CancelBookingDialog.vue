<script setup>
    // Confirm before cancelling a whole booking. Modal on a 70% ink scrim (DESIGN.md), the same
    // pattern as admin/CancelEventDialog. There is no quantity control: it is all or nothing.
    import { computed, onMounted, ref } from "vue";
    import { formatPrice } from "../../../lib/format.js";
    import { linesText } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
        busy: { type: Boolean, default: false },
        failed: { type: Boolean, default: false },
    });
    const emit = defineEmits(["confirm", "close"]);

    const root = ref(null);
    const title = ref(null);

    const tickets = computed(() => linesText(props.booking));
    const refund = computed(() =>
        props.booking.total > 0
            ? `Refund: ${formatPrice(props.booking.total)}.`
            : "Nothing was charged.",
    );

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
            aria-labelledby="cancel-booking-title"
            aria-describedby="cancel-booking-copy"
            data-test="cancel-booking-dialog"
            @keydown.tab="keepFocusInside"
        >
            <h2 id="cancel-booking-title" ref="title" class="cancel-title" tabindex="-1">
                Cancel the whole booking?
            </h2>
            <p id="cancel-booking-copy" class="cancel-copy">
                {{ tickets }}. {{ refund }} You cannot undo this.
            </p>
            <p v-if="failed" class="mono cancel-error" role="alert">
                We could not cancel the booking. Check your connection and try again.
            </p>
            <div class="cancel-actions">
                <button
                    type="button"
                    class="btn btn-outline"
                    data-test="cancel-keep"
                    :disabled="busy"
                    @click="emit('close')"
                >
                    Keep booking
                </button>
                <button
                    type="button"
                    class="btn btn-outline"
                    data-test="cancel-confirm"
                    :disabled="busy"
                    @click="emit('confirm')"
                >
                    {{ busy ? "Cancelling" : "Cancel booking" }}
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
