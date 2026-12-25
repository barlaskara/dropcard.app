<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import type {
  ConsoleEmailTemplateItemDto,
  ConsoleEmailTemplateKey,
} from "@dropnote/contracts";
import {
  Eye,
  FileCode2,
  FileText,
  GitCompareArrows,
  Monitor,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
} from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Email Templates — DropNote Console", robots: "noindex" });

type PreviewTab = "desktop" | "mobile" | "text" | "diff";

const loading = ref(true);
const busy = ref(false);
const testSending = ref(false);
const templates = ref<ConsoleEmailTemplateItemDto[]>([]);
const selectedKey = ref<ConsoleEmailTemplateKey>("otp_login");

const subject = ref("");
const eyebrow = ref("");
const heading = ref("");
const bodyText = ref("");
const footerNote = ref("");
const previewSubject = ref("");
const previewHtml = ref("");
const previewText = ref("");
const previewTab = ref<PreviewTab>("desktop");
const lastTestResult = ref<{
  sentTo: string;
  provider: string;
  messageId: string | null;
} | null>(null);

const bodyTextareaRef = ref<HTMLTextAreaElement | null>(null);
const lastFocusedField = ref<"subject" | "bodyText">("bodyText");

const selected = computed(() =>
  templates.value.find((t) => t.key === selectedKey.value) ?? null,
);

const normalizedFooterDraft = computed(() => footerNote.value.trim() || null);

const hasUnsavedChanges = computed(() => {
  const tpl = selected.value;
  if (!tpl) return false;
  return (
    subject.value !== tpl.subject ||
    eyebrow.value !== tpl.eyebrow ||
    heading.value !== tpl.heading ||
    bodyText.value !== tpl.bodyText ||
    normalizedFooterDraft.value !== (tpl.footerNote ?? null)
  );
});

const diffEntries = computed(() => {
  const tpl = selected.value;
  if (!tpl) return [];
  const rows = [
    { label: "Subject", defaultValue: tpl.defaults.subject, draftValue: subject.value },
    { label: "Eyebrow", defaultValue: tpl.defaults.eyebrow, draftValue: eyebrow.value },
    { label: "Heading", defaultValue: tpl.defaults.heading, draftValue: heading.value },
    { label: "Body text", defaultValue: tpl.defaults.bodyText, draftValue: bodyText.value },
    {
      label: "Footer note",
      defaultValue: tpl.defaults.footerNote ?? "",
      draftValue: normalizedFooterDraft.value ?? "",
    },
  ];
  return rows.map((row) => ({
    ...row,
    changed: row.defaultValue !== row.draftValue,
  }));
});

const changedFieldCount = computed(
  () => diffEntries.value.filter((entry) => entry.changed).length,
);

function selectTemplate(key: ConsoleEmailTemplateKey) {
  selectedKey.value = key;
  const tpl = templates.value.find((t) => t.key === key);
  if (!tpl) return;
  subject.value = tpl.subject;
  eyebrow.value = tpl.eyebrow;
  heading.value = tpl.heading;
  bodyText.value = tpl.bodyText;
  footerNote.value = tpl.footerNote ?? "";
  previewSubject.value = tpl.previewSubject;
  previewHtml.value = tpl.previewHtml;
  previewText.value = tpl.previewText;
  lastTestResult.value = null;
}

async function insertToken(token: string) {
  const snippet = `{{${token}}}`;
  if (lastFocusedField.value === "subject") {
    const needsSpace = subject.value.length > 0 && !/\s$/.test(subject.value);
    subject.value = `${subject.value}${needsSpace ? " " : ""}${snippet}`;
    return;
  }

  const el = bodyTextareaRef.value;
  if (!el) {
    const needsSpace = bodyText.value.length > 0 && !/\s$/.test(bodyText.value);
    bodyText.value = `${bodyText.value}${needsSpace ? " " : ""}${snippet}`;
    return;
  }

  const start = el.selectionStart ?? bodyText.value.length;
  const end = el.selectionEnd ?? start;
  bodyText.value =
    bodyText.value.slice(0, start) + snippet + bodyText.value.slice(end);
  const nextPos = start + snippet.length;
  await nextTick();
  el.focus();
  el.setSelectionRange(nextPos, nextPos);
}

function onPickInsertToken(event: Event) {
  const select = event.target as HTMLSelectElement | null;
  const token = select?.value?.trim();
  if (!token) return;
  void insertToken(token);
  if (select) select.value = "";
}

async function loadTemplates() {
  loading.value = true;
  try {
    const res = await apiClient.console.listEmailTemplates();
    templates.value = res.templates;
    const exists = res.templates.some((t) => t.key === selectedKey.value);
    const target = exists ? selectedKey.value : res.templates[0]?.key;
    if (target) selectTemplate(target);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load email templates."));
  } finally {
    loading.value = false;
  }
}

async function previewTemplate() {
  if (busy.value) return;
  busy.value = true;
  try {
    const res = await apiClient.console.previewEmailTemplate({
      key: selectedKey.value,
      subject: subject.value,
      eyebrow: eyebrow.value,
      heading: heading.value,
      bodyText: bodyText.value,
      footerNote: normalizedFooterDraft.value,
    });
    previewSubject.value = res.subject;
    previewHtml.value = res.html;
    previewText.value = res.text;
    toast.success("Preview updated.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Template preview failed."));
  } finally {
    busy.value = false;
  }
}

async function sendTestEmail() {
  if (testSending.value || busy.value) return;
  testSending.value = true;
  lastTestResult.value = null;
  try {
    const res = await apiClient.console.testSendEmailTemplate({
      key: selectedKey.value,
      subject: subject.value,
      eyebrow: eyebrow.value,
      heading: heading.value,
      bodyText: bodyText.value,
      footerNote: normalizedFooterDraft.value,
    });
    lastTestResult.value = {
      sentTo: res.sentTo,
      provider: res.provider,
      messageId: res.messageId,
    };
    toast.success(`Test email sent to ${res.sentTo}`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send test email."));
  } finally {
    testSending.value = false;
  }
}

async function saveTemplate() {
  if (busy.value) return;
  busy.value = true;
  try {
    const res = await apiClient.console.updateEmailTemplate({
      key: selectedKey.value,
      subject: subject.value,
      eyebrow: eyebrow.value,
      heading: heading.value,
      bodyText: bodyText.value,
      footerNote: normalizedFooterDraft.value,
    });
    templates.value = templates.value.map((t) =>
      t.key === res.template.key ? res.template : t,
    );
    selectTemplate(res.template.key);
    toast.success(`Saved "${res.template.label}" template.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save email template."));
  } finally {
    busy.value = false;
  }
}

async function resetTemplate() {
  if (busy.value) return;
  busy.value = true;
  try {
    const res = await apiClient.console.resetEmailTemplate({ key: selectedKey.value });
    templates.value = templates.value.map((t) =>
      t.key === res.template.key ? res.template : t,
    );
    selectTemplate(res.template.key);
    toast.success(`Reset "${res.template.label}" to built-in default.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not reset template."));
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void loadTemplates();
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="Email Templates"
        description="Edit structured transactional and reminder copy safely. HTML is escaped automatically, placeholders are validated, and built-in templates remain the fallback."
      >
        <template #actions>
          <NuxtLink
            v-if="selected && selected.key !== 'otp_login'"
            :to="{
              path: '/console/email/send',
              query: { templateKey: selected.key },
            }"
          >
            <UiButton variant="outline" size="sm">
              <Send class="size-3.5" aria-hidden="true" />
              <span>Send to a Recipient</span>
            </UiButton>
          </NuxtLink>
          <UiButton variant="secondary" size="sm" :loading="loading" @click="loadTemplates">
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <ConsoleEmptyState
        v-if="!loading && templates.length === 0"
        title="No email templates loaded"
        description="Apply Migration 11 to persist template overrides."
      >
        <template #icon><FileCode2 class="size-6" aria-hidden="true" /></template>
      </ConsoleEmptyState>

      <UiCard v-else class="space-y-4">
        <div class="flex flex-wrap gap-1.5 border-b border-border pb-3">
          <button
            v-for="tpl in templates"
            :key="tpl.key"
            type="button"
            :class="
              cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium',
                selectedKey === tpl.key
                  ? 'border-primary bg-accent text-accent-foreground font-semibold'
                  : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
              )
            "
            @click="selectTemplate(tpl.key)"
          >
            <span>{{ tpl.label }}</span>
            <ConsoleStatusBadge :status="tpl.isCustomized ? 'custom' : 'default'" />
          </button>
        </div>

        <div v-if="selected" class="grid gap-5 lg:grid-cols-2">
          <form class="space-y-3 text-xs" @submit.prevent="saveTemplate">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs text-muted-foreground">{{ selected.description }}</p>
              <span
                v-if="hasUnsavedChanges"
                class="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
              >
                Unsaved draft
              </span>
            </div>

            <div class="space-y-2 rounded-xl border border-border bg-secondary/40 px-3 py-2.5 text-[11px]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-[10px] font-semibold uppercase tracking-wide text-foreground">
                  Dynamic Variables (Auto-Filled When Sent)
                </p>
                <span
                  v-if="selected.key === 'otp_login'"
                  class="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  Built-in for Admin Console · Auto-sent only
                </span>
              </div>
              <p class="text-[11px] leading-relaxed text-muted-foreground">
                Placeholders like <code class="rounded bg-background px-1 font-mono">&#123;&#123;...&#125;&#125;</code> are automatically replaced with each recipient's live values when sent. Click any variable to insert it into <strong>{{ lastFocusedField === 'subject' ? 'Subject' : 'Body' }}</strong>.
              </p>
              <div class="grid gap-1.5 sm:grid-cols-2">
                <button
                  v-for="meta in selected.tokenMeta"
                  :key="meta.token"
                  type="button"
                  :title="`Click to insert {{${meta.token}}} into ${lastFocusedField === 'subject' ? 'Subject' : 'Body'}`"
                  :class="
                    cn(
                      'flex flex-col items-start gap-0.5 rounded-lg border bg-background px-2.5 py-2 text-left hover:border-primary/50',
                      meta.required ? 'border-primary/35' : 'border-border',
                    )
                  "
                  @click="insertToken(meta.token)"
                >
                  <div class="flex w-full items-center justify-between gap-1">
                    <code class="font-mono text-[11px] font-semibold text-primary">&#123;&#123;{{ meta.token }}&#125;&#125;</code>
                    <span
                      v-if="meta.required"
                      class="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary"
                    >
                      Required
                    </span>
                  </div>
                  <span class="text-[10px] font-semibold text-foreground">{{ meta.label }}</span>
                  <span class="text-[10px] leading-snug text-muted-foreground">{{ meta.description }}</span>
                  <span v-if="meta.sampleValue" class="truncate text-[10px] text-muted-foreground/80">
                    e.g. <code class="font-mono">{{ meta.sampleValue }}</code>
                  </span>
                </button>
              </div>
              <div v-if="selected.forbiddenTokens.length > 0" class="flex flex-wrap items-center gap-1 pt-1 text-destructive">
                <span class="font-semibold">Forbidden (peer-blind privacy):</span>
                <code
                  v-for="tk in selected.forbiddenTokens"
                  :key="tk"
                  class="rounded border border-destructive/20 bg-background px-1.5 py-0.5 font-mono"
                >
                  &#123;&#123;{{ tk }}&#125;&#125;
                </code>
              </div>
            </div>

            <div @focusin="lastFocusedField = 'subject'">
              <UiInput v-model="subject" label="Subject" :maxlength="160" required />
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <UiInput v-model="eyebrow" label="Eyebrow" :maxlength="60" required />
              <UiInput v-model="heading" label="Heading" :maxlength="120" required />
            </div>

            <div class="space-y-1">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="block text-[11px] font-medium text-muted-foreground" for="tpl-body-textarea">
                  Body text (blank line = new paragraph, "- " = bullet list)
                </label>
                <select
                  aria-label="Insert dynamic variable"
                  class="h-7 rounded-lg border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-ring"
                  @change="onPickInsertToken"
                >
                  <option value="">Insert variable…</option>
                  <option v-for="meta in selected.tokenMeta" :key="meta.token" :value="meta.token">
                    &#123;&#123;{{ meta.token }}&#125;&#125; — {{ meta.label }}
                  </option>
                </select>
              </div>
              <textarea
                id="tpl-body-textarea"
                ref="bodyTextareaRef"
                v-model="bodyText"
                rows="9"
                required
                maxlength="4000"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground outline-none focus:border-ring"
                @focus="lastFocusedField = 'bodyText'"
              />
            </div>

            <UiInput v-model="footerNote" label="Footer note (optional)" :maxlength="300" />

            <p v-if="selected.updatedByEmail && selected.updatedAt" class="text-[11px] text-muted-foreground">
              Last edited by {{ selected.updatedByEmail }} · {{ timeAgo(Date.parse(selected.updatedAt)) }}
            </p>

            <div
              v-if="lastTestResult"
              class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300"
            >
              Test email sent to <strong>{{ lastTestResult.sentTo }}</strong> via
              <code class="font-mono">{{ lastTestResult.provider }}</code>
              <template v-if="lastTestResult.messageId">
                · Message ID: <code class="font-mono">{{ lastTestResult.messageId }}</code>
              </template>
            </div>

            <div class="flex flex-wrap gap-2 pt-1">
              <UiButton type="button" variant="secondary" size="sm" :loading="busy" @click="previewTemplate">
                <Eye class="size-3.5" aria-hidden="true" />
                <span>Preview</span>
              </UiButton>
              <UiButton
                type="button"
                variant="secondary"
                size="sm"
                :loading="testSending"
                :disabled="busy"
                @click="sendTestEmail"
              >
                <Send class="size-3.5" aria-hidden="true" />
                <span>Send Test to Me</span>
              </UiButton>
              <UiButton type="submit" variant="primary" size="sm" :loading="busy">
                Save Template
              </UiButton>
              <UiButton
                v-if="selected.isCustomized"
                type="button"
                variant="outline"
                size="sm"
                :loading="busy"
                class="text-destructive"
                @click="resetTemplate"
              >
                <RotateCcw class="size-3.5" aria-hidden="true" />
                <span>Reset to Default</span>
              </UiButton>
            </div>
          </form>

          <div class="space-y-2.5">
            <div class="rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs">
              <span class="font-medium text-muted-foreground">Preview subject:</span>
              <span class="ml-1 font-semibold text-foreground">{{ previewSubject }}</span>
            </div>

            <div
              role="tablist"
              aria-label="Preview mode"
              class="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-secondary/40 p-1 text-[11px]"
            >
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'desktop'"
                :class="
                  cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium',
                    previewTab === 'desktop'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'desktop'"
              >
                <Monitor class="size-3.5" aria-hidden="true" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'mobile'"
                :class="
                  cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium',
                    previewTab === 'mobile'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'mobile'"
              >
                <Smartphone class="size-3.5" aria-hidden="true" />
                <span>Mobile</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'text'"
                :class="
                  cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium',
                    previewTab === 'text'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'text'"
              >
                <FileText class="size-3.5" aria-hidden="true" />
                <span>Plain Text</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="previewTab === 'diff'"
                :class="
                  cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium',
                    previewTab === 'diff'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="previewTab = 'diff'"
              >
                <GitCompareArrows class="size-3.5" aria-hidden="true" />
                <span>Diff vs. Default</span>
                <span
                  v-if="changedFieldCount > 0"
                  class="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary"
                >
                  {{ changedFieldCount }}
                </span>
              </button>
            </div>

            <iframe
              v-if="previewTab === 'desktop'"
              sandbox=""
              :srcdoc="previewHtml"
              title="Email template desktop preview"
              class="h-[520px] w-full rounded-xl border border-border bg-white"
            />

            <div
              v-else-if="previewTab === 'mobile'"
              class="mx-auto w-full max-w-[375px] rounded-2xl border-2 border-border bg-secondary/40 p-2"
            >
              <iframe
                sandbox=""
                :srcdoc="previewHtml"
                title="Email template mobile preview"
                class="h-[520px] w-full rounded-xl border border-border bg-white"
              />
            </div>

            <pre
              v-else-if="previewTab === 'text'"
              class="h-[520px] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-4 font-mono text-xs leading-relaxed text-foreground"
            >{{ previewText }}</pre>

            <div v-else class="h-[520px] space-y-3 overflow-auto rounded-xl border border-border bg-background p-4">
              <div class="flex items-center justify-between gap-2">
                <p class="text-xs font-semibold text-foreground">
                  {{
                    changedFieldCount === 0
                      ? 'Matches built-in default'
                      : `${changedFieldCount} field${changedFieldCount === 1 ? '' : 's'} differ from built-in default`
                  }}
                </p>
                <ConsoleStatusBadge :status="changedFieldCount === 0 ? 'default' : 'custom'" />
              </div>

              <div
                v-for="entry in diffEntries"
                :key="entry.label"
                :class="
                  cn(
                    'space-y-2 rounded-xl border p-3 text-[11px]',
                    entry.changed ? 'border-primary/30 bg-accent/20' : 'border-border bg-card',
                  )
                "
              >
                <div class="flex items-center justify-between">
                  <span class="font-semibold text-foreground">{{ entry.label }}</span>
                  <span
                    :class="
                      entry.changed
                        ? 'font-semibold text-primary'
                        : 'text-muted-foreground'
                    "
                  >
                    {{ entry.changed ? 'Modified' : 'Unchanged' }}
                  </span>
                </div>
                <div v-if="entry.changed" class="grid gap-2 sm:grid-cols-2">
                  <div class="space-y-1">
                    <p class="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Built-in Default
                    </p>
                    <pre class="whitespace-pre-wrap rounded-lg border border-border bg-secondary/40 p-2 font-mono text-[11px] text-muted-foreground">{{ entry.defaultValue || '(empty)' }}</pre>
                  </div>
                  <div class="space-y-1">
                    <p class="text-[10px] font-semibold uppercase tracking-wide text-primary">
                      Current Draft
                    </p>
                    <pre class="whitespace-pre-wrap rounded-lg border border-primary/30 bg-background p-2 font-mono text-[11px] text-foreground">{{ entry.draftValue || '(empty)' }}</pre>
                  </div>
                </div>
                <pre
                  v-else
                  class="whitespace-pre-wrap font-mono text-[11px] text-muted-foreground"
                >{{ entry.defaultValue || '(empty)' }}</pre>
              </div>
            </div>
          </div>
        </div>
      </UiCard>
    </div>
  </ConsoleSuperAdminGuard>
</template>
