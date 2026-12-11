<script setup lang="ts">
import { typo } from '~~/shared/domain/typography'
import { SwitchRoot, SwitchThumb } from 'reka-ui'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    label?: string
    /** Name for a switch without a visible label, e.g. in a table row. */
    ariaLabel?: string
    description?: string
    disabled?: boolean
    id?: string
  }>(),
  {
    label: undefined,
    ariaLabel: undefined,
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
  <div class="flex min-h-11 items-center justify-between gap-4 dense:min-h-9">
    <label
      v-if="label || $slots.default"
      :for="switchId"
      class="min-w-0 flex-1 select-none"
      :class="disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'"
    >
      <span class="block text-body font-medium text-ink dense:text-data">
        <slot>{{ label }}</slot>
      </span>
      <span v-if="description" class="mt-0.5 block text-label text-ink-muted">
        {{ typo(description) }}
      </span>
    </label>

    <SwitchRoot
      :id="switchId"
      :model-value="modelValue"
      :disabled="disabled"
      :aria-label="label || $slots.default ? undefined : ariaLabel"
      class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors before:absolute before:-inset-x-1 before:-inset-y-[10px] duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
      :class="modelValue ? 'border-accent bg-accent' : 'border-track-border bg-track'"
      @update:model-value="handleUpdate"
    >
      <SwitchThumb
        class="pointer-events-none block rounded-full transition-[transform,width,height,background-color] duration-[var(--duration-fast)] motion-reduce:transition-[background-color]"
        :class="
          modelValue
            ? 'size-[18px] translate-x-[22px] bg-thumb shadow-xs'
            : 'size-3.5 translate-x-[4px] bg-track-border'
        "
      />
    </SwitchRoot>
  </div>
</template>
