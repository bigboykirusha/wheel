<script setup lang="ts">
import {
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Phone,
  PhoneCall,
  ReceiptRussianRuble,
} from '@lucide/vue'
import CertificateSeal from '~/components/brand/CertificateSeal.vue'
import CampaignBrand from './CampaignBrand.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'
import { CLINIC_PHONE } from '~~/shared/constants/clinic'
import { MARKETING_CONSENT } from '~~/shared/constants/domain'
import { typo } from '~~/shared/domain/typography'
import { certificateRestrictions, prizeLimits, prizeSubtitle } from '~~/shared/domain/public-terms'
import type {
  CampaignSectorView,
  CampaignViewModel,
  EntitlementStatus,
} from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    sector?: CampaignSectorView
    code: string
    entitlement?: EntitlementViewDTO | null
    entitlementStatus?: EntitlementStatus
    cookiesBlocked?: boolean

    /** Only a newly issued certificate gets an entrance. */
    arriving?: boolean
    /** The constructor preview renders the prize one level below its own h1. */
    headingTag?: 'h1' | 'h2'
  }>(),
  {
    entitlement: null,
    sector: undefined,
    entitlementStatus: 'ISSUED',
    cookiesBlocked: false,
    arriving: false,
    headingTag: 'h1',
  }
)

const emit = defineEmits<{
  sqnsClick: []
  metric: [event: 'code_copied' | 'certificate_download']
}>()

const toast = useToast()
const copied = ref(false)
/** Bumped on every copy, so the code flashes again on a repeated press. */
const copyFlash = ref(0)
let copyResetTimer: number | undefined
onBeforeUnmount(() => window.clearTimeout(copyResetTimer))

const effectiveStatus = computed<EntitlementStatus>(
  () => props.entitlement?.status ?? props.entitlementStatus
)
const isActiveVoucher = computed(() => effectiveStatus.value === 'ISSUED')
const effectiveCodeMode = computed(() => props.entitlement?.codeMode ?? props.sector?.codeMode)
const isStaticCode = computed(() => effectiveCodeMode.value === 'STATIC')

const prize = computed(() => props.entitlement ?? props.sector)
const serviceSubtitle = computed(() => (prize.value ? prizeSubtitle(prize.value) : ''))
const limits = computed(() => (prize.value ? prizeLimits(prize.value) : []))

const effectiveHeadline = computed(
  () =>
    props.entitlement?.resultHeadline ||
    props.sector?.resultHeadlineOverride ||
    props.campaign.resultHeadline
)

const effectiveDescription = computed(
  () =>
    props.entitlement?.resultDescription ??
    (props.sector?.resultDescriptionOverride || props.campaign.resultDescription)
)
const effectiveResultImage = computed(() =>
  props.entitlement ? props.entitlement.resultImagePath : props.sector?.resultImagePath
)

const effectiveExpiresDisplay = computed(
  () => props.entitlement?.expiresAtMskLabel || props.campaign.expiresDisplay
)

const effectiveSqnsUrl = computed(
  () =>
    props.entitlement?.sqnsBookingUrl ||
    props.sector?.sqnsUrlOverride ||
    props.campaign.sqnsBookingUrl
)

// The button explicitly requests a phone reminder. Nothing happens on issue or restore.
const canRemind = computed(() => {
  if (props.entitlement)
    // A number shared in a chat may belong to whoever opened a forwarded link.
    return (props.entitlement.giftChannel ?? 'phone') === 'phone'
  return props.campaign.giftMethod === 'phone' || props.campaign.giftMethod === 'choice'
})
const remindersOn = ref(props.entitlement?.remindersEnabled ?? false)
const remindersBusy = ref(false)
watch([() => props.entitlement?.id, () => props.entitlement?.remindersEnabled], ([, enabled]) => {
  remindersOn.value = enabled ?? false
})
async function setReminders(enabled: boolean) {
  if (remindersBusy.value) return
  if (!props.entitlement) {
    remindersOn.value = enabled
    return
  }
  const entitlementId = props.entitlement.id
  remindersBusy.value = true
  try {
    const res = await $fetch<{ remindersEnabled: boolean }>(
      `/api/public/campaigns/${encodeURIComponent(props.campaign.slug)}/reminders`,
      {
        method: 'POST',
        body: { entitlementId, enabled, consent: enabled ? MARKETING_CONSENT : undefined },
      }
    )
    if (props.entitlement?.id === entitlementId) remindersOn.value = res.remindersEnabled
  } catch (error) {
    if (props.entitlement?.id !== entitlementId) return
    const status = (error as { statusCode?: number }).statusCode
    toast.error(
      enabled ? 'Не удалось включить напоминание' : 'Не удалось отменить напоминание',
      status === 401 || status === 410
        ? 'Этот браузер потерял доступ к сертификату. Позвоните в клинику.'
        : status === 409
          ? 'Подарок уже использован или срок истёк.'
          : 'Попробуйте ещё раз или позвоните в клинику.'
    )
  } finally {
    remindersBusy.value = false
  }
}

const effectiveRedeemedLabel = computed(() => props.entitlement?.redeemedAtMskLabel || 'ранее')

const statusBanner = computed(() => {
  if (effectiveStatus.value === 'REDEEMED') {
    return {
      icon: CheckCircle2,
      title: 'Сертификат уже использован',
      detail: `Погашен ${effectiveRedeemedLabel.value}. Вы можете записаться на новую процедуру в Re’Me Clinic.`,
      tone: 'bg-[var(--cmp-status-success-bg)] text-[var(--cmp-status-success-ink)] border-[var(--cmp-status-success-border)]',
    }
  }
  if (effectiveStatus.value === 'EXPIRED') {
    return {
      icon: CalendarClock,
      title: 'Срок действия сертификата истёк',
      detail: `Этот сертификат больше нельзя использовать.`,
      tone: 'bg-[var(--cmp-status-warning-bg)] text-[var(--cmp-status-warning-ink)] border-[var(--cmp-status-warning-border)]',
    }
  }
  if (effectiveStatus.value === 'VOIDED') {
    return {
      icon: Ban,
      title: 'Сертификат аннулирован',
      detail: 'Этот промокод больше не действует. По вопросам обратитесь к администратору клиники.',
      tone: 'bg-[var(--cmp-status-danger-bg)] text-[var(--cmp-status-danger-ink)] border-[var(--cmp-status-danger-border)]',
    }
  }
  return null
})

const artwork = computed(() => {
  if (props.entitlement) return props.entitlement
  const sector = props.sector
  if (!sector) return null
  return {
    code: props.code,
    codeMode: sector.codeMode ?? ('AUTO_GENERATED' as const),
    shortLabel: sector.shortLabel,
    benefitLabel: sector.benefitLabel,
    fullTitle: sector.fullTitle ?? '',
    serviceLine: sector.serviceLine,
    minCheckRub: sector.minCheckRub ?? null,
    maxDiscountRub: sector.maxDiscountRub,
    expiresAtMskLabel: effectiveExpiresDisplay.value,
    minAge: props.campaign.minAge ?? 18,
    patientEligibility: props.campaign.patientEligibility,
    stackableWithLoyalty: props.campaign.stackableWithLoyalty,
    transferability: props.campaign.transferability ?? ('PHONE_BOUND' as const),
    // A sample for a chat without a number must not promise redemption by phone.
    giftMethod: props.campaign.giftMethod,
    botPhoneRequired: props.campaign.botPhoneRequired,
    singleUse: !!props.campaign.singleUse,
    nonStackable: !!props.campaign.nonStackable,
  }
})
const saveLabel = computed(() =>
  props.entitlement ? 'Сохранить сертификат как картинку' : 'Скачать образец сертификата'
)
const savingImage = ref(false)
async function saveImage() {
  const voucher = artwork.value
  const sample = !props.entitlement
  if (!voucher || !isActiveVoucher.value || savingImage.value) return
  savingImage.value = true
  try {
    const { certificateImage } = await import('~/utils/certificateImage')
    const blob = await certificateImage(voucher, props.campaign.presetId, sample)
    if (artwork.value !== voucher || !isActiveVoucher.value) return
    const download = document.createElement('a')
    download.href = URL.createObjectURL(blob)
    download.download = sample ? 'ReMe-sample.png' : 'ReMe-certificate.png'
    // Let WebKit finish reading the blob before releasing it.
    window.setTimeout(() => URL.revokeObjectURL(download.href), 30_000)
    download.click()
    if (!sample) emit('metric', 'certificate_download')
  } catch {
    toast.error(
      'Картинку не удалось сохранить',
      'Можно сделать снимок экрана или скопировать промокод.'
    )
  } finally {
    savingImage.value = false
  }
}

async function handleCopy() {
  const ok = await copyTextSafely(props.code)
  if (!ok) {
    toast.error('Не удалось скопировать промокод', 'Выделите код и скопируйте его вручную.')
    return
  }
  if (props.entitlement) emit('metric', 'code_copied')
  copied.value = true
  copyFlash.value += 1
  window.clearTimeout(copyResetTimer)
  copyResetTimer = window.setTimeout(() => {
    copied.value = false
  }, 2200)
}
</script>

<template>
  <div
    class="@container mx-auto flex w-full max-w-[var(--cmp-certificate-width)] flex-1 flex-col justify-center"
  >
    <div class="flex w-full flex-col px-[var(--cmp-gutter)] pt-5 pb-12 @3xl:pt-12 @3xl:pb-16">
      <!-- Non-Active Entitlement Banner (REDEEMED / EXPIRED / VOIDED) -->
      <div
        v-if="statusBanner"
        role="status"
        class="mb-4 flex items-start gap-3 rounded-card border px-4 py-3 text-body"
        :class="statusBanner.tone"
      >
        <component :is="statusBanner.icon" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p class="font-semibold">{{ typo(statusBanner.title) }}</p>
          <p class="mt-0.5">{{ typo(statusBanner.detail) }}</p>
        </div>
      </div>

      <article
        class="relative overflow-hidden rounded-card border border-[var(--cmp-cert-face-border)] shadow-[var(--shadow-certificate)]"
        :class="{ 'certificate-arrive': arriving }"
      >
        <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div
            class="certificate-face relative isolate flex flex-col gap-3 overflow-hidden bg-[var(--cmp-cert-face-bg)] p-4 text-[var(--cmp-cert-face-ink)] @3xl:gap-6 @3xl:p-8"
          >
            <CertificateSeal
              class="voucher-seal absolute -z-10 text-[var(--cmp-cert-face-accent)]"
            />
            <div class="flex items-center justify-between gap-4">
              <span class="hidden max-w-[45%] @3xl:block">
                <CampaignBrand
                  :campaign="campaign"
                  class="h-5 w-auto max-w-full [&.holiday-wordmark]:brightness-0 [&.holiday-wordmark]:invert"
                />
              </span>
              <span
                class="text-label font-medium text-pretty wrap-anywhere @3xl:text-right text-[var(--cmp-cert-face-accent)]"
              >
                {{ typo(effectiveHeadline) }}
              </span>
            </div>

            <img
              v-if="effectiveResultImage"
              :src="effectiveResultImage"
              alt=""
              class="certificate-image max-h-28 w-full rounded-control object-cover"
            />

            <div>
              <component
                :is="headingTag"
                tabindex="-1"
                class="reme-display focus:outline-none text-[clamp(2.25rem,11cqw,3.75rem)] leading-[1.02] tracking-[-0.035em] wrap-break-word tabular-nums"
                :class="effectiveStatus === 'VOIDED' ? 'line-through' : ''"
              >
                {{ typo(prize?.shortLabel ?? '') }}
              </component>
              <p
                v-if="serviceSubtitle"
                class="mt-2 max-w-[34ch] text-body-lg font-medium text-pretty wrap-break-word @3xl:text-section"
              >
                {{ typo(serviceSubtitle) }}
              </p>

              <ul
                class="mt-3 space-y-1.5 text-pretty border-t border-[var(--cmp-cert-face-border)] pt-3 text-data tabular-nums @3xl:mt-5 @3xl:pt-4 @3xl:text-body"
              >
                <li class="flex items-start gap-2">
                  <!-- A box one line tall centres the icon on the first line of text. -->
                  <span class="flex h-lh shrink-0 items-center">
                    <CalendarClock
                      class="size-4"
                      :style="{ color: 'var(--cmp-cert-face-accent)' }"
                      aria-hidden="true"
                    />
                  </span>
                  <span>{{
                    typo(
                      `${isActiveVoucher ? 'Действует' : 'Срок действия'} ${effectiveExpiresDisplay}`
                    )
                  }}</span>
                </li>
                <li v-for="limit in limits" :key="limit" class="flex items-start gap-2">
                  <span class="flex h-lh shrink-0 items-center">
                    <ReceiptRussianRuble
                      class="size-4"
                      :style="{ color: 'var(--cmp-cert-face-accent)' }"
                      aria-hidden="true"
                    />
                  </span>
                  <span>{{ typo(limit) }}</span>
                </li>
              </ul>
              <p class="mt-3 text-caption leading-relaxed">
                {{ typo(certificateRestrictions(entitlement ?? campaign)) }}
              </p>
            </div>
          </div>

          <!-- The stub tears off along a perforation: the one divider on the card. -->
          <div
            class="flex flex-col border-t border-dashed border-[var(--cmp-cert-stub-border)] bg-[var(--cmp-cert-stub-bg)] p-4 text-[var(--cmp-cert-stub-ink)] @3xl:border-t-0 @3xl:border-l @3xl:p-8"
          >
            <a
              v-if="isActiveVoucher"
              data-booking
              :href="effectiveSqnsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="campaign-cta mb-3 w-full @3xl:mb-4"
              @click.stop="emit('sqnsClick')"
            >
              <span class="min-w-0 text-center text-balance wrap-break-word">{{
                typo(
                  (entitlement ? entitlement.bookingLabel : sector?.bookingLabel) || 'Записаться'
                )
              }}</span>
              <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
            </a>

            <div v-if="effectiveStatus !== 'VOIDED'" class="space-y-2">
              <span class="block text-label font-medium text-[var(--cmp-cert-stub-muted)]">
                {{ isStaticCode ? 'Промокод акции (по номеру телефона)' : 'Персональный промокод' }}
              </span>
              <div
                class="@container/code relative isolate flex min-h-[3.25rem] items-center justify-between gap-2 overflow-hidden rounded-control border border-[var(--cmp-cert-code-plate-border)] bg-[var(--cmp-cert-code-plate-bg)] p-[3px] ps-3.5"
              >
                <!-- 3px padding + 1px border = 4px inset, so «Копировать» keeps a concentric
                     radius: calc(var(--radius-control-token) - 4px), 44px tall inside 52px. -->
                <!-- A brief light over the code confirms what was copied. -->
                <span
                  v-if="copyFlash"
                  :key="copyFlash"
                  aria-hidden="true"
                  class="certificate-code-flash pointer-events-none absolute inset-0 -z-10"
                />
                <span
                  class="font-mono min-w-0 wrap-anywhere select-all text-body-lg font-semibold tracking-[0.02em] tabular-nums @max-[17.5rem]/code:text-body @max-[17.5rem]/code:tracking-normal"
                  :class="!isActiveVoucher ? 'line-through' : ''"
                >
                  {{ code }}
                </span>
                <div v-if="isActiveVoucher" class="flex shrink-0 items-center">
                  <button
                    type="button"
                    title="Копировать промокод"
                    class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[calc(var(--radius-control-token)-4px)] px-2.5 text-body font-medium transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--cmp-cert-stub-ink)_7%,transparent)] focus-visible:-outline-offset-2"
                    @click.stop="handleCopy"
                  >
                    <Check v-if="copied" class="animate-reme-mark size-4" aria-hidden="true" />
                    <Copy v-else class="size-4" aria-hidden="true" />
                    <!-- Both words keep the button's width; only the current one is read out. In a
                       narrow stub (320px phones, the two-column ticket on tablets) the code steps down
                       a size and the button keeps only its icon, so a generated code stays on one line (a long
                       static code may still wrap rather than overflow);
                       the word remains the button's accessible name. -->
                    <span class="grid @max-[21.5rem]/code:sr-only">
                      <span
                        class="certificate-copy-label col-start-1 row-start-1"
                        :class="{ 'opacity-0': copied }"
                        :aria-hidden="copied || undefined"
                        >Копировать</span
                      >
                      <span
                        class="certificate-copy-label col-start-1 row-start-1"
                        :class="{ 'opacity-0': !copied }"
                        :aria-hidden="!copied || undefined"
                        >Готово</span
                      >
                    </span>
                  </button>
                  <button
                    type="button"
                    :disabled="!artwork"
                    :aria-busy="savingImage || undefined"
                    :aria-label="saveLabel"
                    :title="saveLabel"
                    class="grid size-11 place-items-center rounded-[calc(var(--radius-control-token)-4px)] transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--cmp-cert-stub-ink)_7%,transparent)] focus-visible:-outline-offset-2"
                    @click.stop="saveImage"
                  >
                    <Download aria-hidden="true" class="size-[18px]" />
                  </button>
                </div>
              </div>
              <p class="sr-only" aria-live="polite">{{ copied ? 'Промокод скопирован' : '' }}</p>
              <p
                v-if="isActiveVoucher && effectiveDescription"
                class="text-body wrap-anywhere text-[var(--cmp-cert-stub-muted)]"
              >
                {{ typo(effectiveDescription) }}
              </p>
            </div>

            <div
              v-if="!isActiveVoucher || cookiesBlocked || canRemind"
              class="no-print space-y-2"
              :class="{
                'mt-1': isActiveVoucher && !cookiesBlocked,
                'mt-3 @3xl:mt-4': cookiesBlocked || !isActiveVoucher,
              }"
            >
              <p
                v-if="cookiesBlocked && isActiveVoucher"
                class="text-label text-[var(--cmp-cert-stub-muted)]"
              >
                Сохраните сертификат. Без cookie он доступен только до закрытия или обновления
                страницы.
              </p>
              <div
                v-else-if="canRemind && (isActiveVoucher || remindersOn)"
                class="flex items-center justify-center gap-2 text-data"
              >
                <span
                  role="status"
                  :class="
                    remindersOn
                      ? 'flex items-center gap-1.5 text-[var(--cmp-cert-stub-muted)]'
                      : 'sr-only'
                  "
                >
                  <template v-if="remindersOn">
                    <CheckCircle2 class="size-4 shrink-0" aria-hidden="true" />
                    Напоминание включено
                  </template>
                </span>
                <button
                  type="button"
                  class="campaign-text-link px-1 text-data text-balance text-[var(--cmp-cert-stub-ink)] aria-disabled:opacity-60"
                  :class="{ 'shrink-0': remindersOn }"
                  :aria-label="remindersOn ? 'Отменить напоминание' : undefined"
                  :aria-disabled="remindersBusy || undefined"
                  :aria-busy="remindersBusy || undefined"
                  @click.stop="setReminders(!remindersOn)"
                >
                  <PhoneCall v-if="!remindersOn" class="size-4 shrink-0" aria-hidden="true" />
                  <span>{{ remindersOn ? 'Отменить' : MARKETING_CONSENT }}</span>
                </button>
              </div>

              <!-- A secondary action is a link: the stub keeps one filled button. -->
              <div v-if="!isActiveVoucher" class="flex justify-center">
                <a
                  :href="CLINIC_PHONE.href"
                  class="campaign-text-link whitespace-nowrap tabular-nums text-[var(--cmp-cert-stub-ink)]"
                  @click.stop
                >
                  <Phone class="-ms-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>Позвонить: {{ CLINIC_PHONE.display }}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.voucher-seal {
  width: clamp(10rem, 42cqw, 17.5rem);
  right: -13%;
  bottom: -2.5rem;
  mask-image: linear-gradient(to right, transparent 5%, #000 56%);
  opacity: 0.29;
}
.certificate-face {
  background-image: linear-gradient(
    125deg,
    color-mix(in srgb, var(--cmp-accent) 9%, transparent),
    transparent 45%,
    color-mix(in srgb, var(--cmp-accent) 12%, transparent)
  );
}
.certificate-face::before {
  position: absolute;
  content: '';
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(
    95deg,
    var(--cmp-cert-face-accent),
    var(--reme-champagne) 24%,
    var(--cmp-cert-face-accent) 60%,
    var(--reme-champagne)
  );
  opacity: 0.78;
}

@keyframes certificate-draw {
  from {
    opacity: 0;
    transform: translateY(0.75rem);
  }
}

.certificate-arrive {
  animation: certificate-draw var(--duration-emphasis) var(--ease-out-standard) both;
}

@media (prefers-reduced-motion: reduce) {
  .certificate-arrive {
    animation: reme-fade-in var(--duration-base) linear both;
  }
}

/* As the certificate settles, one band of foil light crosses its face. */
@media (prefers-reduced-motion: no-preference) {
  @keyframes certificate-foil {
    from {
      transform: translateX(-120%) skewX(-16deg);
    }
    to {
      transform: translateX(320%) skewX(-16deg);
    }
  }

  .certificate-arrive .certificate-face::after {
    position: absolute;
    content: '';
    inset-block: 0;
    left: 0;
    z-index: -1;
    width: 40%;
    background: linear-gradient(
      100deg,
      transparent 15%,
      color-mix(in srgb, var(--reme-champagne) 30%, transparent) 50%,
      transparent 85%
    );
    pointer-events: none;
    animation: certificate-foil var(--duration-glint) var(--ease-out-standard) var(--duration-base)
      both;
  }
}

@keyframes certificate-code-flash {
  0% {
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

.certificate-code-flash {
  background: color-mix(in srgb, var(--cmp-accent) 18%, transparent);
  animation: certificate-code-flash var(--duration-emphasis) var(--ease-out-standard) both;
}

/* A photo keeps its edge on any stub: 10% ink on light paper, 10% white on the dark presets. */
.certificate-image {
  outline: 1px solid color-mix(in srgb, var(--cmp-cert-face-ink) 10%, transparent);
  outline-offset: -1px;
}

.certificate-copy-label {
  transition: opacity var(--duration-fast) var(--ease-out-standard);
}
</style>
