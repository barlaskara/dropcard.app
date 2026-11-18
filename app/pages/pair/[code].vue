<script setup lang="ts">
import { ref, computed } from "vue";
import { Check, Link2 } from "lucide-vue-next";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { apiPost } from "~/utils/api";
import SectionHeader from "~/components/matchbox/SectionHeader.vue";

useHead({
  title: "Matchbox · Confirm device pairing",
  meta: [
    {
      name: "description",
      content: "Confirm linking this phone to your existing anonymous Matchbox identity.",
    },
    { property: "og:title", content: "Matchbox · Confirm device pairing" },
    {
      property: "og:description",
      content: "Link this phone to your existing chats and contacts.",
    },
    { name: "robots", content: "noindex" },
  ],
});

const route = useRoute();
const router = useRouter();
const code = computed(() => String(route.params.code ?? ""));

const anonToken = useAnonToken();
const { ready } = useDeviceIdentity();

const busy = ref(false);
const done = ref(false);
const error = ref<string | null>(null);

async function confirmPairing() {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await apiPost("/api/pairing/claim", {
      code: code.value,
      anonToken: anonToken.value || undefined,
    });
    done.value = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Could not link this device.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section v-if="done" class="px-6 pt-24 pb-28 max-w-md mx-auto text-center">
    <Check class="size-10 text-flare mx-auto mb-4" />
    <h1 class="font-display text-2xl mb-2">This device is linked</h1>
    <p class="text-sm text-ink-muted text-pretty">
      Your chats and contacts from the other phone are now here too.
    </p>
    <button
      type="button"
      class="mt-6 bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
      @click="void router.push('/chats')"
    >
      Open my chats
    </button>
  </section>

  <section v-else class="px-6 pt-16 pb-28 max-w-md mx-auto">
    <SectionHeader
      eyebrow="Sync"
      title="Link this device?"
      subtitle="Only continue if you scanned this code from your own phone."
    />

    <div class="bg-embers ring-1 ring-flare/20 rounded-3xl p-6 text-center">
      <Link2 class="size-8 text-flare mx-auto mb-3" />
      <p class="font-display tracking-[0.3em] text-lg uppercase">{{ code }}</p>
      <p class="text-xs text-ink-muted mt-3 text-pretty">
        This phone will join the same anonymous identity — same chats, same contacts, no account.
      </p>
      <div class="flex gap-2 mt-6">
        <button
          type="button"
          :disabled="busy || !ready"
          class="flex-1 bg-flare text-night py-3 rounded-xl font-semibold text-sm font-display disabled:opacity-60"
          @click="confirmPairing"
        >
          {{ busy ? "Linking…" : ready ? "Link this device" : "Setting up…" }}
        </button>
        <NuxtLink
          to="/chats"
          class="px-5 text-xs text-ink-muted uppercase tracking-widest flex items-center"
        >
          Cancel
        </NuxtLink>
      </div>
    </div>

    <p v-if="error" class="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
      {{ error }}
    </p>
  </section>
</template>
