<script setup lang="ts">
import { CAMPAIGN_BACKDROPS, backdropPath, findBackdrop } from '~~/shared/constants/campaign-art'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Monitor,
  MoreHorizontal,
  Play,
  Plus,
  QrCode,
  Save,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import CampaignShareDialog from '~/components/admin/CampaignShareDialog.vue'
import SectorSwatch from '~/components/wheel/SectorSwatch.vue'
import PreviewStageFrame, {
  type PreviewViewport,
} from '~/components/campaign/PreviewStageFrame.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiMenu, { type MenuItem } from '~/components/ui/UiMenu.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import {
  BRAND_SAFE_SWATCHES,
  CURATED_PRESETS,
  STANDARD_PRESETS,
  type CampaignStatus,
  type CampaignViewModel,
  type EntitlementStatus,
  type PresetId,
  type PrizeType,
  type PublicScreenState,
  type WheelRimStyle,
} from '~~/shared/constants/presets'
import { formatCampaignStatusRu } from '~~/shared/domain/audit-labels'
import {
  DRAFT_SAVE_BLOCKERS,
  LIVE_DRAFT_SAVE_BLOCKERS,
  validateCampaignConfig,
  type ValidationIssue,
  type ValidationTab,
} from '~~/shared/domain/campaign-validation'
import {
  editorIssueAt,
  editorIssueFromValidation,
  editorIssueFromZod,
  parseEditorPath,
  type EditorIssue,
  type FieldIssueLike,
} from '~~/shared/domain/field-errors'
import {
  formatCampaignCountdownMsk,
  formatMskDateYmdToRu,
  formatValidityRu,
  mskDateEndInclusiveMs,
} from '~~/shared/domain/msk'
import { buildSqnsBookingUrl, isSafeHttpUrl } from '~~/shared/domain/sqns'
import { evaluateContrast, pickAccessibleInk } from '~~/shared/domain/wcag'
import { resolveVisibleWheelSectors } from '~~/shared/domain/wheel'
import {
  campaignEditorPayloadSchema,
  type CampaignEditorPayload,
  type SectorEditorInput,
} from '~~/shared/schemas/campaign'

interface AdminCampaignDetailResponse {
  campaign: {
    id: string
    status: CampaignStatus
    isArchived: boolean
    updatedAtLabel: string
    startsAtLabel: string
    endsAtLabel: string
    expiresDisplay: string
    spinsCount: number
    redeemedCount: number
    failedTelegramCount: number
    hasPendingDraft: boolean
    editor: CampaignEditorPayload
    live: CampaignEditorPayload
  }
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

const route = useRoute()
const { publicOrigin } = useStaffAuth()
const toast = useToast()
const campaignId = computed(() => String(route.params.id))

const {
  data: detailRes,
  error: loadError,
  refresh,
} = await useFetch<AdminCampaignDetailResponse>(() => `/api/admin/campaigns/${campaignId.value}`, {
  headers: import.meta.server ? useRequestHeaders(['cookie', 'host']) : undefined,
})

if (!detailRes.value) {
  const missing = loadError.value?.statusCode === 404
  throw createError({
    statusCode: missing ? 404 : 503,
    message: missing ? 'Акция не найдена' : 'Не удалось загрузить акцию',
    fatal: true,
  })
}

const serverMeta = computed(() => detailRes.value?.campaign ?? null)
const isLiveCampaign = computed(
  () => serverMeta.value?.status === 'ACTIVE' || serverMeta.value?.status === 'PAUSED'
)
const draft = ref<CampaignEditorPayload>(
  JSON.parse(JSON.stringify(detailRes.value.campaign.editor))
)
let suppressDirty = false

useSeoMeta({
  title: computed(() => `Настройка акции: ${draft.value.name} — Re’Me Clinic`),
})

// Preview & workbench state
const previewRef = ref<InstanceType<typeof PreviewStageFrame> | null>(null)
const viewport = ref<PreviewViewport>('desktop')
// Below 640px the preview is the phone itself: its width follows the window, not the switch.
const phoneViewport = ref<PreviewViewport | null>(null)
const previewViewport = computed(() => phoneViewport.value ?? viewport.value)
const screenState = ref<PublicScreenState>('wheel')
const previewResultStatus = ref<EntitlementStatus>('ISSUED')
const simulateDepleted = ref(false)

const testSpinWonId = ref<string | null>(null)
const isTestMode = ref(false)

const mobilePane = ref<'settings' | 'preview'>('settings')
const activeTab = ref<ValidationTab>('sectors')
const editingSectorId = ref<string | null>(null)

// Progressive disclosure toggles (common settings open, advanced collapsed by default)
const campaignAdvancedOpen = ref(false)
const sectorAdvancedOpen = ref(false)
const appearanceAdvancedOpen = ref(false)
const legalAdvancedOpen = ref(false)

const shareDialogOpen = ref(false)
const publishPopoverOpen = ref(false)
const livePublishConfirmOpen = ref(false)
const hasUnsavedChanges = ref(false)
const draftStatus = computed(() => {
  if (hasUnsavedChanges.value) return 'Не сохранено'
  return serverMeta.value?.hasPendingDraft ? 'Черновик правок' : ''
})
const saving = ref(false)
const publishing = ref(false)
const uploadingMedia = ref(false)
const uploadSection = ref<'background' | 'branding' | 'sector'>()
const uploadError = ref<string | null>(null)

/**
 * Saving and publishing rename new prizes (`sec-new-*` → `sec_*`): with `keepOpenPrize` the open
 * editor stays on the same prize by position; otherwise a prize that no longer exists closes it.
 */
function hydrateFromServer(next: CampaignEditorPayload, keepOpenPrize = false) {
  const openIndex = editingSectorIndex.value
  const sameShape = next.sectors.length === draft.value.sectors.length
  suppressDirty = true
  draft.value = JSON.parse(JSON.stringify(next))
  hasUnsavedChanges.value = false
  serverIssues.value = []
  if (editingSectorId.value && editingSectorIndex.value < 0) {
    const same =
      keepOpenPrize && sameShape && openIndex >= 0 ? draft.value.sectors[openIndex] : undefined
    editingSectorId.value = same ? same.id || same.shortLabel : null
  }
  nextTick(() => {
    suppressDirty = false
  })
}

watch(
  draft,
  () => {
    if (suppressDirty) return
    hasUnsavedChanges.value = true
    serverIssues.value = []
  },
  { deep: true }
)

// Unsaved-changes browser & route guard (AC-CMP-02)
function handleBeforeUnload(e: BeforeUnloadEvent) {
  if (!hasUnsavedChanges.value) return
  e.preventDefault()
  e.returnValue = ''
}

let phoneQuery: MediaQueryList | null = null
let narrowPhoneQuery: MediaQueryList | null = null
function syncPhoneViewport() {
  phoneViewport.value = phoneQuery?.matches ? (narrowPhoneQuery?.matches ? '360' : 'iphone') : null
}

onMounted(() => {
  phoneQuery = window.matchMedia('(max-width: 639.98px)')
  narrowPhoneQuery = window.matchMedia('(max-width: 389.98px)')
  syncPhoneViewport()
  phoneQuery.addEventListener('change', syncPhoneViewport)
  narrowPhoneQuery.addEventListener('change', syncPhoneViewport)
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  phoneQuery?.removeEventListener('change', syncPhoneViewport)
  narrowPhoneQuery?.removeEventListener('change', syncPhoneViewport)
  window.removeEventListener('beforeunload', handleBeforeUnload)
})

onBeforeRouteLeave(() => {
  if (!hasUnsavedChanges.value) return true
  return window.confirm('Есть несохранённые изменения. Покинуть страницу без сохранения?')
})

const existingSectorsById = computed(() => {
  const m = new Map<string, { issuedCount: number }>()
  for (const s of serverMeta.value?.live.sectors ?? []) {
    if (s.id) m.set(s.id, { issuedCount: s.issuedCount ?? 0 })
  }
  return m
})

const readiness = computed(() =>
  validateCampaignConfig(draft.value, {
    currentSlug: serverMeta.value?.live.slug,
    existingSectorsById: existingSectorsById.value,
  })
)

// The schema the server parses with, run on the draft: its problems block saving as well.
const sectorNameOf = (index: number) => draft.value.sectors[index]?.shortLabel
const schemaIssues = computed<EditorIssue[]>(() => {
  const parsed = campaignEditorPayloadSchema.safeParse(draft.value)
  return parsed.success
    ? []
    : parsed.error.issues.map((issue) => editorIssueFromZod(issue as FieldIssueLike, sectorNameOf))
})

/** One problem per field: the schema and the readiness check can both catch the same one. */
function uniqueIssues(list: EditorIssue[]) {
  const seen = new Set<string>()
  return list.filter((issue) => {
    if (!issue.target) return true
    const key = `${issue.target}:${issue.sectorIndex ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
const toEditorIssue = (issue: ValidationIssue) => editorIssueFromValidation(issue, sectorNameOf)
const publishBlockers = computed(() =>
  uniqueIssues([...schemaIssues.value, ...readiness.value.issues.map(toEditorIssue)])
)
const saveBlockers = computed(() => {
  const codes = isLiveCampaign.value ? LIVE_DRAFT_SAVE_BLOCKERS : DRAFT_SAVE_BLOCKERS
  return uniqueIssues([
    ...schemaIssues.value,
    ...readiness.value.issues.filter((issue) => codes.has(issue.code)).map(toEditorIssue),
  ])
})
// One field problem goes straight to its field; several are listed first.
const publishNeedsList = computed(
  () =>
    publishBlockers.value.length > 1 ||
    (publishBlockers.value.length === 1 && !publishBlockers.value[0]!.target)
)

// Fields show their problem only after a save or publish attempt, then follow every edit live.
const errorScope = ref<'none' | 'save' | 'publish'>('none')
const serverIssues = ref<EditorIssue[]>([])
const visibleIssues = computed(() => [
  ...serverIssues.value,
  ...(errorScope.value === 'publish'
    ? publishBlockers.value
    : errorScope.value === 'save'
      ? saveBlockers.value
      : []),
])
function fieldError(target: string, sectorIndex?: number) {
  return (
    visibleIssues.value.find(
      (issue) =>
        issue.target === target && (sectorIndex === undefined || issue.sectorIndex === sectorIndex)
    )?.text ?? null
  )
}
watch(publishPopoverOpen, (open) => {
  if (open) errorScope.value = 'publish'
})

const activeSectors = computed(() => draft.value.sectors.filter((s) => s.status !== 'ARCHIVED'))

/** Sector-level advisory warnings shown calmly above the prize list. */
/** Advisory warnings of the open tab, shown above its settings. */
const tabWarnings = computed(() =>
  readiness.value.warnings.filter((w) => w.tab === activeTab.value).map(toEditorIssue)
)
const tabsNeedingFixes = computed(() => new Set(publishBlockers.value.map((issue) => issue.tab)))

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

const editingSectorIndex = computed(() =>
  editingSectorId.value
    ? draft.value.sectors.findIndex((s) => (s.id || s.shortLabel) === editingSectorId.value)
    : -1
)

const editingActiveSectorIndex = computed(() =>
  editingSectorId.value
    ? activeSectors.value.findIndex((s) => (s.id || s.shortLabel) === editingSectorId.value)
    : -1
)

const editingSector = computed<SectorEditorInput | null>(() =>
  editingSectorIndex.value >= 0 ? (draft.value.sectors[editingSectorIndex.value] ?? null) : null
)

const stockError = computed(() => fieldError('sectors.stockCap', editingSectorIndex.value))

const editingContrast = computed(() => {
  if (!editingSector.value) return null
  const ink = pickAccessibleInk(editingSector.value.colorHex, '#1F1D1A', '#FAF8F4')
  return evaluateContrast(ink, editingSector.value.colorHex)
})

const minSectorContrast = computed(() => {
  if (activeSectors.value.length === 0) {
    return { ...evaluateContrast('#1F1D1A', '#FFFFFF'), label: '' }
  }
  return activeSectors.value
    .map((s) => ({
      ...evaluateContrast(pickAccessibleInk(s.colorHex, '#1F1D1A', '#FAF8F4'), s.colorHex),
      label: s.shortLabel,
    }))
    .sort((a, b) => a.ratio - b.ratio)[0]!
})

/** Live 1:1 CampaignViewModel shared with public /c/:slug */
const previewCampaignModel = computed<CampaignViewModel>(() => {
  const d = draft.value
  const expiresDisplay = formatValidityRu(d)

  return {
    id: campaignId.value,
    slug: d.slug,
    name: d.name,
    status: serverMeta.value?.status ?? 'DRAFT',
    startsAtLabel: d.startsAtDate ? formatMskDateYmdToRu(d.startsAtDate) : 'Открыта',
    // The same words the public page puts in its header.
    countdownLabel: d.endsAtDate
      ? formatCampaignCountdownMsk(mskDateEndInclusiveMs(d.endsAtDate))
      : 'Акция открыта',
    expiresDisplay,
    showCountdown: d.showCountdown,
    exhaustedMode: d.exhaustedSectorMode,
    transferability: d.legal.transferability,
    minAge: d.legal.minAge,
    singleUse: d.legal.singleUse,
    nonStackable: d.legal.nonStackable,
    presetId: d.themePreset,
    rimStyle: d.appearance.rimStyle,
    textMode: d.appearance.textMode,
    headline: d.appearance.headline,
    ctaLabel: d.appearance.ctaLabel,
    resultHeadline: d.result.resultHeadline,
    resultDescription: d.result.resultDescription,
    sqnsBookingUrl: buildSqnsBookingUrl(d.result.sqnsBookingUrl, d.slug),
    showLogo: d.appearance.showLogo,
    showResultQr: d.result.showResultQr,
    showSaveCertificate: d.result.showSaveCertificate,
    backgroundImagePath: d.appearance.backgroundImagePath ?? null,
    backgroundOverlay: d.appearance.backgroundOverlay,
    logoImagePath: d.appearance.logoImagePath ?? null,
    pdnConsentUrl: d.legal.pdnConsentUrl,
    privacyPolicyUrl: d.legal.privacyPolicyUrl,
    advertisingConsentUrl: d.legal.advertisingConsentUrl,
    rulesUrl: d.legal.rulesUrl,
    rulesSummaryText: d.legal.rulesSummaryText,
    medicalDisclaimerText: d.legal.medicalDisclaimerText,
    customEndedHeadline: d.result.customEndedHeadline,
    customEndedDescription: d.result.customEndedDescription,
    sectors: activeSectors.value.map((s) => ({
      id: s.id || s.shortLabel,
      shortLabel: s.shortLabel,
      shortSublabel: s.shortSublabel,
      fullTitle: s.fullTitle,
      serviceLine: s.serviceLine || s.fullTitle,
      colorHex: s.colorHex,
      iconPath: s.iconPath,
      weight: s.weight,
      stockCap: s.stockCap,
      issuedCount: s.issuedCount ?? 0,
      status: s.status,
      codeMode: s.codeMode,
      staticCode: s.staticCode ?? undefined,
      minCheckRub: s.minCheckRub ?? null,
      eligibleServices: s.eligibleServices || 'Процедуры клиники Re’Me',
      resultHeadlineOverride: s.resultHeadlineOverride || undefined,
      resultDescriptionOverride: s.resultDescriptionOverride || undefined,
      resultImagePath: s.resultImagePath,
      bookingLabel: s.bookingLabel,
      sqnsUrlOverride: s.sqnsUrlOverride
        ? buildSqnsBookingUrl(s.sqnsUrlOverride, d.slug)
        : undefined,
    })),
    formFields: d.form.fields,
  }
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

function onTabChange(val: string) {
  const next = val as ValidationTab
  activeTab.value = next
  editingSectorId.value = null
  if (next === 'result') {
    screenState.value = 'result'
  } else if (next === 'form' || (screenState.value === 'result' && !isTestMode.value)) {
    screenState.value = 'wheel'
  }
}

const animeUnlocked = ref(draft.value.themePreset === 'anime-sakura')
const availablePresets = computed(() =>
  animeUnlocked.value || draft.value.themePreset === 'anime-sakura'
    ? CURATED_PRESETS
    : STANDARD_PRESETS
)
let discoveryTaps = 0
function discoverTheme() {
  if (animeUnlocked.value || ++discoveryTaps < 5) return
  animeUnlocked.value = true
  toast.success('После титров', 'В палитре открылась секретная тема.')
}

const selectedBackdrop = computed(() => findBackdrop(draft.value.appearance.backgroundImagePath))

/** The page ground the "no image" card shows: the active preset's paper. */
const presetCanvas = computed(
  () => CURATED_PRESETS.find((p) => p.id === draft.value.themePreset)?.swatches[0]
)

// The uploaded background stays offered as a card, so trying a library backdrop and coming
// back does not lose it while the campaign is open.
const customBackground = ref<string | null>(null)
watch(
  () => draft.value.appearance.backgroundImagePath,
  (path) => {
    if (path && !findBackdrop(path)) customBackground.value = path
  },
  { immediate: true }
)

const noBackdropCard = ref<HTMLButtonElement | null>(null)

/** Forgets the uploaded background in this editor; the saved campaign changes on Save. */
function removeCustomBackground() {
  if (draft.value.appearance.backgroundImagePath === customBackground.value) {
    draft.value.appearance.backgroundImagePath = null
  }
  customBackground.value = null
  // The remove button unmounts with its card: keep focus in the picker.
  void nextTick(() => noBackdropCard.value?.focus())
}

function chooseBackdrop(id: string) {
  draft.value.appearance.backgroundImagePath = backdropPath(id)
  draft.value.appearance.backgroundOverlay = true
}

function applyPreset(presetId: PresetId) {
  const preset = CURATED_PRESETS.find((p) => p.id === presetId)
  // A second tap on the chosen theme changes nothing, so it must not mark the draft unsaved.
  if (!preset || draft.value.themePreset === preset.id) return
  if (draft.value.themePreset === 'anime-sakura') animeUnlocked.value = true
  const previous = selectedBackdrop.value
  if (previous && previous.preset !== preset.id) {
    const index = CAMPAIGN_BACKDROPS[previous.preset].findIndex((item) => item.id === previous.id)
    draft.value.appearance.backgroundImagePath = backdropPath(
      CAMPAIGN_BACKDROPS[preset.id][index]!.id
    )
  }
  draft.value.themePreset = preset.id
  draft.value.appearance.rimStyle = preset.rimStyle
  draft.value.appearance.accentColor = preset.accentColor
  draft.value.sectors = draft.value.sectors.map((s, idx) => ({
    ...s,
    colorHex: preset.wedgePalette[idx % preset.wedgePalette.length] ?? s.colorHex,
  }))
}

function addSector() {
  if (activeSectors.value.length >= 12) {
    toast.warning('Максимум 12 призов', 'На телефоне лучше всего читаются 6–8 призов.')
    return
  }
  const idx = draft.value.sectors.length
  const preset =
    CURATED_PRESETS.find((p) => p.id === draft.value.themePreset) ?? CURATED_PRESETS[0]!
  const created: SectorEditorInput = {
    id: `sec-new-${Date.now()}`,
    displayOrder: idx,
    status: 'ACTIVE',
    shortLabel: `Приз ${idx + 1}`,
    shortSublabel: 'клиника',
    fullTitle: `Сертификат #${idx + 1} на процедуру Re’Me Clinic`,
    serviceLine: `на процедуру Re’Me Clinic (#${idx + 1})`,
    colorHex: preset.wedgePalette[idx % preset.wedgePalette.length] ?? '#FFFFFF',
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

// Moving a row re-inserts its node, which drops focus: put it back on the same field's arrow
// (the other arrow once the field reaches an end) and announce the new position.
const fieldMoveStatus = ref('')
async function moveField(idx: number, delta: number) {
  const fields = draft.value.form.fields
  const target = idx + delta
  if (target < 0 || target >= fields.length) return
  const item = fields.splice(idx, 1)[0]!
  fields.splice(target, 0, item)
  fieldMoveStatus.value = `«${item.label}»: позиция ${target + 1} из ${fields.length}`
  await nextTick()
  const row = document.querySelector(`[data-field-row="${CSS.escape(item.id)}"]`)
  const arrows = row ? [...row.querySelectorAll<HTMLButtonElement>('button[data-move]')] : []
  const same = arrows.find((b) => b.dataset.move === String(delta) && !b.disabled)
  ;(same ?? arrows.find((b) => !b.disabled))?.focus()
}

// Opening a prize moves focus to the editor's heading; going back returns it to the prize's row.
const sectorHeading = ref<HTMLElement | null>(null)
watch(editingSectorId, async (next, prev) => {
  if (!import.meta.client || jumpingToField || activeTab.value !== 'sectors' || (next && prev)) {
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

// Background choices are equal cards; the chosen one carries the accent ring.
const backdropCard =
  'block overflow-hidden rounded-control border border-border bg-surface text-left transition-colors duration-[var(--duration-fast)] hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent'
const backdropCaption =
  'block px-2.5 py-2 text-label leading-snug font-medium text-balance text-ink'

// The upload control is a label around a hidden file input: it looks like a secondary button.
const uploadButton =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-control-border bg-surface px-3 text-body font-medium text-ink shadow-[var(--shadow-control)] transition-[background-color,border-color] duration-[var(--duration-fast)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus dense:min-h-9 hover:border-ink-muted hover:bg-surface-elevated'

const pageMediaFields = [
  {
    field: 'logoImagePath',
    target: 'logo',
    label: 'Логотип в шапке',
    upload: 'Свой логотип',
    remove: 'Стандартный логотип',
  },
  {
    field: 'ogImagePath',
    target: 'og',
    label: 'Обложка ссылки в соцсетях',
    upload: 'Загрузить обложку',
    remove: 'Авто-обложка',
  },
] as const

const sectorMediaFields = [
  { field: 'iconPath', label: 'Иконка приза', upload: 'Загрузить иконку', remove: 'Убрать иконку' },
  {
    field: 'resultImagePath',
    label: 'Изображение сертификата',
    upload: 'Загрузить изображение',
    remove: 'Убрать изображение',
  },
] as const

async function handleMediaUpload(
  e: Event,
  target:
    | 'background'
    | 'logo'
    | 'og'
    | { sector: SectorEditorInput; field: (typeof sectorMediaFields)[number]['field'] }
) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  uploadSection.value =
    typeof target === 'object' ? 'sector' : target === 'background' ? 'background' : 'branding'
  uploadError.value = null
  uploadingMedia.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    const res = await $fetch<{ path: string; width: number; height: number }>('/api/admin/media', {
      method: 'POST',
      body: fd,
    })
    if (target === 'background') {
      customBackground.value = res.path
      draft.value.appearance.backgroundImagePath = res.path
    } else if (target === 'logo') {
      draft.value.appearance.logoImagePath = res.path
    } else if (target === 'og') {
      draft.value.appearance.ogImagePath = res.path
    } else if (draft.value.sectors.includes(target.sector)) {
      target.sector[target.field] = res.path
    }
    toast.success('Изображение загружено', `${res.width}×${res.height}`)
  } catch (err) {
    uploadError.value = extractApiErrorMessage(
      err,
      'Не удалось загрузить файл. Разрешены только PNG, JPG и WebP до 5 МБ.'
    )
  } finally {
    uploadingMedia.value = false
  }
}

function runTestSpin() {
  screenState.value = 'wheel'
  isTestMode.value = true
  testSpinWonId.value = null
  nextTick(() => previewRef.value?.triggerTestSpin())
}

function handleSpinComplete(payload: { sectorId: string }) {
  testSpinWonId.value = payload.sectorId
  isTestMode.value = true
  previewResultStatus.value = 'ISSUED'
  screenState.value = 'result'
}

const testSpinButton = ref<InstanceType<typeof UiButton> | null>(null)

function handleResetResult() {
  isTestMode.value = false
  testSpinWonId.value = null
  screenState.value = 'wheel'
  // «Сбросить тест» disappears with the result: hand focus to the button that starts a new one.
  void nextTick(() => {
    if (document.activeElement === document.body)
      (testSpinButton.value?.$el as HTMLElement | undefined)?.focus()
  })
}

// Disclosures that hide a field: a jump opens the one its field sits in.
const campaignAdvancedFields = new Set([
  'slug',
  'redemptionHardCutoffDate',
  'cooldownDays',
  'appearance.metaTitle',
  'appearance.metaDescription',
])
const sectorAdvancedFields = new Set([
  'sectors.shortSublabel',
  'sectors.serviceLine',
  'sectors.codePrefix',
  'sectors.staticCode',
  'sectors.resultHeadlineOverride',
  'sectors.resultDescriptionOverride',
  'sectors.lowStockThreshold',
])
let jumpingToField = false

/** Opens the tab, prize and disclosure an issue lives in, then focuses its field. */
async function focusIssue(issue: EditorIssue) {
  publishPopoverOpen.value = false
  mobilePane.value = 'settings'
  if (activeTab.value !== issue.tab) onTabChange(issue.tab)
  const target = issue.target ?? ''
  if (campaignAdvancedFields.has(target)) campaignAdvancedOpen.value = true
  if (target === 'appearance.subtitle') appearanceAdvancedOpen.value = true
  if (target.startsWith('legal.')) legalAdvancedOpen.value = true
  if (sectorAdvancedFields.has(target)) sectorAdvancedOpen.value = true
  const sector =
    issue.sectorIndex === undefined ? undefined : draft.value.sectors[issue.sectorIndex]
  if (sector) editingSectorId.value = sector.id || sector.shortLabel
  else if (issue.tab === 'sectors') editingSectorId.value = null
  jumpingToField = true
  await nextTick()
  jumpingToField = false
  if (issue.formFieldIndex !== undefined) {
    const id = draft.value.form.fields[issue.formFieldIndex]?.id ?? ''
    const details = document.querySelector(`[data-field-row="${CSS.escape(id)}"] details`)
    if (details instanceof HTMLDetailsElement) details.open = true
  }
  const host = target
    ? document.querySelector<HTMLElement>(`[data-field="${CSS.escape(target)}"]`)
    : null
  const control = host?.matches('input, textarea, select, button')
    ? host
    : (host?.querySelector<HTMLElement>('input, textarea, select') ??
      host?.querySelector<HTMLElement>('button'))
  if (!control) return
  control.focus({ preventScroll: true })
  control.scrollIntoView({ block: 'center' })
}

/** The server's own findings (a taken address, a race with another editor) point at fields too. */
function reportServerError(err: unknown, title: string) {
  const data = (
    err as { data?: { error?: { details?: unknown }; data?: { error?: { details?: unknown } } } }
  )?.data
  const details = data?.error?.details ?? data?.data?.error?.details
  const first = Array.isArray(details)
    ? (details[0] as Record<string, unknown> | undefined)
    : undefined
  const message = extractApiErrorMessage(err)
  let issue: EditorIssue | null = null
  if (first && typeof first.code === 'string' && typeof first.tab === 'string') {
    issue = toEditorIssue(first as unknown as ValidationIssue)
  } else if (first && typeof first.path === 'string') {
    const fieldMessage =
      typeof first.message === 'string' && first.message.trim() ? first.message : message
    issue = editorIssueAt(
      'SERVER',
      parseEditorPath(first.path),
      'campaign',
      fieldMessage,
      sectorNameOf
    )
  }
  toast.error(title, issue?.summary ?? message)
  if (!issue) return
  serverIssues.value = [issue]
  void focusIssue(issue)
}

/**
 * Takes the saved version. Edits typed while the request ran stay: then only the ids the server
 * gave new prizes (`sec-new-*` → `sec_*`) are copied, by the position they were sent in.
 */
function applySaved(next: CampaignEditorPayload, sent: string) {
  serverIssues.value = []
  if (JSON.stringify(draft.value) === sent) {
    hydrateFromServer(next, true)
    return
  }
  const renamed = new Map<string, string>()
  ;(JSON.parse(sent) as CampaignEditorPayload).sectors.forEach((sector, index) => {
    const savedId = next.sectors[index]?.id
    if (sector.id && savedId && sector.id !== savedId) renamed.set(sector.id, savedId)
  })
  for (const sector of draft.value.sectors) {
    const savedId = sector.id ? renamed.get(sector.id) : undefined
    if (savedId) sector.id = savedId
  }
  const openId = editingSectorId.value ? renamed.get(editingSectorId.value) : undefined
  if (openId) editingSectorId.value = openId
}

async function handleSaveDraft() {
  if (
    saving.value ||
    publishing.value ||
    serverMeta.value?.status === 'ENDED' ||
    !hasUnsavedChanges.value
  ) {
    return
  }
  const blocker = saveBlockers.value[0]
  if (blocker) {
    errorScope.value = 'save'
    toast.error('Не удалось сохранить', blocker.summary)
    void focusIssue(blocker)
    return
  }
  const saveToDraft = isLiveCampaign.value
  const sent = JSON.stringify(draft.value)
  saving.value = true
  try {
    const res = await $fetch<AdminCampaignDetailResponse>(
      `/api/admin/campaigns/${campaignId.value}`,
      {
        method: 'PATCH',
        body: {
          ...draft.value,
          saveToDraft,
        },
      }
    )
    await refresh()
    applySaved(res.campaign.editor, sent)
    errorScope.value = 'none'
    toast.success(
      saveToDraft ? 'Черновик правок сохранён' : 'Изменения сохранены',
      saveToDraft ? 'Пациенты увидят правки после кнопки «Опубликовать».' : res.campaign.editor.name
    )
  } catch (err) {
    reportServerError(err, 'Не удалось сохранить')
  } finally {
    saving.value = false
  }
}

// Below 1024px the bar keeps Save and Publish visible; rare actions fold into «Ещё».
const headerMenu = computed<MenuItem[]>(() => [
  { id: 'share', label: 'Ссылка и Tilda', icon: QrCode },
  ...(serverMeta.value?.hasPendingDraft
    ? [
        {
          id: 'discard',
          label: 'Отменить правки',
          icon: RotateCcw,
          tone: 'danger' as const,
          disabled: saving.value || publishing.value,
        },
      ]
    : []),
])

function onHeaderMenu(id: string) {
  if (id === 'share') shareDialogOpen.value = true
  if (id === 'discard') askDiscard()
}

// Toggle groups follow the segmented UiTabs scale: 44px on touch, 32px in a 36px track with a mouse.
const segTrack = 'gap-0.5 rounded-control bg-surface-elevated p-0.5'
function segItem(active: boolean) {
  return [
    'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-sm px-2.5 text-label font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45 dense:min-h-8',
    active
      ? 'bg-surface text-ink shadow-[var(--shadow-control)]'
      : 'text-ink-secondary hover:text-ink',
  ]
}
// Small square tools beside a field or in the preview bar.
const toolButton =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45 dense:size-9 hover:bg-surface-elevated hover:text-ink'

// Discarding drops the server draft and unsaved edits at once, so it confirms first.
const discardConfirmOpen = ref(false)
const pageHeading = ref<HTMLElement | null>(null)
const editorMainId = useId()
let discarded = false

function askDiscard() {
  discarded = false
  discardConfirmOpen.value = true
}

async function handleDiscardDraft() {
  if (saving.value || publishing.value) return
  saving.value = true
  discarded = false
  try {
    const res = await $fetch<AdminCampaignDetailResponse>(
      `/api/admin/campaigns/${campaignId.value}/discard-draft`,
      { method: 'POST' }
    )
    await refresh()
    hydrateFromServer(res.campaign.live)
    errorScope.value = 'none'
    // The «Отменить правки» button is gone with the draft: focus lands on the page heading.
    discarded = true
    discardConfirmOpen.value = false
    toast.info('Черновик правок отменён', 'Восстановлена текущая опубликованная версия.')
  } catch (err) {
    toast.error('Не удалось отменить правки', extractApiErrorMessage(err))
  } finally {
    saving.value = false
  }
}

function handlePublishAttempt() {
  if (serverMeta.value?.status === 'ENDED' || saving.value || publishing.value) return
  const blocker = publishBlockers.value[0]
  if (blocker) {
    errorScope.value = 'publish'
    if (publishNeedsList.value) publishPopoverOpen.value = true
    else void focusIssue(blocker)
    return
  }
  if (isLiveCampaign.value) {
    livePublishConfirmOpen.value = true
    return
  }
  commitPublish()
}

async function commitPublish() {
  if (saving.value || publishing.value) return
  const status = serverMeta.value?.status
  const sent = JSON.stringify(draft.value)
  publishing.value = true
  try {
    const res = await $fetch<AdminCampaignDetailResponse>(
      `/api/admin/campaigns/${campaignId.value}/publish`,
      {
        method: 'POST',
        body: draft.value,
      }
    )
    await refresh()
    applySaved(res.campaign.live, sent)
    errorScope.value = 'none'
    publishPopoverOpen.value = false
    livePublishConfirmOpen.value = false
    if (status === 'PAUSED') {
      toast.success(
        'Изменения опубликованы',
        'Акция остаётся на паузе: возобновите её в списке акций, когда будете готовы.'
      )
    } else {
      toast.success(
        status === 'ACTIVE' ? 'Изменения опубликованы' : 'Акция опубликована',
        `Страница открыта: ${publicOrigin.value}/c/${res.campaign.live.slug}`
      )
    }
  } catch (err) {
    livePublishConfirmOpen.value = false
    reportServerError(err, 'Не удалось опубликовать')
  } finally {
    publishing.value = false
  }
}

async function handleDuplicateEnded() {
  try {
    const res = await $fetch<AdminCampaignDetailResponse>(
      `/api/admin/campaigns/${campaignId.value}/clone`,
      { method: 'POST' }
    )
    hasUnsavedChanges.value = false
    toast.success('Создан новый черновик', res.campaign.live.name)
    await navigateTo(`/admin/campaigns/${res.campaign.id}/edit`)
  } catch (err) {
    toast.error('Не удалось дублировать', extractApiErrorMessage(err))
  }
}

function updateIntField(raw: string, min: number, max: number, apply: (val: number) => void) {
  if (raw.trim() === '') return
  const parsed = Math.round(Number(raw))
  if (Number.isFinite(parsed)) {
    apply(Math.max(min, Math.min(max, parsed)))
  }
}

function restoreEmptyIntInput(e: FocusEvent, fallback: number) {
  const input = e.target as HTMLInputElement | null
  if (input && input.value.trim() === '') {
    input.value = String(fallback)
  }
}

const workbenchTabs = computed(() =>
  [
    { id: 'campaign', label: 'Основное' },
    { id: 'sectors', label: 'Призы', count: activeSectors.value.length },
    { id: 'appearance', label: 'Оформление' },
    { id: 'form', label: 'Форма' },
    { id: 'result', label: 'Сертификат' },
  ].map((tab) => ({ ...tab, attention: tabsNeedingFixes.value.has(tab.id as ValidationTab) }))
)

const lifecycleOptions: Array<{ id: PublicScreenState; label: string }> = [
  { id: 'wheel', label: 'Старт' },
  { id: 'result', label: 'Сертификат' },
  { id: 'prestart', label: 'До старта' },
  { id: 'paused', label: 'Пауза' },
  { id: 'ended', label: 'Завершена' },
]
const screenLabel = computed(() => lifecycleOptions.find((o) => o.id === screenState.value)?.label)
const previewViewItems = computed<MenuItem[]>(() =>
  lifecycleOptions.map((option, index) => ({
    ...option,
    checked: screenState.value === option.id,
    radio: true,
    heading: index === 0 ? 'Экран пациента' : undefined,
  }))
)
function onPreviewView(id: string) {
  const option = lifecycleOptions.find((item) => item.id === id)
  if (!option) return
  screenState.value = option.id
}

const rimStyleOptions: Array<{ value: WheelRimStyle; label: string }> = [
  { value: 'architectural', label: 'Светлый камень' },
  { value: 'sculpted', label: 'Бронза' },
  { value: 'medallion', label: 'Обсидиан' },
]

const textModeOptions = [
  { value: 'auto', label: 'Авто' },
  { value: 'tangential', label: 'По дуге' },
  { value: 'radial', label: 'По радиусу' },
] as const

const prizeTypeOptions: Array<{ k: PrizeType; l: string }> = [
  { k: 'FIXED_DISCOUNT', l: 'Скидка ₽' },
  { k: 'PERCENT_DISCOUNT', l: 'Скидка %' },
  { k: 'FREE_SERVICE_OR_GIFT', l: 'Подарок' },
]

const resultStatusPreviewOptions: Array<{ id: EntitlementStatus; label: string }> = [
  { id: 'ISSUED', label: 'Действует' },
  { id: 'REDEEMED', label: 'Погашен' },
  { id: 'EXPIRED', label: 'Истёк' },
  { id: 'VOIDED', label: 'Аннулирован' },
]
const statusBadgeInfo = computed(() => formatCampaignStatusRu(serverMeta.value?.status ?? 'DRAFT'))
</script>

<template>
  <div
    data-campaign-editor
    data-surface="admin"
    class="relative flex h-dvh flex-col overflow-clip bg-surface text-ink antialiased"
  >
    <a
      :href="`#${editorMainId}`"
      class="sr-only z-overlay rounded-control bg-surface px-4 py-3 font-medium focus:not-sr-only focus:absolute focus:top-2 focus:left-4"
    >
      К содержанию
    </a>
    <!-- Command bar. Phones: back, name with a quiet status line, a save icon and «Ещё» in one row,
         then the Settings/Preview switch beside Publish. From 640px it is one row; from 1024px rare actions come out. -->
    <header
      class="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-frame-gutter py-2 md:px-frame-gutter-wide [@media(orientation:landscape)_and_(max-height:32rem)]:py-1"
    >
      <NuxtLink
        to="/admin/campaigns"
        class="-ml-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-control px-2 text-body font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:bg-surface-elevated hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" class="size-4" />
        <span class="max-lg:sr-only">Все акции</span>
      </NuxtLink>

      <div class="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-2">
        <h1
          ref="pageHeading"
          tabindex="-1"
          class="min-w-0 truncate rounded-sm text-body-lg font-semibold text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          :title="draft.name"
        >
          {{ draft.name || 'Новая акция' }}
        </h1>
        <p class="truncate text-caption text-ink-secondary lg:hidden">
          {{ statusBadgeInfo.label
          }}<template v-if="draftStatus">
            · <span class="font-medium text-ink">{{ draftStatus }}</span></template
          >
        </p>
        <span class="flex shrink-0 items-center gap-2 max-lg:hidden">
          <UiBadge :tone="statusBadgeInfo.tone" dot size="sm">{{ statusBadgeInfo.label }}</UiBadge>
          <UiBadge v-if="draftStatus" tone="warning" size="sm">{{ draftStatus }}</UiBadge>
        </span>
      </div>

      <UiButton variant="ghost" size="sm" class="max-lg:hidden" @click="shareDialogOpen = true">
        <QrCode aria-hidden="true" class="size-4" />
        <span>Ссылка и Tilda</span>
      </UiButton>
      <UiButton
        v-if="serverMeta?.hasPendingDraft"
        variant="ghost"
        size="sm"
        class="max-lg:hidden"
        :disabled="saving || publishing"
        @click="askDiscard"
      >
        Отменить правки
      </UiButton>
      <!-- Phones: saving is one icon in the name row; its state reads from the icon and the label. -->
      <UiButton
        v-if="serverMeta?.status !== 'ENDED'"
        variant="ghost"
        size="sm"
        icon-only
        class="sm:hidden"
        :loading="saving"
        :aria-label="hasUnsavedChanges ? 'Сохранить черновик' : 'Изменения сохранены'"
        :aria-disabled="!hasUnsavedChanges || saving || publishing || undefined"
        @click="handleSaveDraft"
      >
        <Save v-if="hasUnsavedChanges" aria-hidden="true" class="size-[18px] text-ink" />
        <Check v-else aria-hidden="true" class="size-[18px]" />
      </UiButton>
      <div class="lg:hidden">
        <UiMenu
          :items="headerMenu"
          label="Ещё"
          aria-label="Ещё действия с акцией"
          :icon="MoreHorizontal"
          icon-only
          align="end"
          @select="onHeaderMenu"
        />
      </div>

      <!-- Phones: a line break, then the view switch and Publish share the second row. -->
      <div class="h-0 basis-full sm:hidden" aria-hidden="true" />
      <div class="min-w-0 flex-1 sm:hidden">
        <UiTabs
          v-model="mobilePane"
          variant="segmented"
          stretch
          :items="[
            { id: 'settings', label: 'Настройки' },
            { id: 'preview', label: 'Превью' },
          ]"
          aria-label="Рабочая область конструктора"
        />
      </div>
      <div class="flex shrink-0 gap-2">
        <!-- Stays focusable when there is nothing to save, so focus is not lost after a save. -->
        <!-- Saved reads as a quiet state, not as a second button; it turns into one on the first edit. -->
        <UiButton
          v-if="serverMeta?.status !== 'ENDED'"
          :variant="hasUnsavedChanges || saving ? 'secondary' : 'ghost'"
          size="sm"
          :loading="saving"
          :aria-disabled="!hasUnsavedChanges || saving || publishing || undefined"
          class="aria-disabled:cursor-default aria-disabled:text-ink-secondary max-sm:hidden"
          @click="handleSaveDraft"
        >
          <template v-if="!hasUnsavedChanges">
            <Check aria-hidden="true" class="size-4" />
            <span>Сохранено</span>
          </template>
          <template v-else-if="isLiveCampaign">
            <span class="lg:hidden">В черновик</span>
            <span class="max-lg:hidden">Сохранить черновик</span>
          </template>
          <span v-else>Сохранить</span>
        </UiButton>

        <UiButton
          v-if="serverMeta?.status === 'ENDED'"
          variant="primary"
          size="sm"
          @click="handleDuplicateEnded"
        >
          Дублировать в черновик
        </UiButton>

        <UiPopover
          v-else-if="publishNeedsList"
          v-model:open="publishPopoverOpen"
          width-class="w-80"
        >
          <template #trigger>
            <UiButton variant="primary" size="sm">
              <span
                >Опубликовать<span v-if="isLiveCampaign" class="max-lg:sr-only">
                  изменения</span
                ></span
              >
              <span
                aria-hidden="true"
                class="rounded-full bg-status-danger-bg px-1.5 text-caption font-semibold text-status-danger tabular-nums"
              >
                {{ publishBlockers.length }}
              </span>
              <span class="sr-only"> (ошибок: {{ publishBlockers.length }})</span>
            </UiButton>
          </template>

          <div class="space-y-3">
            <p class="text-body font-semibold text-ink">Исправьте перед публикацией:</p>
            <ul class="max-h-[min(24rem,60dvh)] space-y-2 overflow-y-auto text-label">
              <li
                v-for="iss in publishBlockers"
                :key="iss.code + iss.summary"
                class="flex items-center justify-between gap-2 rounded-control border border-status-danger-border bg-status-danger-bg py-1 pr-1 pl-2.5 text-status-danger"
              >
                <span class="flex items-start gap-1.5">
                  <AlertTriangle aria-hidden="true" class="mt-0.5 size-3.5 shrink-0" />
                  <span>{{ iss.summary }}</span>
                </span>
                <button
                  type="button"
                  class="inline-flex min-h-11 shrink-0 items-center rounded-sm px-2 font-semibold underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus dense:min-h-9"
                  @click="focusIssue(iss)"
                >
                  Открыть
                </button>
              </li>
            </ul>
          </div>
        </UiPopover>

        <UiButton
          v-else
          variant="primary"
          size="sm"
          :loading="publishing"
          :aria-disabled="saving || publishing || undefined"
          @click="handlePublishAttempt"
        >
          <span
            >Опубликовать<span v-if="isLiveCampaign" class="max-lg:sr-only"> изменения</span></span
          >
        </UiButton>
      </div>
    </header>

    <!-- A view switch, not navigation: segmented and full width, so it never reads as a tab row.
         Phones carry it in the command bar instead. -->
    <div class="shrink-0 border-b border-border px-4 py-2 max-sm:hidden lg:hidden">
      <UiTabs
        v-model="mobilePane"
        variant="segmented"
        stretch
        :items="[
          { id: 'settings', label: 'Настройки' },
          { id: 'preview', label: 'Предпросмотр' },
        ]"
        aria-label="Рабочая область конструктора"
      />
    </div>

    <main :id="editorMainId" tabindex="-1" class="flex min-h-0 flex-1 flex-col lg:flex-row">
      <!-- LEFT PANE: LIVE SHARED PREVIEW + ZERO-DB TEST SPIN -->
      <section
        class="min-h-0 min-w-0 flex-1 flex-col border-b border-border lg:w-[53%] lg:flex-none lg:border-r lg:border-b-0 xl:w-[56%]"
        :class="mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'"
      >
        <div
          class="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-canvas px-3 py-2"
        >
          <!-- On a phone the preview already is a phone: the width switch starts at 640px. -->
          <div
            :class="[segTrack, 'inline-flex max-sm:hidden']"
            role="group"
            aria-label="Ширина предпросмотра"
          >
            <button
              type="button"
              :class="segItem(viewport === 'desktop')"
              :aria-pressed="viewport === 'desktop'"
              @click="viewport = 'desktop'"
            >
              <Monitor class="size-4" aria-hidden="true" />
              <span class="max-xl:sr-only">Десктоп</span>
            </button>
            <button
              type="button"
              :class="[segItem(viewport === 'iphone'), 'tabular-nums']"
              :aria-pressed="viewport === 'iphone'"
              @click="viewport = 'iphone'"
            >
              <Smartphone class="size-4" aria-hidden="true" />
              iPhone 17 Pro Max
            </button>
            <button
              type="button"
              :class="[segItem(viewport === '360'), 'tabular-nums']"
              :aria-pressed="viewport === '360'"
              @click="viewport = '360'"
            >
              360
            </button>
          </div>

          <button
            v-if="isTestMode && screenState === 'result'"
            type="button"
            aria-label="Сбросить тест"
            :class="[toolButton, 'border border-border']"
            @click="handleResetResult"
          >
            <RotateCcw class="size-4" aria-hidden="true" />
          </button>
          <UiButton ref="testSpinButton" variant="secondary" size="sm" @click="runTestSpin">
            <Play class="size-4" aria-hidden="true" />
            <span>Тестовый спин</span>
          </UiButton>

          <span class="flex-1" aria-hidden="true" />

          <!-- The chosen screen is named beside «Вид» from 640px; a phone keeps it in the name. -->
          <UiMenu label="Вид" :items="previewViewItems" @select="onPreviewView">
            <template #trigger>
              <UiButton variant="secondary" size="sm">
                <SlidersHorizontal aria-hidden="true" class="size-4" />
                <span
                  >Вид<span v-if="screenState !== 'wheel'" class="max-sm:sr-only"
                    >: {{ screenLabel }}</span
                  ></span
                >
              </UiButton>
            </template>
          </UiMenu>
        </div>

        <div class="min-h-0 flex-1 overflow-hidden bg-surface-elevated p-2 sm:p-4">
          <PreviewStageFrame
            ref="previewRef"
            :campaign="previewCampaignModel"
            :viewport="previewViewport"
            :screen-state="screenState"
            :result-status="previewResultStatus"
            :won-sector-id="testSpinWonId"
            :simulate-depleted="simulateDepleted"
            :selected-sector-id="editingSectorId"
            @spin-complete="handleSpinComplete"
          />
        </div>

        <div
          v-if="!minSectorContrast.passesAA"
          class="flex min-h-10 shrink-0 items-center border-t border-border bg-surface px-4 py-1.5 text-caption text-status-danger"
        >
          Подпись приза «{{ minSectorContrast.label }}» плохо читается на его цвете (контраст
          {{ minSectorContrast.ratio }}:1). Выберите цвет светлее или темнее.
        </div>
      </section>

      <!-- RIGHT PANE: SIMPLIFIED PROGRESSIVE-DISCLOSURE WORKBENCH -->
      <section
        class="@container min-h-0 min-w-0 flex-1 flex-col bg-surface"
        :class="mobilePane === 'settings' ? 'flex' : 'hidden lg:flex'"
      >
        <div class="shrink-0 px-3 xl:px-5">
          <UiTabs
            :model-value="activeTab"
            :items="workbenchTabs"
            variant="underline"
            aria-label="Разделы конструктора"
            @update:model-value="onTabChange"
          />
        </div>

        <div
          role="region"
          aria-label="Настройки акции"
          class="me-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 [scrollbar-gutter:stable] xl:px-6"
        >
          <!-- An ended campaign is history: its settings stay visible but cannot be changed. -->
          <p
            v-if="serverMeta?.status === 'ENDED'"
            class="mb-5 rounded-control border border-border bg-canvas px-3 py-2.5 text-label text-ink-secondary"
          >
            Акция завершена, её настройки только для просмотра. Чтобы провести похожую, нажмите
            «Дублировать в черновик».
          </p>
          <fieldset :disabled="serverMeta?.status === 'ENDED'" class="m-0 min-w-0 border-0 p-0">
            <!-- Advisory warnings of the open tab; they never block saving or publishing. -->
            <ul v-if="tabWarnings.length > 0" class="mb-5 space-y-1.5" aria-label="Предупреждения">
              <li
                v-for="warn in tabWarnings"
                :key="warn.code + warn.text"
                class="flex items-start gap-2 rounded-control border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning"
              >
                <AlertTriangle aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
                <span>{{ warn.text }}</span>
              </li>
            </ul>

            <!-- TAB 1: BASICS, DATES & CERTIFICATE VALIDITY -->
            <div v-if="activeTab === 'campaign'" class="space-y-5">
              <UiInput
                v-model="draft.name"
                data-field="name"
                label="Название акции (для сотрудников)"
                :maxlength="120"
                :error="fieldError('name')"
                required
              />

              <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
                <UiInput
                  :model-value="draft.startsAtDate ?? ''"
                  data-field="startsAtDate"
                  type="date"
                  label="Дата начала (МСК)"
                  :error="fieldError('startsAtDate')"
                  optional-label="сразу при пустом"
                  @update:model-value="(v) => (draft.startsAtDate = v ? String(v) : null)"
                />
                <UiInput
                  :model-value="draft.endsAtDate ?? ''"
                  data-field="endsAtDate"
                  type="date"
                  label="Дата окончания (до 23:59 МСК)"
                  :error="fieldError('endsAtDate')"
                  optional-label="бессрочно"
                  @update:model-value="(v) => (draft.endsAtDate = v ? String(v) : null)"
                />
              </div>

              <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
                <UiSelect
                  v-model="draft.validityMode"
                  label="Срок действия сертификата"
                  :options="[
                    { value: 'RELATIVE_DAYS', label: 'Дней с момента выигрыша' },
                    { value: 'FIXED_DATE', label: 'До конкретной даты' },
                  ]"
                />
                <UiInput
                  v-if="draft.validityMode === 'FIXED_DATE'"
                  :model-value="draft.validityFixedDate ?? ''"
                  data-field="validityFixedDate"
                  type="date"
                  label="Действует до (23:59 МСК)"
                  :error="fieldError('validityFixedDate')"
                  @update:model-value="(v) => (draft.validityFixedDate = v ? String(v) : null)"
                />
                <UiInput
                  v-else
                  :model-value="String(draft.validityRelativeDays ?? 14)"
                  data-field="validityRelativeDays"
                  :error="fieldError('validityRelativeDays')"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  max="365"
                  label="Сколько дней действует"
                  @update:model-value="
                    (v) => updateIntField(v, 1, 365, (n) => (draft.validityRelativeDays = n))
                  "
                  @blur="(e) => restoreEmptyIntInput(e, draft.validityRelativeDays ?? 14)"
                />
              </div>

              <div class="space-y-3 border-t border-border pt-4">
                <p class="text-body font-semibold text-ink">Основные условия</p>
                <UiSwitch
                  v-model="draft.isGuaranteedPrize"
                  label="Гарантированный подарок каждому участнику"
                  description="Требуется хотя бы один приз без ограничения количества"
                />
                <UiSwitch
                  v-model="draft.showCountdown"
                  label="Показывать дату окончания акции в шапке"
                />
                <UiSwitch
                  v-model="draft.legal.nonStackable"
                  label="Не суммируется с другими акциями клиники"
                />
              </div>

              <!-- ADVANCED CAMPAIGN SETTINGS -->
              <div class="border-t border-border pt-4">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
                  :aria-expanded="campaignAdvancedOpen"
                  aria-controls="campaign-advanced-panel"
                  @click="campaignAdvancedOpen = !campaignAdvancedOpen"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <ChevronDown
                      v-if="campaignAdvancedOpen"
                      class="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
                    Расширенные настройки (адрес ссылки, повторное участие, превью в соцсетях)
                  </span>
                </button>

                <div
                  v-if="campaignAdvancedOpen"
                  id="campaign-advanced-panel"
                  class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5"
                >
                  <UiInput
                    v-model="draft.slug"
                    data-field="slug"
                    :error="fieldError('slug')"
                    :maxlength="64"
                    label="Короткий адрес страницы"
                    mono
                    autocomplete="off"
                    :spellcheck="false"
                    hint="Латинские буквы, цифры и дефис. Менять адрес уже запущенной акции не рекомендуется."
                  >
                    <template #prefix>/c/</template>
                  </UiInput>

                  <div v-if="draft.validityMode === 'RELATIVE_DAYS'">
                    <UiInput
                      :model-value="draft.redemptionHardCutoffDate ?? ''"
                      data-field="redemptionHardCutoffDate"
                      :error="fieldError('redemptionHardCutoffDate')"
                      type="date"
                      label="Крайняя дата погашения для всех сертификатов"
                      optional-label="необяз."
                      @update:model-value="
                        (v) => (draft.redemptionHardCutoffDate = v ? String(v) : null)
                      "
                    />
                  </div>

                  <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
                    <UiSelect
                      v-model="draft.cooldownMode"
                      label="Повторное участие по номеру"
                      :options="[
                        { value: 'INDEPENDENT', label: '1 раз в этой акции' },
                        { value: 'CLINIC_COOLDOWN_DAYS', label: 'Пауза между всеми акциями' },
                      ]"
                    />
                    <UiInput
                      v-if="draft.cooldownMode === 'CLINIC_COOLDOWN_DAYS'"
                      :model-value="String(draft.cooldownDays ?? 30)"
                      data-field="cooldownDays"
                      :error="fieldError('cooldownDays')"
                      type="number"
                      inputmode="numeric"
                      min="1"
                      max="365"
                      label="Пауза между акциями (дней)"
                      @update:model-value="
                        (v) => updateIntField(v, 1, 365, (n) => (draft.cooldownDays = n))
                      "
                      @blur="(e) => restoreEmptyIntInput(e, draft.cooldownDays ?? 30)"
                    />
                  </div>

                  <UiSelect
                    v-model="draft.legal.transferability"
                    label="Передача сертификата другому человеку"
                    :options="[
                      { value: 'PHONE_BOUND', label: 'Только по номеру участника' },
                      { value: 'TRANSFERABLE', label: 'Можно передать другому' },
                    ]"
                  />

                  <UiSelect
                    v-model="draft.exhaustedSectorMode"
                    label="Когда закончился тираж приза"
                    :options="[
                      { value: 'MARK_DEPLETED', label: 'Оставить с пометкой «Разобран»' },
                      { value: 'AUTO_HIDE', label: 'Убрать с колеса' },
                    ]"
                  />

                  <UiInput
                    v-model="draft.appearance.metaTitle"
                    data-field="appearance.metaTitle"
                    :error="fieldError('appearance.metaTitle')"
                    :maxlength="120"
                    label="Заголовок при отправке ссылки в мессенджере"
                  />
                  <UiTextarea
                    v-model="draft.appearance.metaDescription"
                    data-field="appearance.metaDescription"
                    :error="fieldError('appearance.metaDescription')"
                    :maxlength="260"
                    label="Описание при отправке ссылки"
                    :rows="2"
                  />
                </div>
              </div>
            </div>

            <!-- TAB 2: SECTORS, WEIGHTS & STOCK -->
            <div v-else-if="activeTab === 'sectors'">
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
                        (editingSector.issuedCount ?? 0) > 0
                          ? 'Убрать приз в архив'
                          : 'Удалить приз'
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
                  <span
                    id="sector-prize-type"
                    class="mb-1.5 block text-label font-medium text-ink-secondary"
                  >
                    Вид подарка
                  </span>
                  <div
                    :class="[segTrack, 'grid w-full grid-cols-3']"
                    role="group"
                    aria-labelledby="sector-prize-type"
                  >
                    <button
                      v-for="pt in prizeTypeOptions"
                      :key="pt.k"
                      type="button"
                      :class="segItem(editingSector.prizeType === pt.k)"
                      :aria-pressed="editingSector.prizeType === pt.k"
                      @click="editingSector.prizeType = pt.k"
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
                    :inputmode="
                      editingSector.prizeType === 'FREE_SERVICE_OR_GIFT' ? undefined : 'numeric'
                    "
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
                    optional-label="необяз."
                    placeholder="Без ограничения"
                    @update:model-value="(v) => (editingSector!.minCheckRub = v ? Number(v) : null)"
                  />
                </div>

                <p
                  v-if="
                    editingSector.prizeType === 'FIXED_DISCOUNT' &&
                    Number(editingSector.prizeValue) > 4000
                  "
                  class="rounded-control border border-status-warning-border bg-status-warning-bg px-3 py-2 text-caption text-status-warning"
                >
                  Сумма свыше 4 000 ₽ — рекомендуется согласовать формулировку акции с юристом
                  клиники.
                </p>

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
                          Math.round(
                            probMap.get(editingSector.id || editingSector.shortLabel) ?? 0
                          )
                        }}%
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
                        :class="[segTrack, 'inline-flex shrink-0']"
                        role="group"
                        aria-labelledby="sector-stock-mode"
                      >
                        <button
                          type="button"
                          :class="segItem(editingSector.stockCap === null)"
                          :aria-pressed="editingSector.stockCap === null"
                          @click="setSectorUnlimited"
                        >
                          Без лимита
                        </button>
                        <button
                          type="button"
                          :disabled="isLastUnlimited(editingSector.id || editingSector.shortLabel)"
                          :class="segItem(editingSector.stockCap !== null)"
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

                <!-- Swatch Picker -->
                <div>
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
                  <div
                    class="mt-2 grid grid-cols-6 gap-2"
                    role="group"
                    aria-labelledby="sector-colour"
                  >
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
                    hint="Пусто — общая ссылка акции. Промокод пациента добавится в ссылку сам и будет виден в отчёте SQNS по UTM."
                    mono
                  />
                  <UiInput
                    v-model="editingSector.bookingLabel"
                    label="Текст кнопки записи"
                    placeholder="Записаться в Re’Me Clinic"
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
                      <ChevronDown
                        v-if="sectorAdvancedOpen"
                        class="size-4 shrink-0"
                        aria-hidden="true"
                      />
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
                      <span
                        id="sector-code-mode"
                        class="block text-label font-medium text-ink-secondary"
                      >
                        Вид промокода
                      </span>
                      <div
                        :class="[segTrack, 'grid grid-cols-2']"
                        role="group"
                        aria-labelledby="sector-code-mode"
                      >
                        <button
                          type="button"
                          :class="segItem(editingSector.codeMode === 'AUTO_GENERATED')"
                          :aria-pressed="editingSector.codeMode === 'AUTO_GENERATED'"
                          @click="setSectorCodeMode('AUTO_GENERATED')"
                        >
                          Уникальный
                        </button>
                        <button
                          type="button"
                          :class="segItem(editingSector.codeMode === 'STATIC')"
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
                        @update:model-value="
                          (v) => (editingSector!.staticCode = String(v).toUpperCase())
                        "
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
                        (v) =>
                          updateIntField(v, 1, 9999, (n) => (editingSector!.lowStockThreshold = n))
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

                <div class="overflow-hidden rounded-card border border-border">
                  <div
                    class="grid grid-cols-[minmax(0,1fr)_4rem_2.75rem_4rem_1rem] items-center gap-1.5 border-b border-border bg-canvas px-2.5 py-2 text-caption font-medium text-ink-secondary @max-md:hidden xl:grid-cols-[minmax(0,1fr)_4.5rem_3rem_4.5rem_1rem] xl:gap-2 xl:px-3"
                  >
                    <span>Приз на колесе</span>
                    <span class="text-right">Вес</span>
                    <span class="text-right">Шанс</span>
                    <span class="text-center">Остаток</span>
                    <span />
                  </div>

                  <!-- The whole row opens the prize; only the weight field sits above that target. -->
                  <div class="divide-y divide-surface-subtle">
                    <div
                      v-for="sec in activeSectors"
                      :key="sec.id || sec.shortLabel"
                      class="relative grid grid-cols-[minmax(0,1fr)_4rem_2.75rem_4rem_1rem] items-center gap-1.5 px-2.5 py-1.5 text-body transition-colors duration-[var(--duration-fast)] @max-md:grid-cols-[repeat(3,minmax(0,1fr))_1rem] @max-md:gap-y-0 @max-md:px-3 @max-md:pb-3 xl:grid-cols-[minmax(0,1fr)_4.5rem_3rem_4.5rem_1rem] xl:gap-2 xl:px-3 hover:bg-canvas"
                    >
                      <button
                        type="button"
                        :data-sector-row="sec.id || sec.shortLabel"
                        class="flex min-h-11 min-w-0 items-center gap-2 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus @max-md:col-span-3 dense:min-h-9"
                        @click="editingSectorId = sec.id || sec.shortLabel"
                      >
                        <SectorSwatch :color="sec.colorHex" />
                        <span
                          class="min-w-0 truncate @max-md:whitespace-normal @max-md:[overflow-wrap:anywhere]"
                        >
                          <span class="sr-only">Настроить приз </span>
                          <strong class="font-medium text-ink">{{ sec.shortLabel }}</strong>
                          <span
                            v-if="sec.shortSublabel"
                            class="ml-1 text-caption text-ink-secondary"
                          >
                            {{ sec.shortSublabel }}
                          </span>
                        </span>
                      </button>

                      <label class="relative z-10 flex min-w-0 flex-col gap-1">
                        <span aria-hidden="true" class="text-caption text-ink-secondary @md:hidden">
                          Вес
                        </span>
                        <input
                          v-model.number="sec.weight"
                          type="number"
                          inputmode="numeric"
                          min="1"
                          max="9999"
                          :aria-label="`Вес приза ${sec.shortLabel}`"
                          class="h-11 w-full rounded-control border border-control-border bg-surface px-2 text-right text-body-lg font-medium text-ink shadow-[var(--shadow-control)] tabular-nums transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dense:h-9 dense:text-body hover:border-ink-muted"
                          @blur="
                            sec.weight = Math.max(
                              1,
                              Math.min(9999, Math.round(Number(sec.weight) || 1))
                            )
                          "
                        />
                      </label>

                      <!-- Weight, chance and stock share one anatomy: caption above, value in a
                         44px line on a phone; the column header names them on wider screens. -->
                      <span
                        class="flex min-w-0 flex-col gap-1 text-right tabular-nums @max-md:text-center"
                      >
                        <span class="text-caption text-ink-secondary @md:sr-only">Шанс</span>
                        <span
                          class="text-label text-ink-secondary @max-md:flex @max-md:min-h-11 @max-md:items-center @max-md:justify-center @max-md:text-body @max-md:font-medium @max-md:text-ink"
                          >{{ Math.round(probMap.get(sec.id || sec.shortLabel) ?? 0) }}%</span
                        >
                      </span>

                      <span
                        class="flex min-w-0 flex-col gap-1 text-center tabular-nums @max-md:col-span-2"
                      >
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
                  <UiSwitch
                    v-model="simulateDepleted"
                    label="Показать на превью пример разобранного приза"
                  />
                </div>
              </div>
            </div>

            <!-- TAB 3: APPEARANCE & CURATED RE'ME PRESETS -->
            <div v-else-if="activeTab === 'appearance'" class="space-y-5">
              <div>
                <button
                  type="button"
                  class="min-h-11 rounded-control text-left text-body font-semibold text-ink focus-visible:outline-2 focus-visible:outline-focus"
                  @click="discoverTheme"
                >
                  Фирменное оформление Re’Me
                </button>
                <p class="mt-0.5 text-caption text-ink-secondary">
                  Готовые цветовые решения по брендбуку клиники
                </p>
                <div class="mt-2.5 grid grid-cols-1 gap-2 @lg:grid-cols-2">
                  <button
                    v-for="preset in availablePresets"
                    :key="preset.id"
                    type="button"
                    class="rounded-card border p-3 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    :class="
                      draft.themePreset === preset.id
                        ? 'border-accent bg-surface ring-1 ring-accent'
                        : 'border-border bg-surface hover:border-border-strong'
                    "
                    :aria-pressed="draft.themePreset === preset.id"
                    @click="applyPreset(preset.id)"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-body font-semibold text-ink">{{ preset.name }}</span>
                      <!-- The palette as one sample strip, like a paint chip. -->
                      <div
                        class="flex shrink-0 overflow-hidden rounded-[3px] border border-ink/15"
                        aria-hidden="true"
                      >
                        <span
                          v-for="sw in preset.swatches"
                          :key="sw"
                          class="h-3.5 w-4"
                          :style="{ backgroundColor: sw }"
                        />
                      </div>
                    </div>
                    <p class="mt-1 text-caption text-ink-secondary">
                      {{ preset.subtitle }}
                    </p>
                  </button>
                </div>
              </div>

              <section
                aria-labelledby="library-title"
                class="space-y-3 border-t border-border pt-4"
              >
                <div>
                  <h3 id="library-title" class="text-body font-semibold">Фон страницы</h3>
                  <p class="mt-0.5 text-caption text-ink-secondary">
                    Фотографии подобраны к теме. Свой фон: PNG, JPG или WebP до 5 МБ.
                  </p>
                </div>
                <!-- One grid of equal cards: no image, the theme's backdrops, then the clinic's own. -->
                <div class="grid grid-cols-2 gap-2 @lg:grid-cols-3">
                  <button
                    ref="noBackdropCard"
                    type="button"
                    :aria-pressed="!draft.appearance.backgroundImagePath"
                    :class="backdropCard"
                    :disabled="uploadingMedia"
                    @click="draft.appearance.backgroundImagePath = null"
                  >
                    <span
                      class="block h-16 w-full border-b border-border"
                      :style="{ backgroundColor: presetCanvas }"
                      aria-hidden="true"
                    />
                    <span :class="backdropCaption">Без фона</span>
                  </button>
                  <button
                    v-for="item in CAMPAIGN_BACKDROPS[draft.themePreset]"
                    :key="item.id"
                    type="button"
                    :aria-pressed="selectedBackdrop?.id === item.id"
                    :class="backdropCard"
                    :disabled="uploadingMedia"
                    @click="chooseBackdrop(item.id)"
                  >
                    <img
                      :src="backdropPath(item.id, true)"
                      alt=""
                      width="220"
                      height="124"
                      loading="lazy"
                      class="h-16 w-full object-cover"
                    />
                    <span :class="backdropCaption">{{ item.name }}</span>
                  </button>

                  <div v-if="customBackground" class="relative">
                    <button
                      type="button"
                      :aria-pressed="draft.appearance.backgroundImagePath === customBackground"
                      :class="[backdropCard, 'w-full']"
                      :disabled="uploadingMedia"
                      @click="draft.appearance.backgroundImagePath = customBackground"
                    >
                      <img
                        :src="customBackground"
                        alt=""
                        width="220"
                        height="124"
                        class="h-16 w-full object-cover"
                      />
                      <span :class="backdropCaption">Свой фон</span>
                    </button>
                    <!-- The visible chip is small; its hit area grows to 44px around it. -->
                    <button
                      type="button"
                      aria-label="Удалить свой фон"
                      class="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-surface/90 text-ink shadow-[var(--shadow-control)] ring-1 ring-border before:absolute before:-inset-2 before:content-[''] hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
                      :disabled="uploadingMedia"
                      @click="removeCustomBackground"
                    >
                      <X class="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <label
                    v-else
                    class="flex min-h-[6.25rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-control border border-dashed border-control-border bg-surface px-2 text-center text-label font-medium text-ink transition-colors duration-[var(--duration-fast)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus hover:border-ink-muted hover:bg-surface-elevated"
                    :class="{ 'pointer-events-none opacity-60': uploadingMedia }"
                  >
                    <Upload class="size-4" aria-hidden="true" />
                    <span>{{
                      uploadingMedia && uploadSection === 'background'
                        ? 'Загрузка…'
                        : 'Загрузить свой'
                    }}</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      class="sr-only"
                      :disabled="uploadingMedia"
                      @change="handleMediaUpload($event, 'background')"
                    />
                  </label>
                </div>
                <p role="status" class="sr-only">
                  {{ uploadingMedia && uploadSection === 'background' ? 'Загрузка фона…' : '' }}
                </p>
                <p
                  v-if="uploadError && uploadSection === 'background'"
                  role="alert"
                  class="text-status-danger"
                >
                  {{ uploadError }}
                </p>
                <p
                  v-if="selectedBackdrop && selectedBackdrop.preset !== draft.themePreset"
                  class="text-caption text-ink-secondary"
                >
                  Текущий фон: {{ selectedBackdrop.name }}
                </p>
                <UiSwitch
                  v-if="draft.appearance.backgroundImagePath"
                  v-model="draft.appearance.backgroundOverlay"
                  label="Приглушить фон под текстом"
                />
              </section>

              <div class="space-y-3 border-t border-border pt-4">
                <div>
                  <span
                    id="wheel-text-mode"
                    class="mb-1.5 block text-label font-medium text-ink-secondary"
                  >
                    Подписи на колесе
                  </span>
                  <div
                    :class="[segTrack, 'grid grid-cols-3']"
                    role="group"
                    aria-labelledby="wheel-text-mode"
                  >
                    <button
                      v-for="opt in textModeOptions"
                      :key="opt.value"
                      type="button"
                      :class="segItem((draft.appearance.textMode ?? 'auto') === opt.value)"
                      :aria-pressed="(draft.appearance.textMode ?? 'auto') === opt.value"
                      @click="draft.appearance.textMode = opt.value"
                    >
                      {{ opt.label }}
                    </button>
                  </div>
                </div>

                <UiTextarea
                  v-model="draft.appearance.headline"
                  data-field="appearance.headline"
                  :error="fieldError('appearance.headline')"
                  :maxlength="160"
                  label="Заголовок страницы"
                  :rows="2"
                />

                <UiInput
                  v-model="draft.appearance.ctaLabel"
                  data-field="appearance.ctaLabel"
                  :error="fieldError('appearance.ctaLabel')"
                  :maxlength="60"
                  label="Текст кнопки запуска колеса"
                />
              </div>

              <!-- ADVANCED APPEARANCE -->
              <div class="border-t border-border pt-4">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
                  :aria-expanded="appearanceAdvancedOpen"
                  aria-controls="appearance-advanced-panel"
                  @click="appearanceAdvancedOpen = !appearanceAdvancedOpen"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <ChevronDown
                      v-if="appearanceAdvancedOpen"
                      class="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
                    Дополнительное оформление (обод, логотип и обложка)
                  </span>
                </button>

                <div
                  v-if="appearanceAdvancedOpen"
                  id="appearance-advanced-panel"
                  class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5 text-label"
                >
                  <UiSelect
                    v-model="draft.appearance.rimStyle"
                    label="Обод колеса"
                    :options="rimStyleOptions"
                    hint="Меняет только тон обода и ступицы. Стрелка всегда сверху."
                  />

                  <UiSwitch
                    v-model="draft.appearance.showLogo"
                    label="Показывать логотип RE’ME в шапке"
                  />

                  <UiTextarea
                    v-model="draft.appearance.subtitle"
                    data-field="appearance.subtitle"
                    :error="fieldError('appearance.subtitle')"
                    :maxlength="320"
                    label="Описание на автоматической обложке ссылки"
                    :rows="2"
                  />
                  <div class="space-y-3 border-t border-border pt-3">
                    <p class="text-caption text-ink-secondary">
                      PNG, JPG или WebP до 5 МБ. Без своей обложки превью 1200×630 для Telegram и VK
                      собирается в цветах акции.
                    </p>
                    <div v-for="media in pageMediaFields" :key="media.field" class="space-y-1">
                      <p class="font-medium text-ink">{{ media.label }}</p>
                      <div class="flex flex-wrap items-center gap-2">
                        <label :class="uploadButton">
                          <Upload class="size-4" aria-hidden="true" />
                          <span>{{ media.upload }}</span>
                          <input
                            type="file"
                            accept=".png,.jpg,.jpeg,.webp"
                            class="sr-only"
                            :disabled="uploadingMedia"
                            @change="handleMediaUpload($event, media.target)"
                          />
                        </label>
                        <UiButton
                          v-if="draft.appearance[media.field]"
                          variant="ghost"
                          size="sm"
                          :disabled="uploadingMedia"
                          @click="draft.appearance[media.field] = null"
                        >
                          {{ media.remove }}
                        </UiButton>
                      </div>
                    </div>
                    <p
                      v-if="uploadingMedia && uploadSection === 'branding'"
                      role="status"
                      class="text-ink-secondary"
                    >
                      Загрузка изображения…
                    </p>
                    <p
                      v-if="uploadError && uploadSection === 'branding'"
                      role="alert"
                      class="font-medium text-status-danger"
                    >
                      {{ uploadError }}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 4: PRE-SPIN FORM FIELDS & LEGAL -->
            <div v-else-if="activeTab === 'form'" class="space-y-5">
              <div>
                <p class="text-body font-semibold text-ink">
                  Анкета участника перед запуском колеса
                </p>
                <p class="mt-0.5 text-caption text-ink-secondary">
                  Телефон обязателен для привязки подарка. Остальные поля можно включать по желанию.
                </p>
              </div>

              <p role="status" class="sr-only">{{ fieldMoveStatus }}</p>
              <div
                class="divide-y divide-surface-subtle overflow-hidden rounded-card border border-border"
              >
                <div
                  v-for="(field, idx) in draft.form.fields"
                  :key="field.id"
                  :data-field-row="field.id"
                  class="grid grid-cols-1 gap-x-3 gap-y-1 bg-surface px-3.5 py-2.5 @md:grid-cols-[minmax(0,1fr)_auto] @md:items-center"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <p class="truncate text-body font-medium text-ink">{{ field.label }}</p>
                      <UiBadge v-if="field.locked" tone="brand" size="sm">Всегда включено</UiBadge>
                    </div>
                  </div>

                  <div class="flex items-center justify-end gap-1">
                    <UiCheckbox
                      v-if="field.enabled && !field.locked"
                      v-model="field.required"
                      compact
                      class="mr-auto pr-2 @md:mr-0"
                    >
                      Обязательное
                    </UiCheckbox>

                    <button
                      type="button"
                      :disabled="idx === 0"
                      :aria-label="`Переместить выше: ${field.label}`"
                      :class="toolButton"
                      data-move="-1"
                      @click="moveField(idx, -1)"
                    >
                      <ArrowUp class="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      :disabled="idx === draft.form.fields.length - 1"
                      :aria-label="`Переместить ниже: ${field.label}`"
                      :class="toolButton"
                      data-move="1"
                      @click="moveField(idx, 1)"
                    >
                      <ArrowDown class="size-4" aria-hidden="true" />
                    </button>

                    <UiSwitch
                      v-model="field.enabled"
                      :disabled="field.locked"
                      :aria-label="`Показывать поле «${field.label}»`"
                    />
                  </div>
                  <details
                    v-if="field.enabled"
                    class="group col-span-full min-w-0 border-t border-border"
                  >
                    <summary
                      class="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-label font-medium text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 [&::-webkit-details-marker]:hidden hover:text-ink"
                    >
                      <ChevronRight
                        aria-hidden="true"
                        class="size-4 shrink-0 transition-transform duration-[var(--duration-fast)] group-open:rotate-90"
                      />
                      Настроить поле
                      <span class="sr-only">«{{ field.label }}»</span>
                    </summary>
                    <div class="grid min-w-0 gap-3 pb-2 @md:grid-cols-2">
                      <UiInput
                        v-model="field.label"
                        :data-field="`form.fields.${idx}.label`"
                        :error="fieldError(`form.fields.${idx}.label`)"
                        label="Название в поле"
                        :maxlength="80"
                      />

                      <div
                        v-if="field.type === 'select'"
                        :data-field="`form.fields.${idx}.options`"
                        class="col-span-full space-y-2"
                      >
                        <div
                          v-for="(option, optionIndex) in field.options"
                          :key="optionIndex"
                          class="flex items-end gap-2"
                        >
                          <UiInput
                            :model-value="option"
                            :label="`Вариант ${optionIndex + 1}`"
                            :maxlength="80"
                            @update:model-value="
                              (value) => {
                                if (field.options) field.options[optionIndex] = value
                              }
                            "
                          />
                          <UiButton
                            icon-only
                            variant="ghost"
                            :aria-label="`Удалить вариант ${optionIndex + 1}`"
                            @click="field.options?.splice(optionIndex, 1)"
                          >
                            <Trash2 class="size-4" aria-hidden="true" />
                          </UiButton>
                        </div>
                        <UiButton
                          variant="secondary"
                          size="sm"
                          :disabled="(field.options?.length ?? 0) >= 10"
                          @click="(field.options ??= []).push('')"
                        >
                          Добавить вариант
                        </UiButton>
                        <p
                          v-if="fieldError(`form.fields.${idx}.options`)"
                          role="alert"
                          class="animate-reme-message text-label font-medium text-status-danger"
                        >
                          {{ fieldError(`form.fields.${idx}.options`) }}
                        </p>
                      </div>
                    </div>
                  </details>
                </div>
              </div>

              <!-- LEGAL LINKS & MEDICAL DISCLAIMER (PRE-FILLED WITH CLINIC DEFAULTS) -->
              <div class="border-t border-border pt-4">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
                  :aria-expanded="legalAdvancedOpen"
                  aria-controls="legal-advanced-panel"
                  @click="legalAdvancedOpen = !legalAdvancedOpen"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <ChevronDown
                      v-if="legalAdvancedOpen"
                      class="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
                    Юридические документы и предупреждение о противопоказаниях
                  </span>
                </button>

                <div
                  v-if="legalAdvancedOpen"
                  id="legal-advanced-panel"
                  class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5"
                >
                  <UiInput
                    v-model="draft.legal.pdnConsentUrl"
                    data-field="legal.pdnConsentUrl"
                    :error="fieldError('legal.pdnConsentUrl')"
                    :maxlength="500"
                    type="url"
                    inputmode="url"
                    autocomplete="off"
                    :spellcheck="false"
                    label="Ссылка на согласие об обработке персональных данных"
                    mono
                  />
                  <UiInput
                    v-model="draft.legal.privacyPolicyUrl"
                    data-field="legal.privacyPolicyUrl"
                    :error="fieldError('legal.privacyPolicyUrl')"
                    :maxlength="500"
                    type="url"
                    inputmode="url"
                    autocomplete="off"
                    :spellcheck="false"
                    label="Ссылка на политику конфиденциальности"
                    mono
                  />
                  <UiInput
                    v-model="draft.legal.advertisingConsentUrl"
                    data-field="legal.advertisingConsentUrl"
                    :error="fieldError('legal.advertisingConsentUrl')"
                    :maxlength="500"
                    type="url"
                    inputmode="url"
                    autocomplete="off"
                    :spellcheck="false"
                    label="Ссылка на согласие на рекламные рассылки"
                    mono
                  />
                  <UiInput
                    v-model="draft.legal.rulesUrl"
                    data-field="legal.rulesUrl"
                    :error="fieldError('legal.rulesUrl')"
                    :maxlength="500"
                    type="url"
                    inputmode="url"
                    autocomplete="off"
                    :spellcheck="false"
                    label="Ссылка на полные правила акции"
                    mono
                  />
                  <UiTextarea
                    v-model="draft.legal.rulesSummaryText"
                    data-field="legal.rulesSummaryText"
                    :error="fieldError('legal.rulesSummaryText')"
                    :maxlength="1500"
                    label="Дополнительные условия акции"
                    :rows="2"
                  />
                  <UiTextarea
                    v-model="draft.legal.medicalDisclaimerText"
                    data-field="legal.medicalDisclaimerText"
                    :error="fieldError('legal.medicalDisclaimerText')"
                    :maxlength="300"
                    label="Предупреждение о медицинских противопоказаниях"
                    :rows="2"
                  />
                  <UiTextarea
                    v-model="draft.legal.organizerLegalLine"
                    data-field="legal.organizerLegalLine"
                    :error="fieldError('legal.organizerLegalLine')"
                    :maxlength="400"
                    label="Реквизиты оператора ПДн (для фиксации согласия)"
                    :rows="2"
                  />
                </div>
              </div>
            </div>

            <!-- TAB 5: RESULT SCREEN, SQNS & TILDA PUBLISHING -->
            <div v-else class="space-y-5">
              <UiInput
                v-model="draft.result.resultHeadline"
                data-field="result.resultHeadline"
                :error="fieldError('result.resultHeadline')"
                :maxlength="120"
                label="Надзаголовок сертификата"
              />
              <UiTextarea
                v-model="draft.result.resultDescription"
                data-field="result.resultDescription"
                :error="fieldError('result.resultDescription')"
                :maxlength="500"
                label="Как воспользоваться подарком"
                :rows="3"
              />
              <UiInput
                v-model="draft.result.sqnsBookingUrl"
                data-field="result.sqnsBookingUrl"
                :error="fieldError('result.sqnsBookingUrl')"
                :maxlength="500"
                type="url"
                inputmode="url"
                autocomplete="off"
                :spellcheck="false"
                label="Ссылка на онлайн-запись SQNS"
                mono
                hint="Метка акции добавится автоматически при переходе пациента на запись."
              />

              <div class="space-y-2 border-t border-border pt-4">
                <span
                  id="result-status-preview"
                  class="block text-label font-medium text-ink-secondary"
                >
                  Посмотреть вид сертификата в разных статусах
                </span>
                <div
                  :class="[segTrack, 'grid grid-cols-2 @md:grid-cols-4']"
                  role="group"
                  aria-labelledby="result-status-preview"
                >
                  <button
                    v-for="st in resultStatusPreviewOptions"
                    :key="st.id"
                    type="button"
                    :class="segItem(previewResultStatus === st.id && screenState === 'result')"
                    :aria-pressed="previewResultStatus === st.id && screenState === 'result'"
                    @click="
                      () => {
                        previewResultStatus = st.id
                        screenState = 'result'
                      }
                    "
                  >
                    {{ st.label }}
                  </button>
                </div>
              </div>
            </div>
          </fieldset>
        </div>
      </section>
    </main>

    <!-- Safe Live-Edit Publish Confirmation Dialog -->
    <UiDialog
      v-model:open="livePublishConfirmOpen"
      :title="
        serverMeta?.status === 'PAUSED'
          ? 'Опубликовать изменения в акции на паузе?'
          : 'Опубликовать изменения в активной акции?'
      "
      :description="
        serverMeta?.status === 'PAUSED'
          ? 'Акция останется на паузе. Пациенты увидят новую версию, когда вы её возобновите.'
          : 'Новые настройки сразу появятся на странице для будущих участников.'
      "
      size="sm"
    >
      <p class="text-body text-ink-secondary">
        Все сертификаты, которые пациенты уже получили ранее, сохранят свои прежние условия и срок
        действия.
      </p>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="livePublishConfirmOpen = false">
          Отмена
        </UiButton>
        <UiButton variant="primary" size="lg" :loading="publishing" @click="commitPublish()">
          Опубликовать изменения
        </UiButton>
      </template>
    </UiDialog>

    <!-- While the request runs the draft is already being dropped: the dialog cannot be dismissed. -->
    <UiDialog
      :open="discardConfirmOpen"
      :title="`Отменить правки в акции «${serverMeta?.live.name || draft.name || 'Новая акция'}»?`"
      description="Черновик правок и несохранённые изменения удалятся без возможности вернуть их."
      size="sm"
      :return-focus="() => (discarded ? pageHeading : null)"
      @update:open="(next: boolean) => (next || !saving) && (discardConfirmOpen = next)"
    >
      <p class="text-body text-ink-secondary">
        Останется текущая опубликованная версия, страница для пациентов не изменится.
      </p>
      <template #footer>
        <UiButton
          variant="secondary"
          size="lg"
          :disabled="saving"
          @click="discardConfirmOpen = false"
        >
          Оставить правки
        </UiButton>
        <UiButton variant="danger" size="lg" :loading="saving" @click="handleDiscardDraft">
          Отменить правки
        </UiButton>
      </template>
    </UiDialog>

    <!-- Shared Tilda, Link & QR Dialog -->
    <CampaignShareDialog
      v-model:open="shareDialogOpen"
      :campaign-id="campaignId"
      :campaign-name="draft.name"
      :slug="draft.slug"
      :public-origin="publicOrigin"
      :is-published="Boolean(serverMeta && serverMeta.status !== 'DRAFT')"
    />
  </div>
</template>
