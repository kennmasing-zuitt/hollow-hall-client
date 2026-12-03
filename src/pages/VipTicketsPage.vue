<script setup>
    import { computed, ref } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import QtyStepper from "../components/event/QtyStepper.vue";
    import PriceText from "../components/Price.vue";
    import VipGate from "../components/vip/VipGate.vue";
    import VipPerkThumbs from "../components/vip/VipPerkThumbs.vue";
    import VipSummary from "../components/vip/VipSummary.vue";
    import { clampQty, isSelectable, maxQtyFor, tierAvailability } from "../utils/booking.js";
    import { useVipEvent } from "../utils/useVipEvent.js";
    import { resolveVipTierId, stripLine, tierNumber, vipTiers } from "../utils/vip.js";

    const route = useRoute();
    const router = useRouter();

    // Start from ?tier and ?qty. A bad tier falls back to the first VIP tier on sale; qty is clamped.
    const tierId = ref("");
    const qty = ref(1);
    const { status, notFound, event, load } = useVipEvent("VipTickets", (data) => {
        tierId.value = resolveVipTierId(data, String(route.query.tier ?? ""));
        const chosen = vipTiers(data).find((t) => t.id === tierId.value);
        qty.value = clampQty(route.query.qty, maxQtyFor(chosen));
    });

    const tiers = computed(() => vipTiers(event.value));
    const onSale = computed(() => tiers.value.filter((t) => isSelectable(t)));
    const tier = computed(() => onSale.value.find((t) => t.id === tierId.value) ?? null);
    // The tier's admin order, the same number as on the VIP page and its rows.
    const number = computed(() => tierNumber(tier.value, event.value?.tiers));
    const max = computed(() => maxQtyFor(tier.value));
    // The strip counts ticket types (one tier is chosen), not the quantity. Figma shows "01".
    const typeCount = computed(() => (tier.value ? 1 : 0));

    function chooseTier(id) {
        tierId.value = id;
        qty.value = clampQty(qty.value, maxQtyFor(tier.value));
    }

    // No approval step: straight to checkout. The sign-in guard sends guests to Sign in first.
    function proceed() {
        if (!tier.value) return;
        router.push({
            name: "Checkout",
            params: { id: event.value.id },
            query: { tier: tierId.value, qty: String(qty.value) },
        });
    }
</script>

<template>
    <section class="vip-tickets">
        <VipGate :status="status" :not-found="notFound" :event="event" @retry="load">
            <div class="vip-tickets-strip">
                <div class="vip-tickets-strip-main">
                    <div class="label vip-label">
                        VIP lane · {{ String(typeCount).padStart(2, "0") }} tickets
                    </div>
                    <div class="mono vip-tickets-event">{{ stripLine(event) }}</div>
                </div>
                <!-- TODO(EBS-34): the hold length is static copy until the holds API gives it. -->
                <div v-if="tier" class="label vip-tickets-held">
                    <span class="vip-label vip-label-dot" aria-hidden="true"></span>
                    Your spot is held for 30 min
                </div>
            </div>

            <div v-if="!tier" class="vip-tickets-sold">
                <h1 class="display vip-tickets-title">Sold out</h1>
                <p>Every VIP tier for this event is sold out.</p>
                <RouterLink class="ghost" :to="{ name: 'VipEvent', params: { id: event.id } }">
                    Back to VIP experiences
                </RouterLink>
            </div>

            <div v-else class="vip-tickets-body">
                <div class="vip-tickets-main">
                    <h1 class="display vip-tickets-title">How many in your group?</h1>

                    <div class="vip-tickets-tier vip-line" data-test="vip-tier-row">
                        <div>
                            <div class="vip-tickets-name">{{ tier.name }}</div>
                            <div class="mono vip-tickets-meta">
                                <PriceText :amount="tier.price" /> each · Tier {{ number }} ·
                                {{ tierAvailability(tier) }} · Max {{ max }}
                            </div>
                        </div>
                        <QtyStepper v-model="qty" size="vip" :max="max" />
                    </div>

                    <fieldset v-if="onSale.length > 1" class="vip-switch">
                        <legend class="label">Other VIP tiers</legend>
                        <label v-for="t in onSale" :key="t.id" class="vip-switch-option">
                            <input
                                type="radio"
                                name="vip-switch"
                                :value="t.id"
                                :checked="t.id === tierId"
                                @change="chooseTier(t.id)"
                            />
                            <span>{{ t.name }}</span>
                            <PriceText :amount="t.price" />
                        </label>
                    </fieldset>

                    <VipPerkThumbs :event="event" />

                    <p class="vip-opens-note">
                        Under 12 must be with an adult who also holds VIP. Names go on the
                        wristbands at the next step.
                    </p>
                </div>

                <VipSummary :tier="tier" :qty="qty" @continue="proceed" />
            </div>
        </VipGate>
    </section>
</template>

<style scoped>
    .vip-tickets {
        padding: 0 0 128px;
    }
    /* Full width: breaks out of the page margin; the rule runs edge to edge (Figma 97-2846). */
    .vip-tickets-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px 32px;
        box-sizing: border-box;
        min-height: 120px;
        margin: 0 calc(-1 * var(--ah-edge));
        padding: 32px var(--ah-edge);
        border-bottom: 1px solid var(--ah-rule);
    }
    .vip-tickets-strip-main {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    .vip-tickets-event {
        color: var(--ah-ash);
    }
    .vip-tickets-held {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    /* The brass dot is the label colour as a fill, so brass stays in the .vip-label rule. */
    .vip-label-dot {
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
    }
    .vip-tickets-body,
    .vip-tickets-sold {
        margin-top: 68px;
    }
    .vip-tickets-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 438px;
        column-gap: 97px;
        align-items: start;
        padding-right: 33px;
    }
    /* Wider than 1440 the tickets and the summary (744 + 97 + 438) are centred as one unit. */
    @media (min-width: 1441px) {
        .vip-tickets-body {
            grid-template-columns: 744px 438px;
            justify-content: center;
            padding-right: 0;
        }
    }
    .vip-tickets-title {
        margin: 0 0 27px;
        color: var(--ah-white);
        /* Figma: the text is 468 px wide, which is 48 px Big Shoulders. */
        font-size: 3rem;
        line-height: 1;
    }
    .vip-tickets-tier {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px 24px;
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .vip-tickets-tier > :first-child {
        min-width: 0;
    }
    .vip-tickets-tier :deep(.stepper) {
        flex: none;
    }
    .vip-tickets-name {
        color: var(--ah-white);
        font-size: 1.75rem;
        line-height: 1.1;
    }
    .vip-tickets-meta {
        margin-top: 4px;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .vip-switch {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 24px 0 0;
        padding: 0;
        border: 0;
    }
    .vip-switch-option {
        display: flex;
        align-items: center;
        gap: 12px;
        color: var(--ah-bone);
    }
    .vip-opens-note {
        margin: 33px 0 0;
        color: var(--ah-ash);
        font: 400 0.9375rem/1.4 var(--ah-font-sans);
    }
    /* The two-column body needs 1440 px to give the left column its 744 px, so stack below 1200. */
    @media (max-width: 1199.98px) {
        .vip-tickets-body {
            grid-template-columns: minmax(0, 1fr);
            row-gap: 32px;
            padding-right: 0;
        }
    }
    @media (max-width: 767.98px) {
        .vip-tickets {
            padding: 0 0 64px;
        }
        .vip-tickets-strip {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
            padding: 25px var(--ah-edge);
        }
        .vip-tickets-body,
        .vip-tickets-sold {
            margin-top: 36px;
        }
        .vip-tickets-title {
            margin-bottom: 31px;
            font-size: 2.5rem;
        }
        .vip-tickets-tier {
            padding: 24px 24px 24px 25px;
            gap: 6px;
        }
        .vip-tickets-name {
            font-size: 1.625rem;
        }
        .vip-tickets-meta {
            font-size: 0.75rem;
            letter-spacing: 0.04em;
        }
    }
</style>
