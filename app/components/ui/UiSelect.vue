<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SelectOption[]
    label?: string
    ariaLabel?: string
    hint?: string
    disabled?: boolean
    size?: 'sm' | 'md'
    id?: string
  }>(),
  {
    label: undefined,
    ariaLabel: undefined,
    hint: undefined,
    disabled: false,
    size: 'sm',
    id: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const uid = useId()
const selectId = computed(() => props.id || `ui-sel-${uid}`)

function onChange(e: Event) {
  emit('update:modelValue', (e.target as HTMLSelectElement).value)
}
</script>

<template>
  <div class="w-full">
    <label v-if="label" :for="selectId" class="mb-1.5 block text-xs font-medium text-ink-secondary">
      {{ label }}
    </label>
    <div class="relative">
      <select
        :id="selectId"
        :value="modelValue"
        :disabled="disabled"
        :aria-label="ariaLabel"
        class="w-full appearance-none rounded-control border border-control-border bg-surface pr-8 pl-3 text-ink transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus:border-focus focus:ring-2 focus:ring-focus/15 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          size === 'md'
            ? 'min-h-11 text-base md:text-sm'
            : 'min-h-11 text-base md:min-h-9 md:text-sm'
        "
        @change="onChange"
      >
        <option v-for="opt in options" :key="opt.value" :value="opt.value" :disabled="opt.disabled">
          {{ opt.label }}
        </option>
      </select>
      <ChevronDown
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
      />
    </div>
    <p v-if="hint" class="mt-1 text-[11.5px] text-ink-muted">{{ hint }}</p>
  </div>
</template>
