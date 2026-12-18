<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    /** danger-quiet: an irreversible action offered in place; the loud danger fill is for its confirmation. */
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-quiet'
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

const isInactive = computed(() => props.disabled && !props.loading)

const variantClasses = computed(() => {
  // Disabled reads as neutral paper, never as a faded brand colour.
  if (isInactive.value) {
    return props.variant === 'ghost' || props.variant === 'danger-quiet'
      ? 'bg-transparent text-control-disabled-ink'
      : 'border border-border bg-control-disabled text-control-disabled-ink'
  }
  switch (props.variant) {
    case 'secondary':
      return 'border border-control-border bg-surface bg-linear-to-b from-surface to-surface-subtle/60 text-ink shadow-[var(--shadow-control)] hover:border-ink-muted hover:bg-surface-elevated hover:from-surface-elevated hover:to-surface-elevated'
    case 'ghost':
      return 'bg-transparent text-ink-secondary hover:bg-surface-elevated hover:text-ink'
    case 'danger':
      // Loud only where it confirms: a solid terracotta fill, never a pale tint that reads as disabled.
      return 'border border-transparent bg-status-danger text-status-danger-ink hover:bg-status-danger-strong'
    case 'danger-quiet':
      return 'bg-transparent text-status-danger hover:bg-status-danger-bg'
    default:
      // The transparent border keeps the button's edge in forced-colors mode.
      // Lit from above, with a shadow in the action's own colour that deepens on hover.
      return 'border border-transparent bg-accent bg-linear-to-b from-white/12 to-white/0 text-accent-ink shadow-[var(--shadow-action)] hover:bg-accent-hover hover:shadow-[var(--shadow-action-hover)]'
  }
})

const sizeClasses = computed(() => {
  if (props.iconOnly) {
    return props.size === 'lg' ? 'size-11 p-0' : 'size-11 p-0 dense:size-9'
  }
  if (props.size === 'sm') return 'min-h-11 px-3 text-body dense:min-h-9 dense:text-data'
  if (props.size === 'lg') return 'min-h-11 px-5 text-body'
  return 'min-h-11 px-3.5 text-body dense:min-h-9 dense:text-data'
})

const gapClass = computed(() => (props.size === 'sm' ? 'gap-1.5' : 'gap-2'))

const sharedClasses = computed(() => [
  'relative inline-flex max-w-full shrink-0 items-center justify-center rounded-control font-medium transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
  variantClasses.value,
  sizeClasses.value,
  props.block ? 'w-full' : '',
  isInactive.value ? 'pointer-events-none' : 'motion-safe:active:scale-[0.97]',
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
    v-if="isLink && !disabled && !loading"
    :to="to || href"
    :target="target"
    :rel="rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)"
    :external="external || Boolean(href)"
    :class="sharedClasses"
  >
    <span class="inline-flex min-w-0 items-center justify-center" :class="gapClass">
      <slot />
    </span>
  </NuxtLink>
  <button
    v-else
    :type="isLink ? 'button' : type"
    :disabled="disabled"
    :aria-disabled="loading || undefined"
    :aria-busy="loading || undefined"
    class="disabled:cursor-not-allowed aria-busy:cursor-wait aria-busy:motion-safe:active:scale-100"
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
