<script setup lang="ts">
import type { WheelRimStyle } from '~~/shared/constants/presets'
import {
  buildSlicePath,
  computeSliceLabelLayout,
  polarToXY,
  resolveWheelTextMode,
  type WheelSectorDisplay,
  type WheelTextMode,
} from '~~/shared/domain/wheel'
import { pickAccessibleInk } from '~~/shared/domain/wcag'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorDisplay[]
    rimStyle?: WheelRimStyle
    textMode?: WheelTextMode
    pointerPosition?: 'top' | 'right'
    dividerColor?: string
    dividerWidth?: number
    dividerOpacity?: number
    retainingRingColor?: string
    retainingRingWidth?: number
    retainingRingOpacity?: number
    highlightStrokeColor?: string
    depletedFill?: string
    depletedInk?: string
    depletedHatchColor?: string
    selectedSectorId?: string | null
    /** The wedge the spin landed on: it stays lit while the others step back. */
    landedSectorId?: string | null
    baseRotationDeg?: number
  }>(),
  {
    rimStyle: 'architectural',
    textMode: 'auto',
    pointerPosition: 'top',
    dividerColor: '#2B2823',
    dividerWidth: 1.2,
    dividerOpacity: 0.42,
    retainingRingColor: '#2B2823',
    retainingRingWidth: 1.2,
    retainingRingOpacity: 0.42,
    highlightStrokeColor: '#5A5037',
    depletedFill: '#F0EDE6',
    depletedInk: '#59554C',
    depletedHatchColor: '#C5BCB0',
    selectedSectorId: null,
    landedSectorId: null,
    baseRotationDeg: 0,
  }
)

const uid = useId()
const hatchId = `wheel-hatch-${uid}`
const rimShadeId = `wheel-rim-shade-${uid}`
const hubShadowId = `wheel-hub-shade-${uid}`
const highlightClipId = `wheel-highlight-clip-${uid}`
const espressoBezelId = `ws-espresso-${uid}`
const bronzeBezelId = `ws-bronze-${uid}`
const porcelainRimId = `ws-porcelain-${uid}`

const cx = 250
const cy = 250
const outerRadius = 215
const hubRadius = 47
const labelFontFamily = "var(--font-family-display, 'Geologica Variable', sans-serif)"
const sublabelFontFamily = "var(--font-family-ui, 'Golos Text Variable', sans-serif)"

const MANAGED_ICON_PATH = /^\/uploads\/[a-f0-9]{32,64}\.(webp|png|jpg)$/
const WEDGE_ICON_SIZE = 14 // SVG viewBox units, in the gap between the label and rim.

const sliceCount = computed(() => Math.max(1, props.sectors.length))
const sliceDeg = computed(() => 360 / sliceCount.value)
// One layout for every wedge, picked from all the names together (see resolveWheelTextMode).
const textLayout = computed(() =>
  resolveWheelTextMode({
    labels: props.sectors.map((sector) => sector.shortLabel),
    textMode: props.textMode,
    pointerPosition: props.pointerPosition,
  })
)

// Node and the browser may differ in the last bits of sin/cos. Coordinates are rounded where
// they are drawn, so the server markup hydrates without a mismatch; the spin math is untouched.
const round2 = (value: number) => Math.round(value * 100) / 100
function roundPoint<T extends { x: number; y: number }>(point: T): T {
  return { ...point, x: round2(point.x), y: round2(point.y) }
}

/** Brass pegs on the porcelain rim, one per divider: what the pointer ticks against. */
const rimPegs = computed(() =>
  Array.from({ length: sliceCount.value }, (_, index) =>
    roundPoint(polarToXY(cx, cy, 231.5, (index * 360) / sliceCount.value))
  )
)

const computedSlices = computed(() => {
  const list = props.sectors
  const step = sliceDeg.value
  return list.map((sector, index) => {
    const startDeg = index * step
    const endDeg = (index + 1) * step
    const midDeg = startDeg + step / 2
    const path = buildSlicePath(cx, cy, outerRadius, startDeg, endDeg)
    const fill = sector.isDepleted ? props.depletedFill : sector.colorHex
    const ink = sector.isDepleted
      ? props.depletedInk
      : sector.textColorHex || pickAccessibleInk(sector.colorHex, '#1F1D1A', '#FAF8F4')

    // A depleted prize says so in the descriptor line; dense wheels rely on the hatch and strike.
    const sublabel = sector.isDepleted ? 'разобран' : sector.shortSublabel
    const labelLayout = roundPoint(
      computeSliceLabelLayout({
        midDeg,
        sliceCount: list.length,
        label: sector.shortLabel,
        sublabel: list.length <= 6 ? sublabel : undefined,
        baseRotationDeg: props.baseRotationDeg,
        textMode: textLayout.value,
        pointerPosition: props.pointerPosition,
        cx,
        cy,
        outerRadius,
        hubRadius,
      })
    )

    // Small wheels hide the descriptor (it would render under ~9px) and centre the nominal instead.
    const compactLayout = labelLayout.sublabel
      ? roundPoint(
          computeSliceLabelLayout({
            midDeg,
            sliceCount: list.length,
            label: sector.shortLabel,
            baseRotationDeg: props.baseRotationDeg,
            textMode: textLayout.value,
            pointerPosition: props.pointerPosition,
            cx,
            cy,
            outerRadius,
            hubRadius,
          })
        )
      : null

    const iconPos =
      sector.iconPath && MANAGED_ICON_PATH.test(sector.iconPath)
        ? roundPoint(polarToXY(cx, cy, outerRadius - WEDGE_ICON_SIZE / 2 - 3, midDeg))
        : null

    return {
      sector,
      path,
      fill,
      ink,
      labelLayout,
      compactLayout,
      iconPos,
    }
  })
})

const highlightedItem = computed(() => {
  const targetId = props.landedSectorId || props.selectedSectorId
  if (!targetId) return null
  return computedSlices.value.find((item) => item.sector.id === targetId) ?? null
})
</script>

<template>
  <svg
    viewBox="0 0 500 500"
    class="block h-full w-full overflow-visible select-none"
    aria-hidden="true"
  >
    <defs>
      <!-- Subtle matte diagonal hatch for exhausted prizes (low opacity so text stays 100% crisp) -->
      <pattern
        :id="hatchId"
        width="9"
        height="9"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="9"
          :stroke="depletedHatchColor"
          stroke-width="1"
          stroke-opacity="0.48"
        />
      </pattern>

      <radialGradient :id="rimShadeId" cx="50%" cy="50%" r="50%">
        <!-- A lip under the rim, kept outside the label area (labels reach 95% of the radius). -->
        <stop offset="0%" stop-color="#1E1914" stop-opacity="0" />
        <stop offset="95.5%" stop-color="#1E1914" stop-opacity="0" />
        <stop offset="100%" stop-color="#1E1914" stop-opacity="0.16" />
      </radialGradient>

      <radialGradient :id="hubShadowId" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#1A1510" stop-opacity="0.11" />
        <stop offset="68%" stop-color="#1A1510" stop-opacity="0.07" />
        <stop offset="100%" stop-color="#1A1510" stop-opacity="0" />
      </radialGradient>

      <linearGradient
        v-if="rimStyle === 'sculpted'"
        :id="espressoBezelId"
        x1="12%"
        y1="8%"
        x2="88%"
        y2="92%"
      >
        <stop offset="0%" stop-color="#52463A" />
        <stop offset="100%" stop-color="#2F2720" />
      </linearGradient>

      <linearGradient
        v-else-if="rimStyle === 'medallion'"
        :id="bronzeBezelId"
        x1="12%"
        y1="8%"
        x2="88%"
        y2="92%"
      >
        <stop offset="0%" stop-color="#544A3E" />
        <stop offset="100%" stop-color="#28221C" />
      </linearGradient>

      <!-- Porcelain torus: a symmetric radial shade reads the same at any rotation. -->
      <radialGradient v-else :id="porcelainRimId" cx="50%" cy="50%" r="50%">
        <stop offset="87%" stop-color="#E9E1D1" />
        <stop offset="92%" stop-color="#FFFFFF" />
        <stop offset="96.5%" stop-color="#F4EFE5" />
        <stop offset="100%" stop-color="#DDD3BF" />
      </radialGradient>

      <clipPath v-if="highlightedItem" :id="highlightClipId">
        <path :d="highlightedItem.path" />
      </clipPath>
    </defs>

    <!-- Sculpted Bezel / Rim (rendered inside SVG namespace to prevent SSR hydration mismatch) -->
    <template v-if="rimStyle === 'sculpted'">
      <circle cx="250" cy="250" r="245" :fill="`url(#${espressoBezelId})`" />
      <circle cx="250" cy="250" r="230" fill="none" stroke="#D4C7A6" stroke-width="1.5" />
      <circle cx="250" cy="250" r="220" fill="#FAF7F2" />
    </template>

    <template v-else-if="rimStyle === 'medallion'">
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

    <!-- Rotating Wedges -->
    <g>
      <g
        v-for="item in computedSlices"
        :key="item.sector.id"
        class="transition-opacity duration-[var(--duration-fast)]"
        :class="{ 'wheel-wedge-rest': landedSectorId && item.sector.id !== landedSectorId }"
      >
        <path
          :d="item.path"
          :fill="item.fill"
          :stroke="dividerColor"
          :stroke-width="dividerWidth"
          :stroke-opacity="dividerOpacity"
          stroke-linejoin="round"
        />

        <path
          v-if="item.sector.isDepleted"
          :d="item.path"
          :fill="`url(#${hatchId})`"
          pointer-events="none"
        />
        <image
          v-if="item.iconPos && item.sector.iconPath"
          :href="item.sector.iconPath"
          :x="item.iconPos.x - WEDGE_ICON_SIZE / 2"
          :y="item.iconPos.y - WEDGE_ICON_SIZE / 2"
          :width="WEDGE_ICON_SIZE"
          :height="WEDGE_ICON_SIZE"
          :opacity="item.sector.isDepleted ? 0.45 : 1"
          pointer-events="none"
          aria-hidden="true"
        />

        <!-- 2-Tier Active Label OR Non-Overlapping Depleted Treatment -->
        <g
          v-if="item.compactLayout"
          class="wheel-label-compact"
          :transform="`rotate(${item.compactLayout.rotationDeg.toFixed(2)} ${item.compactLayout.x.toFixed(2)} ${item.compactLayout.y.toFixed(2)})`"
          pointer-events="none"
        >
          <text
            :x="item.compactLayout.x"
            :y="item.compactLayout.y"
            :fill="item.ink"
            :text-anchor="item.compactLayout.textAnchor"
            :font-size="item.compactLayout.fontSize"
            :font-family="labelFontFamily"
            :font-weight="item.sector.isDepleted ? 500 : 600"
            :letter-spacing="item.compactLayout.fontSize >= 18 ? '-0.02em' : '0em'"
            :text-decoration="item.sector.isDepleted ? 'line-through' : undefined"
            class="tabular-nums"
          >
            <tspan
              v-for="(line, lineIdx) in item.compactLayout.lines"
              :key="lineIdx"
              :x="item.compactLayout.x"
              :y="
                item.compactLayout.y +
                (lineIdx - (item.compactLayout.lines.length - 1) / 2) *
                  item.compactLayout.lineHeight +
                item.compactLayout.fontSize * 0.34
              "
            >
              {{ line }}
            </tspan>
          </text>
        </g>

        <g
          :class="item.compactLayout ? 'wheel-label-full' : undefined"
          :transform="`rotate(${item.labelLayout.rotationDeg.toFixed(2)} ${item.labelLayout.x.toFixed(2)} ${item.labelLayout.y.toFixed(2)})`"
          pointer-events="none"
        >
          <text
            :x="item.labelLayout.x"
            :y="item.labelLayout.y"
            :fill="item.ink"
            fill-opacity="1"
            :text-anchor="item.labelLayout.textAnchor"
            :font-size="item.labelLayout.fontSize"
            :font-family="labelFontFamily"
            :font-weight="item.sector.isDepleted ? 500 : 600"
            :letter-spacing="item.labelLayout.fontSize >= 18 ? '-0.02em' : '0em'"
            :text-decoration="item.sector.isDepleted ? 'line-through' : undefined"
            class="tabular-nums"
          >
            <tspan
              v-for="(line, lineIdx) in item.labelLayout.lines"
              :key="lineIdx"
              :x="item.labelLayout.x"
              :y="
                item.labelLayout.y +
                (lineIdx - (item.labelLayout.lines.length - 1) / 2) * item.labelLayout.lineHeight +
                (item.labelLayout.sublabel
                  ? -item.labelLayout.fontSize * 0.08
                  : item.labelLayout.fontSize * 0.34)
              "
            >
              {{ line }}
            </tspan>
          </text>

          <!-- Tier 2 descriptor (<=6 slices): the service, or «разобран» on a depleted prize.
               It sits under the last line, so a two-line name keeps the block centred. -->
          <text
            v-if="item.labelLayout.sublabel"
            :x="item.labelLayout.x"
            :y="
              item.labelLayout.y +
              item.labelLayout.fontSize * 0.78 +
              ((item.labelLayout.lines.length - 1) * item.labelLayout.lineHeight) / 2
            "
            :fill="item.ink"
            fill-opacity="0.92"
            :text-anchor="item.labelLayout.textAnchor"
            :font-size="item.labelLayout.subFontSize"
            :font-family="sublabelFontFamily"
            font-weight="500"
            letter-spacing="0.015em"
          >
            {{ item.labelLayout.sublabel }}
          </text>
        </g>
      </g>
    </g>

    <!-- Matte Physical Depth Layers -->
    <circle
      :cx="cx"
      :cy="cy"
      :r="outerRadius"
      :fill="`url(#${rimShadeId})`"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="cy"
      :r="outerRadius"
      fill="none"
      :stroke="retainingRingColor"
      :stroke-width="retainingRingWidth"
      :stroke-opacity="retainingRingOpacity"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="cy"
      :r="hubRadius + 16"
      :fill="`url(#${hubShadowId})`"
      pointer-events="none"
    />

    <!-- Clean Inner-Clipped Highlight for Selected / Winning Sector -->
    <path
      v-if="highlightedItem"
      :key="landedSectorId ? 'landed' : 'selected'"
      :d="highlightedItem.path"
      :clip-path="`url(#${highlightClipId})`"
      fill="none"
      :stroke="highlightStrokeColor"
      stroke-width="6"
      pointer-events="none"
      :class="{ 'wheel-win-outline': landedSectorId }"
    />
  </svg>
</template>

<style scoped>
/* After the spin the other wedges step back, so the eye lands on the prize under the pointer. */
@keyframes wheel-wedge-rest {
  to {
    opacity: 0.42;
  }
}

.wheel-wedge-rest {
  animation: wheel-wedge-rest var(--duration-reveal) var(--ease-out-standard) both;
}

.wheel-win-outline {
  animation: reme-fade-in var(--duration-reveal) var(--ease-out-standard) both;
}

/* The full two-tier label is the default; a host layout may switch narrow wheels to the compact one. */
.wheel-label-compact {
  display: none;
}
</style>
