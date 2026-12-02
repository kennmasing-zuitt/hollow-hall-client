<script setup>
    // The booking's QR code as an inline SVG. `payload` is the text the server issued;
    // this component draws it as it is and adds nothing.
    import { computed } from "vue";
    import { QR_BONE, QR_INK, qrMatrix, qrPath, qrSize } from "../../utils/qr.js";

    const props = defineProps({
        payload: { type: String, required: true },
        reference: { type: String, required: true },
    });

    const matrix = computed(() => qrMatrix(props.payload));
    const path = computed(() => qrPath(matrix.value));
    const size = computed(() => qrSize(matrix.value));
</script>

<template>
    <div class="booking-qr" data-test="booking-qr" :data-payload="payload">
        <svg
            xmlns="http://www.w3.org/2000/svg"
            :viewBox="`0 0 ${size} ${size}`"
            shape-rendering="crispEdges"
            role="img"
            :aria-label="`Booking QR code for ${reference}`"
        >
            <rect :width="size" :height="size" :fill="QR_BONE" />
            <path :d="path" :fill="QR_INK" />
        </svg>
    </div>
</template>

<style scoped>
    .booking-qr {
        width: 240px;
        height: 240px;
        /* Never shrink below a size a phone camera can read. */
        min-width: 200px;
        min-height: 200px;
    }
    .booking-qr svg {
        display: block;
        width: 100%;
        height: 100%;
        filter: none;
    }
    @media (max-width: 767.98px) {
        .booking-qr {
            width: 220px;
            height: 220px;
            min-width: 220px;
            min-height: 220px;
        }
    }
</style>
