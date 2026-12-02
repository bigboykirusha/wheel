<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'

withDefaults(
  defineProps<{
    align?: 'start' | 'center' | 'end'
    sideOffset?: number
    widthClass?: string
    portalTo?: string | HTMLElement
  }>(),
  {
    align: 'end',
    sideOffset: 8,
    widthClass: 'w-80',
    portalTo: 'body',
  }
)

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal :to="portalTo">
      <PopoverContent
        :align="align"
        :side-offset="sideOffset"
        class="z-50 rounded-card border border-border bg-surface p-4 text-ink shadow-[var(--shadow-popover)] focus:outline-none"
        :class="widthClass"
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
