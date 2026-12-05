<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    /**
     * sm / md: 44px, 36px with a precise pointer from 1024px (`dense:`).
     * lg: 44px everywhere — irreversible confirmations and the screen's main action.
     */
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    block?: boolean
    iconOnly?: boolean
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
    block: false,
    iconOnly: false,
  }
)

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'secondary':
      return 'border border-border-strong bg-surface text-ink [@media(hover:hover)]:hover:bg-surface-elevated'
    case 'ghost':
      return 'bg-transparent text-ink-secondary [@media(hover:hover)]:hover:bg-surface-elevated [@media(hover:hover)]:hover:text-ink'
    case 'danger':
      return 'border border-status-danger-border bg-status-danger-bg text-status-danger [@media(hover:hover)]:hover:bg-status-danger-bg-hover'
    default:
      return 'bg-accent text-accent-ink [@media(hover:hover)]:hover:bg-accent-hover'
  }
})

const sizeClasses = computed(() => {
  if (props.iconOnly) {
    return props.size === 'lg' ? 'size-11 p-0' : 'size-11 p-0 dense:size-9'
  }
  if (props.size === 'sm') return 'min-h-11 px-3 text-label dense:min-h-9'
  if (props.size === 'lg') return 'min-h-11 px-5 text-body'
  return 'min-h-11 px-4 text-body dense:min-h-9'
})

const gapClass = computed(() => (props.size === 'sm' ? 'gap-1.5' : 'gap-2'))

/**
 * A loading button stays enabled so it keeps keyboard focus (a disabled one drops focus to
 * <body>), and it ignores presses until the work is done.
 */
function blockWhileLoading(event: MouseEvent) {
  if (!props.loading) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    :aria-disabled="loading || undefined"
    :aria-busy="loading || undefined"
    class="relative inline-flex shrink-0 items-center justify-center font-medium transition-[background-color,border-color,color,opacity,transform] duration-[var(--duration-instant)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus enabled:not-aria-busy:active:scale-[0.97] disabled:cursor-not-allowed aria-busy:cursor-wait"
    :class="[
      variantClasses,
      sizeClasses,
      'rounded-control',
      block ? 'w-full' : '',
      disabled && !loading ? 'opacity-50' : '',
    ]"
    @click.capture="blockWhileLoading"
  >
    <!-- The label stays in the layout (and in the accessible name) while loading, so the width holds. -->
    <span
      class="inline-flex min-w-0 items-center justify-center transition-opacity duration-[var(--duration-fast)]"
      :class="[gapClass, loading ? 'opacity-0' : '']"
    >
      <slot />
    </span>
    <span
      v-if="loading"
      aria-hidden="true"
      class="absolute inset-0 m-auto size-4 animate-reme-mark"
    >
      <span
        class="block size-full animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    </span>
  </button>
</template>
