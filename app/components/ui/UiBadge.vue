<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    tone?: 'success' | 'warning' | 'danger' | 'neutral' | 'brand'
    dot?: boolean
    size?: 'sm' | 'md'
  }>(),
  {
    tone: 'neutral',
    dot: false,
    size: 'md',
  }
)

const toneClasses = computed(() => {
  switch (props.tone) {
    case 'success':
      return {
        wrap: 'bg-status-success-bg text-status-success ring-status-success-border',
        dot: 'bg-status-success-dot',
      }
    case 'warning':
      return {
        wrap: 'bg-status-warning-bg text-status-warning ring-status-warning-border',
        dot: 'bg-status-warning-dot',
      }
    case 'danger':
      return {
        wrap: 'bg-status-danger-bg text-status-danger ring-status-danger-border',
        dot: 'bg-status-danger-dot',
      }
    case 'brand':
      return {
        wrap: 'bg-badge-brand-bg text-badge-brand-ink ring-badge-brand-border',
        dot: 'bg-badge-brand-dot',
      }
    default:
      return {
        wrap: 'bg-badge-neutral-bg text-badge-neutral-ink ring-badge-neutral-border',
        dot: 'bg-badge-neutral-dot',
      }
  }
})
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-1.5 rounded-full text-caption font-medium whitespace-nowrap ring-1 ring-inset"
    :class="[toneClasses.wrap, size === 'sm' ? 'px-2 py-0.5' : 'px-2.5 py-0.5']"
  >
    <span
      v-if="dot"
      aria-hidden="true"
      class="size-1.5 shrink-0 rounded-full"
      :class="toneClasses.dot"
    />
    <slot />
  </span>
</template>
