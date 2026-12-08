<script setup>
    import EventPhoto from "../../components/ui/EventPhoto.vue";
    import { getPhoto } from "../../mocks/photos.js";

    // Developer-only page (route registered only in dev). Shows every photo
    // look and state so the ticket can be checked in the browser.
    const hero = getPhoto("sb19-crimzone");
    const cards = ["bini", "iv-of-spades", "ben-and-ben"].map(getPhoto);
    const pick = getPhoto("bini");
    const decorative = getPhoto("light-study");
</script>

<template>
    <section class="stage-section">
        <div class="label-lg">Dev / Photo looks</div>

        <h2 class="label-lg mt-4">Hero: red duotone, credit top right</h2>
        <EventPhoto
            :src="hero.src"
            :alt="hero.alt"
            place="hero"
            :credit="hero.credit"
            ratio="21 / 9"
        />

        <h2 class="label-lg mt-4">Cards: soft monochrome, no credit on the card</h2>
        <div class="row g-3">
            <div v-for="photo in cards" :key="photo.id" class="col-12 col-md-4">
                <EventPhoto :src="photo.src" :alt="photo.alt" place="card" />
            </div>
        </div>

        <h2 class="label-lg mt-4">Pick of the week: faded colour, credit bottom right</h2>
        <EventPhoto :src="pick.src" :alt="pick.alt" place="pick" :credit="pick.credit">
            <span class="label-lg m-3 d-inline-block">Pick of the week</span>
        </EventPhoto>

        <h2 class="label-lg mt-4">Second pick: falls back to soft monochrome</h2>
        <EventPhoto :src="pick.src" :alt="pick.alt" place="pick" />

        <h2 class="label-lg mt-4">Decorative thumb: empty alt, no credit</h2>
        <div class="row">
            <div class="col-6 col-md-3">
                <EventPhoto :src="decorative.src" alt="" place="thumb" :credit="null" />
            </div>
        </div>

        <h2 class="label-lg mt-4">Broken src: fallback colour, credit kept</h2>
        <EventPhoto
            src="/missing-photo.jpg"
            alt="A photo that failed to load"
            place="hero"
            :credit="hero.credit"
            ratio="21 / 9"
        />
    </section>
</template>
