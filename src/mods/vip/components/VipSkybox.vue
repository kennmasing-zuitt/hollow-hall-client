<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    // The Skybox block under "Three ways in": photo, a short pitch and the way to enquire.
    // The Skybox is sold by enquiry only, so there is no price and no Book button.
    const props = defineProps({
        eventId: { type: String, required: true },
        tier: { type: Object, required: true },
    });

    const label = computed(() => {
        const left = props.tier.boxesLeft;
        const total = props.tier.boxesTotal;
        return Number.isFinite(left) && Number.isFinite(total)
            ? `SKYBOX · ${left} OF ${total} LEFT /`
            : "SKYBOX /";
    });
    const title = computed(() =>
        props.tier.maxParty
            ? `A room above it all, for up to ${props.tier.maxParty}`
            : "A room above it all",
    );
</script>

<template>
    <div class="vip-skybox" data-test="vip-skybox">
        <div class="vip-skybox-photo">
            <EventPhoto
                place="card"
                :src="tier.photo?.src ?? ''"
                :alt="tier.photo?.alt ?? ''"
                :credit="tier.photo?.credit ?? null"
            />
        </div>
        <div class="vip-skybox-text">
            <p class="label vip-skybox-label">{{ label }}</p>
            <h3 class="vip-skybox-title">{{ title }}</h3>
            <!-- TODO(EBS-17): the pitch is fixed text until the API sends it with the tier. -->
            <p class="vip-skybox-copy">
                Private box with a host, your own bar and restroom, and parking for two cars. 18 and
                up. Priced on request.
            </p>
            <RouterLink
                class="btn btn-outline vip-skybox-btn"
                :to="{ name: 'Enquire', params: { id: eventId, tierId: tier.id } }"
            >
                Enquire
            </RouterLink>
        </div>
    </div>
</template>

<style scoped>
    /* 720 photo, 80 gap, 512 text at the 1312 content width; the tracks scale together below that. */
    .vip-skybox {
        display: grid;
        grid-template-columns: minmax(0, 720fr) minmax(0, 512fr);
        align-items: center;
        gap: 80px;
    }
    .vip-skybox-label {
        margin: 0 0 12px;
    }
    .vip-skybox-title {
        margin: 0 0 12px;
        color: var(--ah-white);
        font: 800 2.75rem/1 var(--ah-font-display);
        text-transform: uppercase;
    }
    .vip-skybox-copy {
        margin: 0 0 32px;
        color: var(--ah-bone);
    }
    .vip-skybox-btn {
        width: 240px;
        height: 56px;
        justify-content: center;
    }
    @media (max-width: 991.98px) {
        .vip-skybox {
            grid-template-columns: minmax(0, 1fr);
            gap: 20px;
        }
        .vip-skybox-title {
            font: 500 1.5rem/1.25 var(--ah-font-sans);
            text-transform: none;
        }
        .vip-skybox-btn {
            width: 100%;
        }
    }
</style>
