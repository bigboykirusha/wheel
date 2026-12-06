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
    to?: string
    href?: string
    target?: string
    rel?: string
    external?: boolean
    disabled?: boolean
    loading?: boolean
    block?: boolean
    iconOnly?: boolean
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    to: undefined,
    href: undefined,
    target: undefined,
    rel: undefined,
    external: false,
    disabled: false,
    loading: false,
    block: false,
    iconOnly: false,
  }
)

const isLink = computed(() => Boolean(props.to || props.href))

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'secondary':
      return 'border border-control-border bg-surface text-ink shadow-[var(--shadow-control)] [@media(hover:hover)]:hover:border-ink-muted [@media(hover:hover)]:hover:bg-surface-elevated'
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
  if (props.size === 'sm') return 'min-h-11 px-3 text-body dense:min-h-9'
  if (props.size === 'lg') return 'min-h-11 px-5 text-body'
  return 'min-h-11 px-3.5 text-body dense:min-h-9'
})

const gapClass = computed(() => (props.size === 'sm' ? 'gap-1.5' : 'gap-2'))

const sharedClasses = computed(() => [
  'relative inline-flex shrink-0 items-center justify-center rounded-control font-medium transition-[background-color,border-color,color,opacity,transform] duration-[var(--duration-instant)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
  variantClasses.value,
  sizeClasses.value,
  props.block ? 'w-full' : '',
  props.disabled && !props.loading ? 'pointer-events-none opacity-50' : 'active:scale-[0.97]',
])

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
  <NuxtLink
    v-if="isLink"
    :to="to || href"
    :target="target"
    :rel="rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)"
    :external="external || Boolean(href)"
    :aria-disabled="disabled || undefined"
    :class="sharedClasses"
  >
    <span class="inline-flex min-w-0 items-center justify-center" :class="gapClass">
      <slot />
    </span>
  </NuxtLink>
  <button
    v-else
    :type="type"
    :disabled="disabled"
    :aria-disabled="loading || undefined"
    :aria-busy="loading || undefined"
    class="disabled:cursor-not-allowed aria-busy:cursor-wait aria-busy:active:scale-100"
    :class="sharedClasses"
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
      class="animate-reme-mark absolute inset-0 m-auto size-4"
    >
      <span
        class="block size-full animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    </span>
  </button>
</template>
