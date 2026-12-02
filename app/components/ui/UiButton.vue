<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    block?: boolean
    pill?: boolean
    iconOnly?: boolean
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
    block: false,
    pill: false,
    iconOnly: false,
  }
)

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'dark':
      return 'bg-[var(--zinc-900)] text-accent-ink [@media(hover:hover)]:hover:bg-[var(--zinc-800)]'
    case 'secondary':
      return 'border border-border-strong bg-surface text-ink [@media(hover:hover)]:hover:bg-surface-elevated'
    case 'ghost':
      return 'bg-transparent text-ink-secondary [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink'
    case 'danger':
      return 'border border-status-danger-border bg-status-danger-bg text-status-danger [@media(hover:hover)]:hover:bg-[#FEE2E2]'
    default:
      return 'bg-accent text-accent-ink [@media(hover:hover)]:hover:bg-accent-hover'
  }
})

const sizeClasses = computed(() => {
  if (props.iconOnly) {
    if (props.size === 'sm') return 'size-11 p-0 text-xs md:size-8'
    if (props.size === 'lg') return 'size-11 p-0 text-sm'
    return 'size-11 p-0 text-[13px] md:size-9'
  }
  if (props.size === 'sm') return 'min-h-11 px-3 text-xs gap-1.5 md:min-h-8'
  if (props.size === 'lg') return 'min-h-11 px-5 text-[14.5px] gap-2'
  return 'min-h-11 px-4 text-sm gap-2 md:min-h-10'
})
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    class="inline-flex shrink-0 items-center justify-center font-medium transition-[background-color,border-color,color,opacity,transform] duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
    :class="[
      variantClasses,
      sizeClasses,
      pill ? 'rounded-full' : 'rounded-control',
      block ? 'w-full' : '',
    ]"
  >
    <span
      v-if="loading"
      aria-hidden="true"
      class="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
    <slot />
  </button>
</template>
