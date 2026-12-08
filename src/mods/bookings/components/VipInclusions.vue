<script setup>
    // What a VIP booking includes. Brass is for the label and the thin border only.
    defineProps({
        tier: { type: Object, required: true },
    });
</script>

<template>
    <section class="vip-inclusions vip-line" data-test="vip-inclusions">
        <div class="label vip-label">VIP · {{ tier.name }}</div>
        <ul v-if="tier.inclusions?.length" class="vip-inclusions-list">
            <li v-for="item in tier.inclusions" :key="item">{{ item }}</li>
        </ul>
    </section>
</template>

<style scoped>
    .vip-inclusions {
        width: 100%;
        max-width: 480px;
        margin: 0 auto;
        padding: 24px;
        border: 1px solid var(--ah-rule); /* brass comes from .vip-line */
        background: var(--ah-stage);
        text-align: left;
    }
    .vip-inclusions-list {
        margin: 16px 0 0;
        padding: 0;
        list-style: none;
    }
    .vip-inclusions-list li {
        padding: 8px 0;
        border-top: 1px solid var(--ah-rule);
    }
</style>
