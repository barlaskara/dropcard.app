<script setup lang="ts">
import { watch } from "vue";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "~~/shared/identity/identity";
import { useMatchbox } from "~/composables/useMatchbox";

const { loaded, state, completeOnboarding } = useMatchbox();
let initializing = false;

watch(
  [loaded, () => state.value.onboarded, () => state.value.identity],
  ([isLoaded, onboarded, identity]) => {
    if (!isLoaded || (onboarded && identity) || initializing) return;
    initializing = true;

    void getOrCreateCryptoIdentity()
      .then((id) => {
        const normalized = { ...id, anonymity: id.anonymity ?? 0.15 };
        saveCryptoIdentity(normalized);
        completeOnboarding(normalized);
      })
      .finally(() => {
        initializing = false;
      });
  },
  { immediate: true },
);
</script>

<template>
  <slot />
</template>
