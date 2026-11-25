<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { Check, Copy, ExternalLink, Printer, TicketPercent } from "lucide-vue-next";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import {
  POOL_CATEGORY_LABELS,
  buildPoolJoinUrl,
  type MatchPool,
} from "~~/shared/matchbox/types";

const props = defineProps<{
  pool: MatchPool;
}>();

const { copied, copyText } = useCopyFeedback();

const origin = ref("");
onMounted(() => {
  origin.value = window.location.origin;
});
const joinUrl = computed(() => buildPoolJoinUrl(props.pool, origin.value));
const categoryLabel = computed(() =>
  props.pool.category ? POOL_CATEGORY_LABELS[props.pool.category] : "Shared Space",
);
const activeOffer = computed(() => (props.pool.offer?.active ? props.pool.offer : undefined));

const previewLink = computed(() => {
  const query: Record<string, string> = { name: props.pool.name };
  if (props.pool.category) query.cat = props.pool.category;
  if (activeOffer.value) {
    query.offer = activeOffer.value.title;
    query.disc = activeOffer.value.discountLabel;
    query.code = activeOffer.value.code;
  }
  return { path: `/join/${props.pool.id}`, query };
});

function printCard() {
  if (typeof window !== "undefined") window.print();
}
</script>

<template>
  <div class="space-y-3">
    <div class="mx-auto rounded-2xl border border-border bg-card p-5 text-center text-card-foreground shadow-lift print:max-w-md print:border-2 print:border-zinc-900 print:bg-white print:text-black print:shadow-none">
      <div class="space-y-1">
        <p class="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary print:text-zinc-700">
          DropNote · {{ categoryLabel }}
        </p>
        <h3 class="font-display text-2xl font-bold tracking-tight">{{ pool.name }}</h3>
        <p class="mx-auto max-w-xs text-xs text-muted-foreground print:text-zinc-600">
          {{ pool.blurb }}
        </p>
      </div>

      <div
        v-if="activeOffer"
        class="mx-auto mt-4 max-w-xs rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2.5 text-left print:border-zinc-800 print:bg-zinc-100"
      >
        <p class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary print:text-black">
          <TicketPercent class="size-3.5 shrink-0" aria-hidden="true" />
          <span>Match &amp; Order Together · {{ activeOffer.discountLabel }}</span>
        </p>
        <p class="mt-0.5 text-xs font-semibold text-foreground print:text-black">
          {{ activeOffer.title }}
        </p>
        <p class="mt-0.5 text-[11px] text-muted-foreground print:text-zinc-700">
          Code:
          <code class="font-mono font-bold text-foreground print:text-black">
            {{ activeOffer.code }}
          </code>
        </p>
      </div>

      <div class="my-5 flex justify-center">
        <QRCodeView :value="joinUrl" :size="196" />
      </div>

      <div class="mx-auto max-w-xs space-y-2 rounded-xl bg-secondary/80 p-3 text-left text-xs print:border print:border-zinc-300 print:bg-zinc-50">
        <p class="font-semibold text-foreground print:text-black">How to join this Space:</p>
        <ol class="list-inside list-decimal space-y-1 text-muted-foreground print:text-zinc-700">
          <li>Scan the QR with your phone camera</li>
          <li>Set how blurry or clear your avatar appears</li>
          <li>
            {{
              activeOffer
                ? `Match with someone here & show code ${activeOffer.code} when ordering together`
                : "Send a quiet Hi — you vanish as soon as you leave"
            }}
          </li>
        </ol>
      </div>

      <div class="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 print:border-zinc-300 print:bg-white">
        <span class="text-[11px] text-muted-foreground print:text-zinc-600">Join code:</span>
        <code class="font-mono text-xs font-bold text-foreground print:text-black">
          {{ pool.id }}
        </code>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        class="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
        @click="printCard"
      >
        <Printer class="size-4" aria-hidden="true" />
        <span>Print QR Poster</span>
      </button>

      <button
        type="button"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="copyText(joinUrl, 'Join link copied')"
      >
        <Check v-if="copied" class="size-4 text-emerald-400" aria-hidden="true" />
        <Copy v-else class="size-4" aria-hidden="true" />
        <span>{{ copied ? "Copied" : "Copy Link" }}</span>
      </button>

      <NuxtLink
        :to="previewLink"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-secondary"
      >
        <ExternalLink class="size-3.5" aria-hidden="true" />
        <span>Preview Visitor</span>
      </NuxtLink>
    </div>
  </div>
</template>
