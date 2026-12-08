<script setup>
    // Questions and answers. Native <details>/<summary>: the browser handles
    // mouse, Tab, Enter and Space, and tells screen readers open or closed.
    // `openFirst` opens the first answer (Figma shows the first question open).
    defineProps({
        items: { type: Array, required: true },
        openFirst: { type: Boolean, default: false },
    });
</script>

<template>
    <div class="faq">
        <details
            v-for="(item, index) in items"
            :key="index"
            class="faq-item"
            :open="openFirst && index === 0"
        >
            <summary class="faq-q">
                <span>{{ item.q }}</span>
                <span class="faq-icon" aria-hidden="true"></span>
            </summary>
            <p class="faq-a">{{ item.a }}</p>
        </details>
    </div>
</template>

<style scoped>
    .faq-item {
        border-bottom: 1px solid var(--ah-rule);
    }
    .faq-q {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        padding: 25px 0 26px;
        color: var(--ah-bone);
        font-size: 1.1rem;
        line-height: 26px;
        cursor: pointer;
        list-style: none;
    }
    .faq-q::-webkit-details-marker {
        display: none;
    }
    .faq-q:hover {
        color: var(--ah-white);
    }
    /* A signal-red 10px plus drawn with two 1.5px lines. Figma keeps the plus on the open item. */
    .faq-icon {
        position: relative;
        flex: none;
        width: 10px;
        height: 10px;
    }
    .faq-icon::before,
    .faq-icon::after {
        content: "";
        position: absolute;
        background: var(--ah-signal);
    }
    .faq-icon::before {
        top: 4.25px;
        left: 0;
        width: 10px;
        height: 1.5px;
    }
    .faq-icon::after {
        top: 0;
        left: 4.25px;
        width: 1.5px;
        height: 10px;
    }
    .faq-a {
        max-width: 60ch;
        margin: -17px 0 0;
        padding: 0 0 23px;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
</style>
