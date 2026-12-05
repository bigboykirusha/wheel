<script setup lang="ts">
import RemeMark from '~/components/brand/RemeMark.vue'
import WheelSvg from '~/components/wheel/WheelSvg.vue'
import { useWheelSpin } from '~/composables/useWheelSpin'
import type { WheelRimStyle } from '~~/shared/constants/presets'
import { polarToXY, type WheelSectorDisplay } from '~~/shared/domain/wheel'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorDisplay[]
    rimStyle?: WheelRimStyle
    selectedSectorId?: string | null
    /** Lights the wedge a finished spin landed on; never re-aims the wheel. */
    landedSectorId?: string | null
    interactiveWedges?: boolean
    showXRay?: boolean
    sizeClass?: string
  }>(),
  {
    rimStyle: 'architectural',
    selectedSectorId: null,
    landedSectorId: null,
    interactiveWedges: false,
    showXRay: false,
    sizeClass: 'w-full max-w-[min(73cqw,20.5rem)] @3xl:max-w-[31rem]',
  }
)

const emit = defineEmits<{
  selectSector: [sectorId: string]
}>()

const uid = useId()
const espressoBezelId = `ws-espresso-${uid}`
const bronzeBezelId = `ws-bronze-${uid}`
const porcelainRimId = `ws-porcelain-${uid}`

/** Brass pegs on the porcelain rim, one per divider: what the pointer ticks against. */
const rimPegs = computed(() =>
  Array.from({ length: sliceCount.value }, (_, index) =>
    polarToXY(250, 250, 231.5, (index * 360) / sliceCount.value)
  )
)

const rotorRef = ref<HTMLElement | null>(null)
const pointerRef = ref<HTMLElement | null>(null)

const pointerPosition = computed<'top' | 'right'>(() =>
  props.rimStyle === 'sculpted' ? 'right' : 'top'
)
const pointerDeg = computed(() => (pointerPosition.value === 'right' ? 90 : 0))

const sliceCount = computed(() => Math.max(1, props.sectors.length))
const selectedIndex = computed(() =>
  props.sectors.findIndex((sector) => sector.id === props.selectedSectorId)
)

const { currentDeg, spinTo, focusSector } = useWheelSpin({
  rotorRef,
  pointerRef,
  pointerDeg: () => pointerDeg.value,
  initialDeg:
    pointerDeg.value - ((Math.max(0, selectedIndex.value) + 0.5) * 360) / sliceCount.value,
})

watch([selectedIndex, sliceCount, pointerDeg], ([index, count]) => {
  focusSector(Math.max(0, index), count)
})

const wheelProps = computed(() => {
  if (props.rimStyle === 'sculpted') {
    return {
      dividerColor: '#CBBFA3',
      dividerWidth: 1.5,
      dividerOpacity: 0.88,
      retainingRingColor: '#CBBFA3',
      retainingRingWidth: 1.6,
      retainingRingOpacity: 0.95,
      highlightStrokeColor: '#362D24',
      depletedFill: '#EAE3D6',
      depletedInk: '#5F5447',
      depletedHatchColor: '#B9AE9A',
      shadow: '0 14px 28px -12px rgba(59, 49, 39, 0.18)',
    }
  }
  if (props.rimStyle === 'medallion') {
    return {
      dividerColor: '#241F1A',
      dividerWidth: 1.6,
      dividerOpacity: 0.95,
      retainingRingColor: '#CFB87C',
      retainingRingWidth: 1.4,
      retainingRingOpacity: 0.55,
      highlightStrokeColor: '#CFB87C',
      depletedFill: '#463F36',
      depletedInk: '#D6CEBF',
      depletedHatchColor: '#786F62',
      shadow: '0 24px 60px -12px rgba(0, 0, 0, 0.52)',
    }
  }
  return {
    dividerColor: '#9C8E70',
    dividerWidth: 1.2,
    dividerOpacity: 0.55,
    retainingRingColor: '#8C7F60',
    retainingRingWidth: 1.4,
    retainingRingOpacity: 0.6,
    highlightStrokeColor: '#5A5037',
    depletedFill: '#F2EFE8',
    depletedInk: '#59554C',
    depletedHatchColor: '#C2B9A9',
    shadow: '0 30px 56px -30px rgba(59, 49, 39, 0.5), 0 10px 22px -14px rgba(59, 49, 39, 0.24)',
  }
})

defineExpose({
  spinTo: (winIndex: number, onFinish: () => void, landingOffsetRatio: number) =>
    spinTo({
      winIndex,
      sliceCount: props.sectors.length,
      landingOffsetRatio,
      onFinish,
    }),
})
</script>

<template>
  <!-- Symmetrically padded wrapper guarantees 3-o'clock dart never overflows 360px -->
  <div
    class="relative mx-auto"
    :class="[sizeClass, rimStyle === 'sculpted' ? 'px-4 @3xl:px-5' : '']"
  >
    <div class="relative isolate aspect-square w-full rounded-full">
      <!-- Warm light behind the wheel: it stands in the page instead of floating on it. -->
      <div aria-hidden="true" class="wheel-halo pointer-events-none absolute -inset-[14%] -z-10" />
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 rounded-full"
        :style="{ boxShadow: wheelProps.shadow }"
      />
      <!-- POINTER 1: 12-o'clock Faceted Breguet Finial (Architectural) -->
      <div
        v-if="rimStyle === 'architectural'"
        ref="pointerRef"
        class="pointer-events-none absolute -top-1 left-1/2 z-20 w-[min(7%,30px)] -translate-x-1/2"
        style="transform-origin: 50% 8px; filter: drop-shadow(0 4px 6px rgba(31, 29, 26, 0.28))"
      >
        <svg class="h-auto w-full" viewBox="0 0 26 46" aria-hidden="true">
          <polygon points="13,44 3,13 13,4" fill="#22201D" />
          <polygon points="13,44 23,13 13,4" fill="#423C34" />
          <line x1="13" y1="14" x2="13" y2="40" stroke="#DDD5C7" stroke-width="0.9" />
          <circle cx="13" cy="12" r="3.4" fill="#7B6F4B" stroke="#FFFFFF" stroke-width="1.3" />
        </svg>
      </div>

      <!-- POINTER 2: 3-o'clock Sculpted Concave Espresso Dart (Warm Travertine) -->
      <div
        v-else-if="rimStyle === 'sculpted'"
        ref="pointerRef"
        class="pointer-events-none absolute top-1/2 -right-3.5 z-20 -translate-y-1/2 @3xl:-right-4"
        style="transform-origin: 82% 50%; filter: drop-shadow(0 4px 8px rgba(47, 39, 32, 0.24))"
      >
        <svg width="44" height="28" viewBox="0 0 44 28" aria-hidden="true">
          <path
            d="M3 14 C13 11 22 4 31 4 C36.5 4 41 8.5 41 14 C41 19.5 36.5 24 31 24 C22 24 13 17 3 14 Z"
            fill="#362D24"
            stroke="#D6CCA6"
            stroke-width="1.5"
          />
          <line
            x1="11"
            y1="14"
            x2="27"
            y2="14"
            stroke="#D6CCA6"
            stroke-width="1.2"
            stroke-linecap="round"
          />
          <circle cx="31" cy="14" r="2.7" fill="#D6CCA6" />
        </svg>
      </div>

      <!-- POINTER 3: 12-o'clock Ivory-Champagne Obelisk (Dark Mineral Medallion) -->
      <div
        v-else
        ref="pointerRef"
        class="pointer-events-none absolute -top-0.5 left-1/2 z-20 w-[min(6%,26px)] -translate-x-1/2"
        style="transform-origin: 50% 8px; filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.45))"
      >
        <svg class="h-auto w-full" viewBox="0 0 26 46" aria-hidden="true">
          <polygon points="13,44 3,14 13,3" fill="#F5EFE4" />
          <polygon points="13,44 23,14 13,3" fill="#D5C398" />
          <circle cx="13" cy="13" r="3.4" fill="#241F1A" stroke="#CFB87C" stroke-width="1.4" />
        </svg>
      </div>

      <!-- HTML WAAPI ROTOR WRAPPER (WebKit/Safari safe) -->
      <div
        ref="rotorRef"
        class="h-full w-full rounded-full"
        :style="{ transform: 'rotate(' + currentDeg + 'deg)' }"
      >
        <WheelSvg
          :sectors="sectors"
          :pointer-position="pointerPosition"
          :divider-color="wheelProps.dividerColor"
          :divider-width="wheelProps.dividerWidth"
          :divider-opacity="wheelProps.dividerOpacity"
          :retaining-ring-color="wheelProps.retainingRingColor"
          :retaining-ring-width="wheelProps.retainingRingWidth"
          :retaining-ring-opacity="wheelProps.retainingRingOpacity"
          :highlight-stroke-color="wheelProps.highlightStrokeColor"
          :depleted-fill="wheelProps.depletedFill"
          :depleted-ink="wheelProps.depletedInk"
          :depleted-hatch-color="wheelProps.depletedHatchColor"
          :selected-sector-id="selectedSectorId"
          :landed-sector-id="landedSectorId"
          :interactive-wedges="interactiveWedges"
          :show-x-ray="showXRay"
          :base-rotation-deg="currentDeg"
          @select-sector="(id) => emit('selectSector', id)"
        >
          <template #rim>
            <template v-if="rimStyle === 'sculpted'">
              <defs>
                <linearGradient :id="espressoBezelId" x1="12%" y1="8%" x2="88%" y2="92%">
                  <stop offset="0%" stop-color="#52463A" />
                  <stop offset="100%" stop-color="#2F2720" />
                </linearGradient>
              </defs>
              <circle cx="250" cy="250" r="245" :fill="`url(#${espressoBezelId})`" />
              <circle cx="250" cy="250" r="230" fill="none" stroke="#D4C7A6" stroke-width="1.5" />
              <circle cx="250" cy="250" r="220" fill="#FAF7F2" />
            </template>

            <template v-else-if="rimStyle === 'medallion'">
              <defs>
                <linearGradient :id="bronzeBezelId" x1="12%" y1="8%" x2="88%" y2="92%">
                  <stop offset="0%" stop-color="#544A3E" />
                  <stop offset="100%" stop-color="#28221C" />
                </linearGradient>
              </defs>
              <circle
                cx="250"
                cy="250"
                r="245"
                :fill="`url(#${bronzeBezelId})`"
                stroke="#6E6252"
                stroke-width="1.2"
              />
              <circle
                cx="250"
                cy="250"
                r="235"
                fill="none"
                stroke="#CFB87C"
                stroke-width="1"
                stroke-opacity="0.7"
              />
              <circle
                cx="250"
                cy="250"
                r="223"
                fill="#241F1A"
                stroke="#CFB87C"
                stroke-width="1"
                stroke-opacity="0.55"
              />
            </template>

            <template v-else>
              <!-- Porcelain torus: a symmetric radial shade reads the same at any rotation. -->
              <defs>
                <radialGradient :id="porcelainRimId" cx="50%" cy="50%" r="50%">
                  <stop offset="87%" stop-color="#E9E1D1" />
                  <stop offset="92%" stop-color="#FFFFFF" />
                  <stop offset="96.5%" stop-color="#F4EFE5" />
                  <stop offset="100%" stop-color="#DDD3BF" />
                </radialGradient>
              </defs>
              <circle
                cx="250"
                cy="250"
                r="245"
                :fill="`url(#${porcelainRimId})`"
                stroke="#C3B699"
                stroke-width="1.2"
              />
              <circle cx="250" cy="250" r="218.5" fill="#FFFFFF" />
              <g aria-hidden="true">
                <circle
                  v-for="(peg, index) in rimPegs"
                  :key="index"
                  :cx="peg.x"
                  :cy="peg.y"
                  r="3.4"
                  fill="#8C7F60"
                  stroke="#FFFFFF"
                  stroke-width="1"
                />
              </g>
            </template>
          </template>
        </WheelSvg>
      </div>

      <!-- Stationary Upright RE' Center Hub -->
      <div
        v-if="rimStyle === 'medallion'"
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[21%] w-[21%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-[#CFB87C]"
        style="
          background: radial-gradient(circle at 35% 30%, #3e362c, #211c17);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.48);
        "
      >
        <RemeMark
          variant="monogram"
          crop="trimmed"
          class="h-[34%] w-auto -translate-x-[1px] text-[#F5EFE4]"
        />
      </div>

      <div
        v-else-if="rimStyle === 'sculpted'"
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[22%] w-[22%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-[#D4C7A6] bg-[#FAF7F2]"
        style="box-shadow: 0 8px 22px rgba(59, 49, 39, 0.2)"
      >
        <RemeMark
          variant="monogram"
          crop="trimmed"
          class="h-[35%] w-auto -translate-x-[1px] text-[#322920]"
        />
      </div>

      <div
        v-else
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[21%] w-[21%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#9C8E70]"
        style="
          background: radial-gradient(circle at 36% 30%, #ffffff 0%, #f6f2ea 62%, #e9e1d1 100%);
          box-shadow:
            inset 0 0 0 3px rgba(255, 255, 255, 0.9),
            0 8px 18px -8px rgba(59, 49, 39, 0.4);
        "
      >
        <RemeMark
          variant="monogram"
          crop="trimmed"
          class="h-[33%] w-auto -translate-x-[1px] text-[var(--reme-ink-900)]"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.wheel-halo {
  border-radius: 9999px;
  background: radial-gradient(
    closest-side,
    rgba(207, 184, 124, 0.2),
    rgba(207, 184, 124, 0.08) 58%,
    transparent
  );
}
</style>
