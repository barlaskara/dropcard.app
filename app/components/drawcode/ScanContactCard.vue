<script setup lang="ts">
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  MessagesSquare,
  RotateCcw,
  User,
  UserPlus,
} from "lucide-vue-next";
import type { ScannedContactInfo } from "~/components/drawcode/scanTypes";

withDefaults(
  defineProps<{
    contact: ScannedContactInfo;
    busy?: boolean;
    error?: string | null;
  }>(),
  {
    busy: false,
    error: null,
  },
);

const emit = defineEmits<{
  connect: [];
  reset: [];
}>();
</script>

<template>
  <div class="surface-card relative space-y-4 overflow-hidden border-2 border-primary/40 p-6">
    <div class="flex items-center justify-between gap-2 border-b border-border pb-3">
      <span
        v-if="contact.status === 'connected'"
        class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-400"
      >
        <CheckCircle2 class="size-4" aria-hidden="true" />
        <span>Contact Added</span>
      </span>
      <span
        v-else-if="contact.status === 'pending'"
        class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400"
      >
        <Clock class="size-4" aria-hidden="true" />
        <span>Request Sent</span>
      </span>
      <span
        v-else
        class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary"
      >
        <UserPlus class="size-4" aria-hidden="true" />
        <span>{{ contact.mine ? "Your Profile QR" : "Profile QR Scanned" }}</span>
      </span>

      <span class="font-mono text-[11px] uppercase text-muted-foreground">
        {{ contact.shortId }}
      </span>
    </div>

    <div class="flex items-center gap-4">
      <div
        class="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary"
      >
        <User v-if="contact.mine" class="size-8" aria-hidden="true" />
        <UserPlus v-else class="size-8" aria-hidden="true" />
      </div>

      <div class="min-w-0 space-y-1">
        <h2 class="truncate font-display text-lg font-bold text-foreground">
          {{
            contact.mine
              ? "That’s your personal code"
              : contact.displayName || `Someone · ${contact.shortId}`
          }}
        </h2>
        <p class="text-xs leading-relaxed text-muted-foreground">
          <template v-if="contact.mine">
            Share your Profile QR from Profile so others can scan and connect with you.
          </template>
          <template v-else-if="contact.status === 'connected'">
            Permanent contact — open the chat or check your Contacts in Chats anytime.
          </template>
          <template v-else-if="contact.status === 'pending'">
            Once accepted, this newly added contact appears in your Chats with no countdown.
          </template>
          <template v-else>
            Contacts have no countdown — the chat stays open as long as you keep talking.
          </template>
        </p>
      </div>
    </div>

    <div
      v-if="error"
      class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
    >
      {{ error }}
    </div>

    <div class="space-y-2">
      <template v-if="contact.mine">
        <NuxtLink
          to="/chats"
          class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft"
        >
          <MessagesSquare class="size-4" aria-hidden="true" />
          <span>Go to Chats</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </NuxtLink>
        <NuxtLink
          to="/profile"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <User class="size-3.5" aria-hidden="true" />
          <span>Open Profile</span>
        </NuxtLink>
      </template>

      <template v-else-if="contact.status === 'connected' && contact.chatId">
        <NuxtLink
          :to="`/chat/${contact.chatId}`"
          class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft"
        >
          <MessageCircle class="size-4" aria-hidden="true" />
          <span>Open Chat</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </NuxtLink>
        <NuxtLink
          to="/chats"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <MessagesSquare class="size-3.5" aria-hidden="true" />
          <span>See Contact in Chats</span>
        </NuxtLink>
      </template>

      <template v-else-if="contact.status === 'pending'">
        <NuxtLink
          to="/chats"
          class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft"
        >
          <MessagesSquare class="size-4" aria-hidden="true" />
          <span>Go to Chats</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </NuxtLink>
      </template>

      <template v-else>
        <button
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60 active:scale-[0.98]"
          @click="emit('connect')"
        >
          <template v-if="busy">
            <Loader2 class="size-4 animate-spin" aria-hidden="true" />
            <span>Sending Request…</span>
          </template>
          <template v-else>
            <UserPlus class="size-4" aria-hidden="true" />
            <span>Add Contact &amp; Connect</span>
          </template>
        </button>

        <NuxtLink
          to="/chats"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <MessagesSquare class="size-3.5" aria-hidden="true" />
          <span>Go to Chats</span>
        </NuxtLink>
      </template>

      <button
        type="button"
        class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>Scan Another QR</span>
      </button>
    </div>
  </div>
</template>
