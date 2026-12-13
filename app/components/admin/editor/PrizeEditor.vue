<script setup lang="ts">
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Upload,
} from '@lucide/vue'
import { paletteColor, selectedPalette } from '~/utils/wheelPalette'
import SectorSwatch from '~/components/wheel/SectorSwatch.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { useToast } from '~/composables/useToast'
import {
  BRAND_SAFE_SWATCHES,
  formatPrizeChance,
  getPresetById,
  type PrizeType,
} from '~~/shared/constants/presets'
import { buildSqnsBookingUrl, isSafeHttpUrl } from '~~/shared/domain/sqns'
import { evaluateContrast, pickAccessibleInk } from '~~/shared/domain/wcag'
import {
  resolveVisibleWheelSectors,
  sectorSwatch,
  measurePhoneWedgeLabel,
  maxPhoneLabelChars,
} from '~~/shared/domain/wheel'
import type { CampaignEditorPayload, SectorEditorInput } from '~~/shared/schemas/campaign'
import {
  toolButton,
  updateIntField,
  restoreEmptyIntInput,
  uploadButton,
} from '~/utils/editorControls'
import { sectorMediaFields, type MediaControls } from '~/utils/editorMedia'
const draft = defineModel<CampaignEditorPayload>({ required: true })
const sectorAdvancedOpen = defineModel<boolean>('expanded', { required: true })
const editingSectorId = defineModel<string | null>('selected', { required: true })
const simulateDepleted = defineModel<boolean>('depleted', { required: true })
const toast = useToast()
const activeSectors = computed(() => draft.value.sectors.filter((s) => s.status !== 'ARCHIVED'))
const props = defineProps<
  { fieldError: (target: string, sectorIndex?: number) => string | null } & MediaControls & {
      editingSectorIndex: number
      jumping: () => boolean
    }
>()
const visibleSectors = computed(() =>
  resolveVisibleWheelSectors(
    activeSectors.value.map((s) => ({
      id: s.id || s.shortLabel,
      shortLabel: s.shortLabel,
      shortSublabel: s.shortSublabel,
      fullTitle: s.fullTitle,
      colorHex: s.colorHex,
      weight: s.weight,
      stockCap: s.stockCap,
      issuedCount: s.issuedCount ?? 0,
      status: s.status,
    })),
    draft.value.exhaustedSectorMode
  )
)

const probMap = computed(() => {
  const m = new Map<string, number>()
  visibleSectors.value.forEach((s) => m.set(s.id, s.probabilityPct))
  return m
})

const unlimitedCount = computed(() => activeSectors.value.filter((s) => s.stockCap === null).length)

const editingActiveSectorIndex = computed(() =>
  editingSectorId.value
    ? activeSectors.value.findIndex((s) => (s.id || s.shortLabel) === editingSectorId.value)
    : -1
)

const editingSector = computed<SectorEditorInput | null>(() =>
  props.editingSectorIndex >= 0 ? (draft.value.sectors[props.editingSectorIndex] ?? null) : null
)

const stockError = computed(() => props.fieldError('sectors.stockCap', props.editingSectorIndex))

const editingContrast = computed(() => {
  if (!editingSector.value) return null
  const ink = pickAccessibleInk(editingSector.value.colorHex, '#1F1D1A', '#FAF8F4')
  return evaluateContrast(ink, editingSector.value.colorHex)
})

function isLastUnlimited(sectorId: string) {
  const target = activeSectors.value.find((s) => (s.id || s.shortLabel) === sectorId)
  return draft.value.isGuaranteedPrize && unlimitedCount.value <= 1 && target?.stockCap === null
}

function stepSector(delta: number) {
  const list = activeSectors.value
  if (editingActiveSectorIndex.value < 0 || list.length === 0) return
  const next = (editingActiveSectorIndex.value + delta + list.length) % list.length
  editingSectorId.value = list[next]!.id || list[next]!.shortLabel
}

function chooseBenefit(type: PrizeType) {
  const item = editingSector.value
  if (!item || item.prizeType === type) return
  item.prizeType = type
  item.benefitKind = type === 'FREE_SERVICE_OR_GIFT' ? 'GIFT' : 'DISCOUNT'
  item.valuationRub = null
  item.maxDiscountRub = null
  item.prizeValue = type === 'FREE_SERVICE_OR_GIFT' ? item.shortLabel : ''
}
function featurePrize(on: boolean) {
  for (const sector of draft.value.sectors) sector.featured = on && sector === editingSector.value
}
function addSector() {
  if (activeSectors.value.length >= 12) {
    toast.warning('Максимум 12 призов', 'На телефоне лучше всего читаются 6–8 призов.')
    return
  }
  const idx = draft.value.sectors.length
  const theme = draft.value.themePreset
  const colors =
    selectedPalette(theme, activeSectors.value)?.colors ?? getPresetById(theme).wedgePalette
  const created: SectorEditorInput = {
    id: `sec-new-${Date.now()}`,
    displayOrder: idx,
    status: 'ACTIVE',
    shortLabel: `Приз ${idx + 1}`,
    shortSublabel: 'клиника',
    fullTitle: `Сертификат #${idx + 1} на процедуру Re’Me Clinic`,
    serviceLine: `на процедуру Re’Me Clinic (#${idx + 1})`,
    colorHex: paletteColor(colors, activeSectors.value.length),
    prizeType: 'FIXED_DISCOUNT',
    prizeValue: '2000',
    minCheckRub: null,
    maxDiscountRub: null,
    eligibleServices: 'Процедуры клиники Re’Me',
    weight: 10,
    stockCap: null,
    issuedCount: 0,
    codeMode: 'AUTO_GENERATED',
    codePrefix: 'REME-',
    staticCode: null,
    lowStockThreshold: 5,
    resultHeadlineOverride: '',
    resultDescriptionOverride: '',
    sqnsUrlOverride: '',
  }
  draft.value.sectors.push(created)
  editingSectorId.value = created.id!
}

function removeOrArchiveSector(sec: SectorEditorInput) {
  const secKey = sec.id || sec.shortLabel
  if (activeSectors.value.length <= 2) {
    toast.warning('На колесе нужно хотя бы 2 приза')
    return
  }
  if (isLastUnlimited(secKey)) {
    toast.warning(
      'Нельзя убрать последний безлимитный приз',
      'Отключите гарантированный подарок каждому или снимите лимит с другого приза.'
    )
    return
  }
  if ((sec.issuedCount ?? 0) > 0) {
    sec.featured = false
    sec.status = 'ARCHIVED'
    editingSectorId.value = null
    toast.info('Приз убран в архив', 'По нему уже выданы сертификаты, история сохранена.')
    return
  }
  const idx = draft.value.sectors.indexOf(sec)
  if (idx >= 0) {
    draft.value.sectors.splice(idx, 1)
    editingSectorId.value = null
  }
}

function setSectorCodeMode(mode: 'AUTO_GENERATED' | 'STATIC') {
  if (!editingSector.value) return
  editingSector.value.codeMode = mode
  if (mode === 'STATIC' && editingSector.value.codePrefix.trim().toUpperCase().startsWith('TEST')) {
    editingSector.value.codePrefix = 'REME-'
  }
}

function setSectorUnlimited() {
  if (!editingSector.value) return
  editingSector.value.stockCap = null
}

function setSectorLimited() {
  if (!editingSector.value) return
  const key = editingSector.value.id || editingSector.value.shortLabel
  if (isLastUnlimited(key)) {
    toast.warning(
      'Нужен хотя бы один приз без лимита',
      'Пока подарок гарантирован каждому, хотя бы один приз остаётся без лимита.'
    )
    return
  }
  if (editingSector.value.stockCap === null) {
    editingSector.value.stockCap = Math.max(20, (editingSector.value.issuedCount ?? 0) + 10)
  }
}

// Opening a prize moves focus to the editor's heading; going back returns it to the prize's row.
const sectorHeading = ref<HTMLElement | null>(null)
watch(editingSectorId, async (next, prev) => {
  if (!import.meta.client || props.jumping() || (next && prev)) {
    return
  }
  await nextTick()
  if (next) {
    sectorHeading.value?.focus()
    return
  }
  // Only rescue focus the closed editor took with it; a Save or a dialog keeps its own.
  if (!prev || (document.activeElement && document.activeElement !== document.body)) return
  const row =
    document.querySelector<HTMLElement>(`[data-sector-row="${CSS.escape(prev)}"]`) ??
    document.querySelector<HTMLElement>('[data-sector-row]')
  row?.focus()
})

const prizeTypeOptions: Array<{ k: PrizeType; l: string }> = [
  { k: 'FIXED_DISCOUNT', l: 'Скидка ₽' },
  { k: 'PERCENT_DISCOUNT', l: 'Скидка %' },
  { k: 'FREE_SERVICE_OR_GIFT', l: 'Подарок' },
]
</script>
<template>
  <div>
    <div v-if="editingSector" class="space-y-4">
      <div class="flex items-center justify-between gap-2 border-b border-border pb-3">
        <button
          type="button"
          class="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
          @click="editingSectorId = null"
        >
          <ChevronLeft class="size-4" aria-hidden="true" />
          <span>Все призы</span>
        </button>
        <div class="flex items-center gap-1">
          <h2
            ref="sectorHeading"
            tabindex="-1"
            class="mr-1 rounded-sm text-label font-medium text-ink tabular-nums focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span class="sr-only">Приз «{{ editingSector.shortLabel }}», </span>
            {{ editingActiveSectorIndex + 1 }} / {{ activeSectors.length }}
          </h2>
          <button
            type="button"
            aria-label="Предыдущий приз"
            :class="toolButton"
            @click="stepSector(-1)"
          >
            <ChevronLeft class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Следующий приз"
            :class="toolButton"
            @click="stepSector(1)"
          >
            <ChevronRight class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            :disabled="
              activeSectors.length <= 2 ||
              isLastUnlimited(editingSector.id || editingSector.shortLabel)
            "
            :aria-label="
              (editingSector.issuedCount ?? 0) > 0 ? 'Убрать приз в архив' : 'Удалить приз'
            "
            :class="[toolButton, 'hover:bg-status-danger-bg hover:text-status-danger']"
            @click="removeOrArchiveSector(editingSector)"
          >
            <Trash2 class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Prize Type -->
      <div>
        <span id="sector-prize-type" class="mb-1.5 block text-label font-medium text-ink-secondary">
          Вид подарка
        </span>
        <div
          class="ui-segmented grid w-full grid-cols-3"
          role="group"
          aria-labelledby="sector-prize-type"
        >
          <button
            v-for="pt in prizeTypeOptions"
            :key="pt.k"
            type="button"
            :aria-pressed="editingSector.prizeType === pt.k"
            @click="chooseBenefit(pt.k)"
          >
            {{ pt.l }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
        <UiInput
          v-model="editingSector.shortLabel"
          data-field="sectors.shortLabel"
          :error="fieldError('sectors.shortLabel', editingSectorIndex)"
          label="Надпись на колесе"
          :hint="
            measurePhoneWedgeLabel({
              label: editingSector.shortLabel,
              sliceCount: activeSectors.length,
              pointerPosition: 'top',
            }).cramped
              ? 'На маленьком экране появится номер приза. Сократите надпись примерно до ' +
                maxPhoneLabelChars(activeSectors.length, 'top') +
                ' знаков.'
              : undefined
          "
          :maxlength="20"
        >
          <template #label-right>
            <span class="text-caption font-normal text-ink-secondary tabular-nums">
              {{ editingSector.shortLabel.length }}/20
            </span>
          </template>
        </UiInput>

        <UiInput
          v-model="editingSector.prizeValue"
          data-field="sectors.prizeValue"
          :error="fieldError('sectors.prizeValue', editingSectorIndex)"
          :inputmode="editingSector.prizeType === 'FREE_SERVICE_OR_GIFT' ? undefined : 'numeric'"
          :maxlength="160"
          :label="
            editingSector.prizeType === 'FIXED_DISCOUNT'
              ? 'Сумма скидки (₽)'
              : editingSector.prizeType === 'PERCENT_DISCOUNT'
                ? 'Размер скидки (%)'
                : 'Краткое название подарка'
          "
        />
      </div>

      <UiInput
        v-model="editingSector.fullTitle"
        data-field="sectors.fullTitle"
        :error="fieldError('sectors.fullTitle', editingSectorIndex)"
        :maxlength="200"
        label="Полное описание подарка"
        placeholder="Сертификат 6 000 ₽ на процедуру BELLARTI"
      />

      <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
        <UiInput
          v-model="editingSector.eligibleServices"
          data-field="sectors.eligibleServices"
          :class="{ '@md:col-span-2': editingSector.prizeType === 'PERCENT_DISCOUNT' }"
          :error="fieldError('sectors.eligibleServices', editingSectorIndex)"
          :maxlength="240"
          label="На какие услуги действует"
          placeholder="BELLARTI «Белая коза»"
        />
        <UiInput
          :model-value="editingSector.minCheckRub ?? ''"
          data-field="sectors.minCheckRub"
          :error="fieldError('sectors.minCheckRub', editingSectorIndex)"
          type="number"
          inputmode="numeric"
          label="Минимальный чек (₽)"
          :min="0"
          :max="5_000_000"
          optional-label="необяз."
          placeholder="Без ограничения"
          @update:model-value="(v) => (editingSector!.minCheckRub = v ? Number(v) : null)"
        />
        <UiInput
          v-if="editingSector.prizeType === 'PERCENT_DISCOUNT'"
          :model-value="editingSector.maxDiscountRub ?? ''"
          data-field="sectors.maxDiscountRub"
          :error="fieldError('sectors.maxDiscountRub', editingSectorIndex)"
          type="number"
          inputmode="numeric"
          label="Скидка до (₽)"
          :min="0"
          :max="5_000_000"
          optional-label="необяз."
          placeholder="Без ограничения"
          @update:model-value="(v) => (editingSector!.maxDiscountRub = v ? Number(v) : null)"
        />
      </div>

      <template v-if="editingSector.prizeType === 'FREE_SERVICE_OR_GIFT'">
        <UiSelect
          :model-value="editingSector.benefitKind ?? 'GIFT'"
          label="Категория для бухгалтерии"
          :options="[
            { value: 'GIFT', label: 'Безвозмездный подарок' },
            { value: 'PROMO_PRIZE', label: 'Рекламный приз' },
          ]"
          @update:model-value="
            editingSector.benefitKind = $event === 'PROMO_PRIZE' ? 'PROMO_PRIZE' : 'GIFT'
          "
        />
        <UiInput
          data-field="sectors.valuationRub"
          label="Оценочная стоимость, ₽"
          type="number"
          step="0.01"
          inputmode="decimal"
          :model-value="editingSector.valuationRub ?? ''"
          :error="fieldError('sectors.valuationRub', editingSectorIndex)"
          @update:model-value="editingSector.valuationRub = Number($event) || null"
        />
        <p
          v-if="(editingSector.valuationRub ?? 0) > 4000"
          class="rounded-control border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning"
        >
          Свыше 4 000 ₽. В выгрузке появится отметка для бухгалтерии.
        </p>
      </template>
      <UiSwitch
        label="Выделить на колесе"
        description="Бронзовый акцент у одного подарка. Шансы не меняются."
        :model-value="!!editingSector.featured"
        @update:model-value="featurePrize"
      />
      <!-- Weight and stock: stacked on a phone, side by side from a 512px pane. -->
      <div class="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        <UiInput
          :model-value="editingSector.weight"
          data-field="sectors.weight"
          :error="fieldError('sectors.weight', editingSectorIndex)"
          type="number"
          inputmode="numeric"
          min="1"
          max="9999"
          label="Частота (вес)"
          @update:model-value="
            (v) => updateIntField(v, 1, 9999, (n) => (editingSector!.weight = n))
          "
          @blur="(e) => restoreEmptyIntInput(e, editingSector?.weight ?? 1)"
        >
          <template #suffix>
            <span class="font-mono font-medium tabular-nums">
              {{
                formatPrizeChance(probMap.get(editingSector.id || editingSector.shortLabel) ?? 0)
              }}
            </span>
          </template>
        </UiInput>

        <div data-field="sectors.stockCap">
          <span
            id="sector-stock-mode"
            class="mb-1.5 flex items-baseline justify-between gap-2 text-label font-medium text-ink-secondary"
          >
            Количество
            <span class="text-caption font-normal text-ink-muted tabular-nums">
              выдано {{ editingSector.issuedCount ?? 0 }}
            </span>
          </span>
          <div class="flex items-center gap-1.5">
            <div
              class="ui-segmented inline-flex shrink-0"
              role="group"
              aria-labelledby="sector-stock-mode"
            >
              <button
                type="button"
                :aria-pressed="editingSector.stockCap === null"
                @click="setSectorUnlimited"
              >
                Без лимита
              </button>
              <button
                type="button"
                :disabled="isLastUnlimited(editingSector.id || editingSector.shortLabel)"
                :aria-pressed="editingSector.stockCap !== null"
                @click="setSectorLimited"
              >
                Лимит
              </button>
            </div>
            <input
              v-if="editingSector.stockCap !== null"
              v-model.number="editingSector.stockCap"
              type="number"
              inputmode="numeric"
              :min="Math.max(1, editingSector.issuedCount ?? 0)"
              aria-label="Максимум выдач"
              :aria-invalid="stockError ? 'true' : undefined"
              :aria-describedby="stockError ? 'sector-stock-error' : undefined"
              class="h-11 w-0 min-w-16 flex-1 rounded-control border bg-surface px-2.5 text-body-lg text-ink shadow-[var(--shadow-control)] tabular-nums transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dense:h-9 dense:text-body hover:border-ink-muted"
              :class="stockError ? 'border-status-danger' : 'border-control-border'"
              @blur="
                editingSector.stockCap = Math.max(
                  1,
                  editingSector.issuedCount ?? 0,
                  Math.round(Number(editingSector.stockCap) || 1)
                )
              "
            />
          </div>
          <p
            v-if="stockError"
            id="sector-stock-error"
            role="alert"
            class="animate-reme-message mt-1.5 text-label font-medium text-status-danger"
          >
            {{ stockError }}
          </p>
        </div>
      </div>

      <div v-if="!editingSector.featured">
        <div class="flex items-center justify-between">
          <span id="sector-colour" class="text-label font-medium text-ink-secondary">
            Цвет на колесе
          </span>
          <span
            v-if="editingContrast && !editingContrast.passesAA"
            class="text-label font-medium text-status-danger"
          >
            Низкий контраст
          </span>
        </div>
        <div class="mt-2 grid grid-cols-6 gap-2" role="group" aria-labelledby="sector-colour">
          <button
            v-for="sw in BRAND_SAFE_SWATCHES"
            :key="sw.hex"
            type="button"
            :title="sw.name"
            :aria-label="`Цвет ${sw.name}`"
            :aria-pressed="editingSector.colorHex.toUpperCase() === sw.hex"
            class="h-11 w-full rounded-control border transition-transform duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:h-8"
            :class="
              editingSector.colorHex.toUpperCase() === sw.hex
                ? 'ring-2 ring-accent ring-offset-1'
                : 'border-ink/15 hover:scale-105'
            "
            :style="{ backgroundColor: sw.hex }"
            @click="editingSector.colorHex = sw.hex"
          />
        </div>
      </div>

      <div class="space-y-3 border-t border-border pt-3.5">
        <h3 class="text-body font-semibold">Запись по сертификату</h3>
        <UiInput
          v-model="editingSector.sqnsUrlOverride"
          data-field="sectors.sqnsUrlOverride"
          :error="fieldError('sectors.sqnsUrlOverride', editingSectorIndex)"
          :maxlength="500"
          type="url"
          inputmode="url"
          autocomplete="off"
          :spellcheck="false"
          label="Ссылка на процедуру в SQNS"
          optional-label="необяз."
          hint="Если оставить пустым, используем ссылку акции. Код гость покажет при визите."
          mono
        />
        <UiInput
          v-model="editingSector.bookingLabel"
          label="Текст кнопки записи"
          placeholder="Записаться"
          hint="Например, «Записаться на BELLARTI»."
          :maxlength="60"
          data-field="sectors.bookingLabel"
          :error="fieldError('sectors.bookingLabel', editingSectorIndex)"
        />
        <UiButton
          v-if="isSafeHttpUrl(editingSector.sqnsUrlOverride)"
          :href="buildSqnsBookingUrl(editingSector.sqnsUrlOverride, draft.slug)"
          target="_blank"
          variant="secondary"
          size="sm"
          >Проверить ссылку SQNS</UiButton
        >
      </div>

      <!-- ADVANCED SECTOR SETTINGS -->
      <div class="border-t border-border pt-3.5">
        <button
          type="button"
          class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
          :aria-expanded="sectorAdvancedOpen"
          aria-controls="sector-advanced-panel"
          @click="sectorAdvancedOpen = !sectorAdvancedOpen"
        >
          <span class="inline-flex items-center gap-1.5">
            <ChevronDown v-if="sectorAdvancedOpen" class="size-4 shrink-0" aria-hidden="true" />
            <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
            Расширенные настройки приза (промокод, подпись, изображение)
          </span>
        </button>
        <div
          v-if="sectorAdvancedOpen"
          id="sector-advanced-panel"
          class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5"
        >
          <UiInput
            v-model="editingSector.shortSublabel"
            data-field="sectors.shortSublabel"
            :error="fieldError('sectors.shortSublabel', editingSectorIndex)"
            label="Вторая строка на колесе (при 2–6 призах)"
            :maxlength="18"
            optional-label="необяз."
            placeholder="BELLARTI"
          />

          <UiInput
            v-model="editingSector.serviceLine"
            data-field="sectors.serviceLine"
            :error="fieldError('sectors.serviceLine', editingSectorIndex)"
            :maxlength="180"
            label="Подзаголовок крупно на сертификате"
            optional-label="необяз."
            placeholder="на процедуру BELLARTI «Белая коза»"
          />

          <div class="space-y-2 pt-1">
            <span id="sector-code-mode" class="block text-label font-medium text-ink-secondary">
              Вид промокода
            </span>
            <div
              class="ui-segmented grid grid-cols-2"
              role="group"
              aria-labelledby="sector-code-mode"
            >
              <button
                type="button"
                :aria-pressed="editingSector.codeMode === 'AUTO_GENERATED'"
                @click="setSectorCodeMode('AUTO_GENERATED')"
              >
                Уникальный
              </button>
              <button
                type="button"
                :aria-pressed="editingSector.codeMode === 'STATIC'"
                @click="setSectorCodeMode('STATIC')"
              >
                Общий
              </button>
            </div>

            <UiInput
              v-if="editingSector.codeMode === 'AUTO_GENERATED'"
              v-model="editingSector.codePrefix"
              data-field="sectors.codePrefix"
              label="Префикс кода"
              mono
              autocomplete="off"
              :spellcheck="false"
              :maxlength="16"
              hint="Каждый участник получит свой код с этим началом."
              :error="
                editingSector.codePrefix.toUpperCase().startsWith('TEST')
                  ? 'Префикс TEST- зарезервирован для тестового режима.'
                  : fieldError('sectors.codePrefix', editingSectorIndex)
              "
            />
            <UiInput
              v-else
              :model-value="editingSector.staticCode ?? ''"
              data-field="sectors.staticCode"
              :error="fieldError('sectors.staticCode', editingSectorIndex)"
              :maxlength="32"
              label="Общий промокод"
              mono
              autocomplete="off"
              :spellcheck="false"
              placeholder="WELCOME15"
              hint="При проверке на ресепшн понадобится уточнить телефон пациента."
              @update:model-value="(v) => (editingSector!.staticCode = String(v).toUpperCase())"
            />
          </div>

          <UiInput
            v-model="editingSector.resultHeadlineOverride"
            data-field="sectors.resultHeadlineOverride"
            :error="fieldError('sectors.resultHeadlineOverride', editingSectorIndex)"
            :maxlength="120"
            label="Свой надзаголовок сертификата"
            optional-label="необяз."
          />
          <UiTextarea
            v-model="editingSector.resultDescriptionOverride"
            data-field="sectors.resultDescriptionOverride"
            :error="fieldError('sectors.resultDescriptionOverride', editingSectorIndex)"
            label="Своё описание сертификата"
            :rows="2"
            :maxlength="500"
          />
          <div class="space-y-3">
            <div v-for="media in sectorMediaFields" :key="media.field" class="space-y-1">
              <p class="text-label font-medium text-ink">{{ media.label }}</p>
              <div class="flex flex-wrap items-center gap-2">
                <label :class="uploadButton">
                  <Upload class="size-4" aria-hidden="true" />
                  <span>{{ media.upload }}</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    class="sr-only"
                    :disabled="uploadingMedia"
                    @change="
                      handleMediaUpload($event, {
                        sector: editingSector,
                        field: media.field,
                      })
                    "
                  />
                </label>
                <UiButton
                  v-if="editingSector[media.field]"
                  variant="ghost"
                  size="sm"
                  :disabled="uploadingMedia"
                  @click="editingSector[media.field] = null"
                >
                  {{ media.remove }}
                </UiButton>
              </div>
            </div>
            <p
              v-if="uploadingMedia && uploadSection === 'sector'"
              role="status"
              class="text-label text-ink-secondary"
            >
              Загрузка изображения…
            </p>
            <p
              v-if="uploadError && uploadSection === 'sector'"
              role="alert"
              class="text-label text-status-danger"
            >
              {{ uploadError }}
            </p>
          </div>

          <UiInput
            v-if="editingSector.stockCap !== null"
            :model-value="editingSector.lowStockThreshold"
            data-field="sectors.lowStockThreshold"
            :error="fieldError('sectors.lowStockThreshold', editingSectorIndex)"
            type="number"
            inputmode="numeric"
            min="1"
            label="Предупреждать об остатке при количестве ≤ (шт.)"
            @update:model-value="
              (v) => updateIntField(v, 1, 9999, (n) => (editingSector!.lowStockThreshold = n))
            "
            @blur="(e) => restoreEmptyIntInput(e, editingSector?.lowStockThreshold ?? 5)"
          />
        </div>
      </div>
    </div>

    <!-- MASTER SECTOR LIST -->
    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span
          class="text-label font-medium"
          :class="
            unlimitedCount >= 1 || !draft.isGuaranteedPrize
              ? 'text-ink-secondary'
              : 'text-status-danger'
          "
        >
          {{
            draft.isGuaranteedPrize && unlimitedCount < 1
              ? 'Укажите хотя бы один приз без лимита'
              : 'Призы на колесе'
          }}
        </span>
        <UiButton variant="secondary" size="sm" @click="addSector">
          <Plus class="size-4" aria-hidden="true" />
          <span>Добавить приз</span>
        </UiButton>
      </div>

      <p class="mb-3 text-label text-pretty text-ink-secondary">
        Чем больше вес, тем чаще выпадает приз. Когда лимит исчерпан, шансы остальных растут.
      </p>
      <div class="overflow-hidden rounded-card border border-border">
        <div
          aria-hidden="true"
          class="grid grid-cols-[minmax(0,1fr)_4rem_3.5rem_4rem_1rem] items-center gap-1.5 border-b border-border bg-canvas px-2.5 py-2 text-caption font-medium text-ink-secondary @max-md:hidden xl:grid-cols-[minmax(0,1fr)_4.5rem_3.75rem_4.5rem_1rem] xl:gap-2 xl:px-3"
        >
          <span>Приз на колесе</span>
          <span class="text-right">Вес</span>
          <span class="text-right">Шанс</span>
          <span class="text-center">Остаток</span>
          <span />
        </div>

        <!-- The whole row opens the prize; only the weight field sits above that target. -->
        <div class="divide-y divide-border">
          <div
            v-for="sec in activeSectors"
            :key="sec.id || sec.shortLabel"
            class="relative grid grid-cols-[minmax(0,1fr)_4rem_3.5rem_4rem_1rem] items-center gap-1.5 px-2.5 py-1.5 text-body transition-colors duration-[var(--duration-fast)] @max-md:grid-cols-[repeat(3,minmax(0,1fr))_1rem] @max-md:gap-y-0 @max-md:px-3 @max-md:pb-3 xl:grid-cols-[minmax(0,1fr)_4.5rem_3.75rem_4.5rem_1rem] xl:gap-2 xl:px-3 hover:bg-canvas"
          >
            <button
              type="button"
              :data-sector-row="sec.id || sec.shortLabel"
              class="flex min-h-11 min-w-0 items-center gap-2 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus @max-md:col-span-3 dense:min-h-9"
              @click="editingSectorId = sec.id || sec.shortLabel"
            >
              <SectorSwatch :color="sectorSwatch(sec)" />
              <span v-if="sec.featured" class="sr-only">Выделенный подарок. </span>
              <span
                class="min-w-0 truncate @max-md:whitespace-normal @max-md:[overflow-wrap:anywhere]"
              >
                <span class="sr-only">Настроить приз </span>
                <strong class="font-medium text-ink">{{ sec.shortLabel }}</strong>
                <span v-if="sec.shortSublabel" class="ml-1 text-caption text-ink-secondary">
                  {{ sec.shortSublabel }}
                </span>
              </span>
            </button>

            <label class="relative z-10 flex min-w-0 flex-col gap-1">
              <span aria-hidden="true" class="text-caption text-ink-secondary @md:hidden">
                Вес
              </span>
              <input
                :value="sec.weight"
                type="number"
                inputmode="numeric"
                min="1"
                max="9999"
                :aria-label="`Вес приза ${sec.shortLabel}`"
                class="h-11 w-full rounded-control border border-control-border bg-surface px-2 text-right text-body-lg font-medium text-ink shadow-[var(--shadow-control)] tabular-nums transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dense:h-9 dense:text-body hover:border-ink-muted"
                @input="
                  updateIntField(
                    ($event.target as HTMLInputElement).value,
                    1,
                    9999,
                    (n) => (sec.weight = n)
                  )
                "
                @blur="($event.target as HTMLInputElement).value = String(sec.weight)"
              />
            </label>

            <!-- Weight, chance and stock share one anatomy: caption above, value in a
                         44px line on a phone; the column header names them on wider screens. -->
            <span class="flex min-w-0 flex-col gap-1 text-right tabular-nums @max-md:text-center">
              <span class="text-caption text-ink-secondary @md:sr-only">Шанс</span>
              <span
                class="text-label text-ink-secondary @max-md:flex @max-md:min-h-11 @max-md:items-center @max-md:justify-center @max-md:text-body @max-md:font-medium @max-md:text-ink"
                >{{ formatPrizeChance(probMap.get(sec.id || sec.shortLabel) ?? 0) }}</span
              >
            </span>

            <span class="flex min-w-0 flex-col gap-1 text-center tabular-nums @max-md:col-span-2">
              <span class="text-caption text-ink-secondary @md:sr-only">Остаток</span>
              <span
                class="inline-flex items-center justify-center gap-1 text-label font-medium @max-md:min-h-11 @max-md:text-body"
                :class="
                  sec.stockCap === null
                    ? 'text-ink-secondary'
                    : sec.stockCap - (sec.issuedCount ?? 0) <= sec.lowStockThreshold
                      ? 'font-semibold text-status-warning'
                      : 'text-ink'
                "
              >
                <AlertTriangle
                  v-if="
                    sec.stockCap !== null &&
                    sec.stockCap - (sec.issuedCount ?? 0) <= sec.lowStockThreshold
                  "
                  aria-hidden="true"
                  class="size-3.5 shrink-0"
                />
                {{
                  sec.stockCap === null
                    ? 'Без лим.'
                    : `${Math.max(0, sec.stockCap - (sec.issuedCount ?? 0))}/${sec.stockCap}`
                }}
              </span>
            </span>

            <ChevronRight
              aria-hidden="true"
              class="size-4 text-ink-secondary @max-md:col-start-4 @max-md:row-start-1"
            />
          </div>
        </div>
      </div>

      <div class="border-t border-border pt-4">
        <UiSwitch v-model="simulateDepleted" label="Показать на превью пример разобранного приза" />
      </div>
    </div>
  </div>
</template>
