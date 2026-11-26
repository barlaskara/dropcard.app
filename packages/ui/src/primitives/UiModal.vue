<script setup lang="ts">
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  VisuallyHidden,
} from "reka-ui";
import { cn } from "../utils/cn";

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

function handleOpenChange(next: boolean) {
  if (!next) {
    emit("close");
  }
}

function handleInteractOutside(e: Event) {
  if (!props.closeOnBackdrop) {
    e.preventDefault();
  }
}

function handleEscapeKeyDown(e: KeyboardEvent) {
  if (!props.closeOnBackdrop) {
    e.preventDefault();
  }
}
</script>

<template>
  <DialogRoot :open="open" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay
        :class="cn('fixed inset-0 z-50 transition-opacity duration-150', backdropClass)"
      />
      <div
        :class="
          cn(
            'pointer-events-none fixed inset-0 z-50 flex justify-center',
            variant === 'sheet' ? 'items-end sm:items-center' : 'items-center p-4',
          )
        "
      >
        <DialogContent
          :aria-describedby="undefined"
          :class="
            cn(
              'animate-rise pointer-events-auto relative w-full border border-border bg-card text-card-foreground shadow-lift outline-none',
              variant === 'sheet'
                ? 'max-w-md rounded-t-3xl sm:rounded-3xl'
                : 'max-w-sm rounded-3xl',
              panelClass,
            )
          "
          @interact-outside="handleInteractOutside"
          @escape-key-down="handleEscapeKeyDown"
        >
          <VisuallyHidden as-child>
            <DialogTitle>{{ label }}</DialogTitle>
          </VisuallyHidden>
          <slot />
        </DialogContent>
      </div>
    </DialogPortal>
  </DialogRoot>
</template>
