<script setup>
    // What the organiser sees of one enquiry: the request, the buyer's notes, the replies so
    // far and the reply box. Used in the drawer on wide screens and full screen on narrow ones.
    import { computed } from "vue";
    import DateTime from "../../../components/ui/DateTime.vue";
    import { occasionLabel } from "../../enquiries/lib/enquiry.js";
    import { formatDateTime } from "../../../lib/format.js";
    import EnquiryReplyForm from "./EnquiryReplyForm.vue";
    import EnquiryStatusLabel from "./EnquiryStatusLabel.vue";
    import ReplyDeliveryLabel from "./ReplyDeliveryLabel.vue";

    const props = defineProps({
        enquiry: { type: Object, required: true },
        // The server's message for the reply box.
        replyError: { type: String, default: "" },
        sending: { type: Boolean, default: false },
    });
    defineEmits(["reply"]);

    // A date only for a reply the mail server took: queued and failed replies have no sentAt.
    const sentOn = (reply) => (reply.deliveryStatus === "sent" ? reply.sentAt : null);

    const facts = computed(() => {
        const { enquiry } = props;
        return [
            { key: "ref", label: "Reference", value: enquiry.ref },
            { key: "buyer", label: "Name", value: enquiry.name },
            {
                key: "event",
                label: "Event",
                value: `${enquiry.event.title} · ${formatDateTime(enquiry.event.startsAt)}`,
            },
            { key: "tier", label: "Ticket", value: enquiry.tierName },
            { key: "party", label: "Party size", value: String(enquiry.partySize) },
            { key: "received", label: "Received", value: formatDateTime(enquiry.createdAt) },
            { key: "occasion", label: "Booking for", value: occasionLabel(enquiry.occasion) },
            { key: "company", label: "Company", value: enquiry.company || "—" },
            { key: "mobile", label: "Mobile", value: enquiry.mobile || "—" },
            { key: "email", label: "Email", value: enquiry.email || "—" },
        ];
    });
</script>

<template>
    <div class="enquiry-details" data-test="enquiry-details">
        <EnquiryStatusLabel :status="enquiry.status" data-test="details-status" />

        <dl class="details-list">
            <div v-for="fact in facts" :key="fact.key" class="details-row">
                <dt class="label">{{ fact.label }}</dt>
                <dd class="mono" :data-test="`details-${fact.key}`">{{ fact.value }}</dd>
            </div>
        </dl>

        <section aria-labelledby="notes-title">
            <h2 id="notes-title" class="label details-heading">Notes from the buyer /</h2>
            <p v-if="enquiry.notes" class="details-notes" data-test="details-notes">
                {{ enquiry.notes }}
            </p>
            <p v-else class="details-none">No notes.</p>
        </section>

        <section aria-labelledby="replies-title">
            <h2 id="replies-title" class="label details-heading">Replies /</h2>
            <ul v-if="enquiry.replies.length" class="reply-list" data-test="reply-list">
                <li v-for="(reply, index) in enquiry.replies" :key="index" class="reply-item">
                    <p class="mono reply-meta" data-test="reply-meta">
                        <ReplyDeliveryLabel
                            :status="reply.deliveryStatus"
                            data-test="reply-delivery"
                        />
                        <template v-if="sentOn(reply)">
                            · <DateTime :value="sentOn(reply)" data-test="reply-sent-at" />
                        </template>
                        · {{ reply.by }}
                        <template v-if="reply.toEmail">
                            · <span data-test="reply-to">{{ reply.toEmail }}</span>
                        </template>
                    </p>
                    <p class="reply-text">{{ reply.message }}</p>
                </li>
            </ul>
            <p v-else class="details-none">No reply yet.</p>
        </section>

        <EnquiryReplyForm
            :error="replyError"
            :busy="sending"
            @submit="(message, done) => $emit('reply', message, done)"
        />
    </div>
</template>

<style scoped>
    .enquiry-details {
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .details-list {
        margin: 0;
        border-top: 1px solid var(--ah-rule);
    }
    .details-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 24px;
        padding: 14px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .details-row dt {
        flex: none;
    }
    .details-row dd {
        margin: 0;
        min-width: 0;
        color: var(--ah-bone);
        text-align: right;
        overflow-wrap: anywhere;
    }
    .details-heading {
        margin: 0 0 12px;
    }
    .details-notes,
    .reply-text {
        margin: 0;
        color: var(--ah-bone);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }
    .details-none {
        margin: 0;
        color: var(--ah-ash);
    }
    .reply-list {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .reply-meta {
        margin: 0 0 4px;
        color: var(--ah-ash);
        overflow-wrap: anywhere;
    }
</style>
