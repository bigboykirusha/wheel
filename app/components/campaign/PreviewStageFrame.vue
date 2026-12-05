<script setup lang="ts">
import CampaignPage from '~/components/campaign/CampaignPage.vue'
import type {
  CampaignViewModel,
  EntitlementStatus,
  PublicScreenState,
} from '~~/shared/constants/presets'

export type PreviewViewport = 'desktop' | '390' | '360'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    viewport: PreviewViewport
    screenState: PublicScreenState
    resultStatus?: EntitlementStatus
    wonSectorId?: string | null
    wonCode?: string
    isTestMode?: boolean
    simulateDepleted?: boolean
    interactiveWedges?: boolean
    directSelect?: boolean
    selectedSectorId?: string | null
    showXRay?: boolean
    showSafeArea360?: boolean
    previewStep?: 'intro' | 'form'
  }>(),
  {
    resultStatus: 'ISSUED',
    wonSectorId: null,
    wonCode: 'REME-8K4P9M2N',
    isTestMode: false,
    simulateDepleted: false,
    interactiveWedges: false,
    directSelect: false,
    selectedSectorId: null,
    showXRay: false,
    showSafeArea360: false,
    previewStep: undefined,
  }
)

const emit = defineEmits<{
  selectSector: [sectorId: string]
  focusZone: [zone: 'campaign' | 'appearance' | 'sectors' | 'form' | 'result']
  spinComplete: [payload: { sectorId: string }]
  resetResult: []
}>()

const hostRef = ref<HTMLElement | null>(null)
const scrollRegion = ref<HTMLElement | null>(null)
const hostWidth = ref(840)
const hostHeight = ref(680)
const campaignRef = ref<InstanceType<typeof CampaignPage> | null>(null)

const DESKTOP_VIRTUAL_W = 1200
const DESKTOP_VIRTUAL_H = 900
const CHROME_HEIGHT = 28

let observer: ResizeObserver | null = null
onMounted(() => {
  if (!hostRef.value || typeof ResizeObserver === 'undefined') return
  const rect = hostRef.value.getBoundingClientRect()
  if (rect.width > 0) hostWidth.value = rect.width
  if (rect.height > 0) hostHeight.value = rect.height
  observer = new ResizeObserver((entries) => {
    const cr = entries[0]?.contentRect
    if (cr && cr.width > 0) hostWidth.value = cr.width
    if (cr && cr.height > 0) hostHeight.value = cr.height
  })
  observer.observe(hostRef.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
})

const dimensions = computed(() => {
  if (props.viewport === 'desktop') return { width: DESKTOP_VIRTUAL_W, height: DESKTOP_VIRTUAL_H }
  if (props.viewport === '360') return { width: 360, height: 640 }
  return { width: 390, height: 844 }
})

const scale = computed(() => {
  const { width, height } = dimensions.value
  const widthScale = Math.min(1, Math.max(1, hostWidth.value - 2) / width)
  // On narrow screens readable text matters more than fitting the whole mockup at once.
  return props.viewport === 'desktop'
    ? Math.min(widthScale, availableHeight.value / height)
    : widthScale
})

const availableHeight = computed(() => Math.max(1, hostHeight.value - CHROME_HEIGHT - 2))
const displayedHeight = computed(() =>
  Math.min(dimensions.value.height * scale.value, availableHeight.value)
)

const shellStyle = computed(() => ({
  width: dimensions.value.width * scale.value + 2 + 'px',
  height: displayedHeight.value + CHROME_HEIGHT + 2 + 'px',
}))

const viewportStyle = computed(() => ({
  width: dimensions.value.width + 'px',
  height: displayedHeight.value / scale.value + 'px',
  containerType: 'inline-size' as const,
  transform: 'scale(' + scale.value + ')',
  transformOrigin: 'top left',
}))

watch(
  [() => props.screenState, () => props.viewport],
  () => {
    if (scrollRegion.value) scrollRegion.value.scrollTop = 0
  },
  { flush: 'post' }
)

defineExpose({
  triggerTestSpin: (winIdx?: number) => campaignRef.value?.triggerTestSpin(winIdx),
})
</script>

<template>
  <div ref="hostRef" class="flex h-full w-full items-center justify-center">
    <div
      class="relative shrink-0 overflow-hidden rounded-control border border-border-strong bg-surface"
      :style="shellStyle"
    >
      <div
        class="flex h-7 items-center justify-between gap-3 border-b border-border bg-canvas px-2.5 text-caption text-ink-secondary"
      >
        <span class="truncate font-mono">/c/{{ campaign.slug }}</span>
        <span class="shrink-0 tabular-nums"
          >{{ dimensions.width }} × {{ dimensions.height }} · {{ Math.round(scale * 100) }}%</span
        >
      </div>
      <div
        class="absolute top-7 left-0 overflow-hidden bg-[var(--reme-white)]"
        :style="viewportStyle"
      >
        <div
          ref="scrollRegion"
          class="size-full overflow-x-hidden overflow-y-auto overscroll-contain"
        >
          <CampaignPage
            ref="campaignRef"
            :style="{ minHeight: `${dimensions.height}px` }"
            :campaign="campaign"
            mode="preview"
            :screen-state="screenState"
            :result-status="resultStatus"
            :won-sector-id="wonSectorId"
            :won-code="wonCode"
            :is-test-mode="isTestMode"
            :simulate-depleted="simulateDepleted"
            :interactive-wedges="interactiveWedges"
            :direct-select="directSelect"
            :selected-sector-id="selectedSectorId"
            :show-x-ray="showXRay"
            :show-safe-area360="viewport !== 'desktop' && showSafeArea360"
            :preview-step="previewStep"
            @select-sector="emit('selectSector', $event)"
            @focus-zone="emit('focusZone', $event)"
            @spin-complete="emit('spinComplete', $event)"
            @reset-result="emit('resetResult')"
          />
        </div>
      </div>
    </div>
  </div>
</template>
