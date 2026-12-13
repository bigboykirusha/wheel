<script setup lang="ts">
import { MONOGRAM_PATH, WORDMARK_PATH, WORDMARK_VIEW_BOX } from '~~/shared/constants/reme-wordmark'
/**
 * Official Re'Me Clinic vector marks extracted verbatim from reme-clinic.ru:
 * - wordmark: RE\ME (from official logo-ReMe-grey.svg)
 * - monogram: RE'   (from official short-logo-ReMe-blac.svg)
 * Normalized to fill="currentColor" with zero duplicate IDs or <style> leaks.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'wordmark' | 'monogram'
    crop?: 'trimmed' | 'clearspace'
    label?: string
  }>(),
  {
    variant: 'wordmark',
    crop: 'trimmed',
    label: "Re'Me Clinic",
  }
)

const viewBox = computed(() => {
  if (props.variant === 'monogram') {
    return props.crop === 'clearspace' ? '0 0 89 68.16' : '21 20.5 47.6 27.2'
  }
  return props.crop === 'clearspace' ? '0 0 132.5 66.77' : WORDMARK_VIEW_BOX.join(' ')
})

const pathD = computed(() => (props.variant === 'monogram' ? MONOGRAM_PATH : WORDMARK_PATH))
</script>

<template>
  <svg
    :viewBox="viewBox"
    fill="currentColor"
    role="img"
    :aria-label="label"
    class="inline-block shrink-0 select-none"
  >
    <path :d="pathD" />
  </svg>
</template>
