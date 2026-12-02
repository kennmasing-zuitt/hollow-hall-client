<script setup>
    // Organiser: create or edit an event in three steps (details, tickets, publish).
    // This page holds the whole draft, so moving between steps loses nothing.
    import { computed, ref, watch } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AdminLayout from "../components/admin/AdminLayout.vue";
    import EditorFooterBar from "../components/admin/EditorFooterBar.vue";
    import EventDetailsForm from "../components/admin/EventDetailsForm.vue";
    import EventStepNav from "../components/admin/EventStepNav.vue";
    import EventTiersStep from "../components/admin/EventTiersStep.vue";
    import PickOfWeekToggle from "../components/admin/PickOfWeekToggle.vue";
    import PublishChecklist from "../components/admin/PublishChecklist.vue";
    import VisibilityChoice from "../components/admin/VisibilityChoice.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import {
        fetchAdminEvent,
        fetchAdminPick,
        publishEvent,
        saveEvent,
    } from "../services/adminEvents.js";
    import { notify } from "../notify.js";
    import { mapServerErrors } from "../utils/authForm.js";
    import {
        hasErrors,
        isReady,
        readyCheck,
        STEPS,
        toDraft,
        toPayload,
        validateDetails,
        validateTier,
    } from "../utils/adminEvents.js";
    import { useUnsavedGuard } from "../utils/useUnsavedGuard.js";

    const route = useRoute();
    const router = useRouter();

    const eventId = computed(() => String(route.params.id));
    const step = computed(() => String(route.params.step));
    const stepInfo = computed(() => STEPS.find((item) => item.key === step.value) ?? STEPS[0]);

    const state = ref("loading"); // loading | ready | error | missing
    const event = ref(null); // the event as the server has it
    const draft = ref(null); // what the form shows
    const currentPick = ref(null); // { id, title } of the event that has the highlight, or null
    const pickKnown = ref(true); // false when the current pick could not be loaded
    const baseline = ref(""); // the saved draft as text, to tell if anything changed

    const detailErrors = ref({});
    const tierErrors = ref({});
    const saving = ref(false);
    const publishProblems = ref([]);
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

    // Only the latest load may change the page.
    let loadId = 0;
    async function load() {
        const mine = ++loadId;
        state.value = "loading";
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
            state.value = error?.response?.status === 404 ? "missing" : "error";
        }
    }
    watch(eventId, load, { immediate: true });

    const dirty = computed(
        () => Boolean(draft.value) && JSON.stringify(draft.value) !== baseline.value,
    );
    useUnsavedGuard(dirty);

    const isCancelled = computed(() => event.value?.status === "cancelled");
    const readyItems = computed(() => (draft.value ? readyCheck(toPayload(draft.value)) : []));
    const ready = computed(() => isReady(readyItems.value));

    const tierProblems = (tiers) =>
        Object.fromEntries(
            tiers.map((tier) => [tier.id, validateTier(tier)]).filter(([, e]) => hasErrors(e)),
        );

    const done = computed(() => {
        if (!draft.value) return {};
        return {
            details: !hasErrors(validateDetails(draft.value)),
            tickets: draft.value.tiers.length > 0 && !hasErrors(tierProblems(draft.value.tiers)),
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
        publishProblems.value = [];
    }

    function onTiers(tiers) {
        const before = new Map(draft.value.tiers.map((tier) => [tier.id, tier]));
        const rest = { ...tierErrors.value };
        for (const tier of tiers) {
            if (before.get(tier.id) !== tier) delete rest[tier.id];
        }
        tierErrors.value = rest;
        draft.value = { ...draft.value, tiers };
        publishProblems.value = [];
    }

    // Unlisted events cannot have the Pick of the week, so choosing Unlisted turns it off.
    function onVisibility(visibility) {
        draft.value = {
            ...draft.value,
            visibility,
            pick: visibility === "unlisted" ? false : draft.value.pick,
        };
        publishProblems.value = [];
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
        saving.value = true;
        try {
            adopt(await saveEvent(eventId.value, toPayload(draft.value)));
            if (!quiet) notify().success("Draft saved");
            loadPick();
            return true;
        } catch (error) {
            if (error?.response?.status === 409 && error.response.data?.message) {
                notify().error(error.response.data.message);
                return false;
            }
            const fields = mapServerErrors(error);
            if (Object.keys(fields).length) detailErrors.value = fields;
            notify().error("We could not save. Check your connection and try again.");
            return false;
        } finally {
            saving.value = false;
        }
    }

    const goToStep = (key) =>
        router.push({ name: "AdminEventEdit", params: { id: eventId.value, step: key } });

    async function saveAndContinue() {
        if (step.value === "details") {
            detailErrors.value = validateDetails(draft.value);
            if (hasErrors(detailErrors.value)) return;
        } else if (step.value === "tickets") {
            tierErrors.value = tierProblems(draft.value.tiers);
            if (hasErrors(tierErrors.value)) return;
        }
        if (await save())
            goToStep(STEPS[STEPS.findIndex((item) => item.key === step.value) + 1].key);
    }

    async function publish() {
        if (!ready.value || saving.value || datesInvalid.value) return;
        publishProblems.value = [];
        // The server checks the saved event, so save what is on screen first.
        if (dirty.value && !(await save({ quiet: true }))) return;
        saving.value = true;
        try {
            const wasLive = event.value.status !== "draft";
            adopt(await publishEvent(eventId.value));
            notify().success(wasLive ? "Changes published" : "Event published");
            router.push({ name: "AdminEvents" });
        } catch (error) {
            const problems = error?.response?.data?.problems;
            publishProblems.value = Array.isArray(problems) ? problems : [];
            notify().error("The event could not be published.");
        } finally {
            saving.value = false;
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

    // TODO(EBS-45): Figma has no "Cancel event" button in the editor, so there is no way to cancel
    // an event from the UI right now. The cancelEvent service and CancelEventDialog are kept; ask
    // Kenneth where cancelling should live (for example the Events list row).
</script>

<template>
    <AdminLayout>
        <LoadingState v-if="state === 'loading'" label="Loading the event" />
        <EmptyState
            v-else-if="state === 'missing'"
            heading-tag="h1"
            title="We could not find this event"
            message="It may have been removed. Go back to the list of events."
        >
            <RouterLink class="btn btn-outline" :to="{ name: 'AdminEvents' }"
                >All events</RouterLink
            >
        </EmptyState>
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
                    <button
                        v-if="step === 'tickets' && !isCancelled"
                        type="button"
                        class="label edit-add-tier"
                        @click="tiersStep?.add()"
                    >
                        + Add tier
                    </button>
                </div>

                <p v-if="isCancelled" class="mono edit-banner" role="status">
                    This event is cancelled and every booking was refunded. It cannot be changed.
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
                        <div v-if="publishProblems.length" class="edit-problems" role="alert">
                            <p class="label-lg">The server found problems</p>
                            <ul>
                                <li v-for="problem in publishProblems" :key="problem">
                                    {{ problem }}
                                </li>
                            </ul>
                        </div>
                    </template>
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
        </div>
    </AdminLayout>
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
    .edit-add-tier {
        flex: none;
        margin-top: 14px;
        padding: 6px 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .edit-add-tier:hover {
        color: var(--ah-signal);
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
