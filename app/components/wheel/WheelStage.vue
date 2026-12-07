<script setup lang="ts">
import RemeMark from '~/components/brand/RemeMark.vue'
import WheelSvg from '~/components/wheel/WheelSvg.vue'
import { useWheelSpin } from '~/composables/useWheelSpin'
import type { WheelRimStyle } from '~~/shared/constants/presets'
import type { WheelSectorDisplay, WheelTextMode } from '~~/shared/domain/wheel'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorDisplay[]
    rimStyle?: WheelRimStyle
    textMode?: WheelTextMode
    selectedSectorId?: string | null
    /** Lights the wedge a finished spin landed on; never re-aims the wheel. */
    landedSectorId?: string | null
    sizeClass?: string
  }>(),
  {
    rimStyle: 'architectural',
    textMode: 'auto',
    selectedSectorId: null,
    landedSectorId: null,
    sizeClass: 'w-full max-w-[min(73cqw,20.5rem)] @3xl:max-w-[31rem]',
  }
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
  <div class="relative mx-auto" :class="sizeClass">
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
        class="wheel-pointer-arch pointer-events-none absolute -top-1 left-1/2 z-20 w-[min(7%,30px)] -translate-x-1/2"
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
        class="wheel-pointer-sculpted pointer-events-none absolute top-1/2 -right-2.5 z-20 w-[min(10%,40px)] -translate-y-1/2 @[24rem]:-right-3.5"
      >
        <svg class="h-auto w-full" viewBox="0 0 44 28" aria-hidden="true">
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
        class="wheel-pointer-medallion pointer-events-none absolute -top-0.5 left-1/2 z-20 w-[min(6%,26px)] -translate-x-1/2"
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
          :rim-style="rimStyle"
          :text-mode="textMode"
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
          :base-rotation-deg="currentDeg"
        />
      </div>

      <!-- Stationary Upright RE' Center Hub -->
      <div
        v-if="rimStyle === 'medallion'"
        aria-hidden="true"
        class="wheel-hub-medallion pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[21%] w-[21%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-[#CFB87C]"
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
        class="wheel-hub-sculpted pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[22%] w-[22%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-[#D4C7A6] bg-[#FAF7F2]"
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
        class="wheel-hub-arch pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-[21%] w-[21%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#9C8E70]"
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

.wheel-pointer-arch {
  transform-origin: 50% 8px;
  filter: drop-shadow(0 4px 6px rgba(31, 29, 26, 0.28));
}

.wheel-pointer-sculpted {
  transform-origin: 82% 50%;
  filter: drop-shadow(0 4px 8px rgba(47, 39, 32, 0.24));
}

.wheel-pointer-medallion {
  transform-origin: 50% 8px;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.45));
}

.wheel-hub-medallion {
  background: radial-gradient(circle at 35% 30%, #3e362c, #211c17);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.48);
}

.wheel-hub-sculpted {
  box-shadow: 0 8px 22px rgba(59, 49, 39, 0.2);
}

.wheel-hub-arch {
  background: radial-gradient(circle at 36% 30%, #ffffff 0%, #f6f2ea 62%, #e9e1d1 100%);
  box-shadow:
    inset 0 0 0 3px rgba(255, 255, 255, 0.9),
    0 8px 18px -8px rgba(59, 49, 39, 0.4);
}
</style>
