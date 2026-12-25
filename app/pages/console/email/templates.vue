<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  ConsoleEmailTemplateItemDto,
  ConsoleEmailTemplateKey,
} from "@dropnote/contracts";
import { Eye, FileCode2, RefreshCw, RotateCcw } from "lucide-vue-next";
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

const loading = ref(true);
const busy = ref(false);
const templates = ref<ConsoleEmailTemplateItemDto[]>([]);
const selectedKey = ref<ConsoleEmailTemplateKey>("otp_login");

const subject = ref("");
const eyebrow = ref("");
const heading = ref("");
const bodyText = ref("");
const footerNote = ref("");
const previewSubject = ref("");
const previewHtml = ref("");

const selected = computed(() =>
  templates.value.find((t) => t.key === selectedKey.value) ?? null,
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
      footerNote: footerNote.value.trim() || null,
    });
    previewSubject.value = res.subject;
    previewHtml.value = res.html;
    toast.success("Preview updated.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Template preview failed."));
  } finally {
    busy.value = false;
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
      footerNote: footerNote.value.trim() || null,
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
            <p class="text-xs text-muted-foreground">{{ selected.description }}</p>

            <div class="space-y-1 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-[11px]">
              <p v-if="selected.requiredTokens.length > 0">
                <span class="font-semibold text-foreground">Required:</span>
                <code v-for="tk in selected.requiredTokens" :key="tk" class="ml-1 rounded bg-background px-1.5 py-0.5 font-mono text-primary">&#123;&#123;{{ tk }}&#125;&#125;</code>
              </p>
              <p>
                <span class="font-semibold text-foreground">Allowed:</span>
                <code v-for="tk in selected.allowedTokens" :key="tk" class="ml-1 rounded bg-background px-1.5 py-0.5 font-mono text-muted-foreground">&#123;&#123;{{ tk }}&#125;&#125;</code>
              </p>
              <p v-if="selected.forbiddenTokens.length > 0" class="text-destructive">
                <span class="font-semibold">Forbidden (privacy):</span>
                <code v-for="tk in selected.forbiddenTokens" :key="tk" class="ml-1 rounded bg-background px-1.5 py-0.5 font-mono">&#123;&#123;{{ tk }}&#125;&#125;</code>
              </p>
            </div>

            <UiInput v-model="subject" label="Subject" :maxlength="160" required />

            <div class="grid gap-3 sm:grid-cols-2">
              <UiInput v-model="eyebrow" label="Eyebrow" :maxlength="60" required />
              <UiInput v-model="heading" label="Heading" :maxlength="120" required />
            </div>

            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">
                Body text (separate paragraphs with a blank line)
              </label>
              <textarea
                v-model="bodyText"
                rows="8"
                required
                maxlength="4000"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground outline-none focus:border-ring"
              />
            </div>

            <UiInput v-model="footerNote" label="Footer note (optional)" :maxlength="300" />

            <p v-if="selected.updatedByEmail && selected.updatedAt" class="text-[11px] text-muted-foreground">
              Last edited by {{ selected.updatedByEmail }} · {{ timeAgo(Date.parse(selected.updatedAt)) }}
            </p>

            <div class="flex flex-wrap gap-2 pt-1">
              <UiButton type="button" variant="secondary" size="sm" :loading="busy" @click="previewTemplate">
                <Eye class="size-3.5" aria-hidden="true" />
                <span>Preview</span>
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

          <div class="space-y-2">
            <div class="rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs">
              <span class="font-medium text-muted-foreground">Preview subject:</span>
              <span class="ml-1 font-semibold text-foreground">{{ previewSubject }}</span>
            </div>
            <iframe
              sandbox=""
              :srcdoc="previewHtml"
              title="Email template preview"
              class="h-[500px] w-full rounded-xl border border-border bg-white"
            />
          </div>
        </div>
      </UiCard>
    </div>
  </ConsoleSuperAdminGuard>
</template>
