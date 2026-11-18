<script setup lang="ts">
import { ref } from "vue";
import { MailCheck, ShieldCheck } from "lucide-vue-next";
import { checkRecoveryEmail } from "~~/shared/identity/identity";

const props = defineProps<{
  email?: string;
}>();

const emit = defineEmits<{
  save: [email: string];
}>();

const value = ref(props.email ?? "");
const error = ref<string | null>(null);
const saved = ref(Boolean(props.email));

function submit() {
  const check = checkRecoveryEmail(value.value);
  if (!check.ok) {
    error.value = check.reason ?? "Try another address.";
    saved.value = false;
    return;
  }
  error.value = null;
  saved.value = true;
  emit("save", value.value.trim().toLowerCase());
}
</script>

<template>
  <div class="space-y-4">
    <form class="surface-card space-y-3 p-5" @submit.prevent="submit">
      <label for="recovery-email" class="block text-sm font-medium">
        Recovery email (optional)
      </label>
      <input
        id="recovery-email"
        type="email"
        inputmode="email"
        autocomplete="email"
        :value="value"
        placeholder="you@gmail.com"
        :aria-invalid="!!error"
        aria-describedby="recovery-help"
        class="min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus-visible:border-ring"
        @input="
          value = ($event.target as HTMLInputElement).value;
          saved = false;
        "
      />
      <p id="recovery-help" class="text-xs text-muted-foreground">
        Only well-known providers are accepted. Your address is used for account recovery and to
        make bulk fake accounts costly — it is not shown to anyone.
      </p>
      <p v-if="error" role="alert" class="text-xs text-destructive">
        {{ error }}
      </p>
      <p v-if="saved && !error" class="inline-flex items-center gap-2 text-xs text-primary">
        <MailCheck class="size-4" aria-hidden="true" /> Recovery saved on this device.
      </p>
      <button
        type="submit"
        class="theme-motion min-h-12 w-full rounded-xl border border-border bg-surface-2 text-sm font-semibold hover:bg-surface"
      >
        {{ saved ? "Update recovery" : "Save recovery email" }}
      </button>
    </form>

    <div class="surface-card space-y-2.5 p-5">
      <div class="flex items-center gap-2 text-sm font-semibold text-foreground">
        <ShieldCheck class="size-4 text-primary" aria-hidden="true" />
        <span>Full Account &amp; Realtime Sync</span>
      </div>
      <p class="text-xs leading-relaxed text-muted-foreground">
        Upgrade with an email &amp; password anytime to sync your existing anonymous Sparks,
        hosted pools, and instant Supabase Realtime chats across devices.
      </p>
      <NuxtLink
        :to="{ path: '/auth', query: { next: '/profile' } }"
        class="theme-motion inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        Create Account or Sign In
      </NuxtLink>
    </div>
  </div>
</template>
