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
    modal?: boolean
    dismissible?: boolean
    sheetOnPhone?: boolean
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
    modal: true,
    dismissible: true,
    sheetOnPhone: false,
    returnFocus: undefined,
  }
)

const emit = defineEmits<{ openAutoFocus: [event: Event] }>()

const open = defineModel<boolean>('open', { default: false })
const body = ref<HTMLElement | null>(null)
const bodyScrollable = ref(false)
const sheetViewportStyle = ref<Record<string, string>>()
let opener: HTMLElement | null = null
if (import.meta.client) trackLastPressed()

watch(
  body,
  (element, _, onCleanup) => {
    bodyScrollable.value = false
    if (!element) return
    const measure = () => {
      bodyScrollable.value = element.scrollHeight > element.clientHeight
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    onCleanup(() => observer.disconnect())
  },
  { flush: 'post' }
)

watch(
  () => open.value && props.sheetOnPhone && props.modal,
  (active, _, onCleanup) => {
    if (!active || !import.meta.client || !window.visualViewport) return
    const viewport = window.visualViewport
    const sync = () => {
      // Keep the footer above the keyboard while allowing native pinch zoom.
      sheetViewportStyle.value =
        viewport.scale > 1.01
          ? undefined
          : {
              '--dialog-sheet-height': `${viewport.height}px`,
              '--dialog-sheet-bottom': `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`,
            }
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    onCleanup(() => {
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      sheetViewportStyle.value = undefined
    })
  },
  { immediate: true }
)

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
    // Reopened while the previous dialog is still animating out: focus is inside the closing
    // panel, which is about to disappear. Keep the opener from the first opening.
    if (candidate?.closest('[role="dialog"][data-state="closed"]') && opener?.isConnected) return
    opener = candidate ? resolveOpener(candidate) : null
  },
  { flush: 'sync', immediate: true }
)

function restoreFocus(event: Event) {
  if (!props.modal) {
    event.preventDefault()
    opener = null
    return
  }
  const preferred = props.returnFocus?.()
  const target = preferred?.isConnected ? preferred : opener?.isConnected ? opener : null
  if (target) {
    event.preventDefault()
    target.focus({ preventScroll: true })
  }
  opener = null
}

function guardDismiss(event: Event) {
  if (!props.dismissible) event.preventDefault()
}

const maxWidthClass = computed(() => {
  if (props.size === 'sm') return 'max-w-sm'
  if (props.size === 'lg') return 'max-w-2xl'
  return 'max-w-lg'
})
</script>

<template>
  <DialogRoot v-model:open="open" :modal="modal">
    <slot name="trigger" />
    <DialogPortal :to="portalTo">
      <DialogOverlay v-if="modal" class="reme-overlay fixed inset-0 z-40 bg-scrim/45" />
      <Transition v-else name="reme-fade">
        <div
          v-if="open"
          aria-hidden="true"
          class="pointer-events-none fixed inset-0 z-40 bg-scrim/45"
        />
      </Transition>
      <DialogContent
        class="dialog-panel fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-card border border-border bg-surface p-4 text-ink shadow-[var(--shadow-popover)] focus:outline-none sm:p-6"
        :class="[
          maxWidthClass,
          modal ? 'max-h-[88dvh]' : 'max-h-[88%]',
          { 'dialog-sheet': sheetOnPhone },
        ]"
        :data-modal="modal || undefined"
        :style="sheetViewportStyle"
        @open-auto-focus="emit('openAutoFocus', $event)"
        @escape-key-down="guardDismiss"
        @interact-outside="(event) => (!modal ? event.preventDefault() : guardDismiss(event))"
        @close-auto-focus="restoreFocus"
      >
        <div class="flex shrink-0 items-start justify-between gap-4">
          <div class="min-w-0 wrap-anywhere">
            <DialogTitle class="text-section font-semibold text-ink">
              {{ title }}
            </DialogTitle>
            <DialogDescription v-if="description" class="mt-1 text-body text-ink-secondary">
              {{ description }}
            </DialogDescription>
          </div>
          <DialogClose
            data-dialog-close
            aria-label="Закрыть диалог"
            :disabled="!dismissible"
            class="-mt-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-[var(--duration-fast)] dense:size-9 [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink"
          >
            <X class="h-4 w-4" />
          </DialogClose>
        </div>

        <div
          v-if="$slots.default"
          ref="body"
          :tabindex="bodyScrollable ? 0 : undefined"
          class="-mx-1 mt-3 min-h-0 overflow-y-auto overscroll-contain px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:mt-4"
        >
          <slot />
        </div>

        <div
          v-if="$slots.footer"
          class="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border pt-3 sm:mt-5 sm:pt-4"
        >
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.dialog-panel[data-state='open'] {
  animation: reme-pop-in var(--duration-base) var(--ease-out-standard);
}

.dialog-panel[data-state='closed'] {
  animation: reme-pop-out var(--duration-fast) var(--ease-out-standard) both;
}

@container (width < 40rem) {
  /* The sheet travels further than a dialog grows, so it gets the reveal time. */
  .dialog-sheet[data-state='open'] {
    animation: reme-sheet-in var(--duration-reveal) var(--ease-out-standard);
  }

  .dialog-sheet[data-state='closed'] {
    animation: reme-sheet-out var(--duration-base) var(--ease-out-standard) both;
  }

  .dialog-sheet {
    inset: auto 0 0;
    width: 100%;
    max-width: none;
    max-height: calc(100% - 1rem);
    translate: none;
    border-width: 1px 0 0;
    border-radius: var(--radius-card-token) var(--radius-card-token) 0 0;
    padding-inline: var(--cmp-gutter, 1rem);
    padding-block-end: max(1rem, env(safe-area-inset-bottom));
  }

  .dialog-sheet[data-modal='true'] {
    bottom: var(--dialog-sheet-bottom, 0px);
    max-height: calc(var(--dialog-sheet-height, 100dvh) - 1rem - env(safe-area-inset-top));
  }
}
</style>
