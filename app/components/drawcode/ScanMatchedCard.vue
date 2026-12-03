<script setup lang="ts">
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  MessagesSquare,
  RotateCcw,
  Sparkles,
} from "lucide-vue-next";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import type { MatchedCandidate } from "~/components/drawcode/scanTypes";

withDefaults(
  defineProps<{
    candidate: MatchedCandidate;
    claiming?: boolean;
    claimError?: string | null;
  }>(),
  {
    claiming: false,
    claimError: null,
  },
);

const emit = defineEmits<{
  openThread: [];
  reset: [];
}>();
</script>

<template>
  <div class="surface-card relative space-y-4 overflow-hidden border-2 border-emerald-500/50 p-6">
    <div class="flex items-center justify-between gap-2 border-b border-border pb-3">
      <span class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
        <CheckCircle2 class="size-4" aria-hidden="true" />
        <span>
          {{
            candidate.alreadyInChat || candidate.chatId
              ? candidate.mine
                ? candidate.claimLimitReached
                  ? "Your Note · Limit Reached"
                  : "Your Note"
                : "Already Scanned · Chat Open"
              : candidate.scanSource === "qr"
                ? "Note QR Scanned"
                : `Matched (${Math.round(candidate.score * 100)}%)`
          }}
        </span>
      </span>
      <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
        {{
          candidate.scanSource === "qr"
            ? "QR · 48h ephemeral"
            : `Angle ${candidate.rotation}° · 48h ephemeral`
        }}
      </span>
    </div>

    <div class="flex items-center gap-4">
      <div
        v-if="candidate.bitmap"
        class="size-16 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-zinc-900 p-1"
      >
        <BitmapCanvas
          :bitmap="candidate.bitmap"
          :grid-size="64"
          pixel-color="#10b981"
          bg-color="#171615"
          :show-border="false"
          fluid
          class="h-full w-full"
        />
      </div>
      <div
        v-else
        class="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
      >
        <Sparkles class="size-8" aria-hidden="true" />
      </div>

      <div class="min-w-0">
        <h2 class="truncate font-display text-lg font-bold text-foreground">
          {{ candidate.title }}
        </h2>
        <p class="font-mono text-xs uppercase text-muted-foreground">{{ candidate.codeId }}</p>
        <p
          v-if="candidate.location?.radiusM"
          class="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 dark:text-emerald-400"
        >
          <MapPin class="size-3" aria-hidden="true" />
          <span>
            Location verified{{
              candidate.location.locationLabel ? ` · ${candidate.location.locationLabel}` : ""
            }}
          </span>
        </p>
      </div>
    </div>

    <div v-if="candidate.message" class="rounded-2xl border border-border bg-secondary/70 p-4">
      <div class="mb-1 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
        <Lock class="size-3 text-primary" aria-hidden="true" />
        <span>Secret Note</span>
      </div>
      <p class="text-sm font-medium italic leading-relaxed text-foreground">
        “{{ candidate.message }}”
      </p>
    </div>

    <div
      v-if="candidate.alreadyInChat || candidate.chatId"
      class="rounded-2xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs leading-relaxed text-foreground"
    >
      <template v-if="candidate.mine && candidate.claimLimitReached">
        All claim slots
        <template v-if="candidate.claimLimit != null">
          ({{ candidate.claimsUsed ?? candidate.claimLimit }}/{{ candidate.claimLimit }})
        </template>
        on your Note have been used. Open your chat below.
      </template>
      <template v-else-if="candidate.mine">
        This is your Note. Open the chat below to check replies.
      </template>
      <template v-else>
        You already scanned this card and have an open chat. Jump back into your conversation
        below.
      </template>
    </div>

    <div
      v-if="claimError"
      class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
    >
      {{ claimError }}
    </div>

    <div class="space-y-2">
      <NuxtLink
        v-if="candidate.chatId"
        :to="`/chat/${candidate.chatId}`"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft active:scale-[0.98]"
      >
        <MessageCircle class="size-4" aria-hidden="true" />
        <span>Open Existing Chat</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>
      <button
        v-else
        type="button"
        :disabled="claiming"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60 active:scale-[0.98]"
        @click="emit('openThread')"
      >
        <template v-if="claiming">
          <Loader2 class="size-4 animate-spin" aria-hidden="true" />
          <span>Opening Chat…</span>
        </template>
        <template v-else>
          <MessageCircle class="size-4" aria-hidden="true" />
          <span>Open Chat to Reply (48h)</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </template>
      </button>

      <NuxtLink
        to="/chats"
        class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <MessagesSquare class="size-3.5" aria-hidden="true" />
        <span>Go to Chats</span>
      </NuxtLink>

      <button
        type="button"
        class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>{{ candidate.scanSource === "qr" ? "Scan Another QR" : "Scan Another DropCode" }}</span>
      </button>
    </div>
  </div>
</template>
