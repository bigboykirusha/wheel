<script setup lang="ts">
import { Check, Undo2 } from '@lucide/vue'
import MiniWheelIcon from '~/components/wheel/MiniWheelIcon.vue'
import {
  paintSectors,
  paletteColor,
  rimOptions,
  selectedPalette,
  wheelPalettes,
} from '~/utils/wheelPalette'
import { FEATURED_SECTOR, wheelRimTones } from '~~/shared/domain/wheel'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'

const draft = defineModel<CampaignEditorPayload>({ required: true })
const props = defineProps<{ active: boolean }>()
const activeSectors = computed(() =>
  draft.value.sectors.filter((sector) => sector.status === 'ACTIVE')
)
const palettes = computed(() =>
  wheelPalettes(draft.value.themePreset).map((palette) => ({
    ...palette,
    swatches: activeSectors.value.map((sector, i) =>
      sector.featured ? FEATURED_SECTOR.swatch : paletteColor(palette.colors, i)
    ),
  }))
)
const selected = computed(
  () => selectedPalette(draft.value.themePreset, activeSectors.value)?.label
)
const original = shallowRef<string[] | null>(null)
const group = ref<HTMLElement | null>(null)

// Leaving the tab, saving or changing theme starts a fresh comparison.
watch([() => props.active, () => draft.value.themePreset, () => draft.value.sectors], () => {
  original.value = null
})
function applyColors(label: string, colors: string[]) {
  if (selected.value === label) return
  original.value ??= activeSectors.value.map((sector) => sector.colorHex)
  paintSectors(activeSectors.value, colors)
  if (original.value.every((color, index) => activeSectors.value[index]?.colorHex === color)) {
    original.value = null
  }
}
function undoColors() {
  if (!original.value) return
  paintSectors(activeSectors.value, original.value)
  original.value = null
  void nextTick(() => {
    const target =
      group.value?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? group.value
    target?.focus({ preventScroll: true })
  })
}
const textModeOptions = [
  { value: 'auto', label: 'Авто' },
  { value: 'tangential', label: 'По дуге' },
  { value: 'radial', label: 'По радиусу' },
] as const
</script>

<template>
  <section aria-labelledby="wheel-colors" class="space-y-3 border-t border-border pt-4">
    <div class="flex min-h-11 items-center justify-between gap-2 dense:min-h-9">
      <h3 id="wheel-colors" class="text-body font-semibold">Цвета колеса</h3>
      <button
        v-if="original"
        type="button"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-control text-label font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-focus dense:min-h-9"
        @click="undoColors"
      >
        <Undo2 aria-hidden="true" class="size-4" />Вернуть цвета
      </button>
      <span v-else-if="!selected" class="text-caption text-ink-secondary">Свои цвета</span>
    </div>
    <div
      ref="group"
      role="group"
      aria-labelledby="wheel-colors"
      tabindex="-1"
      class="grid grid-cols-3 gap-2.5 rounded-control @min-[30rem]:grid-cols-6 focus-visible:outline-2 focus-visible:outline-focus"
    >
      <button
        v-for="palette in palettes"
        :key="palette.label"
        type="button"
        :aria-pressed="selected === palette.label"
        class="relative flex min-w-0 flex-col items-center gap-1.5 rounded-control border border-border bg-surface px-0.5 py-2 text-caption font-medium text-ink hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent"
        @click="applyColors(palette.label, palette.colors)"
      >
        <MiniWheelIcon
          :colors="palette.swatches"
          :rim="draft.appearance.rimStyle"
          :preset-id="draft.themePreset"
          class="size-13 max-w-full"
        />
        {{ palette.label }}
        <span
          v-if="selected === palette.label"
          class="absolute top-1 left-1 grid size-4 place-items-center rounded-full bg-ink text-surface"
          aria-hidden="true"
          ><Check class="size-3"
        /></span>
      </button>
    </div>

    <div>
      <span id="wheel-rim" class="mb-1.5 block text-label font-medium text-ink-secondary"
        >Обод колеса</span
      >
      <div class="ui-segmented grid grid-cols-3" role="group" aria-labelledby="wheel-rim">
        <button
          v-for="rim in rimOptions"
          :key="rim.value"
          type="button"
          :aria-pressed="draft.appearance.rimStyle === rim.value"
          @click="draft.appearance.rimStyle = rim.value"
        >
          <span
            aria-hidden="true"
            class="size-3 shrink-0 rounded-full ring-1 ring-ink/15"
            :style="{ backgroundColor: wheelRimTones(rim.value, draft.themePreset).band }"
          />
          {{ rim.label }}
        </button>
      </div>
    </div>
    <div>
      <span id="wheel-text-mode" class="mb-1.5 block text-label font-medium text-ink-secondary">
        Подписи на колесе
      </span>
      <div class="ui-segmented grid grid-cols-3" role="group" aria-labelledby="wheel-text-mode">
        <button
          v-for="opt in textModeOptions"
          :key="opt.value"
          type="button"
          :aria-pressed="(draft.appearance.textMode ?? 'auto') === opt.value"
          @click="draft.appearance.textMode = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>
  </section>
</template>
