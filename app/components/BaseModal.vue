<script setup lang="ts">
import { watch, onUnmounted } from "vue";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    open: boolean;
    label: string;
    variant?: "sheet" | "dialog";
    backdropClass?: string;
    panelClass?: string;
    closeOnBackdrop?: boolean;
  }>(),
  {
    variant: "sheet",
    backdropClass: "bg-black/75 backdrop-blur-sm",
    panelClass: "",
    closeOnBackdrop: true,
  },
);

const emit = defineEmits<{
  close: [];
}>();

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.closeOnBackdrop) emit("close");
}

function lockBody(locked: boolean) {
  if (typeof document === "undefined") return;
  document.body.style.overflow = locked ? "hidden" : "";
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof window === "undefined") return;
    if (isOpen) {
      window.addEventListener("keydown", onKeydown);
      lockBody(true);
    } else {
      window.removeEventListener("keydown", onKeydown);
      lockBody(false);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onKeydown);
  }
  lockBody(false);
});
</script>

<template>
  <ClientOnly>
    <Teleport to="body">
      <Transition
        enter-active-class="transition-opacity duration-150 ease-out"
        enter-from-class="opacity-0"
        leave-active-class="transition-opacity duration-100 ease-in"
        leave-to-class="opacity-0"
      >
        <div
          v-if="open"
          :class="
            cn(
              'fixed inset-0 z-50 flex justify-center',
              variant === 'sheet' ? 'items-end sm:items-center' : 'items-center p-4',
            )
          "
        >
          <div
            :class="cn('absolute inset-0', backdropClass)"
            aria-hidden="true"
            @click="closeOnBackdrop && emit('close')"
          />
          <div
            role="dialog"
            aria-modal="true"
            :aria-label="label"
            :class="
              cn(
                'animate-rise relative w-full border border-border bg-card text-card-foreground shadow-lift',
                variant === 'sheet'
                  ? 'max-w-md rounded-t-3xl sm:rounded-3xl'
                  : 'max-w-sm rounded-3xl',
                panelClass,
              )
            "
          >
            <slot />
          </div>
        </div>
      </Transition>
    </Teleport>
  </ClientOnly>
</template>
