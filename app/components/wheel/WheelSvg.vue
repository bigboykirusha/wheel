<script setup lang="ts">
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
const highlightClipId = `wheel-highlight-clip-${uid}`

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

/** A hairline tick on the rim band at each divider: what the pointer reads against. */
const rimTicks = computed(() =>
  Array.from({ length: sliceCount.value }, (_, index) => {
    const deg = (index * 360) / sliceCount.value
    const from = roundPoint(polarToXY(cx, cy, 224.5, deg))
    const to = roundPoint(polarToXY(cx, cy, 238, deg))
    return { x1: from.x, y1: from.y, x2: to.x, y2: to.y }
  })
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

      <clipPath v-if="highlightedItem" :id="highlightClipId">
        <path :d="highlightedItem.path" />
      </clipPath>
    </defs>

    <!-- Rim: a flat band between two hairlines, a tick at each divider. Tones come from
         [data-wheel-rim] tokens, so every preset shares one drawing. -->
    <circle cx="250" cy="250" r="245" fill="var(--wheel-band)" />
    <circle
      cx="250"
      cy="250"
      r="244.4"
      fill="none"
      stroke="var(--wheel-band-line)"
      stroke-width="1.2"
    />
    <circle
      cx="250"
      cy="250"
      r="221.5"
      fill="none"
      stroke="var(--wheel-band-line)"
      stroke-width="1"
    />
    <g aria-hidden="true">
      <line
        v-for="(tick, index) in rimTicks"
        :key="index"
        :x1="tick.x1"
        :y1="tick.y1"
        :x2="tick.x2"
        :y2="tick.y2"
        stroke="var(--wheel-band-tick)"
        stroke-width="1.2"
        stroke-linecap="round"
      />
    </g>
    <circle cx="250" cy="250" r="218" fill="var(--wheel-hub-bg)" />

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

    <!-- The disc edge -->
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
