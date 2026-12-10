<script setup lang="ts">
import { buildSlicePath, type WheelSectorInput } from '~~/shared/domain/wheel'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorInput[]
    rimColor?: string
  }>(),
  {
    rimColor: '#68635A',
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
  <!-- A small plan of the real wheel: every sector on a stone disc, hairline dividers, a pin hub.
       The disc and dividers keep pale sectors visible, so the mark never reads as three blades. -->
  <svg viewBox="0 0 100 100" aria-hidden="true" class="block h-full w-full shrink-0">
    <circle cx="50" cy="50" r="47.5" fill="#EFE9DD" :stroke="rimColor" stroke-width="1.5" />
    <path
      v-for="item in slices"
      :key="item.id"
      :d="item.d"
      :fill="item.color"
      stroke="rgba(31, 29, 26, 0.38)"
      stroke-width="1"
    />
    <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(31, 29, 26, 0.38)" stroke-width="1" />
    <circle cx="50" cy="50" r="5" fill="#FFFFFF" :stroke="rimColor" stroke-width="1.5" />
  </svg>
</template>
