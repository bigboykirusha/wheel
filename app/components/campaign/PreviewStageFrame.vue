<script setup lang="ts">
import CampaignPage from '~/components/campaign/CampaignPage.vue'
import type {
  CampaignViewModel,
  EntitlementStatus,
  PublicScreenState,
} from '~~/shared/constants/presets'

export type PreviewViewport = 'desktop' | 'iphone' | '360'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    viewport: PreviewViewport
    screenState: PublicScreenState
    resultStatus?: EntitlementStatus
    wonSectorId?: string | null

    simulateDepleted?: boolean
    selectedSectorId?: string | null
  }>(),
  {
    resultStatus: 'ISSUED',
    wonSectorId: null,
    simulateDepleted: false,
    selectedSectorId: null,
  }
)

const contactOpen = defineModel<boolean>('contactOpen', { default: false })
const emit = defineEmits<{
  spinComplete: [payload: { sectorId: string }]
}>()

const hostRef = ref<HTMLElement | null>(null)
const scrollRegion = ref<HTMLElement | null>(null)
const hostWidth = ref(840)
const hostHeight = ref(680)
const campaignRef = ref<InstanceType<typeof CampaignPage> | null>(null)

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

// Dimensions are logical screen pixels. Reserve device chrome outside the interactive page.
const devices = {
  desktop: { width: 1440, height: 900, top: 48, bottom: 0, bezel: 14, stand: 96 },
  iphone: { width: 440, height: 956, top: 60, bottom: 28, bezel: 10, stand: 0 },
  '360': { width: 360, height: 640, top: 28, bottom: 16, bezel: 8, stand: 0 },
} as const
const device = computed(() => devices[props.viewport])
const pageHeight = computed(() => device.value.height - device.value.top - device.value.bottom)
const frame = computed(() => ({
  width: device.value.width + 2 * device.value.bezel,
  height: device.value.height + 2 * device.value.bezel + device.value.stand,
}))
const scale = computed(() =>
  Math.min(1, hostWidth.value / frame.value.width, hostHeight.value / frame.value.height)
)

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
      class="relative shrink-0"
      :style="{ width: frame.width * scale + 'px', height: frame.height * scale + 'px' }"
    >
      <div
        class="device absolute left-0 top-0 origin-top-left"
        :class="'device--' + viewport"
        :style="{
          width: frame.width + 'px',
          height: device.height + 2 * device.bezel + 'px',
          padding: device.bezel + 'px',
          transform: 'scale(' + scale + ')',
        }"
      >
        <div class="device-screen">
          <div class="device-bar" :style="{ height: device.top + 'px' }" aria-hidden="true">
            <template v-if="viewport === 'desktop'"
              ><span class="window-dots">● ● ●</span
              ><span class="address">/c/{{ campaign.slug }}</span></template
            >
            <template v-else
              ><span>9:41</span><span v-if="viewport === 'iphone'" class="island" /><span
                class="battery"
            /></template>
          </div>
          <div
            ref="scrollRegion"
            class="overflow-x-hidden overflow-y-auto overscroll-contain"
            :style="{ height: pageHeight + 'px', '--campaign-viewport-height': pageHeight + 'px' }"
          >
            <CampaignPage
              ref="campaignRef"
              v-model:contact-open="contactOpen"
              :style="{ minHeight: `${pageHeight}px` }"
              :campaign="campaign"
              mode="preview"
              :screen-state="screenState"
              :result-status="resultStatus"
              :won-sector-id="wonSectorId"
              :simulate-depleted="simulateDepleted"
              :selected-sector-id="selectedSectorId"
              @spin-complete="emit('spinComplete', $event)"
            />
          </div>
          <div
            v-if="device.bottom"
            class="device-bottom"
            :style="{ height: device.bottom + 'px' }"
            aria-hidden="true"
          >
            <span />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.device {
  border-radius: 58px;
  background: var(--reme-ink-900);
  box-shadow:
    inset 0 0 0 2px var(--reme-stone-500),
    inset 0 0 0 5px var(--reme-obsidian-deep);
}
.device-screen {
  height: 100%;
  overflow: hidden;
  border-radius: 48px;
  background: var(--reme-porcelain);
}
.device-bar,
.device-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  padding-inline: 36px;
  font-weight: 600;
  color: var(--reme-ink-900);
}
.island {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: 122px;
  height: 34px;
  background: var(--reme-ink-900);
  border-radius: 999px;
}
.battery {
  width: 24px;
  height: 12px;
  border: 2px solid currentColor;
  border-radius: 4px;
  background: currentColor;
  background-clip: content-box;
  padding: 1px;
}
.device-bottom {
  justify-content: center;
}
.device-bottom span {
  width: 30%;
  height: 5px;
  border-radius: 4px;
  background: var(--reme-ink-900);
}
.device--360 {
  border-radius: 28px;
}
.device--360 .device-screen {
  border-radius: 20px;
}
.device--desktop {
  border-radius: 22px;
}
.device--desktop .device-screen {
  border-radius: 10px;
}
.device--desktop::before,
.device--desktop::after {
  position: absolute;
  content: '';
  left: 50%;
  transform: translateX(-50%);
  background: linear-gradient(var(--reme-stone-500), var(--reme-stone-400));
}
.device--desktop::before {
  top: 100%;
  width: 10%;
  height: 80px;
}
.device--desktop::after {
  top: calc(100% + 80px);
  width: 25%;
  height: 16px;
  border-radius: 12px 12px 4px 4px;
}
.device--desktop .device-bar {
  justify-content: center;
  border-bottom: 1px solid var(--reme-stone-400);
}
.window-dots {
  position: absolute;
  left: 20px;
  color: var(--reme-stone-500);
}
.address {
  font-size: 16px;
  font-weight: 400;
  background: var(--reme-stone-50);
  border: 1px solid var(--reme-stone-300);
  border-radius: 8px;
  width: 45%;
  text-align: center;
}
</style>
