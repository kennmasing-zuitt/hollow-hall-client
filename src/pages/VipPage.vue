<script setup>
    import { computed, ref } from "vue";
    import { useRouter } from "vue-router";
    import PriceText from "../components/Price.vue";
    import VipCompare from "../components/vip/VipCompare.vue";
    import VipGate from "../components/vip/VipGate.vue";
    import VipHero from "../components/vip/VipHero.vue";
    import VipStory from "../components/vip/VipStory.vue";
    import VipTierCard from "../components/vip/VipTierCard.vue";
    import { formatDate } from "../utils/format.js";
    import { isSelectable } from "../utils/booking.js";
    import { defaultVipTierId, tierLine, vipTiers } from "../utils/vip.js";
    import { useVipEvent } from "../utils/useVipEvent.js";

    const router = useRouter();

    // The chosen VIP tier. When none is on sale the first one is shown, with Book disabled.
    const tierId = ref("");
    const { status, notFound, event, load } = useVipEvent("VipEvent", (data) => {
        tierId.value = defaultVipTierId(data) || (vipTiers(data)[0]?.id ?? "");
    });

    const tiers = computed(() => vipTiers(event.value));
    const tier = computed(() => tiers.value.find((t) => t.id === tierId.value) ?? null);
    const canBook = computed(() => Boolean(tier.value) && isSelectable(tier.value));
    const soldOut = computed(
        () => tiers.value.length > 0 && !tiers.value.some((t) => isSelectable(t)),
    );
    const tierNumber = computed(() => tiers.value.findIndex((t) => t.id === tierId.value) + 1);
    const priceNote = computed(() => {
        const age = event.value?.ageLimit;
        return age ? `All-in price. ${age}, under 12 with an adult.` : "All-in price.";
    });
    const headline = computed(() => event.value?.vipHeadline || "Your night, up close.");

    function book() {
        if (!canBook.value) return;
        router.push({
            name: "VipTickets",
            params: { id: event.value.id },
            query: { tier: tierId.value },
        });
    }
</script>

<template>
    <section class="vip-page">
        <VipGate :status="status" :not-found="notFound" :event="event" @retry="load">
            <VipHero :event="event" />

            <div class="vip-body">
                <div class="vip-intro">
                    <p class="label vip-label vip-intro-label">
                        YOUR NIGHT · {{ formatDate(event.startsAt) }} /
                    </p>
                    <h2 class="display vip-headline">{{ headline }}</h2>
                </div>
                <aside class="vip-panel" aria-label="Book VIP">
                    <template v-if="tier">
                        <div class="label vip-label" data-test="vip-tier-line">
                            {{ tierLine(tier, tierNumber) }}
                        </div>
                        <div class="vip-panel-price">
                            <PriceText :amount="tier.price" />
                        </div>
                        <p class="vip-panel-note">{{ priceNote }}</p>
                    </template>
                    <button
                        type="button"
                        class="btn btn-primary vip-panel-btn"
                        data-test="vip-book"
                        :disabled="!canBook"
                        @click="book"
                    >
                        {{ soldOut ? "Sold out" : "Book VIP" }}
                    </button>
                </aside>
            </div>

            <section v-if="event.vipStory?.length" class="vip-section vip-section--night">
                <h2 class="label vip-label vip-heading vip-heading--night">The VIP night /</h2>
                <VipStory :steps="event.vipStory" />
            </section>

            <section class="vip-section" aria-labelledby="vip-tiers-heading">
                <h2 id="vip-tiers-heading" class="label vip-label vip-heading">Pick a tier /</h2>
                <div class="vip-tiers" role="radiogroup" aria-labelledby="vip-tiers-heading">
                    <VipTierCard
                        v-for="(t, index) in tiers"
                        :key="t.id"
                        v-model="tierId"
                        :tier="t"
                        :number="index + 1"
                    />
                </div>
            </section>

            <div class="vip-section">
                <VipCompare :event="event" :tier="tier" />
            </div>
        </VipGate>
    </section>
</template>

<style scoped>
    .vip-page {
        padding: 32px 0 128px;
    }
    .vip-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 360px;
        gap: 48px;
        align-items: end;
        margin-top: 113px;
    }
    .vip-intro-label {
        margin: 0 0 20px;
    }
    .vip-headline {
        max-width: 840px;
        color: var(--ah-white);
        font-size: 3rem;
        line-height: 1;
    }
    .vip-panel-price {
        margin-top: 14px;
        color: var(--ah-white);
        font: 800 2.5rem/1 var(--ah-font-display);
    }
    .vip-panel-price :deep(.mono) {
        font: inherit;
        letter-spacing: normal;
    }
    .vip-panel-note {
        margin: 16px 0 0;
        color: var(--ah-ash);
        font: 400 0.8125rem/1.4 var(--ah-font-sans);
    }
    .vip-panel-btn {
        width: 100%;
        height: 56px;
        justify-content: center;
        margin-top: 15px;
    }
    .vip-section {
        margin-top: 96px;
    }
    .vip-section--night {
        margin-top: 155px;
    }
    .vip-heading {
        margin: 0 0 32px;
    }
    .vip-heading--night {
        margin-bottom: 120px;
    }
    .vip-tiers {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 24px;
    }
    @media (max-width: 767.98px) {
        .vip-page {
            padding: 20px 0 64px;
        }
        .vip-body {
            grid-template-columns: minmax(0, 1fr);
            gap: 20px;
            margin-top: 57px;
        }
        .vip-headline {
            color: var(--ah-white);
            font: 500 1.5rem/1.3 var(--ah-font-sans);
            text-transform: none;
        }
        .vip-heading--night {
            margin-bottom: 64px;
        }
        .vip-section {
            margin-top: 56px;
        }
        .vip-section--night {
            margin-top: 80px;
        }
    }
</style>
