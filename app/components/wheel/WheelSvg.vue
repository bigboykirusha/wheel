<script setup lang="ts">
import {
  buildSlicePath,
  computeSliceLabelLayout,
  polarToXY,
  type WheelSectorDisplay,
  type WheelTextMode,
} from '~~/shared/domain/wheel'
import { pickAccessibleInk } from '~~/shared/domain/wcag'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorDisplay[]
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
    interactiveWedges?: boolean
    showXRay?: boolean
    baseRotationDeg?: number
  }>(),
  {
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
    interactiveWedges: false,
    showXRay: false,
    baseRotationDeg: 0,
  }
)

const emit = defineEmits<{
  selectSector: [sectorId: string]
}>()

const uid = useId()
const hatchId = `wheel-hatch-${uid}`
const rimShadeId = `wheel-rim-shade-${uid}`
const hubShadowId = `wheel-hub-shade-${uid}`
const highlightClipId = `wheel-highlight-clip-${uid}`

const cx = 250
const cy = 250
const outerRadius = 215
const hubRadius = 47
const textMode: WheelTextMode = 'auto'
const labelFontFamily = "var(--font-family-display, 'Geologica Variable', sans-serif)"
const sublabelFontFamily = "var(--font-family-ui, 'Golos Text Variable', sans-serif)"

const MANAGED_ICON_PATH = /^\/uploads\/[a-f0-9]{32,64}\.(webp|png|jpg)$/
const WEDGE_ICON_SIZE = 14 // SVG viewBox units, in the gap between the label and rim.

const sliceDeg = computed(() => 360 / Math.max(1, props.sectors.length))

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

    const labelOuterR = props.showXRay ? outerRadius * 0.84 : outerRadius
    // A depleted prize says so in the descriptor line; dense wheels rely on the hatch and strike.
    const sublabel = sector.isDepleted ? 'разобран' : sector.shortSublabel
    const labelLayout = computeSliceLabelLayout({
      midDeg,
      sliceCount: list.length,
      label: sector.shortLabel,
      sublabel: list.length <= 6 ? sublabel : undefined,
      baseRotationDeg: props.baseRotationDeg,
      textMode,
      pointerPosition: props.pointerPosition,
      cx,
      cy,
      outerRadius: labelOuterR,
      hubRadius,
    })

    // Small wheels hide the descriptor (it would render under ~9px) and centre the nominal instead.
    const compactLayout = labelLayout.sublabel
      ? computeSliceLabelLayout({
          midDeg,
          sliceCount: list.length,
          label: sector.shortLabel,
          baseRotationDeg: props.baseRotationDeg,
          textMode,
          pointerPosition: props.pointerPosition,
          cx,
          cy,
          outerRadius: labelOuterR,
          hubRadius,
        })
      : null

    const xrayPos = polarToXY(cx, cy, outerRadius - 20, midDeg)
    const iconPos =
      !props.showXRay && sector.iconPath && MANAGED_ICON_PATH.test(sector.iconPath)
        ? polarToXY(cx, cy, outerRadius - WEDGE_ICON_SIZE / 2 - 3, midDeg)
        : null

    return {
      sector,
      path,
      fill,
      ink,
      labelLayout,
      compactLayout,
      xrayPos,
      iconPos,
    }
  })
})

const highlightedItem = computed(() => {
  const targetId = props.landedSectorId || props.selectedSectorId
  if (!targetId) return null
  return computedSlices.value.find((item) => item.sector.id === targetId) ?? null
})

function handleWedgeClick(sectorId: string) {
  if (!props.interactiveWedges) return
  emit('selectSector', sectorId)
}
</script>

<template>
  <svg
    viewBox="0 0 500 500"
    class="block h-full w-full overflow-visible select-none"
    :aria-hidden="!interactiveWedges"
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

      <clipPath v-if="highlightedItem" :id="highlightClipId">
        <path :d="highlightedItem.path" />
      </clipPath>
    </defs>

    <!-- Sculpted Bezel / Rim Slot -->
    <slot name="rim" />

    <!-- Rotating Wedges -->
    <g>
      <g
        v-for="item in computedSlices"
        :key="item.sector.id"
        :role="interactiveWedges ? 'button' : undefined"
        :tabindex="interactiveWedges ? 0 : undefined"
        :aria-label="interactiveWedges ? 'Настроить сектор ' + item.sector.shortLabel : undefined"
        class="transition-opacity duration-[var(--duration-fast)]"
        :class="[
          interactiveWedges
            ? 'cursor-pointer focus-visible:opacity-80 [@media(hover:hover)]:hover:opacity-92'
            : '',
          landedSectorId && item.sector.id !== landedSectorId ? 'wheel-wedge-rest' : '',
        ]"
        @click="handleWedgeClick(item.sector.id)"
        @keydown.enter.prevent="handleWedgeClick(item.sector.id)"
        @keydown.space.prevent="handleWedgeClick(item.sector.id)"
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
            style="font-variant-numeric: tabular-nums"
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
            style="font-variant-numeric: tabular-nums"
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

          <!-- Tier 2 descriptor (<=6 slices): the service, or «разобран» on a depleted prize -->
          <text
            v-if="item.labelLayout.sublabel"
            :x="item.labelLayout.x"
            :y="item.labelLayout.y + item.labelLayout.fontSize * 0.78"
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

        <!-- Admin-Only X-Ray % Badge (strictly clear of sector copy) -->
        <g v-if="showXRay && item.sector.probabilityPct !== undefined" pointer-events="none">
          <rect
            :x="item.xrayPos.x - 19"
            :y="item.xrayPos.y - 10"
            width="38"
            height="20"
            rx="10"
            fill="#18181B"
            fill-opacity="0.92"
            stroke="#FFFFFF"
            stroke-width="1"
          />
          <text
            :x="item.xrayPos.x"
            :y="item.xrayPos.y + 3.5"
            fill="#FFFFFF"
            text-anchor="middle"
            font-size="9.5"
            font-weight="600"
            style="font-variant-numeric: tabular-nums"
          >
            {{ item.sector.isDepleted ? '0%' : `${Math.round(item.sector.probabilityPct)}%` }}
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
