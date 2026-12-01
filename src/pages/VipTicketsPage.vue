<script setup>
    import { computed, ref } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import MobileBookBar from "../components/event/MobileBookBar.vue";
    import QtyStepper from "../components/event/QtyStepper.vue";
    import EventPhoto from "../components/media/EventPhoto.vue";
    import PriceText from "../components/Price.vue";
    import VipGate from "../components/vip/VipGate.vue";
    import VipSummary from "../components/vip/VipSummary.vue";
    import {
        clampQty,
        isSelectable,
        maxQtyFor,
        tierAvailability,
        totalFor,
    } from "../utils/booking.js";
    import { formatDate, formatTime } from "../utils/format.js";
    import { useVipEvent } from "../utils/useVipEvent.js";
    import { resolveVipTierId, storyTime, vipTiers } from "../utils/vip.js";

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
    const number = computed(() => tiers.value.findIndex((t) => t.id === tierId.value) + 1);
    const max = computed(() => maxQtyFor(tier.value));
    const total = computed(() => totalFor(tier.value, qty.value));
    const gates = computed(() => (event.value?.doorsAt ? formatTime(event.value.doorsAt) : ""));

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
                <div class="label vip-label">
                    VIP lane · {{ String(qty).padStart(2, "0") }}
                    {{ qty === 1 ? "ticket" : "tickets" }}
                </div>
                <div class="mono vip-tickets-event">
                    {{ event.title }} · {{ formatDate(event.startsAt) }}
                    <template v-if="gates"> · Gates {{ gates }}</template>
                </div>
            </div>

            <div v-if="!tier" class="vip-tickets-sold">
                <h1 class="display vip-tickets-title">Sold out</h1>
                <p>Every VIP tier for this event is sold out.</p>
                <RouterLink class="ghost" :to="{ name: 'VipEvent', params: { id: event.id } }">
                    Back to VIP experiences
                </RouterLink>
            </div>

            <div v-else class="row g-5 vip-tickets-body">
                <div class="col-12 col-lg-7">
                    <h1 class="display vip-tickets-title">How many in your group?</h1>

                    <div class="vip-tickets-tier vip-line" data-test="vip-tier-row">
                        <div>
                            <div class="vip-tickets-name">{{ tier.name }}</div>
                            <div class="mono vip-tickets-meta">
                                <PriceText :amount="tier.price" /> each · Tier {{ number }} ·
                                {{ tierAvailability(tier) }} · Max {{ max }}
                            </div>
                        </div>
                        <QtyStepper v-model="qty" :max="max" />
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

                    <section v-if="event.vipStory?.length" class="vip-opens">
                        <h2 class="label vip-opens-heading">What your wristband opens /</h2>
                        <ul class="vip-opens-strip">
                            <li v-for="step in event.vipStory" :key="step.title">
                                <EventPhoto
                                    place="thumb"
                                    ratio="7 / 4"
                                    :src="step.photo?.src ?? ''"
                                    :alt="step.photo?.alt ?? ''"
                                />
                                <span class="label vip-opens-caption">
                                    {{ step.title }}
                                    <span class="mono">{{ storyTime(step.time) }}</span>
                                </span>
                            </li>
                        </ul>
                    </section>
                </div>

                <div class="col-12 col-lg-5">
                    <VipSummary :tier="tier" :qty="qty" @continue="proceed" />
                </div>
            </div>

            <MobileBookBar
                v-if="tier"
                label="Total"
                :amount="total"
                button-text="Continue"
                @book="proceed"
            />
        </VipGate>
    </section>
</template>

<style scoped>
    .vip-tickets {
        padding: 0 0 128px;
    }
    .vip-tickets-strip {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 32px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .vip-tickets-event {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .vip-tickets-body,
    .vip-tickets-sold {
        margin-top: 48px;
    }
    .vip-tickets-title {
        margin: 0 0 32px;
        color: var(--ah-white);
        font-size: clamp(2.25rem, 5vw, 4rem);
        line-height: 1;
    }
    .vip-tickets-tier {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 16px 24px;
        padding: 24px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .vip-tickets-name {
        color: var(--ah-white);
        font-size: 1.75rem;
        line-height: 1.2;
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
    .vip-opens {
        margin-top: 48px;
    }
    .vip-opens-heading {
        margin: 0 0 16px;
    }
    .vip-opens-strip {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: 16px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .vip-opens-caption {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-top: 8px;
    }
    @media (max-width: 767.98px) {
        .vip-tickets {
            padding: 0 0 64px;
        }
        .vip-tickets-body,
        .vip-tickets-sold {
            margin-top: 32px;
        }
    }
</style>
