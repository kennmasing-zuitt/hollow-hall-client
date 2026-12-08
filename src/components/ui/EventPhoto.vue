<script setup>
    import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
    import {
        claimFaded,
        formatCredit,
        isPlace,
        LOOK_BY_PLACE,
        LOOKS,
        releaseFaded,
    } from "./photoLooks.js";

    const props = defineProps({
        src: { type: String, required: true },
        // Required. Pass "" for a decorative image.
        alt: { type: String, required: true },
        place: {
            type: String,
            required: true,
            validator: isPlace,
        },
        credit: { type: Object, default: null },
        creditPosition: {
            type: String,
            default: null,
            validator: (value) => value === null || value === "top" || value === "bottom",
        },
        // "left" puts the credit at the left edge instead of the right.
        creditAlign: {
            type: String,
            default: "right",
            validator: (value) => value === "left" || value === "right",
        },
        // Larger inset for the credit (40px sides, used by the wide sign-in panel).
        creditInset: { type: Boolean, default: false },
        // Leave "EDITED" out of the credit line.
        hideEdited: { type: Boolean, default: false },
        ratio: { type: String, default: "3 / 2" },
    });

    // The look is derived from the place. There is no "look" prop on purpose.
    const wantedLook = LOOK_BY_PLACE[props.place] ?? LOOKS.mono;
    const fadedClaim = wantedLook === LOOKS.faded ? claimFaded() : null;
    const look = computed(() => {
        const base = LOOK_BY_PLACE[props.place] ?? LOOKS.mono;
        if (base === LOOKS.faded && !fadedClaim?.granted) return LOOKS.mono;
        return base;
    });

    const creditText = computed(() => formatCredit(props.credit, { hideEdited: props.hideEdited }));
    const position = computed(
        () => props.creditPosition ?? (look.value === LOOKS.duotone ? "top" : "bottom"),
    );

    const img = ref(null);
    const loaded = ref(false);
    const failed = ref(false);
    const isError = computed(() => failed.value || !props.src);
    const isLoading = computed(() => !loaded.value && !isError.value);

    function onLoad() {
        loaded.value = true;
    }
    function onError() {
        failed.value = true;
    }

    watch(
        () => props.src,
        () => {
            loaded.value = false;
            failed.value = false;
        },
    );

    onMounted(() => {
        // The image can finish loading before Vue attaches the listener.
        if (img.value?.complete && img.value.naturalWidth > 0) loaded.value = true;
    });

    onBeforeUnmount(() => {
        if (fadedClaim) releaseFaded(fadedClaim.owner);
    });
</script>

<template>
    <figure
        class="photo"
        :class="[`photo--${look}`, { 'is-loading': isLoading, 'is-error': isError }]"
        :style="{ aspectRatio: ratio }"
    >
        <img
            v-if="src"
            ref="img"
            class="photo-img"
            :src="src"
            :alt="alt"
            loading="lazy"
            decoding="async"
            @load="onLoad"
            @error="onError"
        />
        <span
            v-if="look === 'duotone'"
            class="photo-layer photo-layer--shadow"
            aria-hidden="true"
        />
        <span v-if="look === 'duotone'" class="photo-layer photo-layer--light" aria-hidden="true" />
        <span v-if="look === 'mono'" class="photo-layer photo-layer--grain" aria-hidden="true" />
        <div v-if="$slots.default" class="photo-content">
            <slot />
        </div>
        <figcaption
            v-if="creditText"
            class="photo-credit"
            :class="[
                `photo-credit--${position}`,
                {
                    'photo-credit--left': creditAlign === 'left',
                    'photo-credit--inset': creditInset,
                },
            ]"
        >
            {{ creditText }}
        </figcaption>
    </figure>
</template>

<style scoped>
    /* No :hover rule and no filter transition here on purpose: a photo never
   changes colour on hover (DESIGN.md "event-card"). No radius, no shadow. */
    .photo {
        position: relative;
        isolation: isolate;
        margin: 0;
        width: 100%;
        overflow: hidden;
        background: var(--ah-stage);
    }
    .photo--duotone {
        background: var(--ah-ember);
    }
    .photo-img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    .is-error .photo-img {
        visibility: hidden;
    }
    /* Grey, then a lift so the highlights reach the full red once the layers below multiply
       it (Figma 61-1820 shows hot red highlights, not a dark wash). */
    .photo--duotone .photo-img {
        filter: grayscale(1) contrast(1.2) brightness(1.35);
    }
    .photo--mono .photo-img {
        filter: grayscale(1) contrast(0.84) brightness(1.02);
    }
    .photo--faded .photo-img {
        filter: contrast(0.86) saturate(0.85) sepia(0.12) brightness(1.03);
    }
    .photo-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
    }
    .photo-layer--shadow {
        background: var(--ah-ember);
        mix-blend-mode: lighten;
    }
    .photo-layer--light {
        background: var(--ah-primary);
        mix-blend-mode: multiply;
    }
    .photo-layer--grain {
        background-image: var(--ah-noise);
        background-size: 220px 220px;
        opacity: 0.07;
    }
    .photo-content {
        position: absolute;
        inset: 0;
        z-index: 1;
    }
    .photo-credit {
        position: absolute;
        right: var(--photo-inset-x, 12px);
        z-index: 2;
        max-width: calc(100% - 2 * var(--photo-inset-x, 12px));
        font-family: var(--ah-font-label);
        font-size: 11px;
        line-height: 1.3;
        letter-spacing: 0.08em;
        text-align: right;
        text-transform: uppercase;
        color: var(--ah-ash);
    }
    .photo-credit--top {
        top: 12px;
    }
    .photo-credit--bottom {
        bottom: 12px;
    }
    .photo-credit--left {
        right: auto;
        left: var(--photo-inset-x, 12px);
        text-align: left;
    }
    .photo-credit--inset {
        left: 40px;
        max-width: calc(100% - 80px);
        font-size: 10px;
        letter-spacing: 0.3em;
    }
    .photo-credit--inset.photo-credit--top {
        top: 31px;
    }
</style>
