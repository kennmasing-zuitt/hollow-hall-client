<script setup>
    import { nextTick, onBeforeUnmount, ref, watch } from "vue";
    import { DEFAULT_AREA, DEFAULT_WHEN } from "../../utils/listingQuery.js";
    import FilterBar from "./FilterBar.vue";

    const props = defineProps({
        open: { type: Boolean, default: false },
        // { when, date, price, category, area } now applied on the page
        filters: { type: Object, required: true },
        categories: { type: Array, default: () => [] },
        // How many events the draft filters give. null while unknown.
        count: { type: Number, default: null },
    });
    const emit = defineEmits(["close", "apply", "draft"]);

    const draft = ref({
        when: DEFAULT_WHEN,
        date: "",
        price: "",
        category: "",
        area: DEFAULT_AREA,
    });
    const panel = ref(null);
    const closeButton = ref(null);
    let opener = null;

    const FOCUSABLE =
        "a[href], button:not([disabled]), input, select, [tabindex]:not([tabindex='-1'])";

    function setDraft(next) {
        draft.value = {
            when: next.when,
            date: next.date,
            price: next.price,
            category: next.category,
            area: next.area,
        };
        emit("draft", draft.value);
    }

    function lockScroll(locked) {
        document.body.style.overflow = locked ? "hidden" : "";
    }

    watch(
        () => props.open,
        async (open) => {
            lockScroll(open);
            if (open) {
                opener = document.activeElement;
                setDraft(props.filters);
                await nextTick();
                closeButton.value?.focus();
            } else if (opener?.isConnected) {
                opener.focus();
                opener = null;
            }
        },
    );

    // The sheet is for small screens: close it (and free the page scroll) if the window grows.
    const wide =
        typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 768px)") : null;
    const onWide = (event) => {
        if (event.matches && props.open) emit("close");
    };
    wide?.addEventListener?.("change", onWide);

    onBeforeUnmount(() => {
        wide?.removeEventListener?.("change", onWide);
        lockScroll(false);
    });

    function onKeydown(event) {
        if (event.key === "Escape") {
            event.stopPropagation();
            emit("close");
            return;
        }
        if (event.key !== "Tab" || !panel.value) return;
        // Keep Tab inside the sheet.
        const items = [...panel.value.querySelectorAll(FOCUSABLE)];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
</script>

<template>
    <div v-if="open" class="sheet-scrim" @click.self="emit('close')" @keydown="onKeydown">
        <div
            ref="panel"
            class="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="filter-sheet-title"
        >
            <div class="sheet-grip" aria-hidden="true"></div>
            <div class="sheet-head">
                <h2 id="filter-sheet-title" class="label-lg">Filters</h2>
                <button
                    ref="closeButton"
                    type="button"
                    class="sheet-close label"
                    @click="emit('close')"
                >
                    Close ×
                </button>
            </div>
            <FilterBar
                id-prefix="sheet"
                :filters="draft"
                :categories="categories"
                :show-clear="false"
                @update="setDraft"
            />
            <div class="sheet-actions">
                <button
                    type="button"
                    class="sheet-clear label"
                    @click="
                        setDraft({
                            when: 'any',
                            date: '',
                            price: '',
                            category: '',
                            area: DEFAULT_AREA,
                        })
                    "
                >
                    Clear
                </button>
                <button
                    type="button"
                    class="btn btn-primary sheet-apply"
                    @click="emit('apply', draft)"
                >
                    {{
                        count === null
                            ? "Show events"
                            : `Show ${count} ${count === 1 ? "event" : "events"}`
                    }}
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
    .sheet-scrim {
        position: fixed;
        inset: 0;
        z-index: 1050;
        display: flex;
        align-items: flex-end;
        background: rgb(20 18 18 / 70%);
    }
    .sheet {
        width: 100%;
        max-height: 90vh;
        overflow-y: auto;
        padding: 12px 24px 24px;
        border-top: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .sheet-grip {
        width: 40px;
        height: 4px;
        margin-bottom: 24px;
        background: var(--ah-ash);
    }
    .sheet-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        margin-bottom: 28px;
    }
    .sheet-head h2 {
        margin: 0;
    }
    .sheet-close,
    .sheet-clear {
        padding: 10px 0;
        border: 0;
        background: transparent;
        color: var(--ah-ash);
        transition: color 0.3s ease-out;
    }
    .sheet-close:hover,
    .sheet-clear:hover {
        color: var(--ah-signal);
    }
    .sheet-actions {
        display: flex;
        align-items: center;
        gap: 24px;
        margin-top: 32px;
    }
    .sheet-apply {
        flex: 1;
        justify-content: center;
    }
    @media (min-width: 768px) {
        .sheet-scrim {
            display: none;
        }
    }
</style>
