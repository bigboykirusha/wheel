<script setup lang="ts">
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Phone,
  RotateCcw,
} from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely, downloadCertificatePng } from '~/utils/clipboard'
import {
  formatRuNumber,
  getPresetById,
  type CampaignSectorView,
  type CampaignViewModel,
  type EntitlementStatus,
} from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    sector: CampaignSectorView
    code: string
    entitlement?: EntitlementViewDTO | null
    entitlementOpaqueId?: string
    entitlementStatus?: EntitlementStatus
    redeemedAtLabel?: string
    customerPhone?: string
    isTestMode?: boolean
    showCelebration?: boolean
    showDemoReset?: boolean
    directSelect?: boolean
  }>(),
  {
    entitlement: null,
    entitlementOpaqueId: 'test_preview',
    entitlementStatus: 'ISSUED',
    redeemedAtLabel: '',
    customerPhone: '',
    isTestMode: false,
    showCelebration: false,
    showDemoReset: false,
    directSelect: false,
  }
)

const emit = defineEmits<{
  resetDemo: []
  focusResult: []
  sqnsClick: []
}>()

const toast = useToast()
const copied = ref(false)
const qrExpandedMobile = ref(false)

const preset = computed(() => getPresetById(props.campaign.presetId))
const isDarkPreset = computed(() => preset.value.tone === 'dark')
const isPillCta = computed(
  () =>
    props.campaign.presetId === 'warm-travertine' || props.campaign.presetId === 'warm-terracotta'
)

const effectiveStatus = computed<EntitlementStatus>(
  () => props.entitlement?.status ?? props.entitlementStatus
)
const isActiveVoucher = computed(() => effectiveStatus.value === 'ISSUED')
const effectiveCodeMode = computed(() => props.entitlement?.codeMode ?? props.sector.codeMode)
const isStaticCode = computed(() => effectiveCodeMode.value === 'STATIC' && !props.isTestMode)

const effectiveCode = computed(() => {
  if (props.isTestMode) return 'TEST-0000'
  return props.entitlement?.code ?? props.code
})

const effectiveNominal = computed(() => props.entitlement?.shortLabel || props.sector.shortLabel)

const serviceSubtitle = computed(() => {
  if (props.entitlement?.serviceLine?.trim()) return props.entitlement.serviceLine
  if (props.entitlement?.fullTitle?.trim()) return props.entitlement.fullTitle
  if (props.sector.serviceLine?.trim()) return props.sector.serviceLine
  return props.sector.fullTitle
})

const effectiveHeadline = computed(
  () =>
    props.entitlement?.resultHeadline ||
    props.sector.resultHeadlineOverride ||
    props.campaign.resultHeadline
)

const effectiveDescription = computed(
  () => props.entitlement?.resultDescription || props.campaign.resultDescription
)

const effectiveExpiresDisplay = computed(
  () => props.entitlement?.expiresAtMskLabel || props.campaign.expiresDisplay
)

const effectiveSqnsUrl = computed(
  () =>
    props.entitlement?.sqnsBookingUrl ||
    props.sector.sqnsUrlOverride ||
    props.campaign.sqnsBookingUrl
)

const effectiveLookupToken = computed(
  () => props.entitlement?.opaqueLookupToken || props.entitlementOpaqueId
)

const effectiveRedeemedLabel = computed(
  () => props.entitlement?.redeemedAtMskLabel || props.redeemedAtLabel || 'ранее'
)

const conditionsSummary = computed(() => {
  const parts: string[] = []
  const minCheck = props.entitlement ? props.entitlement.minCheckRub : props.sector.minCheckRub
  const minAge = props.entitlement?.minAge ?? props.campaign.minAge
  const singleUse = props.entitlement?.singleUse ?? props.campaign.singleUse
  const nonStackable = props.entitlement?.nonStackable ?? props.campaign.nonStackable
  const transferability = props.entitlement?.transferability ?? props.campaign.transferability

  if (minCheck) {
    parts.push(`от ${formatRuNumber(minCheck)} ₽`)
  }
  parts.push(`${minAge}+`)
  if (singleUse) parts.push('Однократно')
  if (nonStackable) parts.push('Не суммируется с акциями')
  parts.push(transferability === 'TRANSFERABLE' ? 'Можно передать' : 'Привязан к номеру телефона')
  return parts.join(' · ')
})

const statusBanner = computed(() => {
  if (effectiveStatus.value === 'REDEEMED') {
    return {
      icon: CheckCircle2,
      title: 'Сертификат уже использован',
      detail: `Погашен ${effectiveRedeemedLabel.value}. Вы можете записаться на новую процедуру в Re’Me Clinic.`,
      tone: 'bg-[#ECFDF3] text-[#166534] border-[#BBF7D0]',
    }
  }
  if (effectiveStatus.value === 'EXPIRED') {
    return {
      icon: CalendarClock,
      title: 'Срок действия сертификата истёк',
      detail: `Предложение действовало ${effectiveExpiresDisplay.value}.`,
      tone: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    }
  }
  if (effectiveStatus.value === 'VOIDED') {
    return {
      icon: Ban,
      title: 'Сертификат аннулирован',
      detail: 'Этот промокод больше не действует. По вопросам обратитесь к администратору клиники.',
      tone: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    }
  }
  return null
})

// Subtle matte paper confetti chips (disabled under prefers-reduced-motion via CSS)
const confettiChips = Array.from({ length: 12 }, (_, i) => ({
  left: `${9 + ((i * 7.4) % 82)}%`,
  delay: `${(i % 4) * 95}ms`,
  color: ['#D6CCA6', '#7B6F4B', '#5E4955', '#CBB687'][i % 4]!,
  w: i % 2 === 0 ? 7 : 5,
  h: i % 3 === 0 ? 10 : 7,
}))

async function handleCopy() {
  const ok = await copyTextSafely(effectiveCode.value)
  if (ok) {
    copied.value = true
    toast.success('Промокод скопирован', effectiveCode.value)
    window.setTimeout(() => {
      copied.value = false
    }, 2200)
  }
}

function handleSaveCard() {
  const ok = downloadCertificatePng({
    nominal: effectiveNominal.value,
    serviceLine: serviceSubtitle.value,
    code: effectiveCode.value,
    expiresDisplay: effectiveExpiresDisplay.value,
    conditionsLine: conditionsSummary.value,
    dark: isDarkPreset.value,
  })
  if (ok) {
    toast.success('Сертификат сохранён', 'PNG-карточка загружена на устройство')
  }
}
</script>

<template>
  <div class="@container mx-auto flex w-full max-w-[920px] flex-1 flex-col justify-center">
    <div
      class="flex w-full flex-col justify-center px-4 py-5 @3xl:px-8 @3xl:py-10"
      :class="
        directSelect
          ? 'cursor-pointer hover:outline hover:outline-2 hover:outline-[var(--cmp-accent)]'
          : ''
      "
      @click="directSelect && emit('focusResult')"
    >
      <!-- Non-Active Entitlement Banner (REDEEMED / EXPIRED / VOIDED) -->
      <div
        v-if="statusBanner"
        role="status"
        class="mb-4 flex items-start gap-3 rounded-[14px] border px-4 py-3 text-xs"
        :class="statusBanner.tone"
      >
        <component :is="statusBanner.icon" class="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p class="font-semibold">{{ statusBanner.title }}</p>
          <p class="mt-0.5 opacity-90">{{ statusBanner.detail }}</p>
        </div>
      </div>

      <!-- UNIFIED 2-PANEL BOUTIQUE GIFT TICKET -->
      <article
        class="relative overflow-hidden rounded-card border"
        :class="{ 'certificate-reveal': showCelebration }"
        :style="{
          borderColor: isDarkPreset ? 'rgba(207, 184, 124, 0.24)' : 'var(--cmp-cert-face-border)',
          boxShadow: isDarkPreset
            ? '0 32px 72px -16px rgba(0, 0, 0, 0.55)'
            : 'var(--shadow-certificate)',
        }"
      >
        <!-- Subtle Matte Celebration Drift on Win -->
        <div
          v-if="showCelebration && isActiveVoucher && !isDarkPreset"
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-0 top-0 z-20 h-28 overflow-hidden"
        >
          <span
            v-for="(chip, idx) in confettiChips"
            :key="idx"
            class="animate-reme-confetti absolute top-0 rounded-[2px]"
            :style="{
              left: chip.left,
              width: `${chip.w}px`,
              height: `${chip.h}px`,
              backgroundColor: chip.color,
              animationDelay: chip.delay,
            }"
          />
        </div>

        <div class="grid grid-cols-1 @3xl:grid-cols-12">
          <!-- LEFT FACE: Sculpted Reward Value + Single-Source Validity & Conditions -->
          <div
            class="relative flex flex-col justify-between overflow-hidden p-6 @3xl:col-span-7 @3xl:p-9"
            :style="{
              background: 'var(--cmp-cert-face-bg)',
              color: 'var(--cmp-cert-face-ink)',
            }"
          >
            <!-- Subtle Champagne Light-Sweep on Dark Preset -->
            <div
              v-if="showCelebration && isActiveVoucher && isDarkPreset"
              aria-hidden="true"
              class="animate-reme-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#CFB87C]/28 to-transparent"
            />

            <div>
              <div
                class="flex items-center justify-between gap-3 border-b pb-4"
                :style="{
                  borderColor: isDarkPreset ? '#3A332A' : 'var(--cmp-cert-face-border)',
                }"
              >
                <RemeMark variant="wordmark" crop="trimmed" class="h-[18px] w-auto" />
                <span
                  class="text-[10.5px] font-medium tracking-[0.14em] uppercase"
                  :style="{ color: isDarkPreset ? '#CFB87C' : 'var(--cmp-cert-face-muted)' }"
                >
                  {{ effectiveHeadline }}
                </span>
              </div>

              <!-- Optional Custom Per-Sector Result Image -->
              <img
                v-if="entitlement?.resultImagePath"
                :src="entitlement.resultImagePath"
                :alt="effectiveNominal"
                class="mt-4 max-h-28 w-full rounded-[12px] object-cover"
              />

              <!-- Hero Prize Nominal + Clean Non-Redundant Service Line -->
              <div class="mt-6 @3xl:mt-8">
                <h1
                  tabindex="-1"
                  class="reme-display text-[clamp(2rem,9cqw,2.875rem)] break-words leading-none tracking-[-0.03em] tabular-nums @3xl:text-[58px]"
                  :class="effectiveStatus === 'VOIDED' ? 'line-through' : ''"
                >
                  {{ effectiveNominal }}
                </h1>
                <p class="mt-3 text-lg leading-snug font-medium @3xl:text-xl">
                  {{ serviceSubtitle }}
                </p>

                <!-- Certificate validity -->
                <p
                  class="mt-4 inline-flex items-center gap-2 text-sm font-medium tabular-nums"
                  :style="{
                    color: 'var(--cmp-cert-face-muted)',
                  }"
                >
                  <CalendarClock class="h-3.5 w-3.5 shrink-0" />
                  <span>Действует {{ effectiveExpiresDisplay }}</span>
                </p>
              </div>
            </div>

            <!-- Concise Frozen Terms Snapshot -->
            <div
              class="mt-6 border-t pt-4 text-xs leading-relaxed"
              :style="{
                borderColor: isDarkPreset ? '#3A332A' : 'var(--cmp-cert-face-border)',
                color: 'var(--cmp-cert-face-muted)',
              }"
            >
              {{ conditionsSummary }}
            </div>
          </div>

          <!-- RIGHT PERFORATED REDEMPTION STUB -->
          <div
            class="relative flex flex-col justify-between gap-5 border-t border-dashed p-6 text-[#1F1D1A] @3xl:col-span-5 @3xl:border-t-0 @3xl:border-l @3xl:p-7"
            :style="{
              backgroundColor: 'var(--cmp-cert-stub-bg)',
              borderColor: isDarkPreset ? '#D8D0C2' : '#D4C9B6',
            }"
          >
            <!-- Semicircular Perforation Notches on Desktop -->
            <span
              aria-hidden="true"
              class="hidden h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border @3xl:absolute @3xl:top-0 @3xl:left-0 @3xl:block"
              :style="{
                backgroundColor: 'var(--cmp-cert-notch-bg)',
                borderColor: 'var(--cmp-cert-face-border)',
              }"
            />
            <span
              aria-hidden="true"
              class="hidden h-5 w-5 -translate-x-1/2 translate-y-1/2 rounded-full border @3xl:absolute @3xl:bottom-0 @3xl:left-0 @3xl:block"
              :style="{
                backgroundColor: 'var(--cmp-cert-notch-bg)',
                borderColor: 'var(--cmp-cert-face-border)',
              }"
            />

            <div class="space-y-4">
              <!-- Active Promo Code + 1-Tap Copy (Hidden cleanly when VOIDED) -->
              <div v-if="effectiveStatus !== 'VOIDED'">
                <span class="block text-xs font-medium text-[#59554C]">
                  {{
                    isStaticCode ? 'Промокод акции (по номеру телефона)' : 'Персональный промокод'
                  }}
                </span>
                <div
                  class="mt-1.5 flex items-center justify-between gap-2 rounded-control bg-[var(--reme-porcelain)] py-1 pr-1 pl-3"
                >
                  <span
                    class="font-mono min-w-0 break-all select-all text-sm font-semibold text-[#1F1D1A] tabular-nums"
                    :class="!isActiveVoucher ? 'line-through' : ''"
                  >
                    {{ effectiveCode }}
                  </span>
                  <button
                    v-if="isActiveVoucher"
                    type="button"
                    class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[9px] border px-3 text-xs font-medium transition-colors"
                    :class="
                      copied
                        ? 'border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]'
                        : 'border-[#D4CEC2] bg-[#FFFFFF] text-[#1F1D1A] [@media(hover:hover)]:hover:bg-[#1F1D1A] [@media(hover:hover)]:hover:text-[#FFFFFF]'
                    "
                    @click.stop="handleCopy"
                  >
                    <Check v-if="copied" class="h-3.5 w-3.5" />
                    <Copy v-else class="h-3.5 w-3.5" />
                    <span>{{ copied ? 'Скопировано!' : 'Копировать' }}</span>
                  </button>
                </div>
              </div>

              <p
                v-if="customerPhone && isActiveVoucher"
                class="text-xs text-[var(--reme-stone-700)]"
              >
                Сертификат закреплён за номером
                <span class="whitespace-nowrap tabular-nums">{{ customerPhone }}</span>
              </p>

              <!-- Honest Redemption & Recovery Instructions -->
              <p class="text-xs leading-relaxed text-[#59554C]">
                <template v-if="isStaticCode">
                  Назовите этот промокод и ваш номер телефона администратору при визите в клинику —
                  предложение подтверждается по номеру.
                </template>
                <template v-else-if="isActiveVoucher">
                  {{ effectiveDescription }}
                </template>
                <template v-else>
                  Если у вас есть вопросы по сертификату, позвоните администратору Re’Me Clinic по
                  номеру <strong class="font-medium text-[#1F1D1A]">+7 499 372 27 97</strong>.
                </template>
              </p>
            </div>

            <!-- Action Stack: Primary SQNS Booking Handoff + Save Certificate PNG -->
            <div class="no-print space-y-2">
              <a
                :href="effectiveSqnsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="flex min-h-[48px] w-full items-center gap-2 text-sm font-medium text-[#FFFFFF] transition-opacity [@media(hover:hover)]:hover:opacity-92"
                :class="
                  isPillCta
                    ? 'justify-between rounded-full py-1.5 pr-2 pl-5'
                    : 'justify-center rounded-[11px] px-5'
                "
                :style="{ backgroundColor: 'var(--cmp-accent)' }"
                @click.stop="emit('sqnsClick')"
              >
                <span>Записаться в Re’Me Clinic</span>
                <span
                  v-if="isPillCta"
                  class="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFFFFF]/18"
                >
                  <ArrowRight class="h-4 w-4" />
                </span>
                <ArrowUpRight v-else class="h-4 w-4" />
              </a>

              <button
                v-if="campaign.showSaveCertificate && isActiveVoucher"
                type="button"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#DCD5C7] bg-[#FFFFFF] px-4 text-xs font-medium text-[#2B2823] transition-colors [@media(hover:hover)]:hover:bg-[#FAF9F6]"
                @click.stop="handleSaveCard"
              >
                <Download class="h-3.5 w-3.5" :style="{ color: 'var(--cmp-accent)' }" />
                <span>Сохранить сертификат (PNG)</span>
              </button>

              <a
                v-if="!isActiveVoucher"
                href="tel:+74993722797"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#DCD5C7] bg-[#FFFFFF] px-4 text-xs font-medium text-[#2B2823]"
                @click.stop
              >
                <Phone class="h-3.5 w-3.5" :style="{ color: 'var(--cmp-accent)' }" />
                <span>Позвонить в клинику</span>
              </a>
            </div>

            <!-- Real Scannable Reception Verification QR (Opaque lookup token only) -->
            <div
              v-if="campaign.showResultQr && isActiveVoucher && !isStaticCode && !isTestMode"
              class="border-t border-[var(--cmp-cert-face-border)] pt-2"
            >
              <div class="hidden items-center gap-3 @3xl:flex">
                <div
                  class="h-16 w-16 shrink-0 rounded-[8px] border border-[#E6DFD3] bg-[#FFFFFF] p-1"
                >
                  <QrCodeSvg :seed="`v1:ent_${effectiveLookupToken}`" fg-color="#1F1D1A" />
                </div>
                <div class="text-[11.5px] leading-snug text-[#59554C]">
                  <p class="font-medium text-[#1F1D1A]">QR для проверки в клинике</p>
                  <p class="mt-0.5">Ускоряет проверку сертификата на ресепшн при оплате.</p>
                </div>
              </div>

              <div class="@3xl:hidden">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-between text-xs font-medium text-[#2B2823]"
                  :aria-expanded="qrExpandedMobile"
                  @click.stop="qrExpandedMobile = !qrExpandedMobile"
                >
                  <span>QR для проверки в клинике</span>
                  <span class="text-[11px] font-semibold" :style="{ color: 'var(--cmp-accent)' }">
                    {{ qrExpandedMobile ? 'Скрыть' : 'Показать' }}
                  </span>
                </button>
                <div v-if="qrExpandedMobile" class="mt-2 flex items-center gap-3 pb-1">
                  <div
                    class="h-20 w-20 shrink-0 rounded-[8px] border border-[#E6DFD3] bg-[#FFFFFF] p-1"
                  >
                    <QrCodeSvg :seed="`v1:ent_${effectiveLookupToken}`" fg-color="#1F1D1A" />
                  </div>
                  <p class="text-[11.5px] leading-snug text-[#59554C]">
                    Покажите экран администратору на ресепшн для быстрого сканирования.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>

      <!-- Quiet Demo Reset Control (Preview / Test Mode Only) -->
      <div v-if="showDemoReset" class="no-print mt-4 text-center">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 px-3 text-xs transition-colors"
          :style="{ color: 'var(--cmp-ink-muted)' }"
          @click.stop="emit('resetDemo')"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          <span>Вернуться к колесу (тест)</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@keyframes certificate-arrive {
  from {
    transform: translateY(6px);
  }
  to {
    transform: translateY(0);
  }
}

.certificate-reveal {
  animation: certificate-arrive var(--duration-base) var(--ease-out-standard) both;
}
</style>
