<script setup>
    // Organiser: create or edit an event in three steps (details, tickets, publish).
    // This page holds the whole draft, so moving between steps loses nothing.
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import CancelEventDialog from "../../mods/admin-events/components/CancelEventDialog.vue";
    import EditorFooterBar from "../../mods/admin-events/components/EditorFooterBar.vue";
    import EventDetailsForm from "../../mods/admin-events/components/EventDetailsForm.vue";
    import EventStepNav from "../../mods/admin-events/components/EventStepNav.vue";
    import EventTiersStep from "../../mods/admin-events/components/EventTiersStep.vue";
    import PickOfWeekToggle from "../../mods/admin-events/components/PickOfWeekToggle.vue";
    import PublishChecklist from "../../mods/admin-events/components/PublishChecklist.vue";
    import VisibilityChoice from "../../mods/admin-events/components/VisibilityChoice.vue";
    import EmptyState from "../../components/ui/EmptyState.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import {
        cancelEvent,
        fetchAdminEvent,
        fetchAdminPick,
        publishEvent,
        saveEvent,
    } from "../../mods/admin-events/admin-events.api.js";
    import { notify } from "../../lib/notify.js";
    import {
        hasErrors,
        isReady,
        readyCheck,
        startsAtOf,
        STEPS,
        tierCountError,
        toDraft,
        toPayload,
        validateDetails,
        validateTiers,
    } from "../../mods/admin-events/lib/adminEvents.js";
    import {
        CONNECTION_TEXT,
        errorKind,
        failureText,
        mapEventErrors,
        serverMessage,
    } from "../../mods/admin-events/lib/serverErrors.js";
    import { useUnsavedGuard } from "../../lib/useUnsavedGuard.js";

    const route = useRoute();
    const router = useRouter();

    const eventId = computed(() => String(route.params.id));
    const step = computed(() => String(route.params.step));
    const stepInfo = computed(() => STEPS.find((item) => item.key === step.value) ?? STEPS[0]);

    const state = ref("loading"); // loading | ready | error | missing | forbidden
    const loadMessage = ref(""); // the server's sentence when it refused the load (403)
    const event = ref(null); // the event as the server has it
    const draft = ref(null); // what the form shows
    const currentPick = ref(null); // { id, title } of the event that has the highlight, or null
    const pickKnown = ref(true); // false when the current pick could not be loaded
    const baseline = ref(""); // the saved draft as text, to tell if anything changed

    const detailErrors = ref({});
    const tierErrors = ref({});
    const saving = ref(false);
    const cancelOpen = ref(false); // the "Cancel this event?" dialog
    const cancelling = ref(false);
    const cancelError = ref("");
    // Lines the server sent that no field on screen shows (publish problems, tier count, lineup...).
    const problems = ref([]);
    // True while GO LIVE or SALES START holds text that is not a date (the Publish step sets it).
    const datesInvalid = ref(false);

    // The step that holds the tiers; the "+ Add tier" link in the title row calls its add().
    const tiersStep = ref(null);

    function adopt(next) {
        event.value = next;
        draft.value = toDraft(next);
        baseline.value = JSON.stringify(draft.value);
    }

    // The pick is extra information: when it cannot be loaded the page still works.
    async function loadPick() {
        try {
            currentPick.value = await fetchAdminPick();
            pickKnown.value = true;
        } catch {
            pickKnown.value = false;
        }
    }

    // Only the latest load may change the page, and an answer to a request made for another event
    // (or after this page is gone) is dropped: `loadId` changes with every load, `alive` on leave.
    let loadId = 0;
    let alive = true;
    onBeforeUnmount(() => {
        alive = false;
    });
    const stale = (mine) => !alive || mine !== loadId;

    async function load() {
        const mine = ++loadId;
        state.value = "loading";
        saving.value = false;
        detailErrors.value = {};
        tierErrors.value = {};
        problems.value = [];
        cancelOpen.value = false;
        cancelling.value = false;
        cancelError.value = "";
        try {
            const [found, pick] = await Promise.allSettled([
                fetchAdminEvent(eventId.value),
                fetchAdminPick(),
            ]);
            if (mine !== loadId) return;
            if (found.status === "rejected") throw found.reason;
            adopt(found.value);
            currentPick.value = pick.status === "fulfilled" ? pick.value : null;
            pickKnown.value = pick.status === "fulfilled";
            state.value = "ready";
        } catch (error) {
            if (mine !== loadId) return;
            const kind = errorKind(error);
            loadMessage.value = kind === "forbidden" ? serverMessage(error) : "";
            state.value =
                kind === "missing" ? "missing" : kind === "forbidden" ? "forbidden" : "error";
        }
    }
    watch(eventId, load, { immediate: true });

    const dirty = computed(
        () => Boolean(draft.value) && JSON.stringify(draft.value) !== baseline.value,
    );
    useUnsavedGuard(dirty);

    const isCancelled = computed(() => event.value?.status === "cancelled");
    const readyItems = computed(() =>
        draft.value ? readyCheck(toPayload(draft.value), { saved: event.value }) : [],
    );
    const ready = computed(() => isReady(readyItems.value));

    // Early checks only: the server checks again on every save and its answer wins.
    const tierProblems = (tiers) => validateTiers(tiers, startsAtOf(draft.value));
    const detailProblems = () => validateDetails(draft.value, { saved: event.value });

    const done = computed(() => {
        if (!draft.value) return {};
        return {
            details: !hasErrors(detailProblems()),
            tickets:
                draft.value.tiers.length > 0 &&
                !tierCountError(draft.value.tiers) &&
                !hasErrors(tierProblems(draft.value.tiers)),
            publish: ["on_sale", "past"].includes(event.value?.status),
        };
    });

    // ---- Editing ----

    function onDetails(next) {
        // Clear the error of each field the user touched.
        const rest = { ...detailErrors.value };
        for (const key of Object.keys(rest)) {
            if (next[key] !== draft.value[key]) delete rest[key];
        }
        detailErrors.value = rest;
        draft.value = next;
        problems.value = [];
    }

    function onTiers(tiers) {
        const before = new Map(draft.value.tiers.map((tier) => [tier.id, tier]));
        const rest = { ...tierErrors.value };
        for (const tier of tiers) {
            if (before.get(tier.id) !== tier) delete rest[tier.id];
        }
        tierErrors.value = rest;
        draft.value = { ...draft.value, tiers };
        problems.value = [];
    }

    // Unlisted events cannot have the Pick of the week, so choosing Unlisted turns it off.
    function onVisibility(visibility) {
        draft.value = {
            ...draft.value,
            visibility,
            pick: visibility === "unlisted" ? false : draft.value.pick,
        };
        problems.value = [];
    }

    // The address anyone can open, shown for an unlisted event. Only events that already have a
    // public id have one (new drafts do not, until the admin and public stores merge: EBS-14).
    const publicLink = computed(() => {
        const id = event.value?.publicId;
        if (!id) return "";
        return new URL(
            router.resolve({ name: "EventDetail", params: { id } }).href,
            window.location.origin,
        ).href;
    });

    // ---- Saving ----

    // Puts what the server refused on screen: field errors where the step shows them, a line in the
    // "server found problems" block for the rest and for fields of another step.
    function showServerErrors(error) {
        const mapped = mapEventErrors(error, draft.value);
        detailErrors.value = mapped.details;
        tierErrors.value = mapped.tiers;
        const lines = [...mapped.other];
        if (step.value !== "details") {
            lines.push(...Object.values(mapped.details).map((text) => `Details: ${text}`));
        }
        if (step.value !== "tickets") {
            for (const errors of Object.values(mapped.tiers)) {
                lines.push(...Object.values(errors).map((text) => `Tickets: ${text}`));
            }
        }
        problems.value = [...new Set(lines)];
    }

    // Saves the draft (PATCH; the status does not change). True when it was saved.
    async function save({ quiet = false } = {}) {
        if (saving.value) return false;
        if (datesInvalid.value) {
            notify().error("Fix the date in Go live or Sales start first.");
            return false;
        }
        if (!draft.value.title.trim()) {
            if (step.value === "details") {
                detailErrors.value = { ...detailErrors.value, title: "Enter the event title." };
            } else {
                notify().error("Add the event title on the Details step first.");
            }
            return false;
        }
        const mine = loadId;
        saving.value = true;
        try {
            const saved = await saveEvent(eventId.value, toPayload(draft.value));
            if (stale(mine)) return false;
            adopt(saved);
            problems.value = [];
            if (!quiet) notify().success("Draft saved");
            loadPick();
            return true;
        } catch (error) {
            if (stale(mine)) return false;
            const kind = errorKind(error);
            // A 401 already sent the user to sign in (api.js).
            if (kind === "session") return false;
            if (kind === "invalid") showServerErrors(error);
            notify().error(failureText(error, `We could not save. ${CONNECTION_TEXT}`));
            return false;
        } finally {
            if (!stale(mine)) saving.value = false;
        }
    }

    const goToStep = (key) =>
        router.push({ name: "AdminEventEdit", params: { id: eventId.value, step: key } });

    async function saveAndContinue() {
        if (step.value === "details") {
            detailErrors.value = detailProblems();
            if (hasErrors(detailErrors.value)) return;
        } else if (step.value === "tickets") {
            tierErrors.value = tierProblems(draft.value.tiers);
            const count = tierCountError(draft.value.tiers);
            problems.value = count ? [count] : [];
            if (hasErrors(tierErrors.value) || count) return;
        }
        if (await save())
            goToStep(STEPS[STEPS.findIndex((item) => item.key === step.value) + 1].key);
    }

    async function publish() {
        if (!ready.value || saving.value || datesInvalid.value) return;
        problems.value = [];
        // The server checks the saved event, so save what is on screen first.
        if (dirty.value && !(await save({ quiet: true }))) return;
        const mine = loadId;
        saving.value = true;
        try {
            const wasLive = event.value.status !== "draft";
            const published = await publishEvent(eventId.value);
            if (stale(mine)) return;
            adopt(published);
            notify().success(wasLive ? "Changes published" : "Event published");
            router.push({ name: "AdminEvents" });
        } catch (error) {
            if (stale(mine)) return;
            if (errorKind(error) === "session") return;
            const list = error?.response?.data?.problems;
            problems.value = Array.isArray(list) ? list : [];
            notify().error(
                errorKind(error) === "invalid"
                    ? "The event could not be published."
                    : failureText(error, "The event could not be published."),
            );
        } finally {
            if (!stale(mine)) saving.value = false;
        }
    }

    function onPrimary() {
        if (step.value === "publish") publish();
        else saveAndContinue();
    }

    const primaryLabel = computed(() => {
        if (step.value !== "publish") return "Save and continue";
        return event.value?.status === "draft" ? "Publish event" : "Publish changes";
    });

    // ---- Cancelling the event ----

    // Only an event that is on sale can be cancelled here.
    const canCancel = computed(() => event.value?.status === "on_sale");
    // Bookings the cancel starts a refund for.
    const bookingCount = computed(() => Number(event.value?.bookingCount) || 0);
    // Refunds the server has started (it counts started, not confirmed).
    const startedRefunds = computed(() => Number(event.value?.refundedCount) || 0);
    const bookingsText = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "booking" : "bookings"}`;

    async function confirmCancel() {
        if (cancelling.value) return;
        const mine = loadId;
        cancelling.value = true;
        cancelError.value = "";
        try {
            const answer = await cancelEvent(eventId.value);
            if (stale(mine)) return;
            adopt(answer.event);
            cancelOpen.value = false;
            const started = Number(answer.refundedCount) || 0;
            notify().success(
                started > 0
                    ? `Event cancelled. Refunds started for ${bookingsText(started)}.`
                    : "Event cancelled.",
            );
        } catch (error) {
            if (stale(mine)) return;
            if (errorKind(error) === "session") return;
            cancelError.value = failureText(
                error,
                `We could not cancel the event. ${CONNECTION_TEXT}`,
            );
        } finally {
            if (!stale(mine)) cancelling.value = false;
        }
    }
</script>

<template>
    <LoadingState v-if="state === 'loading'" label="Loading the event" />
    <EmptyState
        v-else-if="state === 'missing'"
        heading-tag="h1"
        title="We could not find this event"
        message="It may have been removed. Go back to the list of events."
    >
        <RouterLink class="btn btn-outline" :to="{ name: 'AdminEvents' }">All events</RouterLink>
    </EmptyState>
    <ErrorState
        v-else-if="state === 'forbidden'"
        title="We could not load this event"
        :message="loadMessage"
    />
    <ErrorState
        v-else-if="state === 'error'"
        title="We could not load this event"
        message="Check your connection and try again."
        retryable
        @retry="load"
    />
    <div v-else class="edit">
        <EventStepNav
            class="edit-side"
            :event-id="eventId"
            :step="step"
            :title="draft.title"
            :starts-at="event.startsAt"
            :status="event.status"
            :public-id="event.publicId ?? ''"
            :done="done"
        />

        <div class="edit-main">
            <div class="edit-titlerow">
                <h1 class="display page-title page-title--admin edit-title">
                    {{ stepInfo.label }}
                </h1>
                <div class="edit-actions">
                    <button
                        v-if="step === 'tickets' && !isCancelled"
                        type="button"
                        class="label edit-action"
                        data-test="add-tier"
                        :disabled="tiersStep?.full"
                        @click="tiersStep?.add()"
                    >
                        + Add tier
                    </button>
                    <button
                        v-if="canCancel"
                        type="button"
                        class="label edit-action"
                        data-test="cancel-event"
                        @click="cancelOpen = true"
                    >
                        Cancel event
                    </button>
                </div>
            </div>

            <p
                v-if="isCancelled"
                class="mono edit-banner"
                role="status"
                data-test="cancelled-banner"
            >
                This event is cancelled. It cannot be changed.
                <template v-if="startedRefunds > 0">
                    Refunds started for {{ bookingsText(startedRefunds) }}.
                </template>
            </p>

            <fieldset class="edit-fields" :disabled="isCancelled">
                <EventDetailsForm
                    v-if="step === 'details'"
                    :model-value="draft"
                    :errors="detailErrors"
                    @update:model-value="onDetails"
                />
                <EventTiersStep
                    v-else-if="step === 'tickets'"
                    ref="tiersStep"
                    :model-value="draft.tiers"
                    :errors="tierErrors"
                    @update:model-value="onTiers"
                />
                <template v-else>
                    <PublishChecklist :items="readyItems" />
                    <VisibilityChoice
                        v-model:go-live="draft.goLive"
                        v-model:sales-start="draft.salesStartAt"
                        :model-value="draft.visibility"
                        :link="publicLink"
                        @update:model-value="onVisibility"
                        @update:invalid="datesInvalid = $event"
                    />
                    <PickOfWeekToggle
                        v-model="draft.pick"
                        :unlisted="draft.visibility === 'unlisted'"
                        :status="event.status"
                        :photo="event.photo"
                        :current-pick="currentPick"
                        :pick-known="pickKnown"
                        :event-id="eventId"
                    />
                </template>
                <div v-if="problems.length" class="edit-problems" role="alert">
                    <p class="label-lg">The server found problems</p>
                    <ul>
                        <li v-for="problem in problems" :key="problem">
                            {{ problem }}
                        </li>
                    </ul>
                </div>
            </fieldset>
        </div>

        <EditorFooterBar
            v-if="!isCancelled"
            :saved-at="event.updatedAt"
            :dirty="dirty"
            :saving="saving"
            :primary-label="primaryLabel"
            :primary-disabled="step === 'publish' && (!ready || datesInvalid)"
            @save-draft="save()"
            @primary="onPrimary"
        />
        <CancelEventDialog
            v-if="cancelOpen"
            :booking-count="bookingCount"
            :busy="cancelling"
            :error="cancelError"
            @confirm="confirmCancel"
            @close="cancelOpen = false"
        />
    </div>
</template>

<style scoped>
    .edit {
        display: grid;
        grid-template-columns: 280px minmax(0, 1fr);
        gap: 48px;
    }
    /* Room under the content so the fixed bottom bar never covers the last group. */
    .edit-main {
        min-width: 0;
        padding-bottom: 120px;
    }
    .edit-titlerow {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 24px;
        margin: 8px 0 32px;
    }
    .edit-title {
        margin: 0;
    }
    .edit-actions {
        display: flex;
        flex: none;
        gap: 24px;
        margin-top: 14px;
    }
    .edit-action {
        padding: 6px 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .edit-action:hover:not(:disabled) {
        color: var(--ah-signal);
    }
    .edit-action:disabled {
        color: var(--ah-ash);
    }
    .edit-fields {
        min-width: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }
    /* Figma: values are ash (bone when focused), fields sit 16px apart. */
    .edit-fields :deep(.form-control) {
        color: var(--ah-ash);
    }
    .edit-fields :deep(.form-control:focus) {
        color: var(--ah-white);
    }
    .edit-fields :deep(.field) {
        margin-bottom: 16px;
    }
    .edit-banner {
        margin: 0 0 32px;
        padding: 16px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .edit-problems {
        margin-top: 32px;
        color: var(--ah-signal);
    }
    /* On a phone the actions sit under the title: they do not fit beside it. */
    @media (max-width: 575.98px) {
        .edit-titlerow {
            flex-direction: column;
            gap: 8px;
        }
        .edit-actions {
            flex-wrap: wrap;
            margin-top: 0;
        }
    }
    @media (max-width: 991.98px) {
        .edit {
            grid-template-columns: minmax(0, 1fr);
            gap: 32px;
        }
        .edit-main {
            padding-bottom: 160px;
        }
    }
</style>
