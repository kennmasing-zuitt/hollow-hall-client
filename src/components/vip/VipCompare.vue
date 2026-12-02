<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { compareRows } from "../../utils/vip.js";
    import PriceText from "../Price.vue";

    // "Three ways in": general admission, VIP and the rest, then what the VIP wristband
    // opens and what it does not.
    const props = defineProps({
        event: { type: Object, required: true },
        // The VIP tier whose benefits fill "In the VIP wristband". May be null.
        tier: { type: Object, default: null },
    });

    const rows = computed(() => compareRows(props.event));
    const included = computed(() => props.tier?.benefits ?? []);
    const notIncluded = computed(() => props.event.vipNotIncluded ?? []);
</script>

<template>
    <section id="compare" class="vip-compare" aria-labelledby="compare-heading">
        <h2 id="compare-heading" class="label vip-compare-heading">Three ways in /</h2>
        <ul class="vip-compare-list">
            <li
                v-for="row in rows"
                :key="row.id"
                class="vip-compare-row"
                :class="{ 'is-dim': !row.selectable }"
                :data-kind="row.kind"
            >
                <div class="vip-compare-main">
                    <span class="vip-compare-name">{{ row.name }}</span>
                    <span v-if="row.note" class="mono vip-compare-note">{{ row.note }}</span>
                    <ul v-if="row.benefits.length" class="vip-compare-benefits">
                        <li v-for="benefit in row.benefits" :key="benefit">{{ benefit }}</li>
                    </ul>
                </div>
                <div class="vip-compare-side">
                    <template v-if="row.kind === 'request'">
                        <span class="mono">On request</span>
                        <RouterLink
                            class="ghost"
                            :to="{ name: 'Enquire', params: { id: event.id, tierId: row.id } }"
                        >
                            Enquire
                        </RouterLink>
                    </template>
                    <template v-else>
                        <span v-if="row.price === 0" class="mono vip-compare-price">Free</span>
                        <PriceText
                            v-else-if="row.price !== null"
                            class="vip-compare-price"
                            :amount="row.price"
                        />
                        <span class="mono vip-compare-left">{{ row.availability }}</span>
                    </template>
                    <RouterLink
                        v-if="row.kind === 'ga' && row.selectable"
                        class="ghost"
                        :to="{ name: 'EventDetail', params: { id: event.id } }"
                    >
                        Choose GA
                    </RouterLink>
                </div>
            </li>
        </ul>

        <div v-if="included.length || notIncluded.length" class="row g-5 vip-compare-lists">
            <div v-if="included.length" class="col-12 col-md-6">
                <h3 class="label vip-label vip-compare-heading">In the VIP wristband /</h3>
                <ul class="vip-compare-plain">
                    <li v-for="item in included" :key="item">{{ item }}</li>
                </ul>
            </div>
            <div v-if="notIncluded.length" class="col-12 col-md-6">
                <h3 class="label vip-compare-heading">Not included /</h3>
                <ul class="vip-compare-plain">
                    <li v-for="item in notIncluded" :key="item">{{ item }}</li>
                </ul>
            </div>
        </div>
    </section>
</template>

<style scoped>
    .vip-compare-heading {
        margin: 0 0 16px;
    }
    .vip-compare-list {
        margin: 0;
        padding: 0;
        list-style: none;
        border-top: 1px solid var(--ah-rule);
    }
    .vip-compare-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px 24px;
        padding: 20px 0;
        border-bottom: 1px solid var(--ah-rule);
        color: var(--ah-bone);
    }
    .vip-compare-row.is-dim {
        color: var(--ah-ash);
    }
    .vip-compare-main {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
    }
    .vip-compare-name {
        color: var(--ah-white);
        font-size: 1.5rem;
        line-height: 1.25;
    }
    .is-dim .vip-compare-name {
        color: var(--ah-ash);
    }
    .vip-compare-note,
    .vip-compare-left {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .vip-compare-benefits,
    .vip-compare-plain {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .vip-compare-side {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 4px;
        color: var(--ah-white);
    }
    .vip-compare-lists {
        margin-top: 48px;
    }
    @media (max-width: 767.98px) {
        .vip-compare-side {
            align-items: flex-start;
        }
    }
</style>
