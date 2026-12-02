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
        dot: 'bg-[#16A34A]',
      }
    case 'warning':
      return {
        wrap: 'bg-status-warning-bg text-status-warning ring-status-warning-border',
        dot: 'bg-[#D97706]',
      }
    case 'danger':
      return {
        wrap: 'bg-status-danger-bg text-status-danger ring-status-danger-border',
        dot: 'bg-[#DC2626]',
      }
    case 'brand':
      return {
        wrap: 'bg-[#F4EFE4] text-[#473F2B] ring-[#E2DAC8]',
        dot: 'bg-[#5A5037]',
      }
    default:
      return {
        wrap: 'bg-[#F4F4F5] text-[#52525B] ring-[#E4E4E7]',
        dot: 'bg-[#71717A]',
      }
  }
})
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset"
    :class="[
      toneClasses.wrap,
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[11.5px]',
    ]"
  >
    <span
      v-if="dot"
      aria-hidden="true"
      class="h-1.5 w-1.5 shrink-0 rounded-full"
      :class="toneClasses.dot"
    />
    <slot />
  </span>
</template>
