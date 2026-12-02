<script setup>
    // "In the VIP wristband" and "Not included": two lists with a hairline + or - marker.
    // Included items are bone, not-included items ash.
    defineProps({
        included: { type: Array, default: () => [] },
        notIncluded: { type: Array, default: () => [] },
    });
</script>

<template>
    <div class="vip-lists">
        <div v-if="included.length" class="vip-list vip-list--in">
            <h3 class="label vip-label vip-list-heading">In the VIP wristband /</h3>
            <ul class="vip-list-items">
                <li v-for="item in included" :key="item" data-test="vip-included">
                    <span class="vip-mark vip-mark--plus" aria-hidden="true"></span>
                    {{ item }}
                </li>
            </ul>
        </div>
        <div v-if="notIncluded.length" class="vip-list vip-list--out">
            <h3 class="label vip-list-heading">Not included /</h3>
            <ul class="vip-list-items">
                <li v-for="item in notIncluded" :key="item" data-test="vip-not-included">
                    <span class="vip-mark" aria-hidden="true"></span>
                    {{ item }}
                </li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
    /* Two columns of 624 with a 64 gap at the 1312 content width: the second starts at x 752. */
    .vip-lists {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        column-gap: 64px;
        row-gap: 48px;
    }
    .vip-list--out {
        grid-column: 2;
    }
    .vip-list--in:only-child,
    .vip-list--out:only-child {
        grid-column: 1;
    }
    .vip-list-heading {
        margin: 0 0 8px;
    }
    .vip-list-items {
        display: flex;
        flex-direction: column;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .vip-list-items li {
        position: relative;
        min-height: 38px;
        padding-left: 20px;
        color: var(--ah-bone);
        line-height: 38px;
    }
    .vip-list--out .vip-list-items li {
        color: var(--ah-ash);
    }
    /* The marker is drawn: a 6px hairline dash, plus a crossing stroke for "+". */
    .vip-mark,
    .vip-mark::after {
        position: absolute;
        background: currentcolor;
    }
    .vip-mark {
        top: 14px;
        left: 0;
        width: 6px;
        height: 1px;
    }
    .vip-mark--plus::after {
        content: "";
        top: -2.5px;
        left: 2.5px;
        width: 1px;
        height: 6px;
    }
    @media (max-width: 767.98px) {
        .vip-lists {
            grid-template-columns: minmax(0, 1fr);
        }
        .vip-list--out {
            grid-column: 1;
        }
    }
</style>
