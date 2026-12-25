<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { ConsoleSendEmailTemplateKey } from "@dropnote/contracts";
import {
  AlertTriangle,
  Eye,
  FileText,
  Loader2,
  Mail,
  Monitor,
  RefreshCw,
  Send,
  Smartphone,
} from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleRecipientPicker, {
  type SelectedRecipientSummary,
} from "~/components/console/ConsoleRecipientPicker.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Send Email — DropNote Console", robots: "noindex" });

type PreviewTab = "desktop" | "mobile" | "text";

const VALID_TEMPLATE_KEYS: ConsoleSendEmailTemplateKey[] = [
  "admin_notice",
  "host_followup",
  "enforcement_notice",
  "welcome",
  "passkey_changed",
  "account_deleted",
  "unread_reminder",
];

const route = useRoute();

function parseTemplateQuery(raw: unknown): ConsoleSendEmailTemplateKey | null {
  if (typeof raw === "string" && VALID_TEMPLATE_KEYS.includes(raw as ConsoleSendEmailTemplateKey)) {
    return raw as ConsoleSendEmailTemplateKey;
  }
  return null;
}

const initialTemplate = parseTemplateQuery(route.query.templateKey);
const targetType = ref<"user" | "host_org">(
  route.query.targetType === "host_org" || initialTemplate === "host_followup"
    ? "host_org"
    : "user",
);
const targetId = ref(typeof route.query.targetId === "string" ? route.query.targetId : "");
const templateKey = ref<ConsoleSendEmailTemplateKey>(
  initialTemplate ?? (targetType.value === "host_org" ? "host_followup" : "admin_notice"),
);

const initialSubjectOverride =
  typeof route.query.subject === "string" && route.query.subject.trim()
    ? route.query.subject.trim()
    : null;
let applyInitialSubjectOnce = Boolean(initialSubjectOverride);

const selectedRecipient = ref<SelectedRecipientSummary | null>(null);
const resolvedVariables = ref<Record<string, string>>({});
const warnings = ref<string[]>([]);
const isCustomizedTemplate = ref(false);

const subject = ref("");
const eyebrow = ref("");
const heading = ref("");
const bodyText = ref("");
const footerNote = ref("");
const reason = ref("");

const previewSubject = ref("");
const previewHtml = ref("");
const previewText = ref("");
const previewTab = ref<PreviewTab>("desktop");

const preparing = ref(false);
const previewing = ref(false);
const sending = ref(false);
const lastSent = ref<{ email: string; messageId: string | null } | null>(null);

const availableTemplateGroups = computed(() => {
  if (targetType.value === "host_org") {
    return [
      {
        label: "Host Portal",
        options: [
          { key: "host_followup" as const, label: "Host follow-up" },
          { key: "admin_notice" as const, label: "General notice" },
        ],
      },
      {
        label: "Safety & Enforcement",
        options: [{ key: "enforcement_notice" as const, label: "Safety enforcement notice" }],
      },
    ];
  }
  return [
    {
      label: "General",
      options: [{ key: "admin_notice" as const, label: "General notice" }],
    },
    {
      label: "Managed Consumer Templates",
      options: [
        { key: "unread_reminder" as const, label: "Unread activity reminder (live counts)" },
        { key: "enforcement_notice" as const, label: "Safety enforcement notice" },
        { key: "welcome" as const, label: "Welcome email" },
        { key: "passkey_changed" as const, label: "Passkey changed notice" },
        { key: "account_deleted" as const, label: "Account deleted confirmation" },
      ],
    },
  ];
});

const allowedKeysForType = computed(() =>
  availableTemplateGroups.value.flatMap((g) => g.options.map((o) => o.key)),
);

const resolvedVariableEntries = computed(() => Object.entries(resolvedVariables.value));

function isValidUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

async function prepareDraft() {
  if (!isValidUuid(targetId.value)) return;
  preparing.value = true;
  lastSent.value = null;
  try {
    const res = await apiClient.console.prepareEmailDraft({
      targetType: targetType.value,
      targetId: targetId.value.trim(),
      templateKey: templateKey.value,
    });
    selectedRecipient.value = res.recipient;
    resolvedVariables.value = res.resolvedVariables;
    warnings.value = res.warnings;
    isCustomizedTemplate.value = res.isCustomizedTemplate;

    subject.value = res.draft.subject;
    eyebrow.value = res.draft.eyebrow;
    heading.value = res.draft.heading;
    bodyText.value = res.draft.bodyText;
    footerNote.value = res.draft.footerNote ?? "";

    previewSubject.value = res.preview.subject;
    previewHtml.value = res.preview.html;
    previewText.value = res.preview.text;

    if (
      applyInitialSubjectOnce &&
      initialSubjectOverride &&
      (templateKey.value === "admin_notice" || templateKey.value === "host_followup")
    ) {
      subject.value = initialSubjectOverride;
      previewSubject.value = initialSubjectOverride;
      applyInitialSubjectOnce = false;
      await refreshPreview(true);
    } else {
      applyInitialSubjectOnce = false;
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not resolve live recipient variables."));
  } finally {
    preparing.value = false;
  }
}

async function refreshPreview(silent = false) {
  if (!isValidUuid(targetId.value) || !bodyText.value.trim() || !subject.value.trim()) {
    if (!silent) {
      toast.error("Select a recipient and enter both a subject and body first.");
    }
    return;
  }
  previewing.value = true;
  try {
    const res = await apiClient.console.previewSendEmail({
      targetType: targetType.value,
      targetId: targetId.value.trim(),
      templateKey: templateKey.value,
      subject: subject.value.trim(),
      eyebrow: eyebrow.value.trim() || undefined,
      heading: heading.value.trim() || undefined,
      bodyText: bodyText.value.trim(),
      footerNote: footerNote.value.trim() || null,
    });
    previewSubject.value = res.subject;
    previewHtml.value = res.html;
    previewText.value = res.text;
    if (!silent) toast.success("Preview updated for recipient.");
  } catch (e) {
    if (!silent) toast.error(sanitizeErrorMessage(e, "Could not update preview."));
  } finally {
    previewing.value = false;
  }
}

async function submitEmail() {
  if (sending.value) return;
  if (!isValidUuid(targetId.value) || bodyText.value.trim().length < 5) {
    toast.error("Pick a valid recipient and enter a message (at least 5 characters).");
    return;
  }
  sending.value = true;
  lastSent.value = null;
  try {
    const res = await apiClient.console.sendEmail({
      targetType: targetType.value,
      targetId: targetId.value.trim(),
      templateKey: templateKey.value,
      subject: subject.value.trim() || undefined,
      eyebrow: eyebrow.value.trim() || undefined,
      heading: heading.value.trim() || undefined,
      message: bodyText.value.trim(),
      footerNote: footerNote.value.trim() || null,
      reason: reason.value.trim() || undefined,
    });
    lastSent.value = {
      email: selectedRecipient.value?.email ?? targetId.value,
      messageId: res.messageId,
    };
    toast.success(
      res.messageId ? `Email sent (${res.messageId.slice(0, 18)}…)` : "Email sent.",
    );
    reason.value = "";
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send email."));
  } finally {
    sending.value = false;
  }
}

function onRecipientSelected(summary: SelectedRecipientSummary) {
  targetType.value = summary.targetType;
  targetId.value = summary.targetId;
  selectedRecipient.value = summary;
  void prepareDraft();
}

function onRecipientCleared() {
  targetId.value = "";
  selectedRecipient.value = null;
  resolvedVariables.value = {};
  warnings.value = [];
  previewSubject.value = "";
  previewHtml.value = "";
  previewText.value = "";
  lastSent.value = null;
}

watch(targetType, () => {
  if (!allowedKeysForType.value.includes(templateKey.value)) {
    templateKey.value = targetType.value === "host_org" ? "host_followup" : "admin_notice";
  }
});

watch(templateKey, () => {
  if (isValidUuid(targetId.value)) {
    void prepareDraft();
  }
});

onMounted(() => {
  if (isValidUuid(targetId.value)) {
    void prepareDraft();
  }
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="Send On-Demand Email"
        description="Search for a consumer or host, pick a template to pre-fill live recipient variables, edit and preview the exact message, then send. Login OTP codes can never be sent manually, and email bodies are never stored in PostgreSQL."
      >
        <template #actions>
          <UiButton
            v-if="isValidUuid(targetId)"
            variant="secondary"
            size="sm"
            :loading="preparing"
            @click="prepareDraft"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Reload Live Data</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <div class="grid gap-5 lg:grid-cols-2">
        <!-- Left Column: Picker & Draft Editor -->
        <UiCard class="space-y-4">
          <ConsoleRecipientPicker
            v-model:target-type="targetType"
            :target-id="targetId"
            :selected-summary="selectedRecipient"
            @select="onRecipientSelected"
            @clear="onRecipientCleared"
          />

          <div class="space-y-1 border-t border-border pt-3">
            <div class="flex items-center justify-between gap-2">
              <label class="text-[11px] font-medium text-muted-foreground" for="send-template-select">
                Template
              </label>
              <span
                v-if="isCustomizedTemplate"
                class="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary"
              >
                Using customized override
              </span>
            </div>
            <select
              id="send-template-select"
              v-model="templateKey"
              class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
            >
              <optgroup
                v-for="group in availableTemplateGroups"
                :key="group.label"
                :label="group.label"
              >
                <option v-for="opt in group.options" :key="opt.key" :value="opt.key">
                  {{ opt.label }}
                </option>
              </optgroup>
            </select>
            <p class="text-[10px] text-muted-foreground">
              Login OTP codes are strictly excluded from manual sends.
            </p>
          </div>

          <div v-if="preparing" class="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
            <span>Resolving live variables for recipient…</span>
          </div>

          <form v-else class="space-y-3 text-xs" @submit.prevent="submitEmail">
            <div
              v-if="warnings.length > 0"
              class="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300"
            >
              <p v-for="w in warnings" :key="w" class="flex items-start gap-1.5">
                <AlertTriangle class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{{ w }}</span>
              </p>
            </div>

            <div
              v-if="resolvedVariableEntries.length > 0"
              class="space-y-1.5 rounded-xl border border-border bg-secondary/35 px-3 py-2"
            >
              <p class="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Live Resolved Values (peer-blind)
              </p>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="[key, value] in resolvedVariableEntries"
                  :key="key"
                  class="inline-flex max-w-full items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-[10px]"
                >
                  <span class="font-mono text-primary">{{ key }}:</span>
                  <span class="truncate font-mono text-foreground">{{ value }}</span>
                </span>
              </div>
            </div>

            <UiInput
              v-model="subject"
              label="Subject"
              placeholder="Notice from DropNote"
              :maxlength="160"
              required
            />

            <div class="grid gap-3 sm:grid-cols-2">
              <UiInput v-model="eyebrow" label="Eyebrow" :maxlength="60" placeholder="DropNote Team" />
              <UiInput v-model="heading" label="Heading" :maxlength="120" placeholder="Message from DropNote" />
            </div>

            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground" for="send-body-textarea">
                Body text (blank line = new paragraph, "- " = bullet list)
              </label>
              <textarea
                id="send-body-textarea"
                v-model="bodyText"
                rows="8"
                required
                maxlength="4000"
                placeholder="Write or edit the message for this recipient. HTML is escaped automatically."
                class="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground outline-none focus:border-ring"
              />
            </div>

            <UiInput
              v-model="footerNote"
              label="Footer note (optional)"
              :maxlength="300"
            />

            <UiInput
              v-model="reason"
              label="Audit reason (optional)"
              placeholder="e.g. Support ticket #42"
              :maxlength="200"
            />

            <div
              v-if="lastSent"
              class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300"
            >
              Email sent to <strong>{{ lastSent.email }}</strong>
              <template v-if="lastSent.messageId">
                · Message ID: <code class="font-mono">{{ lastSent.messageId }}</code>
              </template>
            </div>

            <div class="flex flex-wrap justify-end gap-2 pt-1">
              <UiButton
                type="button"
                variant="secondary"
                size="sm"
                :loading="previewing"
                :disabled="!isValidUuid(targetId)"
                @click="refreshPreview(false)"
              >
                <Eye class="size-3.5" aria-hidden="true" />
                <span>Update Preview</span>
              </UiButton>
              <UiButton
                type="submit"
                variant="primary"
                size="sm"
                :loading="sending"
                :disabled="!isValidUuid(targetId)"
              >
                <Send class="size-3.5" aria-hidden="true" />
                <span>Send Email</span>
              </UiButton>
            </div>
          </form>
        </UiCard>

        <!-- Right Column: Exact Recipient Preview -->
        <UiCard class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Exact Recipient Preview
            </h2>
            <div
              role="tablist"
              aria-label="Preview mode"
              class="inline-flex gap-1 rounded-lg border border-border bg-secondary/40 p-0.5 text-[11px]"
            >
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'desktop'"
                :class="
                  cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium',
                    previewTab === 'desktop'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'desktop'"
              >
                <Monitor class="size-3" aria-hidden="true" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'mobile'"
                :class="
                  cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium',
                    previewTab === 'mobile'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'mobile'"
              >
                <Smartphone class="size-3" aria-hidden="true" />
                <span>Mobile</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'text'"
                :class="
                  cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium',
                    previewTab === 'text'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'text'"
              >
                <FileText class="size-3" aria-hidden="true" />
                <span>Plain Text</span>
              </button>
            </div>
          </div>

          <ConsoleEmptyState
            v-if="!previewHtml"
            title="Select a recipient to preview"
            description="Pick a consumer user or host organization on the left to resolve live variables and render the exact email."
          >
            <template #icon><Mail class="size-6" aria-hidden="true" /></template>
          </ConsoleEmptyState>

          <template v-else>
            <div class="space-y-1 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs">
              <p class="truncate">
                <span class="font-medium text-muted-foreground">To:</span>
                <span class="ml-1 font-mono text-foreground">{{ selectedRecipient?.email }}</span>
              </p>
              <p class="truncate">
                <span class="font-medium text-muted-foreground">Subject:</span>
                <span class="ml-1 font-semibold text-foreground">{{ previewSubject }}</span>
              </p>
            </div>

            <iframe
              v-if="previewTab === 'desktop'"
              sandbox=""
              :srcdoc="previewHtml"
              title="Recipient email desktop preview"
              class="h-[560px] w-full rounded-xl border border-border bg-white"
            />

            <div
              v-else-if="previewTab === 'mobile'"
              class="mx-auto w-full max-w-[375px] rounded-2xl border-2 border-border bg-secondary/40 p-2"
            >
              <iframe
                sandbox=""
                :srcdoc="previewHtml"
                title="Recipient email mobile preview"
                class="h-[560px] w-full rounded-xl border border-border bg-white"
              />
            </div>

            <pre
              v-else
              class="h-[560px] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-4 font-mono text-xs leading-relaxed text-foreground"
            >{{ previewText }}</pre>
          </template>
        </UiCard>
      </div>
    </div>
  </ConsoleSuperAdminGuard>
</template>
