<script setup lang="ts">
import { Check } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    disabled?: boolean
    compact?: boolean
    id?: string
  }>(),
  {
    disabled: false,
    compact: false,
    id: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const uid = useId()
const boxId = computed(() => props.id || `ui-chk-${uid}`)

function onChange(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).checked)
}
</script>

<template>
  <label
    :for="boxId"
    class="flex items-start gap-2.5 text-[13px] leading-[1.45]"
    :class="[
      disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      compact ? 'min-h-11 items-center md:min-h-8' : 'min-h-11 py-1',
    ]"
  >
    <span class="relative mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center">
      <input
        :id="boxId"
        :checked="modelValue"
        type="checkbox"
        :disabled="disabled"
        class="peer sr-only"
        @change="onChange"
      />
      <span
        class="flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border border-control-border bg-surface text-accent-ink transition-colors duration-[var(--duration-fast)] peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-focus/40 peer-focus-visible:ring-offset-1"
      >
        <Check
          class="h-3 w-3 transition-opacity duration-[var(--duration-instant)]"
          :class="modelValue ? 'opacity-100' : 'opacity-0'"
        />
      </span>
    </span>
    <span class="min-w-0 flex-1">
      <slot />
    </span>
  </label>
</template>
