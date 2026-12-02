<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    label?: string
    description?: string
    disabled?: boolean
    id?: string
  }>(),
  {
    label: undefined,
    description: undefined,
    disabled: false,
    id: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const uid = useId()
const switchId = computed(() => props.id || `ui-sw-${uid}`)

function handleUpdate(val: boolean) {
  emit('update:modelValue', val)
}
</script>

<template>
  <div class="flex items-center justify-between gap-4">
    <label
      v-if="label || $slots.default"
      :for="switchId"
      class="min-w-0 flex-1 select-none"
      :class="disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'"
    >
      <span class="block text-[13px] font-medium text-ink">
        <slot>{{ label }}</slot>
      </span>
      <span v-if="description" class="mt-0.5 block text-xs leading-snug text-ink-muted">
        {{ description }}
      </span>
    </label>

    <SwitchRoot
      :id="switchId"
      :model-value="modelValue"
      :disabled="disabled"
      class="relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
      :class="modelValue ? 'bg-accent' : 'bg-[#D4D4D8]'"
      @update:model-value="handleUpdate"
    >
      <SwitchThumb
        class="pointer-events-none block h-[18px] w-[18px] rounded-full bg-[#FFFFFF] shadow-xs transition-transform duration-[var(--duration-fast)]"
        :class="modelValue ? 'translate-x-[19px]' : 'translate-x-[1px]'"
      />
    </SwitchRoot>
  </div>
</template>
