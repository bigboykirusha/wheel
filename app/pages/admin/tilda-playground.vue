<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, ExternalLink, Monitor, QrCode, Smartphone } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import CampaignShareDialog from '~/components/admin/CampaignShareDialog.vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import CampaignPage from '~/components/campaign/CampaignPage.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import { useStaffAuth } from '~/composables/useStaffAuth'
import type { CampaignStatus } from '~~/shared/constants/domain'
import type { CampaignViewModel, PublicScreenState } from '~~/shared/constants/presets'
import { formatCampaignStatusRu } from '~~/shared/domain/audit-labels'
import {
  formatCampaignCountdownMsk,
  formatMskDateYmdToRu,
  formatValidityRu,
  mskDateEndInclusiveMs,
} from '~~/shared/domain/msk'
import { buildSqnsBookingUrl } from '~~/shared/domain/sqns'
import { buildCampaignPublicUrl } from '~~/shared/domain/tilda'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'

interface CampaignItem {
  id: string
  status: CampaignStatus
  live: CampaignEditorPayload
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Проверка интеграции с Tilda — Re’Me Clinic',
})

const route = useRoute()
const { publicOrigin } = useStaffAuth()

const { data: listRes } = await useFetch<{ campaigns: CampaignItem[] }>('/api/admin/campaigns', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const activeOrAllCampaigns = computed(() => listRes.value?.campaigns ?? [])
const selectedSlug = ref(typeof route.query.slug === 'string' ? route.query.slug : '')
const selectedCampaign = computed(() => {
  const campaigns = activeOrAllCampaigns.value
  return (
    campaigns.find((c) => c.live.slug === selectedSlug.value) ??
    campaigns.find((c) => c.status === 'ACTIVE') ??
    campaigns[0]
  )
})

const integrationMode = ref<'button' | 'popup' | 'inline'>('button')
const previewDevice = ref<'desktop' | 'mobile'>('desktop')
const simulatedUtmSource = ref('tilda_promo_slider')
const simulatedUtmCampaign = ref('')
const popupOpen = ref(false)
const inlineHeight = ref(680)
const shareOpen = ref(false)
const embedScreenState = ref<PublicScreenState>('wheel')
const embedWonId = ref<string | null>(null)
const inlineEmbedHost = useTemplateRef<HTMLElement>('inlineEmbedHost')
let inlineObserver: ResizeObserver | undefined

watch([selectedCampaign, integrationMode], () => {
  embedScreenState.value = 'wheel'
  embedWonId.value = null
})

watch(popupOpen, (open) => {
  if (!open) {
    embedScreenState.value = 'wheel'
    embedWonId.value = null
  }
})

const previewCampaignModel = computed<CampaignViewModel | null>(() => {
  const cmp = selectedCampaign.value
  if (!cmp) return null
  const d = cmp.live
  const activeSectors = d.sectors.filter((s) => s.status !== 'ARCHIVED')
  return {
    id: cmp.id,
    slug: d.slug,
    name: d.name,
    status: cmp.status,
    isGuaranteedPrize: d.isGuaranteedPrize,
    startsAtLabel: d.startsAtDate ? formatMskDateYmdToRu(d.startsAtDate) : 'Открыта',
    countdownLabel: d.endsAtDate
      ? formatCampaignCountdownMsk(mskDateEndInclusiveMs(d.endsAtDate))
      : 'Акция открыта',
    expiresDisplay: formatValidityRu(d),
    showCountdown: d.showCountdown,
    exhaustedMode: d.exhaustedSectorMode,
    transferability: d.legal.transferability,
    minAge: d.legal.minAge,
    singleUse: d.legal.singleUse,
    nonStackable: d.legal.nonStackable,
    presetId: d.themePreset,
    rimStyle: d.appearance.rimStyle,
    textMode: d.appearance.textMode,
    pageLayout: d.appearance.pageLayout,
    eyebrow: d.appearance.eyebrow,
    headline: d.appearance.headline,
    subtitle: d.appearance.subtitle,
    ctaLabel: d.appearance.ctaLabel,
    resultHeadline: d.result.resultHeadline,
    resultDescription: d.result.resultDescription,
    sqnsBookingUrl: buildSqnsBookingUrl(d.result.sqnsBookingUrl, d.slug),
    showLogo: d.appearance.showLogo,
    showCelebration: d.appearance.showCelebration,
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
    sectors: activeSectors.map((s) => ({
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
      sqnsUrlOverride: s.sqnsUrlOverride || undefined,
    })),
    formFields: d.form.fields,
  }
})

const campaignOptions = computed(() =>
  activeOrAllCampaigns.value.map((c) => ({
    value: c.live.slug,
    label: `${c.live.name} · ${formatCampaignStatusRu(c.status).label}`,
  }))
)

const modeTabs = [
  { id: 'button', label: 'Кнопка' },
  { id: 'popup', label: 'Окно' },
  { id: 'inline', label: 'Встроенный блок' },
]

const directTargetUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value,
    utmMedium: 'website',
    utmCampaign: simulatedUtmCampaign.value,
  })
)

const popupEmbedUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value || 'tilda_popup',
    utmMedium: 'popup',
    utmCampaign: simulatedUtmCampaign.value,
    embed: true,
  })
)

const inlineEmbedUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value || 'tilda_inline',
    utmMedium: 'inline_block',
    utmCampaign: simulatedUtmCampaign.value,
    embed: true,
  })
)

onMounted(() => {
  watch(
    inlineEmbedHost,
    (el) => {
      inlineObserver?.disconnect()
      if (!el) return
      inlineObserver = new ResizeObserver(([entry]) => {
        if (entry && entry.contentRect.height > 0) {
          inlineHeight.value = Math.ceil(entry.contentRect.height)
        }
      })
      inlineObserver.observe(el)
    },
    { immediate: true }
  )
})

onBeforeUnmount(() => {
  inlineObserver?.disconnect()
})
</script>

<template>
  <AdminShell active-section="campaigns" page-title="Проверка интеграции с Tilda">
    <template #actions>
      <UiButton variant="secondary" size="sm" to="/admin/campaigns">
        <ArrowLeft aria-hidden="true" class="size-4" />
        <span>К списку акций</span>
      </UiButton>
      <UiButton v-if="selectedCampaign" variant="primary" size="sm" @click="shareOpen = true">
        <QrCode aria-hidden="true" class="size-4" />
        <span>Получить код для Tilda</span>
      </UiButton>
    </template>

    <!-- Controls Toolbar -->
    <section class="rounded-card border border-border bg-surface p-4">
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
        <div class="lg:col-span-4">
          <UiSelect
            v-if="campaignOptions.length > 0"
            :model-value="selectedCampaign?.live.slug ?? ''"
            label="Проверяемая акция"
            :options="campaignOptions"
            @update:model-value="selectedSlug = $event"
          />
        </div>
        <div class="lg:col-span-3">
          <UiInput
            v-model="simulatedUtmSource"
            label="Входящая метка utm_source"
            size="sm"
            mono
            autocomplete="off"
            :spellcheck="false"
          />
        </div>
        <div class="lg:col-span-3">
          <UiInput
            v-model="simulatedUtmCampaign"
            label="Метка utm_campaign"
            size="sm"
            mono
            autocomplete="off"
            :spellcheck="false"
          />
        </div>
        <div class="flex items-center justify-end gap-1.5 lg:col-span-2">
          <button
            type="button"
            aria-label="ПК — вид на компьютере"
            :aria-pressed="previewDevice === 'desktop'"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2.5 text-label font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9"
            :class="
              previewDevice === 'desktop'
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-border bg-canvas text-ink-secondary [@media(hover:hover)]:hover:text-ink'
            "
            @click="previewDevice = 'desktop'"
          >
            <Monitor aria-hidden="true" class="size-4" />
            <span>ПК</span>
          </button>
          <button
            type="button"
            aria-label="390 — мобильный вид"
            :aria-pressed="previewDevice === 'mobile'"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2.5 text-label font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9"
            :class="
              previewDevice === 'mobile'
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-border bg-canvas text-ink-secondary [@media(hover:hover)]:hover:text-ink'
            "
            @click="previewDevice = 'mobile'"
          >
            <Smartphone aria-hidden="true" class="size-4" />
            <span>390</span>
          </button>
        </div>
      </div>

      <div class="mt-4 border-t border-border pt-3">
        <UiTabs
          v-model="integrationMode"
          :items="modeTabs"
          variant="segmented"
          size="sm"
          aria-label="Режим интеграции с Tilda"
        />
      </div>
    </section>

    <!-- Simulated reme-clinic.ru Tilda Canvas -->
    <div
      v-if="selectedCampaign && previewCampaignModel"
      class="mx-auto mt-6 overflow-hidden rounded-card border border-border-strong bg-[#FAF7F2] text-[#333333] shadow-[var(--shadow-card)]"
      :class="previewDevice === 'mobile' ? 'max-w-[392px]' : 'max-w-none'"
    >
      <!-- Simulated Tilda Topbar -->
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DEC9] bg-[#FFFFFF] px-5 py-3.5"
      >
        <div class="flex items-center gap-3">
          <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-[#333333]" />
          <UiBadge tone="neutral" size="sm">Макет reme-clinic.ru (Tilda)</UiBadge>
        </div>
        <span class="text-caption text-[#6B6257] tabular-nums">
          Москва, м. ЦСКА · +7 499 372 27 97
        </span>
      </div>

      <!-- Simulated Tilda t1196 Promo Card -->
      <div class="p-5 sm:p-8">
        <div
          v-if="integrationMode !== 'inline'"
          class="rounded-[22px] border border-[#E5DEC9] bg-[#F5EFE7] p-6 sm:p-9"
        >
          <p class="text-caption font-medium tracking-[0.12em] text-[#43392E] uppercase">
            Специальные предложения Re’Me
          </p>
          <h2 class="reme-display mt-2 text-title text-[#333333] sm:text-title-lg">
            Крутите колесо фортуны и получите подарочный сертификат
          </h2>
          <p class="mt-3 max-w-xl text-body text-[#43392E]">
            Гарантированный подарок на эстетическую косметологию и уходовые процедуры клиники. Акции
            между собой не суммируются.
          </p>

          <div class="mt-6 flex flex-wrap items-center gap-3">
            <!-- Mode 1: Direct Link Button -->
            <a
              v-if="integrationMode === 'button'"
              :href="directTargetUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7B6F4B] px-6 text-body font-medium text-[#FFFFFF] transition-opacity [@media(hover:hover)]:hover:opacity-92"
            >
              <span>Крутить колесо фортуны</span>
              <ExternalLink aria-hidden="true" class="size-4" />
            </a>

            <!-- Mode 2: Popup Trigger (#reme-wheel) -->
            <a
              v-else
              href="#reme-wheel"
              class="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7B6F4B] px-6 text-body font-medium text-[#FFFFFF] transition-opacity [@media(hover:hover)]:hover:opacity-92"
              @click.prevent="popupOpen = true"
            >
              <span>Открыть колесо во всплывающем окне</span>
              <ArrowUpRight aria-hidden="true" class="size-4" />
            </a>
          </div>

          <p class="mt-4 break-all font-mono text-caption text-[#6B6257]">
            Целевой адрес:
            {{ integrationMode === 'button' ? directTargetUrl : popupEmbedUrl }}
          </p>
        </div>

        <!-- Mode 3: Inline T123 Block (Live Zero-DB Embedded Preview) -->
        <div v-else class="space-y-3">
          <div
            class="flex flex-wrap items-center justify-between gap-2 text-caption text-[#6B6257]"
          >
            <span>Блок T123 на странице Tilda (автоматическая высота без двойной прокрутки)</span>
            <span class="font-mono tabular-nums">Высота: {{ inlineHeight }}px</span>
          </div>
          <div
            ref="inlineEmbedHost"
            class="overflow-hidden rounded-[18px] border border-[#E5DEC9] bg-[#FAF7F2]"
          >
            <CampaignPage
              :campaign="previewCampaignModel"
              mode="preview"
              :embedded="true"
              :screen-state="embedScreenState"
              :won-sector-id="embedWonId"
              won-code="TEST-0000"
              :is-test-mode="embedScreenState === 'result'"
              @spin-complete="
                (p) => {
                  embedWonId = p.sectorId
                  embedScreenState = 'result'
                }
              "
              @reset-result="embedScreenState = 'wheel'"
            />
          </div>
          <p class="break-all font-mono text-caption text-[#6B6257]">
            Адрес iframe в Tilda: {{ inlineEmbedUrl }}
          </p>
        </div>

        <p class="mt-6 text-center text-caption text-[#6B6257]">
          Имеются противопоказания. Необходима консультация специалиста.
        </p>
      </div>
    </div>
    <p v-else class="mt-6 text-body text-ink-secondary">
      Создайте акцию, чтобы проверить размещение.
    </p>

    <!-- Live Simulated Tilda Popup Modal -->
    <UiDialog v-model:open="popupOpen" title="Колесо фортуны Re’Me Clinic" size="lg">
      <div
        v-if="previewCampaignModel"
        class="-mx-2 overflow-hidden rounded-control border border-border"
      >
        <CampaignPage
          :campaign="previewCampaignModel"
          mode="preview"
          :embedded="true"
          :screen-state="embedScreenState"
          :won-sector-id="embedWonId"
          won-code="TEST-0000"
          :is-test-mode="embedScreenState === 'result'"
          @spin-complete="
            (p) => {
              embedWonId = p.sectorId
              embedScreenState = 'result'
            }
          "
          @reset-result="embedScreenState = 'wheel'"
        />
      </div>
    </UiDialog>

    <CampaignShareDialog
      v-if="selectedCampaign"
      v-model:open="shareOpen"
      :campaign-id="selectedCampaign.id"
      :campaign-name="selectedCampaign.live.name"
      :slug="selectedCampaign.live.slug"
      :public-origin="publicOrigin"
      :is-published="selectedCampaign.status !== 'DRAFT'"
    />
  </AdminShell>
</template>
