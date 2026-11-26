<script setup lang="ts">
import { useId } from "vue";
import { cn } from "../utils/cn";

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    id?: string;
    label?: string;
    hint?: string;
    type?: string;
    placeholder?: string;
    maxlength?: number;
    autocomplete?: string;
    disabled?: boolean;
    inputClass?: string;
  }>(),
  {
    type: "text",
    disabled: false,
    inputClass: "",
  },
);

const modelValue = defineModel<string>({ default: "" });
const fallbackId = useId();
const resolvedId = props.id ?? fallbackId;
</script>

<template>
  <div class="space-y-1">
    <label
      v-if="label || hint"
      :for="resolvedId"
      class="flex items-center justify-between text-[11px] font-medium text-muted-foreground"
    >
      <span v-if="label">{{ label }}</span>
      <span v-if="hint" class="font-mono text-[10px] opacity-75">{{ hint }}</span>
    </label>
    <div class="relative flex items-center">
      <slot name="leading" />
      <input
        :id="resolvedId"
        v-model="modelValue"
        v-bind="$attrs"
        :type="type"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :autocomplete="autocomplete"
        :disabled="disabled"
        :class="
          cn(
            'min-h-10 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60 disabled:opacity-50',
            $slots.leading && 'pl-8.5',
            $slots.trailing && 'pr-8',
            inputClass,
          )
        "
      />
      <slot name="trailing" />
    </div>
  </div>
</template>
