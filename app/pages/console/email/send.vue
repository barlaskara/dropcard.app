<script setup lang="ts">
import { ref } from "vue";
import type { ConsoleSendEmailTemplateKey } from "@dropnote/contracts";
import { Send } from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Send Email — DropNote Console", robots: "noindex" });

const route = useRoute();

const targetType = ref<"user" | "host_org">(
  route.query.targetType === "host_org" ? "host_org" : "user",
);
const targetId = ref(typeof route.query.targetId === "string" ? route.query.targetId : "");
const templateKey = ref<ConsoleSendEmailTemplateKey>(
  route.query.templateKey === "host_followup" ||
    route.query.templateKey === "enforcement_notice" ||
    route.query.templateKey === "admin_notice"
    ? route.query.templateKey
    : targetType.value === "host_org"
      ? "host_followup"
      : "admin_notice",
);
const subject = ref(typeof route.query.subject === "string" ? route.query.subject : "");
const message = ref("");
const reason = ref("");
const sending = ref(false);

async function submitEmail() {
  if (sending.value) return;
  if (!targetId.value.trim() || message.value.trim().length < 5) {
    toast.error("Provide a valid target UUID and a message (at least 5 characters).");
    return;
  }
  sending.value = true;
  try {
    const res = await apiClient.console.sendEmail({
      targetType: templateKey.value === "host_followup" ? "host_org" : targetType.value,
      targetId: targetId.value.trim(),
      templateKey: templateKey.value,
      subject: subject.value.trim() || undefined,
      message: message.value.trim(),
      reason: reason.value.trim() || undefined,
    });
    toast.success(
      res.messageId ? `Email sent (${res.messageId.slice(0, 18)}…)` : "Email sent.",
    );
    message.value = "";
    reason.value = "";
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send email."));
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="max-w-2xl space-y-5">
      <ConsolePageHeader
        title="Send On-Demand Email"
        description="Send a templated email via the active delivery provider. Only metadata (template and message ID) is recorded in the audit log — email bodies are never stored in PostgreSQL."
      />

      <UiCard>
        <form class="space-y-4 text-xs" @submit.prevent="submitEmail">
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Target type</label>
              <select
                v-model="targetType"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
              >
                <option value="user">Consumer user</option>
                <option value="host_org">Host organization</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Template</label>
              <select
                v-model="templateKey"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
              >
                <option value="admin_notice">General notice</option>
                <option value="host_followup">Host follow-up</option>
                <option value="enforcement_notice">Safety enforcement notice</option>
              </select>
            </div>
          </div>

          <UiInput
            v-model="targetId"
            label="Target UUID"
            placeholder="00000000-0000-0000-0000-000000000000"
            input-class="font-mono"
            required
          />

          <UiInput
            v-if="templateKey !== 'enforcement_notice'"
            v-model="subject"
            label="Subject (optional)"
            placeholder="Notice from DropNote"
            :maxlength="140"
          />

          <div class="space-y-1">
            <label class="block text-[11px] font-medium text-muted-foreground">Message</label>
            <textarea
              v-model="message"
              rows="6"
              required
              maxlength="2000"
              placeholder="Write a clear plain-text message. HTML is escaped automatically."
              class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring"
            />
          </div>

          <UiInput
            v-model="reason"
            label="Audit reason (optional)"
            placeholder="e.g. Support ticket #42"
            :maxlength="200"
          />

          <div class="flex justify-end">
            <UiButton type="submit" variant="primary" size="sm" :loading="sending">
              <Send class="size-3.5" aria-hidden="true" />
              <span>Send Email</span>
            </UiButton>
          </div>
        </form>
      </UiCard>
    </div>
  </ConsoleSuperAdminGuard>
</template>
