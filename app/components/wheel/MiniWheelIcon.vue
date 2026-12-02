<script setup lang="ts">
import { buildSlicePath, type WheelSectorInput } from '~~/shared/domain/wheel'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorInput[]
    rimColor?: string
  }>(),
  {
    rimColor: '#52525B',
  }
)

const slices = computed(() => {
  const list = props.sectors.filter((s) => s.status !== 'ARCHIVED').slice(0, 12)
  const step = 360 / Math.max(1, list.length)
  return list.map((s, idx) => ({
    id: s.id,
    color: s.colorHex,
    d: buildSlicePath(50, 50, 44, idx * step, (idx + 1) * step),
  }))
})
</script>

<template>
  <svg viewBox="0 0 100 100" aria-hidden="true" class="block h-full w-full shrink-0">
    <circle cx="50" cy="50" r="47" fill="none" :stroke="rimColor" stroke-width="3" />
    <path
      v-for="item in slices"
      :key="item.id"
      :d="item.d"
      :fill="item.color"
      stroke="rgba(31, 29, 26, 0.16)"
      stroke-width="1.2"
    />
    <circle cx="50" cy="50" r="11" fill="#FFFFFF" :stroke="rimColor" stroke-width="2" />
  </svg>
</template>
