<script setup>
    import { computed, ref } from "vue";
    import { RouterLink, useRouter } from "vue-router";
    import MobileBookBar from "../components/event/MobileBookBar.vue";
    import PriceText from "../components/Price.vue";
    import VipCompare from "../components/vip/VipCompare.vue";
    import VipGate from "../components/vip/VipGate.vue";
    import VipHero from "../components/vip/VipHero.vue";
    import VipStory from "../components/vip/VipStory.vue";
    import VipTierCard from "../components/vip/VipTierCard.vue";
    import { isSelectable, tierAvailability } from "../utils/booking.js";
    import { defaultVipTierId, vipTiers } from "../utils/vip.js";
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

            <div class="row g-5 vip-body">
                <div class="col-12 col-lg-7">
                    <h2 class="display vip-headline">{{ headline }}</h2>
                    <p class="vip-links">
                        <a class="ghost" href="#compare">Compare VIP and general admission</a>
                        <RouterLink
                            class="ghost"
                            :to="{ name: 'EventDetail', params: { id: event.id } }"
                        >
                            Back to the event
                        </RouterLink>
                    </p>
                </div>
                <div class="col-12 col-lg-5">
                    <aside class="vip-panel" aria-label="Book VIP">
                        <template v-if="tier">
                            <div class="label vip-label">
                                {{ tier.name }} · {{ tierAvailability(tier) }}
                            </div>
                            <div class="vip-panel-price">
                                <PriceText :amount="tier.price" />
                            </div>
                            <p class="mono vip-panel-note">All-in. Includes general admission.</p>
                        </template>
                        <button
                            type="button"
                            class="btn btn-primary vip-panel-btn d-none d-md-flex"
                            data-test="vip-book"
                            :disabled="!canBook"
                            @click="book"
                        >
                            {{ soldOut ? "Sold out" : "Book VIP" }}
                        </button>
                    </aside>
                </div>
            </div>

            <section v-if="event.vipStory?.length" class="vip-section">
                <h2 class="label vip-label vip-heading">The VIP night /</h2>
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

            <MobileBookBar
                label="From"
                :amount="tier?.price ?? 0"
                :disabled="!canBook"
                :button-text="soldOut ? 'Sold out' : 'Book VIP'"
                @book="book"
            />
        </VipGate>
    </section>
</template>

<style scoped>
    .vip-page {
        padding: 16px 0 128px;
    }
    .vip-body {
        margin-top: 48px;
    }
    .vip-headline {
        max-width: 18ch;
        color: var(--ah-white);
        font-size: clamp(2.5rem, 4.5vw, 3.5rem);
        line-height: 1;
    }
    .vip-links {
        display: flex;
        flex-wrap: wrap;
        gap: 16px 32px;
        margin: 32px 0 0;
    }
    .vip-panel {
        padding: 24px 0 0;
    }
    .vip-panel-price {
        margin-top: 12px;
        color: var(--ah-white);
        font: 800 2.5rem/1 var(--ah-font-display);
    }
    .vip-panel-price :deep(.mono) {
        font: inherit;
        letter-spacing: normal;
    }
    .vip-panel-note {
        margin: 8px 0 0;
        color: var(--ah-ash);
    }
    .vip-panel-btn {
        width: 100%;
        justify-content: center;
        margin-top: 20px;
    }
    .vip-section {
        margin-top: 96px;
    }
    .vip-heading {
        margin: 0 0 32px;
    }
    .vip-tiers {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 24px;
    }
    @media (max-width: 767.98px) {
        .vip-page {
            padding: 0 0 64px;
        }
        .vip-body {
            margin-top: 32px;
        }
        .vip-section {
            margin-top: 56px;
        }
    }
</style>
