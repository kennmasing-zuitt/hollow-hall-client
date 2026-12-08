<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { toListingQuery } from "../../mods/events/lib/listingQuery.js";

    const props = defineProps({
        page: { type: Number, required: true },
        totalPages: { type: Number, required: true },
        // The current search and filters; the links keep them.
        state: { type: Object, required: true },
        // The organiser pages reuse this with their own address and query.
        path: { type: String, default: "/events" },
        makeQuery: { type: Function, default: toListingQuery },
    });

    const linkTo = (page) => ({
        path: props.path,
        query: props.makeQuery({ ...props.state, page }),
    });

    // 1 … 4 5 6 … 12: first, last, and the pages next to the current one.
    const items = computed(() => {
        const wanted = new Set([1, props.totalPages, props.page - 1, props.page, props.page + 1]);
        const pages = [...wanted]
            .filter((n) => n >= 1 && n <= props.totalPages)
            .sort((a, b) => a - b);
        const result = [];
        pages.forEach((n, index) => {
            if (index > 0 && n - pages[index - 1] > 1) result.push({ gap: true, key: `gap-${n}` });
            result.push({ page: n, key: `page-${n}` });
        });
        return result;
    });
</script>

<template>
    <nav v-if="totalPages > 1" class="pagination-nav" aria-label="Pagination">
        <RouterLink v-if="page > 1" class="page-link-ah label" rel="prev" :to="linkTo(page - 1)">
            ← Prev
        </RouterLink>
        <span v-else class="page-link-ah label is-disabled" aria-disabled="true">← Prev</span>

        <template v-for="item in items" :key="item.key">
            <span v-if="item.gap" class="page-gap label" aria-hidden="true">…</span>
            <span
                v-else-if="item.page === page"
                class="page-link-ah label is-current"
                aria-current="page"
            >
                {{ item.page }}
            </span>
            <RouterLink
                v-else
                class="page-link-ah label"
                :to="linkTo(item.page)"
                :aria-label="`Page ${item.page}`"
            >
                {{ item.page }}
            </RouterLink>
        </template>

        <RouterLink
            v-if="page < totalPages"
            class="page-link-ah label"
            rel="next"
            :to="linkTo(page + 1)"
        >
            Next →
        </RouterLink>
        <span v-else class="page-link-ah label is-disabled" aria-disabled="true">Next →</span>
    </nav>
</template>

<style scoped>
    .pagination-nav {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-top: 64px;
    }
    .page-link-ah {
        min-width: 44px;
        padding: 14px 14px;
        border: 1px solid var(--ah-rule);
        color: var(--ah-bone);
        text-align: center;
        text-decoration: none;
        transition:
            color 0.3s ease-out,
            border-color 0.3s ease-out;
    }
    a.page-link-ah:hover {
        border-color: var(--ah-signal);
        color: var(--ah-signal);
    }
    .page-link-ah.is-current {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .page-link-ah.is-disabled {
        color: var(--ah-ash);
        opacity: 0.5;
    }
    .page-gap {
        padding: 0 4px;
    }
</style>
