<script setup>
    import waveform from "../../assets/waveform.svg";
    import waveformMobile from "../../assets/waveform-mobile.svg";
</script>

<template>
    <section class="not-found">
        <div class="not-found-stage">
            <picture class="not-found-wave">
                <source media="(max-width: 767.98px)" :srcset="waveformMobile" />
                <img :src="waveform" alt="" />
            </picture>
            <h1 class="display hollow not-found-code">404</h1>
        </div>
        <div class="not-found-message">
            <div class="label-lg">Nothing playing here /</div>
            <p>This page has finished its set. The show you're after may have moved or sold out.</p>
            <RouterLink class="ghost" to="/">Back to home</RouterLink>
        </div>
        <div class="not-found-meta mono">
            <span>ERR 404 · N° 0322 · SILENCE</span>
            <span class="not-found-coords">41.5085° N&nbsp;&nbsp;&nbsp;81.6954° W</span>
        </div>
    </section>
</template>
