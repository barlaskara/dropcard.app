<script setup lang="ts">
import { Mail, UserPlus } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useContactRequests } from "~/features/contacts/useContactRequests";
import { GENDER_LABELS } from "~~/shared/matchbox/types";

const emit = defineEmits<{
  change: [];
}>();

const { requests, busy, answer } = useContactRequests(() => emit("change"));
</script>

<template>
  <div v-if="requests.length" class="space-y-3">
    <p class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
      <Mail class="size-3.5" aria-hidden="true" />
      <span>Pending requests ({{ requests.length }})</span>
    </p>
    <ul class="space-y-2.5">
      <li
        v-for="r in requests"
        :key="r.id"
        class="surface-card space-y-3 border-primary/30 p-4"
      >
        <div class="flex items-start gap-3">
          <CartoonAvatar
            :seed="r.avatar_seed || r.id"
            :size="46"
            :fuzz="r.anonymity ?? 0.2"
            :config="r.avatar_config ?? undefined"
            :image-url="r.avatar_mode === 'photo' ? (r.photo_url ?? undefined) : undefined"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-2">
              <p class="truncate font-display text-sm font-bold text-foreground">
                {{ r.display_name ?? `Visitor · ${r.id.slice(0, 4)}` }}<span
                  v-if="r.age"
                  class="font-semibold tabular-nums"
                >, {{ r.age }}</span>
              </p>
              <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary">
                <Mail v-if="r.kind === 'dm'" class="size-3" aria-hidden="true" />
                <UserPlus v-else class="size-3" aria-hidden="true" />
                <span>{{ r.kind === "dm" ? "Direct Msg" : "Connect" }}</span>
              </span>
            </div>
            <p class="text-xs text-muted-foreground">
              <template v-if="r.gender">{{ GENDER_LABELS[r.gender] }} · </template>
              <template v-if="r.space_name">from {{ r.space_name }}</template>
              <template v-else>{{ r.kind === "dm" ? "sent you a Direct Message request" : "wants to stay connected" }}</template>
            </p>
          </div>
        </div>

        <blockquote
          v-if="r.note"
          class="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm leading-relaxed text-foreground"
        >
          “{{ r.note }}”
        </blockquote>

        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            :disabled="busy === r.id"
            class="theme-motion min-h-11 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-60"
            @click="answer(r, false)"
          >
            Decline
          </button>
          <button
            type="button"
            :disabled="busy === r.id"
            class="theme-motion min-h-11 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
            @click="answer(r, true)"
          >
            {{ r.kind === "dm" ? "Accept & Reply" : "Accept" }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>
