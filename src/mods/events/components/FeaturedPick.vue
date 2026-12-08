<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatPrice } from "../../../lib/format.js";
    import { lowestPrice } from "../lib/events.js";
    import DateTime from "../../../components/ui/DateTime.vue";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    // The team's pick, as the big two-column block at the top of the Events list.
    // The photo is the page's one faded-colour photo, left as it is; the title sits beside it
    // on plain ink.
    const props = defineProps({
        event: { type: Object, required: true },
    });

    const NOTE = "Picked by the Hollow Hall team. Not a paid placement.";

    const photo = computed(() => props.event.photo ?? null);
    // Always the price chip, even when few tickets are left (the card chip would be red).
    const priceLabel = computed(() => {
        const price = lowestPrice(props.event);
        if (price === null) return "";
        return price === 0 ? "FREE" : `FROM ${formatPrice(price)}`;
    });
</script>

<template>
    <RouterLink class="featured" :to="{ name: 'EventDetail', params: { id: event.id } }">
        <div class="featured-photo">
            <EventPhoto
                place="pick"
                ratio="3 / 2"
                :src="photo?.src ?? ''"
                :alt="photo?.alt ?? ''"
                :credit="photo?.credit ?? null"
            >
                <div class="featured-chips">
                    <span class="chip chip-pick">Pick of the week</span>
                    <span v-if="priceLabel" class="chip chip-price">{{ priceLabel }}</span>
                </div>
            </EventPhoto>
        </div>
        <div class="featured-text">
            <div class="label featured-label">Featured /</div>
            <DateTime class="featured-date" :value="event.startsAt" />
            <!-- Solid, never hollow. -->
            <h2 class="display featured-title">{{ event.title }}</h2>
            <div class="featured-venue">{{ event.venue }}</div>
            <p class="featured-note">{{ NOTE }}</p>
            <span class="text-link featured-more">
                See event
                <span class="text-link__arrow" aria-hidden="true"></span>
            </span>
        </div>
    </RouterLink>
</template>

<style scoped>
    .featured {
        display: grid;
        /* 12 columns with 32px gaps: the photo takes 8 (864px at 1440), the text the last 4. */
        grid-template-columns: repeat(12, 1fr);
        align-items: center;
        column-gap: 32px;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .featured-photo {
        grid-column: 1 / span 8;
    }
    .featured-chips {
        position: absolute;
        top: 12px;
        left: 12px;
        display: flex;
        gap: 10px;
    }
    .featured-text {
        grid-column: 9 / span 4;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        padding-left: 8px;
    }
    .featured-date {
        color: var(--ah-bone);
    }
    .featured-title {
        margin: 8px 0 0;
        font-size: 48px;
        line-height: 1;
        color: var(--ah-white);
    }
    .featured-venue {
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        color: var(--ah-ash);
    }
    .featured-note {
        margin: 0;
        font: 400 0.75rem/1.4 var(--ah-font-sans);
        color: var(--ah-ash);
    }
    .featured-more {
        margin-top: 4px;
    }
    .featured:hover .featured-more {
        color: var(--ah-signal);
    }
    .featured:hover .featured-more .text-link__arrow {
        transform: translateX(8px);
    }
    /* 1920 and up: the same three columns as the list below. The photo spans two (3:2) and the
       text starts on the third column line. */
    @media (min-width: 1920px) {
        .featured {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        .featured-photo {
            grid-column: 1 / span 2;
        }
        .featured-text {
            grid-column: 3;
            padding-left: 0;
        }
    }
    @media (max-width: 767.98px) {
        .featured {
            display: block;
        }
        .featured-text {
            gap: 8px;
            padding: 20px 0 0;
        }
        .featured-title {
            margin: 4px 0 0;
            font: 400 1.5rem/1.2 var(--ah-font-sans);
            text-transform: none;
        }
    }
</style>
