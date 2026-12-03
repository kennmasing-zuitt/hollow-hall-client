<script setup>
    import { computed } from "vue";
    import { compareRows, skyboxTier } from "../../utils/vip.js";
    import { notify } from "../../notify.js";
    import PriceText from "../Price.vue";
    import TextLink from "../TextLink.vue";
    import VipLists from "./VipLists.vue";
    import VipSkybox from "./VipSkybox.vue";

    // "Three ways in": general admission, VIP and the rest as one-line rows, the Skybox block,
    // then what the VIP wristband opens and what it does not.
    const props = defineProps({
        event: { type: Object, required: true },
        // The VIP tier picked on the page (its row says "Selected above"). May be null.
        // Its benefits fill "In the VIP wristband".
        tier: { type: Object, default: null },
    });

    const rows = computed(() => compareRows(props.event, props.tier?.id ?? ""));
    const skybox = computed(() => skyboxTier(props.event));
    const included = computed(() => props.tier?.benefits ?? []);
    const notIncluded = computed(() => props.event.vipNotIncluded ?? []);

    // TODO(EBS-21): there is no waitlist API yet. This only shows a message and saves nothing.
    function joinWaitlist() {
        notify().open({
            type: "info",
            message: "You are on the waitlist (demo)",
            background: "#3a3431",
        });
    }
</script>

<template>
    <section id="compare" class="vip-compare" aria-labelledby="compare-heading">
        <div class="vip-rule" aria-hidden="true"></div>
        <h2 id="compare-heading" class="label vip-compare-heading">Three ways in /</h2>
        <ul class="vip-compare-list">
            <li
                v-for="row in rows"
                :key="row.id"
                class="vip-row"
                :class="{
                    'is-selected vip-line': row.selected,
                    'is-dim': row.soldOut && !row.selected,
                }"
                :data-kind="row.kind"
            >
                <div class="vip-row-main">
                    <span class="vip-row-name">{{ row.name }}</span>
                    <span v-if="row.summary" class="vip-row-summary">{{ row.summary }}</span>
                </div>
                <div class="vip-row-price">
                    <span v-if="row.price === 0" class="vip-row-amount">Free</span>
                    <PriceText
                        v-else-if="row.price !== null"
                        class="vip-row-amount"
                        :amount="row.price"
                    />
                    <span class="vip-row-meta">{{ row.meta }}</span>
                </div>
                <div class="vip-row-cta">
                    <span v-if="row.cta === 'selected'" class="vip-row-selected">
                        Selected above
                    </span>
                    <TextLink
                        v-else-if="row.cta === 'ga'"
                        :to="{ name: 'EventDetail', params: { id: event.id } }"
                    >
                        Choose GA
                    </TextLink>
                    <TextLink v-else-if="row.cta === 'waitlist'" @click="joinWaitlist">
                        Join waitlist
                    </TextLink>
                </div>
            </li>
        </ul>

        <VipSkybox v-if="skybox" class="vip-compare-skybox" :event-id="event.id" :tier="skybox" />

        <div class="vip-rule vip-rule--lists" aria-hidden="true"></div>
        <VipLists
            v-if="included.length || notIncluded.length"
            :included="included"
            :not-included="notIncluded"
        />
    </section>
</template>

<style scoped>
    /* A hairline across the whole window, out of the page container. */
    .vip-rule {
        margin-inline: calc(50% - 50vw);
        border-top: 1px solid var(--ah-rule);
    }
    .vip-compare-heading {
        margin: 64px 0 24px;
    }
    .vip-compare-list {
        margin: 0;
        padding: 0;
        list-style: none;
    }
    /* Name and summary on the left; the price at x 1144 and the link at x 1376 on the right. */
    .vip-row {
        box-sizing: border-box;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto 232px;
        align-items: center;
        min-height: 106px;
        padding: 20px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    /* 2px rule on the left and 1px rule at the bottom across the full row, no right edge.
       The top is the previous row's grey divider. Brass comes from .vip-line. */
    .vip-row.is-selected {
        padding-left: 20px;
        border-top: 0;
        border-right: 0;
        border-left: 2px solid var(--ah-rule);
    }
    .vip-row-main {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        padding-right: 24px;
    }
    .vip-row-name {
        color: var(--ah-white);
        font-size: 1.5rem;
        line-height: 1.25;
    }
    .vip-row-summary {
        color: var(--ah-ash);
        font-size: 0.875rem;
        line-height: 1.4;
    }
    .vip-row-price {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
        text-align: right;
    }
    .vip-row-amount {
        color: var(--ah-white);
        font: 500 1rem/1.2 var(--ah-font-label);
        letter-spacing: 0.04em;
    }
    .vip-row-meta,
    .vip-row-selected {
        color: var(--ah-ash);
        font: 500 0.6875rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-transform: uppercase;
    }
    .vip-row-selected {
        font-size: 0.8125rem;
    }
    .vip-row-cta {
        display: flex;
        justify-content: flex-end;
    }
    .is-dim .vip-row-name,
    .is-dim .vip-row-amount {
        color: var(--ah-ash);
    }
    .vip-compare-skybox {
        margin-top: 96px;
    }
    .vip-rule--lists {
        margin-top: 128px;
        margin-bottom: 64px;
    }
    @media (max-width: 767.98px) {
        .vip-compare-heading {
            margin: 48px 0 0;
        }
        .vip-row {
            grid-template-columns: minmax(0, 1fr);
            row-gap: 12px;
            padding: 24px 0;
        }
        .vip-row-main {
            padding-right: 0;
        }
        .vip-row.is-selected {
            padding-left: 20px;
        }
        .vip-row-price {
            flex-direction: row;
            align-items: baseline;
            gap: 16px;
            text-align: left;
        }
        .vip-row-cta {
            justify-content: flex-start;
        }
        .vip-compare-skybox {
            margin-top: 56px;
        }
        .vip-rule--lists {
            margin-top: 56px;
            margin-bottom: 48px;
        }
    }
</style>
