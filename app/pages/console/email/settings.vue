<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  ConsoleEmailSettingItemDto,
  ConsoleEmailSettingKey,
  ConsoleEmailSettingsGetOutput,
  ConsoleEmailSettingsTestOutput,
} from "@dropnote/contracts";
import { AlertTriangle, CheckCircle2, Mail, RefreshCw, RotateCcw, Send, ShieldCheck } from "lucide-vue-next";
import { UiAlert, UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "SMTP & Delivery — DropNote Console", robots: "noindex" });

const loading = ref(true);
const saving = ref(false);
const testing = ref(false);
const resetting = ref(false);

const settingsState = ref<ConsoleEmailSettingsGetOutput | null>(null);
const testResult = ref<ConsoleEmailSettingsTestOutput | null>(null);

const provider = ref<"" | "smtp" | "console">("");
const smtpHost = ref("");
const smtpPort = ref<string>("");
const smtpSecure = ref<"auto" | "true" | "false">("auto");
const smtpUser = ref("");
const smtpPass = ref("");
const emailFrom = ref("");
const emailReplyTo = ref("");
const emailAuditBcc = ref("");
const safetyAppealEmail = ref("");

const itemMap = computed(() => {
  const map = new Map<ConsoleEmailSettingKey, ConsoleEmailSettingItemDto>();
  for (const item of settingsState.value?.items ?? []) {
    map.set(item.key, item);
  }
  return map;
});

function itemFor(key: ConsoleEmailSettingKey): ConsoleEmailSettingItemDto | undefined {
  return itemMap.value.get(key);
}

function hydrate(data: ConsoleEmailSettingsGetOutput) {
  settingsState.value = data;
  const get = (k: ConsoleEmailSettingKey) => itemFor(k)?.value ?? "";
  const p = get("provider");
  provider.value = p === "smtp" || p === "console" ? p : "";
  smtpHost.value = get("smtp_host");
  smtpPort.value = get("smtp_port");
  const sec = get("smtp_secure").toLowerCase();
  smtpSecure.value = sec === "true" ? "true" : sec === "false" ? "false" : "auto";
  smtpUser.value = get("smtp_user");
  smtpPass.value = "";
  emailFrom.value = get("email_from");
  emailReplyTo.value = get("email_reply_to");
  emailAuditBcc.value = get("email_audit_bcc");
  safetyAppealEmail.value = get("safety_appeal_email");
}

function buildPayload() {
  const portNum = smtpPort.value.trim() ? Number.parseInt(smtpPort.value.trim(), 10) : null;
  return {
    provider: provider.value,
    smtpHost: smtpHost.value.trim(),
    smtpPort: portNum && Number.isFinite(portNum) ? portNum : null,
    smtpSecure:
      smtpSecure.value === "auto" ? null : smtpSecure.value === "true",
    smtpUser: smtpUser.value.trim(),
    ...(smtpPass.value.length > 0 ? { smtpPass: smtpPass.value } : {}),
    emailFrom: emailFrom.value.trim(),
    emailReplyTo: emailReplyTo.value.trim(),
    emailAuditBcc: emailAuditBcc.value.trim(),
    safetyAppealEmail: safetyAppealEmail.value.trim(),
  };
}

async function loadSettings() {
  loading.value = true;
  try {
    const data = await apiClient.console.getEmailSettings();
    hydrate(data);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load email settings."));
  } finally {
    loading.value = false;
  }
}

async function saveSettings() {
  if (saving.value) return;
  saving.value = true;
  testResult.value = null;
  try {
    const res = await apiClient.console.updateEmailSettings(buildPayload());
    hydrate(res.settings);
    toast.success("Email & SMTP settings saved. Nodes pick up changes within 30s.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save email settings."));
  } finally {
    saving.value = false;
  }
}

async function runTest(sendTestEmail: boolean) {
  if (testing.value) return;
  testing.value = true;
  testResult.value = null;
  try {
    const res = await apiClient.console.testEmailSettings({
      ...buildPayload(),
      sendTestEmail,
    });
    testResult.value = res;
    if (res.ok) toast.success(res.detail);
    else toast.error(res.detail);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "SMTP test failed."));
  } finally {
    testing.value = false;
  }
}

async function resetKeys(keys?: ConsoleEmailSettingKey[]) {
  if (resetting.value) return;
  resetting.value = true;
  testResult.value = null;
  try {
    const res = await apiClient.console.resetEmailSettings(keys ? { keys } : {});
    hydrate(res.settings);
    toast.success(keys ? "Override cleared — reverted to runtime env." : "All email settings reset to env defaults.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not reset email settings."));
  } finally {
    resetting.value = false;
  }
}

onMounted(() => {
  void loadSettings();
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="SMTP & Delivery Settings"
        description="Manage outbound email delivery stored in PostgreSQL across all server nodes. All other runtime secrets remain in environment variables."
      >
        <template #actions>
          <ConsoleStatusBadge
            v-if="settingsState"
            :status="settingsState.effectiveProvider"
            :label="`Active: ${settingsState.effectiveProvider.toUpperCase()}`"
          />
          <UiButton variant="secondary" size="sm" :loading="loading" @click="loadSettings">
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <UiAlert v-if="settingsState && !settingsState.encryptionKeyConfigured" tone="warning">
        <template #icon>
          <AlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        </template>
        <p>
          <strong>SETTINGS_ENCRYPTION_KEY</strong> is not set in the runtime environment. In production, storing a new SMTP password in the database is blocked until a 32-byte key is configured.
        </p>
      </UiAlert>

      <UiAlert
        v-if="testResult"
        :tone="testResult.ok ? 'success' : 'destructive'"
      >
        <template #icon>
          <CheckCircle2 v-if="testResult.ok" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <AlertTriangle v-else class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        </template>
        <div class="space-y-0.5">
          <p class="font-semibold">{{ testResult.ok ? "Verification succeeded" : "Verification failed" }} ({{ testResult.provider.toUpperCase() }})</p>
          <p>{{ testResult.detail }}</p>
          <p v-if="testResult.messageId" class="font-mono text-[10px] opacity-80">Message-ID: {{ testResult.messageId }}</p>
        </div>
      </UiAlert>

      <form class="space-y-5" @submit.prevent="saveSettings">
        <UiCard class="space-y-4">
          <div class="flex items-center gap-2 border-b border-border pb-3">
            <Mail class="size-4 text-primary" aria-hidden="true" />
            <h2 class="font-display text-sm font-bold text-foreground">Outbound SMTP Relay</h2>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">Delivery Mode</label>
                <div class="flex items-center gap-1">
                  <ConsoleStatusBadge v-if="itemFor('provider')" :status="itemFor('provider')!.source" />
                  <button
                    v-if="itemFor('provider')?.source === 'db'"
                    type="button"
                    class="text-[10px] text-muted-foreground hover:text-destructive"
                    @click="resetKeys(['provider'])"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <select
                v-model="provider"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
              >
                <option value="">Auto (SMTP when host is set)</option>
                <option value="smtp">SMTP Relay</option>
                <option value="console">Console Log Only</option>
              </select>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">SMTP Host</label>
                <div class="flex items-center gap-1">
                  <ConsoleStatusBadge v-if="itemFor('smtp_host')" :status="itemFor('smtp_host')!.source" />
                  <button
                    v-if="itemFor('smtp_host')?.source === 'db'"
                    type="button"
                    class="text-[10px] text-muted-foreground hover:text-destructive"
                    @click="resetKeys(['smtp_host'])"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <UiInput v-model="smtpHost" placeholder="smtp-relay.brevo.com" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">SMTP Port</label>
                <ConsoleStatusBadge v-if="itemFor('smtp_port')" :status="itemFor('smtp_port')!.source" />
              </div>
              <UiInput v-model="smtpPort" type="number" placeholder="587" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">Implicit TLS</label>
                <ConsoleStatusBadge v-if="itemFor('smtp_secure')" :status="itemFor('smtp_secure')!.source" />
              </div>
              <select
                v-model="smtpSecure"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
              >
                <option value="auto">Auto (465 TLS / 587 STARTTLS)</option>
                <option value="true">Always Implicit TLS</option>
                <option value="false">STARTTLS / Plain</option>
              </select>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">SMTP Username</label>
                <ConsoleStatusBadge v-if="itemFor('smtp_user')" :status="itemFor('smtp_user')!.source" />
              </div>
              <UiInput v-model="smtpUser" placeholder="info@dropnote.ch" autocomplete="off" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">SMTP Password / API Key (Write-only)</label>
                <div class="flex items-center gap-1">
                  <ConsoleStatusBadge v-if="itemFor('smtp_pass')" :status="itemFor('smtp_pass')!.source" />
                  <button
                    v-if="itemFor('smtp_pass')?.source === 'db'"
                    type="button"
                    class="text-[10px] text-muted-foreground hover:text-destructive"
                    @click="resetKeys(['smtp_pass'])"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <UiInput
                v-model="smtpPass"
                type="password"
                autocomplete="new-password"
                :placeholder="
                  itemFor('smtp_pass')?.hasValue
                    ? `Stored (${itemFor('smtp_pass')?.maskedPreview}) — leave blank to keep`
                    : 'Enter SMTP password or relay API key'
                "
              />
            </div>
          </div>
        </UiCard>

        <UiCard class="space-y-4">
          <div class="flex items-center gap-2 border-b border-border pb-3">
            <ShieldCheck class="size-4 text-primary" aria-hidden="true" />
            <h2 class="font-display text-sm font-bold text-foreground">Sender &amp; Safety Defaults</h2>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">From Header</label>
                <ConsoleStatusBadge v-if="itemFor('email_from')" :status="itemFor('email_from')!.source" />
              </div>
              <UiInput v-model="emailFrom" placeholder="DropNote <info@dropnote.ch>" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">Reply-To Address</label>
                <ConsoleStatusBadge v-if="itemFor('email_reply_to')" :status="itemFor('email_reply_to')!.source" />
              </div>
              <UiInput v-model="emailReplyTo" placeholder="info@dropnote.ch" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">Audit BCC (Non-OTP only)</label>
                <ConsoleStatusBadge v-if="itemFor('email_audit_bcc')" :status="itemFor('email_audit_bcc')!.source" />
              </div>
              <UiInput v-model="emailAuditBcc" placeholder="Leave blank on Brevo/Resend" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-medium text-muted-foreground">Safety Appeal Email</label>
                <ConsoleStatusBadge v-if="itemFor('safety_appeal_email')" :status="itemFor('safety_appeal_email')!.source" />
              </div>
              <UiInput v-model="safetyAppealEmail" placeholder="safety@dropnote.ch" />
            </div>
          </div>

          <p v-if="itemFor('smtp_host')?.updatedByEmail && itemFor('smtp_host')?.updatedAt" class="text-[11px] text-muted-foreground">
            Last DB override by {{ itemFor('smtp_host')!.updatedByEmail }} · {{ timeAgo(Date.parse(itemFor('smtp_host')!.updatedAt!)) }}
          </p>
        </UiCard>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <UiButton
            type="button"
            variant="outline"
            size="sm"
            :loading="resetting"
            @click="resetKeys()"
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
            <span>Reset All to Env</span>
          </UiButton>

          <div class="flex flex-wrap gap-2">
            <UiButton
              type="button"
              variant="secondary"
              size="sm"
              :loading="testing"
              @click="runTest(false)"
            >
              <span>Verify SMTP</span>
            </UiButton>
            <UiButton
              type="button"
              variant="outline"
              size="sm"
              :loading="testing"
              @click="runTest(true)"
            >
              <Send class="size-3.5" aria-hidden="true" />
              <span>Send Test Email to Me</span>
            </UiButton>
            <UiButton type="submit" variant="primary" size="sm" :loading="saving">
              Save Changes
            </UiButton>
          </div>
        </div>
      </form>
    </div>
  </ConsoleSuperAdminGuard>
</template>
