<script setup lang="ts">
import { ChevronDown, ChevronRight } from '@lucide/vue'

/** Opens and closes an optional block of settings that follows it (the panel with `controls` id). */
defineProps<{ label: string; controls: string }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <button
    type="button"
    class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
    :aria-expanded="open"
    :aria-controls="controls"
    @click="open = !open"
  >
    <span class="inline-flex items-center gap-1.5">
      <ChevronDown v-if="open" class="size-4 shrink-0" aria-hidden="true" />
      <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
      {{ label }}
    </span>
  </button>
</template>
