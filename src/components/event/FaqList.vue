<script setup>
    // Questions and answers. Native <details>/<summary>: the browser handles
    // mouse, Tab, Enter and Space, and tells screen readers open or closed.
    defineProps({
        items: { type: Array, required: true },
    });
</script>

<template>
    <div class="faq">
        <details v-for="(item, index) in items" :key="index" class="faq-item">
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
    .faq-item:first-child {
        border-top: 1px solid var(--ah-rule);
    }
    .faq-q {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        padding: 20px 0;
        color: var(--ah-bone);
        cursor: pointer;
        list-style: none;
    }
    .faq-q::-webkit-details-marker {
        display: none;
    }
    .faq-q:hover {
        color: var(--ah-white);
    }
    /* A plus drawn with two 1.5px lines. Open: the upright line goes, leaving a minus. */
    .faq-icon {
        position: relative;
        flex: none;
        width: 14px;
        height: 14px;
    }
    .faq-icon::before,
    .faq-icon::after {
        content: "";
        position: absolute;
        background: currentColor;
    }
    .faq-icon::before {
        top: 6.25px;
        left: 0;
        width: 14px;
        height: 1.5px;
    }
    .faq-icon::after {
        top: 0;
        left: 6.25px;
        width: 1.5px;
        height: 14px;
    }
    .faq-item[open] .faq-icon::after {
        display: none;
    }
    .faq-a {
        max-width: 60ch;
        margin: 0;
        padding: 0 0 20px;
        color: var(--ah-ash);
    }
</style>
