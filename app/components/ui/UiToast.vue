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
    class="no-print pointer-events-none fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-toast flex w-[calc(100%-max(1rem,env(safe-area-inset-left))-max(1rem,env(safe-area-inset-right)))] max-w-sm flex-col gap-2"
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
        class="mt-0.5 size-4 shrink-0"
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
        class="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-[var(--duration-fast)] dense:size-9 hover:bg-surface-elevated hover:text-ink"
        @click="dismiss(item.id)"
      >
        <X aria-hidden="true" class="size-4" />
      </button>
    </div>
  </TransitionGroup>
</template>
