<script setup lang="ts">
export interface TabItem {
  id: string
  label: string
  count?: number | string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    items: TabItem[]
    variant?: 'underline' | 'segmented'
    size?: 'sm' | 'md'
    ariaLabel?: string
  }>(),
  {
    variant: 'underline',
    size: 'md',
    ariaLabel: 'Вкладки',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const list = ref<HTMLElement | null>(null)
const tabStop = computed(() => {
  return (
    props.items.find((item) => item.id === props.modelValue && !item.disabled)?.id ??
    props.items.find((item) => !item.disabled)?.id
  )
})

function handleKeyboard(event: KeyboardEvent) {
  const tabs = Array.from(
    list.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled') ?? []
  )
  if (!tabs.length) return

  const current = tabs.indexOf(event.target as HTMLButtonElement)
  let next: number
  switch (event.key) {
    case 'ArrowLeft':
      next = (current - 1 + tabs.length) % tabs.length
      break
    case 'ArrowRight':
      next = (current + 1) % tabs.length
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = tabs.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  tabs[next]?.focus()
  tabs[next]?.click()
}
</script>

<template>
  <div
    ref="list"
    role="tablist"
    :aria-label="ariaLabel"
    class="flex min-w-0 max-w-full items-center overflow-x-auto"
    :class="
      variant === 'segmented'
        ? 'inline-flex gap-0.5 rounded-control bg-surface-elevated p-0.5'
        : 'gap-1 border-b border-border'
    "
    @keydown="handleKeyboard"
  >
    <button
      v-for="item in items"
      :key="item.id"
      role="tab"
      type="button"
      :aria-selected="modelValue === item.id"
      :tabindex="tabStop === item.id ? 0 : -1"
      :disabled="item.disabled"
      class="relative inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45"
      :class="[
        variant === 'segmented'
          ? [
              size === 'sm' ? 'px-2.5 text-xs md:min-h-8' : 'px-3 text-[13px] md:min-h-9',
              'rounded-sm',
              modelValue === item.id
                ? 'bg-surface text-ink'
                : 'text-ink-secondary [@media(hover:hover)]:hover:text-ink',
            ]
          : [
              size === 'sm' ? 'px-2.5 py-2.5 text-xs' : 'px-3 py-3 text-[13px]',
              modelValue === item.id
                ? 'text-ink'
                : 'text-ink-secondary [@media(hover:hover)]:hover:text-ink',
            ],
      ]"
      @click="emit('update:modelValue', item.id)"
    >
      <span>{{ item.label }}</span>
      <span v-if="item.count !== undefined" class="text-[11px] text-ink-secondary tabular-nums">
        {{ item.count }}
      </span>
      <span
        v-if="variant === 'underline' && modelValue === item.id"
        aria-hidden="true"
        class="absolute inset-x-1.5 bottom-0 h-[2px] rounded-t-full bg-accent"
      />
    </button>
  </div>
</template>
