<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { AuthPasskeySummaryDto } from "@dropnote/contracts";
import { UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { isWebAuthnPasskeySupported } from "~/adapters/web/authClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";
import PasskeyListManager from "~/components/auth/PasskeyListManager.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "My Passkeys — DropNote Console", robots: "noindex" });

const { admin, updatePasskeyCount } = useConsoleSession();
const passkeys = ref<AuthPasskeySummaryDto[]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref<string | null>(null);
const supported = ref(false);

async function loadPasskeys() {
  loading.value = true;
  error.value = null;
  try {
    const res = await consoleAuthClient.listPasskeys();
    if (res.error) throw new Error(res.error.message);
    passkeys.value = res.data ?? [];
    updatePasskeyCount(passkeys.value.length);
  } catch (e) {
    error.value = sanitizeErrorMessage(e, "Could not load Console Passkeys.");
  } finally {
    loading.value = false;
  }
}

async function addPasskey() {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    const res = await consoleAuthClient.addPasskey();
    if (res.error) throw new Error(res.error.message);
    toast.success("Console Passkey added.");
    await loadPasskeys();
  } catch (e) {
    error.value = sanitizeErrorMessage(e, "Could not enroll Console Passkey.");
  } finally {
    busy.value = false;
  }
}

async function renamePasskey(id: string, name: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    const res = await consoleAuthClient.updatePasskey(id, name);
    if (res.error) throw new Error(res.error.message);
    const savedName = res.data?.passkey?.name ?? name;
    passkeys.value = passkeys.value.map((p) =>
      p.id === id ? { ...p, name: savedName } : p,
    );
    toast.success("Console Passkey renamed.");
  } catch (e) {
    error.value = sanitizeErrorMessage(e, "Could not rename Console Passkey.");
  } finally {
    busy.value = false;
  }
}

async function removePasskey(id: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    const res = await consoleAuthClient.deletePasskey(id);
    if (res.error) throw new Error(res.error.message);
    passkeys.value = passkeys.value.filter((p) => p.id !== id);
    updatePasskeyCount(passkeys.value.length);
    toast.success("Console Passkey removed.");
  } catch (e) {
    error.value = sanitizeErrorMessage(e, "Could not remove Console Passkey.");
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  supported.value = isWebAuthnPasskeySupported();
  void loadPasskeys();
});
</script>

<template>
  <div class="max-w-2xl space-y-5">
    <ConsolePageHeader
      title="My Passkeys & Security"
      description="Register platform biometrics or hardware security keys (e.g. YubiKey) for phishing-resistant Admin Console sign-in."
    />

    <UiCard v-if="admin" padding="sm" class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-xs text-muted-foreground">Signed in operator</p>
        <p class="text-sm font-semibold text-foreground">{{ admin.email }}</p>
      </div>
      <ConsoleStatusBadge :status="admin.role" />
    </UiCard>

    <UiCard>
      <PasskeyListManager
        :passkeys="passkeys"
        :loading="loading"
        :busy="busy"
        :supported="supported"
        :error="error"
        add-label="Add Passkey / Security Key"
        @add="addPasskey"
        @rename="renamePasskey"
        @remove="removePasskey"
      />
    </UiCard>
  </div>
</template>
