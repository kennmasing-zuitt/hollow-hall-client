<script setup>
    import { onMounted, ref } from "vue";
    import { RouterLink } from "vue-router";

    defineProps({
        holdMinutes: { type: Number, required: true },
        qty: { type: Number, required: true },
        tierName: { type: String, required: true },
        eventId: { type: String, required: true },
        // What was held, when it is more than one tier: "2 × VIP, 1 × General admission".
        summary: { type: String, default: "" },
    });
    defineEmits(["again"]);

    const root = ref(null);
    const title = ref(null);

    // Focus moves to the title when the dialog opens. Tab stays inside the dialog.
    onMounted(() => title.value?.focus());

    function keepFocusInside(event) {
        const items = [...root.value.querySelectorAll("a[href], button:not([disabled])")];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        // From the title (not in the list) Tab goes to the first control, Shift+Tab to the last.
        const next = at === -1 ? (event.shiftKey ? items.length - 1 : 0) : at + step;
        // Only take over at the edges; elsewhere the browser's own order is already inside.
        if (at !== -1 && next >= 0 && next < items.length) return;
        event.preventDefault();
        items[(next + items.length) % items.length].focus();
    }
</script>

<template>
    <div class="times-up-scrim">
        <div
            ref="root"
            class="times-up"
            role="dialog"
            aria-modal="true"
            aria-labelledby="times-up-title"
            aria-describedby="times-up-copy"
            @keydown.tab="keepFocusInside"
        >
            <h2 id="times-up-title" ref="title" class="display hollow times-up-title" tabindex="-1">
                Time's up
            </h2>
            <p id="times-up-copy" class="times-up-copy">
                We held your tickets for {{ holdMinutes }} minutes. They are open to others now.
                Your choice is saved: {{ summary || `${qty} × ${tierName}` }}.
            </p>
            <div class="times-up-actions">
                <button type="button" class="btn btn-primary" @click="$emit('again')">
                    Hold them again
                </button>
                <RouterLink class="ghost" :to="{ name: 'EventDetail', params: { id: eventId } }">
                    Back to the event
                </RouterLink>
            </div>
        </div>
    </div>
</template>

<style scoped>
    .times-up-scrim {
        position: fixed;
        inset: 0;
        z-index: 1080;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: rgb(20 18 18 / 70%);
    }
    .times-up {
        width: 100%;
        max-width: 560px;
        padding: 40px 32px;
        border-top: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .times-up-title {
        font-size: clamp(2.5rem, 8vw, 4rem);
        line-height: 1;
        outline: none;
    }
    .times-up-copy {
        max-width: 60ch;
        margin: 24px 0 32px;
    }
    .times-up-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 24px;
    }
</style>
