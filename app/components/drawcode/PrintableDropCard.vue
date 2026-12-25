<script setup lang="ts">
import { computed } from "vue";
import { Printer, CheckCircle } from "lucide-vue-next";
import { hexToBytes } from "@dropnote/vision-core";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import SampleDrawCodeDoodle from "~/components/drawcode/SampleDrawCodeDoodle.vue";

const props = withDefaults(
  defineProps<{
    shortId: string;
    message: string;
    title?: string;
    bitmapHex?: string;
    packedHex?: string;
    isVerified?: boolean;
  }>(),
  {
    title: "DROPNOTE NOTE",
    isVerified: true,
  },
);

const emit = defineEmits<{
  print: [];
}>();

const bitmapBytes = computed(() => {
  const hex = props.bitmapHex || props.packedHex;
  if (!hex) return null;
  try {
    return hexToBytes(hex);
  } catch {
    return null;
  }
});

function handlePrint() {
  emit("print");
  if (typeof window !== "undefined") {
    window.print();
  }
}
</script>

<template>
  <div class="bg-[#faf7f0] text-zinc-900 rounded-2xl p-5 border border-zinc-300 shadow-2xl max-w-sm mx-auto text-left relative overflow-hidden font-sans space-y-4">
    <div class="flex items-center justify-between border-b border-zinc-200 pb-3">
      <span class="font-mono text-xs font-bold uppercase tracking-wider text-zinc-900">
        {{ title }}
      </span>
      <div class="flex items-center gap-2 font-mono text-[11px] text-zinc-600">
        <span
          v-if="isVerified"
          class="inline-flex items-center gap-1 font-bold text-emerald-700"
        >
          <CheckCircle class="size-3" aria-hidden="true" /> Verified
        </span>
        <span aria-hidden="true">·</span>
        <span class="rounded bg-zinc-200/80 px-1.5 py-0.5 font-bold tracking-wider text-zinc-800">
          Code: {{ shortId }}
        </span>
      </div>
    </div>

    <p class="text-sm font-medium text-zinc-800 italic leading-relaxed line-clamp-3">
      "{{ message }}"
    </p>

    <DrawCodeSlipFrame :bitmap="bitmapBytes">
      <SampleDrawCodeDoodle />
    </DrawCodeSlipFrame>

    <div class="flex items-center justify-between pt-3 border-t border-zinc-200 text-[11px] text-zinc-500">
      <span class="font-mono text-[10px]">Valid 30d unclaimed · Code: #{{ shortId }}</span>
      <button
        type="button"
        class="flex items-center gap-1.5 font-bold text-zinc-900 bg-amber-400 hover:bg-amber-300 px-3 py-1.5 rounded-lg text-xs transition-all shadow-xs active:scale-95"
        @click="handlePrint"
      >
        <Printer class="size-3.5" />
        Print / Save Card
      </button>
    </div>
  </div>
</template>
