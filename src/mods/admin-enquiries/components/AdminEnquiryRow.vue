<script setup>
    // One enquiry in the organiser inbox. The whole row is a link to its details, so it works
    // with a keyboard and a screen reader. Wide screens show a table row; narrow ones stack it.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import DateTime from "../../../components/ui/DateTime.vue";
    import EnquiryStatusLabel from "./EnquiryStatusLabel.vue";

    const props = defineProps({
        enquiry: { type: Object, required: true },
        // The list's filter and page. Opening an enquiry keeps them in the address.
        query: { type: Object, default: () => ({}) },
    });

    const to = computed(() => ({
        name: "AdminEnquiryDetail",
        params: { ref: props.enquiry.ref },
        query: props.query,
    }));
</script>

<template>
    <li class="enquiry-item" data-test="admin-enquiry-row">
        <RouterLink class="enquiry-row" :to="to" :data-ref="enquiry.ref">
            <span class="mono cell-ref" data-test="row-ref">{{ enquiry.ref }}</span>
            <span class="cell-event" data-test="row-event">{{ enquiry.event.title }}</span>
            <span class="cell-name" data-test="row-name">{{ enquiry.name }}</span>
            <span class="mono cell-party" data-test="row-party">{{ enquiry.partySize }}</span>
            <DateTime class="cell-date" :value="enquiry.createdAt" data-test="row-date" />
            <EnquiryStatusLabel
                class="cell-status"
                :status="enquiry.status"
                data-test="row-status"
            />
        </RouterLink>
    </li>
</template>

<style scoped>
    .enquiry-item {
        border-bottom: 1px solid var(--ah-rule);
        list-style: none;
    }
    .enquiry-row {
        display: grid;
        /* The same six columns as the header in AdminEnquiriesPage. */
        grid-template-columns:
            minmax(160px, 1.4fr) minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(70px, 0.6fr)
            minmax(150px, 1.3fr) minmax(90px, 0.8fr);
        align-items: center;
        gap: 16px;
        padding: 14px 8px;
        border-left: 1px solid transparent;
        color: var(--ah-bone);
        text-decoration: none;
        transition: background-color 0.3s ease-out;
    }
    .enquiry-row:hover {
        background: var(--ah-stage);
    }
    .enquiry-row:focus-visible {
        outline-offset: -2px;
    }
    .enquiry-row.router-link-active,
    .enquiry-row[aria-current="page"] {
        border-left-color: var(--ah-primary);
        background: var(--ah-stage);
    }
    .cell-name,
    .cell-event {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .cell-date {
        color: var(--ah-ash);
    }

    /* Stacked: reference and status, then the name, then the event, then party size and the time.
       The table gets too tight below 1100px next to the side navigation. */
    @media (max-width: 1099.98px) {
        .enquiry-row {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
                "ref status"
                "name name"
                "event event"
                "party date";
            gap: 6px 16px;
            padding: 16px 0;
            border-left: 0;
        }
        .cell-ref {
            grid-area: ref;
        }
        .cell-status {
            grid-area: status;
        }
        .cell-name {
            grid-area: name;
            overflow: visible;
            white-space: normal;
        }
        .cell-event {
            grid-area: event;
            overflow: visible;
            color: var(--ah-ash);
            white-space: normal;
        }
        .cell-party {
            grid-area: party;
            color: var(--ah-ash);
        }
        .cell-party::after {
            content: " guests";
        }
        .cell-date {
            grid-area: date;
            font-size: 0.75rem;
            text-align: right;
        }
    }
</style>
