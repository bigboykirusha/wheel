<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    label: string
    remaining: number | null
    cap: number | null
    lowThreshold?: number
    isLive?: boolean
  }>(),
  {
    lowThreshold: 3,
    isLive: true,
  }
)

const pct = computed(() => {
  if (props.cap === null || props.remaining === null || props.cap <= 0) return 100
  return Math.max(0, Math.min(100, Math.round((props.remaining / props.cap) * 100)))
})

const tone = computed<'neutral' | 'ok' | 'warn' | 'danger'>(() => {
  if (props.cap === null || props.remaining === null) return 'neutral'
  if (!props.isLive) return 'neutral'
  if (props.remaining === 0) return 'danger'
  if (props.remaining <= props.lowThreshold) return 'warn'
  return 'ok'
})
</script>

<template>
  <div class="w-full max-w-[160px] space-y-1.5">
    <div class="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
      <span class="truncate text-ink-secondary">{{ label }}</span>
      <span
        class="shrink-0 font-medium"
        :class="
          tone === 'danger'
            ? 'text-status-danger'
            : tone === 'warn'
              ? 'text-status-warning'
              : 'text-ink'
        "
      >
        {{ cap === null ? '∞' : `${remaining}/${cap}` }}
      </span>
    </div>
    <div v-if="cap !== null" class="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
      <div
        class="h-full rounded-full"
        :class="
          tone === 'danger'
            ? 'bg-[#DC2626]'
            : tone === 'warn'
              ? 'bg-[#D97706]'
              : tone === 'ok'
                ? 'bg-accent'
                : 'bg-[#A1A1AA]'
        "
        :style="{ width: pct + '%' }"
      />
    </div>
  </div>
</template>
