<script setup>
    import TextLink from "../../../components/ui/TextLink.vue";

    // The full-width "Getting here" band on the event page (Figma 39-644): venue name and
    // detail on the left, Show map and Add to calendar on the right.
    // It breaks out of the page padding, so it needs to sit directly in `.page`.
    defineProps({
        label: { type: String, default: "Getting here /" },
        name: { type: String, required: true },
        detail: { type: String, default: "" },
        mapHref: { type: String, default: "#" },
        calendarHref: { type: String, default: "#" },
    });

    // TODO(EBS-33): Show map and Add to calendar are mock links (`href="#"`, no map, no .ics file)
    // until the backend and a map provider are chosen.
    // Mock links: they go nowhere. Stop the jump to the top of the page.
    function stay(event) {
        if (event.currentTarget.getAttribute("href") === "#") event.preventDefault();
    }
</script>

<template>
    <section id="getting-here" class="getting-here">
        <div class="getting-here-text">
            <h2 class="label getting-here-label">{{ label }}</h2>
            <p class="getting-here-name">{{ name }}</p>
            <p v-if="detail" class="mono getting-here-detail">{{ detail }}</p>
        </div>
        <div class="getting-here-links">
            <TextLink :href="mapHref" @click="stay">Show map</TextLink>
            <TextLink :href="calendarHref" @click="stay">Add to calendar</TextLink>
        </div>
    </section>
</template>

<style scoped>
    /* Figma 39-644: 1440 wide, 174px high, stage colour, 1px rule below. */
    .getting-here {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 32px;
        margin: 0 calc(-1 * var(--ah-edge));
        padding: 48px var(--ah-edge) 46px;
        background: var(--ah-stage);
        border-bottom: 1px solid var(--ah-rule);
    }
    .getting-here-label {
        margin: 0;
    }
    .getting-here-name {
        margin: 8px 0 0;
        color: var(--ah-white);
        font-size: 1.5rem;
        line-height: 1.3;
    }
    .getting-here-detail {
        margin: 8px 0 0;
        color: var(--ah-ash);
    }
    .getting-here-links {
        display: flex;
        flex: none;
        gap: 24px;
    }
    @media (max-width: 767.98px) {
        .getting-here {
            flex-direction: column;
            align-items: flex-start;
            gap: 22px;
            padding-top: 48px;
            padding-bottom: 46px;
        }
        .getting-here-links {
            flex-wrap: wrap;
            gap: 18px;
        }
    }
</style>
