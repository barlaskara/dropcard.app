<script setup lang="ts">
import { Eye, EyeOff, RotateCcw } from "lucide-vue-next";
import type { CardVisibility, DropCodeCardCopy, PrintLocale } from "./types";

const copy = defineModel<DropCodeCardCopy>("copy", { required: true });
const visibility = defineModel<CardVisibility>("visibility", { required: true });

defineProps<{
  locale: PrintLocale;
}>();

defineEmits<{
  reset: [];
}>();

function counterClass(length: number, max: number): string {
  return length >= Math.floor(max * 0.85)
    ? "text-amber-600 dark:text-amber-400"
    : "text-muted-foreground";
}
</script>

<template>
  <div class="space-y-4 rounded-xl border border-border bg-secondary/40 p-3.5 sm:p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-xs font-bold text-foreground">
          Manage Card Text &amp; Field Visibility ({{ locale.toUpperCase() }})
        </p>
        <p class="text-[11px] text-muted-foreground">
          Toggle individual sections on/off or edit copy. Changes update preview &amp; A4 PDF live.
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
        @click="$emit('reset')"
      >
        <RotateCcw class="size-3" aria-hidden="true" />
        <span>Reset card defaults</span>
      </button>
    </div>

    <!-- FRONT SIDE FIELDS -->
    <div class="space-y-2.5 rounded-xl border border-border/80 bg-background/60 p-3">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
        <p class="text-[11px] font-bold uppercase tracking-wider text-foreground">
          Front Side Fields
        </p>
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold"
            :class="visibility.hostUrl ? 'text-foreground' : 'text-muted-foreground opacity-65'"
            @click="visibility.hostUrl = !visibility.hostUrl"
          >
            <Eye v-if="visibility.hostUrl" class="size-3 text-primary" aria-hidden="true" />
            <EyeOff v-else class="size-3" aria-hidden="true" />
            <span>Website Label</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold"
            :class="visibility.flipArrow ? 'text-foreground' : 'text-muted-foreground opacity-65'"
            @click="visibility.flipArrow = !visibility.flipArrow"
          >
            <Eye v-if="visibility.flipArrow" class="size-3 text-primary" aria-hidden="true" />
            <EyeOff v-else class="size-3" aria-hidden="true" />
            <span>Flip Arrow</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <!-- Front Headline -->
        <div :class="{ 'opacity-55': !visibility.frontHeadline }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-front-headline" class="text-[11px] font-semibold text-foreground">
              Front Headline
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.frontHeadline.length, 45)">
                {{ copy.frontHeadline.length }}/45
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.frontHeadline = !visibility.frontHeadline"
              >
                <Eye v-if="visibility.frontHeadline" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.frontHeadline ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-front-headline"
            v-model="copy.frontHeadline"
            :disabled="!visibility.frontHeadline"
            type="text"
            maxlength="45"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Front QR Caption -->
        <div :class="{ 'opacity-55': !visibility.frontQr || !visibility.frontQrCaption }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-front-qr-cap" class="text-[11px] font-semibold text-foreground">
              Front QR Caption
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.frontQrCaption.length, 24)">
                {{ copy.frontQrCaption.length }}/24
              </span>
              <button
                type="button"
                :disabled="!visibility.frontQr"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"
                @click="visibility.frontQrCaption = !visibility.frontQrCaption"
              >
                <Eye v-if="visibility.frontQrCaption" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.frontQrCaption ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-front-qr-cap"
            v-model="copy.frontQrCaption"
            :disabled="!visibility.frontQr || !visibility.frontQrCaption"
            type="text"
            maxlength="24"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Front Subline -->
        <div class="sm:col-span-2" :class="{ 'opacity-55': !visibility.frontSubline }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-front-subline" class="text-[11px] font-semibold text-foreground">
              Front Subline (by flip arrow)
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.frontSubline.length, 100)">
                {{ copy.frontSubline.length }}/100
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.frontSubline = !visibility.frontSubline"
              >
                <Eye v-if="visibility.frontSubline" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.frontSubline ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-front-subline"
            v-model="copy.frontSubline"
            :disabled="!visibility.frontSubline"
            type="text"
            maxlength="100"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- 6-Digit Chat ID Placeholder (above colorful line) -->
        <div class="sm:col-span-2 rounded-lg border border-border/70 bg-secondary/30 p-2.5" :class="{ 'opacity-55': !visibility.frontChatIdBox }">
          <div class="mb-2 flex items-center justify-between gap-2">
            <div>
              <p class="text-[11px] font-semibold text-foreground">
                6-Digit Chat ID Placeholder (above accent line)
              </p>
              <p class="text-[10px] text-muted-foreground">
                Prints 6 write-in boxes so droppers can note the 6-digit fallback code if a doodle doesn't scan.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
              @click="visibility.frontChatIdBox = !visibility.frontChatIdBox"
            >
              <Eye v-if="visibility.frontChatIdBox" class="size-3 text-primary" aria-hidden="true" />
              <EyeOff v-else class="size-3" aria-hidden="true" />
              <span>{{ visibility.frontChatIdBox ? "Shown" : "Hidden" }}</span>
            </button>
          </div>
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <div class="mb-1 flex items-center justify-between gap-2">
                <label for="ed-chat-id-lbl" class="text-[10px] font-semibold text-foreground">
                  Placeholder Label
                </label>
                <span class="font-mono text-[10px]" :class="counterClass(copy.frontChatIdLabel.length, 24)">
                  {{ copy.frontChatIdLabel.length }}/24
                </span>
              </div>
              <input
                id="ed-chat-id-lbl"
                v-model="copy.frontChatIdLabel"
                :disabled="!visibility.frontChatIdBox"
                type="text"
                maxlength="24"
                placeholder="e.g. Chat ID"
                class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <div class="mb-1 flex items-center justify-between gap-2">
                <label for="ed-chat-id-val" class="text-[10px] font-semibold text-foreground">
                  Optional Pre-fill (6 digits)
                </label>
                <span class="font-mono text-[10px]" :class="counterClass(copy.frontChatIdValue.length, 6)">
                  {{ copy.frontChatIdValue.length }}/6
                </span>
              </div>
              <input
                id="ed-chat-id-val"
                v-model="copy.frontChatIdValue"
                :disabled="!visibility.frontChatIdBox"
                type="text"
                maxlength="6"
                placeholder="Blank for write-in boxes"
                class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs uppercase tracking-widest outline-none focus:border-ring disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- BACK SIDE FIELDS -->
    <div class="space-y-3 rounded-xl border border-border/80 bg-background/60 p-3">
      <p class="border-b border-border/70 pb-2 text-[11px] font-bold uppercase tracking-wider text-foreground">
        Back Side Fields
      </p>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <!-- Back Top Notice -->
        <div class="sm:col-span-2" :class="{ 'opacity-55': !visibility.backNotice }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-back-notice" class="text-[11px] font-semibold text-foreground">
              Back Top Notice (before steps)
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.backNotice.length, 90)">
                {{ copy.backNotice.length }}/90
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.backNotice = !visibility.backNotice"
              >
                <Eye v-if="visibility.backNotice" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.backNotice ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-back-notice"
            v-model="copy.backNotice"
            :disabled="!visibility.backNotice"
            type="text"
            maxlength="90"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Receiver Section -->
        <div :class="{ 'opacity-55': !visibility.receiverSection }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-rec-head" class="text-[11px] font-semibold text-foreground">
              Back Section 1 (Receiver)
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.receiverBody.length, 220)">
                {{ copy.receiverBody.length }}/220
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.receiverSection = !visibility.receiverSection"
              >
                <Eye v-if="visibility.receiverSection" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.receiverSection ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-rec-head"
            v-model="copy.receiverHeading"
            :disabled="!visibility.receiverSection"
            type="text"
            maxlength="45"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
          <textarea
            id="ed-rec-body"
            v-model="copy.receiverBody"
            :disabled="!visibility.receiverSection"
            aria-label="Receiver steps (one step per line)"
            rows="3"
            maxlength="220"
            class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Sender Section -->
        <div :class="{ 'opacity-55': !visibility.senderSection }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-send-head" class="text-[11px] font-semibold text-foreground">
              Back Section 2 (Dropper / Sender)
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.senderBody.length, 240)">
                {{ copy.senderBody.length }}/240
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.senderSection = !visibility.senderSection"
              >
                <Eye v-if="visibility.senderSection" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.senderSection ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-send-head"
            v-model="copy.senderHeading"
            :disabled="!visibility.senderSection"
            type="text"
            maxlength="45"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
          <textarea
            id="ed-send-body"
            v-model="copy.senderBody"
            :disabled="!visibility.senderSection"
            aria-label="Sender steps (one step per line)"
            rows="3"
            maxlength="240"
            class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Age Box -->
        <div :class="{ 'opacity-55': !visibility.ageBox }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-age-head" class="text-[11px] font-semibold text-foreground">
              Age Box
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.ageBody.length, 130)">
                {{ copy.ageBody.length }}/130
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.ageBox = !visibility.ageBox"
              >
                <Eye v-if="visibility.ageBox" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.ageBox ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-age-head"
            v-model="copy.ageHeading"
            :disabled="!visibility.ageBox"
            type="text"
            maxlength="40"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
          <textarea
            id="ed-age-body"
            v-model="copy.ageBody"
            :disabled="!visibility.ageBox"
            aria-label="Age box text"
            rows="2"
            maxlength="130"
            class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Safety Box -->
        <div :class="{ 'opacity-55': !visibility.safetyBox }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-safety-head" class="text-[11px] font-semibold text-foreground">
              Safety Box
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.safetyBody.length, 200)">
                {{ copy.safetyBody.length }}/200
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.safetyBox = !visibility.safetyBox"
              >
                <Eye v-if="visibility.safetyBox" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.safetyBox ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-safety-head"
            v-model="copy.safetyHeading"
            :disabled="!visibility.safetyBox"
            type="text"
            maxlength="40"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
          <textarea
            id="ed-safety-body"
            v-model="copy.safetyBody"
            :disabled="!visibility.safetyBox"
            aria-label="Safety box text"
            rows="3"
            maxlength="200"
            class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <!-- Bottom Footer Note -->
        <div class="sm:col-span-2" :class="{ 'opacity-55': !visibility.footerNote }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="ed-footer-note" class="text-[11px] font-semibold text-foreground">
              Bottom Card Help / Link Line
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.footerNote.length, 75)">
                {{ copy.footerNote.length }}/75
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.footerNote = !visibility.footerNote"
              >
                <Eye v-if="visibility.footerNote" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.footerNote ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="ed-footer-note"
            v-model="copy.footerNote"
            :disabled="!visibility.footerNote"
            type="text"
            maxlength="75"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>
      </div>
    </div>
  </div>
</template>
