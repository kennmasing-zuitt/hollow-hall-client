<script setup>
    // The sticky bar at the bottom of the editor: when it was saved, Save draft, and the one
    // red action for the step (Save and continue, or Publish).
    import { computed } from "vue";
    import { formatTime } from "../../../lib/format.js";

    const props = defineProps({
        // ISO time of the last save.
        savedAt: { type: String, default: "" },
        dirty: { type: Boolean, default: false },
        saving: { type: Boolean, default: false },
        primaryLabel: { type: String, default: "Save and continue" },
        primaryDisabled: { type: Boolean, default: false },
    });
    defineEmits(["save-draft", "primary"]);

    const status = computed(() => {
        if (props.saving) return "Saving";
        if (props.dirty) return "Unsaved changes";
        return props.savedAt ? `Autosaved ${formatTime(props.savedAt)}` : "Not saved yet";
    });
</script>

<template>
    <div class="editor-bar">
        <p class="label editor-status" role="status">{{ status }}</p>
        <button
            type="button"
            class="label editor-draft"
            :disabled="saving"
            @click="$emit('save-draft')"
        >
            Save draft
        </button>
        <button
            type="button"
            class="btn btn-primary editor-primary"
            :disabled="saving || primaryDisabled"
            @click="$emit('primary')"
        >
            {{ primaryLabel }}
        </button>
    </div>
</template>

<style scoped>
    .editor-bar {
        position: fixed;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: 100;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 24px;
        padding: 16px 48px;
        border-top: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .editor-status {
        margin: 0;
        font-family: var(--ah-font-mono);
        font-weight: 400;
        letter-spacing: 0.08em;
    }
    .editor-primary {
        min-width: 280px;
        height: 56px;
    }
    .editor-draft {
        padding: 12px 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
    }
    .editor-draft:hover:not(:disabled) {
        color: var(--ah-signal);
    }
    .editor-draft:disabled {
        opacity: 0.5;
    }
    @media (max-width: 767.98px) {
        .editor-bar {
            flex-wrap: wrap;
            gap: 8px 16px;
            box-sizing: border-box;
            width: 100%;
            padding: 12px 24px;
        }
        .editor-primary {
            flex: 1 0 100%;
            justify-content: center;
            order: 3;
        }
        .editor-status {
            min-width: 0;
            margin-right: auto;
        }
        .editor-primary {
            min-width: 0;
        }
        .editor-draft {
            margin-left: auto;
            white-space: nowrap;
        }
    }
</style>
