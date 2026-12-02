<script setup lang="ts">
import { X } from '@lucide/vue'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    size?: 'sm' | 'md' | 'lg'
    portalTo?: string | HTMLElement
  }>(),
  {
    description: undefined,
    size: 'md',
    portalTo: 'body',
  }
)

const open = defineModel<boolean>('open', { default: false })
let opener: HTMLElement | null = null

watch(
  open,
  (visible) => {
    if (visible && import.meta.client && document.activeElement instanceof HTMLElement) {
      opener = document.activeElement
    }
  },
  { flush: 'sync', immediate: true }
)

function restoreFocus(event: Event) {
  if (opener?.isConnected) {
    event.preventDefault()
    opener.focus({ preventScroll: true })
  }
  opener = null
}

const maxWidthClass = computed(() => {
  if (props.size === 'sm') return 'max-w-sm'
  if (props.size === 'lg') return 'max-w-2xl'
  return 'max-w-lg'
})
</script>

<template>
  <DialogRoot v-model:open="open">
    <slot name="trigger" />
    <DialogPortal :to="portalTo">
      <DialogOverlay class="fixed inset-0 z-40 bg-[var(--zinc-900)]/45" />
      <DialogContent
        class="fixed top-1/2 left-1/2 z-50 max-h-[88dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-border bg-surface p-6 text-ink shadow-[var(--shadow-popover)] focus:outline-none"
        :class="maxWidthClass"
        @close-auto-focus="restoreFocus"
      >
        <div class="flex items-start justify-between gap-4 border-b border-border pb-3.5">
          <div class="min-w-0">
            <DialogTitle class="text-base font-semibold tracking-[-0.01em] text-ink">
              {{ title }}
            </DialogTitle>
            <DialogDescription
              v-if="description"
              class="mt-1 text-xs leading-relaxed text-ink-secondary"
            >
              {{ description }}
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Закрыть диалог"
            class="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink"
          >
            <X class="h-4 w-4" />
          </DialogClose>
        </div>

        <div class="mt-4">
          <slot />
        </div>

        <div
          v-if="$slots.footer"
          class="mt-5 flex items-center justify-end gap-2 border-t border-border pt-4"
        >
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
