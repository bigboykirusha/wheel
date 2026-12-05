<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from '@lucide/vue'
import { useToast, type ToastTone } from '~/composables/useToast'

const { toasts, dismiss } = useToast()

function toneStyle(tone: ToastTone) {
  switch (tone) {
    case 'success':
      return {
        wrap: 'border-status-success-border bg-surface text-ink',
        icon: CheckCircle2,
        iconClass: 'text-status-success',
      }
    case 'warning':
      return {
        wrap: 'border-status-warning-border bg-surface text-ink',
        icon: AlertTriangle,
        iconClass: 'text-status-warning',
      }
    case 'danger':
      return {
        wrap: 'border-status-danger-border bg-surface text-ink',
        icon: XCircle,
        iconClass: 'text-status-danger',
      }
    default:
      return {
        wrap: 'border-border bg-surface text-ink',
        icon: Info,
        iconClass: 'text-accent',
      }
  }
}
</script>

<template>
  <TransitionGroup
    tag="div"
    name="reme-toast"
    aria-live="polite"
    aria-atomic="false"
    class="no-print pointer-events-none fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
  >
    <div
      v-for="item in toasts"
      :key="item.id"
      role="status"
      class="pointer-events-auto flex items-start gap-2.5 rounded-card border p-3.5 shadow-[var(--shadow-popover)]"
      :class="toneStyle(item.tone).wrap"
    >
      <component
        :is="toneStyle(item.tone).icon"
        aria-hidden="true"
        class="mt-0.5 h-4 w-4 shrink-0"
        :class="toneStyle(item.tone).iconClass"
      />
      <div class="min-w-0 flex-1 text-label wrap-anywhere">
        <p class="text-body font-semibold text-ink">{{ item.title }}</p>
        <p v-if="item.description" class="mt-0.5 text-ink-secondary">
          {{ item.description }}
        </p>
      </div>
      <button
        type="button"
        aria-label="Скрыть уведомление"
        class="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-ink-muted dense:size-9 [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink"
        @click="dismiss(item.id)"
      >
        <X aria-hidden="true" class="h-3.5 w-3.5" />
      </button>
    </div>
  </TransitionGroup>
</template>
