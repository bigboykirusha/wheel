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
import { getLastPressed, trackLastPressed } from '~/utils/last-pressed'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    size?: 'sm' | 'md' | 'lg'
    portalTo?: string | HTMLElement
    /**
     * Where focus goes on close when the result replaced the opener (a redeemed card,
     * a deleted row). Falls back to the opener, then to Reka's default.
     */
    returnFocus?: () => HTMLElement | null | undefined
  }>(),
  {
    description: undefined,
    size: 'md',
    portalTo: 'body',
    returnFocus: undefined,
  }
)

const open = defineModel<boolean>('open', { default: false })
let opener: HTMLElement | null = null
if (import.meta.client) trackLastPressed()

/** A menu item disappears with its menu: return focus to the button that opened the menu. */
function resolveOpener(active: HTMLElement): HTMLElement {
  const menu = active.closest<HTMLElement>('[role="menu"]')
  if (menu?.id) {
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(menu.id)}"]`)
    if (trigger) return trigger
  }
  return active
}

watch(
  open,
  (visible) => {
    if (!visible || !import.meta.client) return
    const active = document.activeElement
    const candidate =
      active instanceof HTMLElement && active !== document.body ? active : getLastPressed()
    opener = candidate ? resolveOpener(candidate) : null
  },
  { flush: 'sync', immediate: true }
)

function restoreFocus(event: Event) {
  const preferred = props.returnFocus?.()
  const target = preferred?.isConnected ? preferred : opener?.isConnected ? opener : null
  if (target) {
    event.preventDefault()
    target.focus({ preventScroll: true })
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
            <DialogTitle class="text-section font-semibold text-ink">
              {{ title }}
            </DialogTitle>
            <DialogDescription v-if="description" class="mt-1 text-body text-ink-secondary">
              {{ description }}
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Закрыть диалог"
            class="-mt-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-[var(--duration-fast)] dense:size-9 [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink"
          >
            <X class="h-4 w-4" />
          </DialogClose>
        </div>

        <div class="mt-4">
          <slot />
        </div>

        <div
          v-if="$slots.footer"
          class="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4"
        >
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
