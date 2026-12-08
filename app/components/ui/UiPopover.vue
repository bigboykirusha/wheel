<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'

withDefaults(
  defineProps<{
    align?: 'start' | 'center' | 'end'
    widthClass?: string
  }>(),
  {
    align: 'end',
    widthClass: 'w-80',
  }
)

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :align="align"
        :side-offset="8"
        class="reme-popover z-dialog max-h-[var(--reka-popover-content-available-height)] max-w-[var(--reka-popover-content-available-width)] overflow-y-auto overscroll-contain rounded-card border border-border bg-surface p-4 text-ink shadow-[var(--shadow-popover)] focus:outline-none"
        :class="widthClass"
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
