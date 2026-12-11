<script setup lang="ts">
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Receipt } from '@lucide/vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { prizeRest, type RedeemLookupItem } from '~/utils/redeem'
import { formatPrizeHeading, formatRuNumber } from '~~/shared/constants/presets'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'

const props = withDefaults(
  defineProps<{
    item: RedeemLookupItem
    /** A past certificate in the collapsed list: what happened to it, without the checklist. */
    compact?: boolean
    /** The redeem button is the screen's one primary only when a single certificate can be given. */
    primary?: boolean
    /** A newer search is running: the card is from the previous query and cannot be acted on. */
    stale?: boolean
    showLeadLink?: boolean
    /** Redeems the certificate; resolves to an error message, or null once it is redeemed. */
    redeem?: (item: RedeemLookupItem, note: string) => Promise<string | null>
  }>(),
  {
    compact: false,
    primary: true,
    stale: false,
    showLeadLink: false,
    redeem: undefined,
  }
)

const uid = useId()
const headingId = `redeem-card-${uid}`
const promptId = `redeem-confirm-${uid}`

const confirming = ref(false)
const note = ref('')
const pending = ref(false)
const error = ref<string | null>(null)

const root = ref<HTMLElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const trigger = ref<{ $el: HTMLElement } | null>(null)
const confirmGroup = ref<HTMLElement | null>(null)

const status = computed(() =>
  formatEntitlementStatusRu(props.item.status, {
    redeemedLabel: 'Погашен',
    expiredLabel: 'Истёк срок',
  })
)
const rest = computed(() => prizeRest(props.item.prizeNominal, props.item.prizeTitle))
const canRedeem = computed(() => props.item.status === 'ISSUED' && Boolean(props.redeem))

/**
 * After the outcome, focus lands on the card's heading, but only if it was still in the card (or
 * lost to <body>): a receptionist already typing the next code keeps the search field.
 */
function focusHeadingIfFree() {
  const active = document.activeElement
  if (!active || active === document.body || root.value?.contains(active)) heading.value?.focus()
}

async function startConfirm() {
  error.value = null
  note.value = ''
  confirming.value = true
  await nextTick()
  confirmGroup.value?.focus()
}

async function cancelConfirm() {
  if (pending.value) return
  confirming.value = false
  await nextTick()
  trigger.value?.$el.focus()
}

async function confirm() {
  if (!props.redeem || pending.value || props.stale) return
  pending.value = true
  error.value = null
  try {
    error.value = await props.redeem(props.item, note.value.trim())
  } finally {
    pending.value = false
  }
  if (!error.value || props.item.status !== 'ISSUED') {
    confirming.value = false
    await nextTick()
    focusHeadingIfFree()
  }
}

// A certificate redeemed elsewhere while the prompt is open: the prompt has nothing to confirm.
watch(
  () => props.item.status,
  (next) => {
    if (next !== 'ISSUED' && confirming.value && !pending.value) {
      confirming.value = false
      void nextTick(focusHeadingIfFree)
    }
  }
)
</script>

<template>
  <article
    ref="root"
    class="rounded-card border bg-surface p-4 sm:p-5"
    :class="[
      item.status === 'REDEEMED' && !compact ? 'border-status-success-border' : 'border-border',
      stale ? 'opacity-60' : '',
    ]"
    :aria-busy="stale || undefined"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <UiBadge :tone="status.tone" dot :size="compact ? 'sm' : 'md'">{{ status.label }}</UiBadge>
      <span class="flex min-w-0 items-center gap-2">
        <UiBadge v-if="item.codeMode === 'STATIC'" tone="neutral" size="sm">Общий код</UiBadge>
        <span
          class="font-mono text-label font-semibold wrap-anywhere text-ink-secondary tabular-nums"
        >
          {{ item.code }}
        </span>
      </span>
    </div>

    <h3
      :id="headingId"
      ref="heading"
      tabindex="-1"
      class="mt-3 scroll-mt-20 rounded-sm text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <template v-if="compact">
        <span class="block text-body font-medium text-pretty">
          {{ formatPrizeHeading(item.prizeNominal, item.prizeTitle) }}
        </span>
      </template>
      <template v-else>
        <span class="block text-title font-semibold tabular-nums">{{ item.prizeNominal }}</span>
        <span v-if="rest" class="mt-1 block text-body text-pretty text-ink-secondary">
          {{ rest }}
        </span>
      </template>
    </h3>

    <!-- Name and phone on their own lines: a long three-part name never splits the phone. -->
    <p class="text-ink" :class="compact ? 'mt-1 text-label' : 'mt-3 text-body'">
      <span class="block font-medium text-pretty wrap-anywhere">{{ item.customerName }}</span>
      <span class="block text-ink-secondary tabular-nums">{{ item.phoneFormatted }}</span>
    </p>

    <!-- What the administrator checks before pressing the button. -->
    <ul
      v-if="!compact"
      class="mt-4 space-y-1 border-t border-border pt-4 text-body text-ink-secondary"
    >
      <li class="flex items-start gap-2 tabular-nums">
        <CalendarClock aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-ink-muted" />
        <span>До {{ item.expiresAtMsk }}</span>
      </li>
      <!-- The one condition checked by hand at the till gets its own, heavier line. -->
      <li v-if="item.minCheckRub" class="flex items-start gap-2 font-medium text-ink tabular-nums">
        <Receipt aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-ink-muted" />
        <span>Чек от {{ formatRuNumber(item.minCheckRub) }} ₽</span>
      </li>
      <li class="text-pretty">
        {{ item.minAge }}+ · {{ item.singleUse ? 'однократно' : 'многократно' }} ·
        {{ item.nonStackable ? 'не суммируется с акциями' : 'суммируется с акциями' }}
      </li>
      <li class="text-pretty">Услуги: {{ item.eligibleServices }}</li>
      <li v-if="item.staffNote" class="text-pretty text-ink">
        Заметка клиники: {{ item.staffNote }}
      </li>
      <li class="text-label text-pretty">{{ item.campaignName }}</li>
    </ul>
    <p v-else class="mt-1 text-label text-pretty text-ink-secondary">{{ item.campaignName }}</p>

    <!-- The outcome in words, in place: status is colour, icon and a Russian word. -->
    <p
      role="status"
      class="flex items-start gap-1.5"
      :class="[
        item.status === 'ISSUED' ? 'sr-only' : '',
        compact ? 'mt-2 text-label' : 'mt-4 text-body font-medium',
        item.status === 'REDEEMED'
          ? compact
            ? 'text-ink-secondary'
            : 'text-status-success'
          : item.status === 'EXPIRED'
            ? 'text-status-warning'
            : 'text-status-danger',
      ]"
    >
      <template v-if="item.status === 'REDEEMED'">
        <CheckCircle2
          aria-hidden="true"
          class="mt-0.5 shrink-0"
          :class="compact ? 'size-3.5' : 'animate-reme-mark size-4'"
        />
        <span class="tabular-nums">
          Погашен {{ item.redeemedAtMsk ?? 'только что' }}
          <template v-if="item.redeemedBy"> ({{ item.redeemedBy }})</template>
          <template v-if="compact && item.redemptionNote"> · «{{ item.redemptionNote }}»</template>
        </span>
      </template>
      <template v-else-if="item.status === 'EXPIRED'">
        <Clock
          aria-hidden="true"
          class="mt-0.5 shrink-0"
          :class="compact ? 'size-3.5' : 'size-4'"
        />
        <span class="tabular-nums">
          Срок истёк {{ item.expiresAtMsk }}.
          {{ compact ? 'Продлить может администратор.' : 'Погасить нельзя.' }}
        </span>
      </template>
      <template v-else-if="item.status === 'VOIDED'">
        <AlertTriangle
          aria-hidden="true"
          class="mt-0.5 shrink-0"
          :class="compact ? 'size-3.5' : 'size-4'"
        />
        <span>Аннулирован{{ item.voidReason ? `: ${item.voidReason}` : '' }}</span>
      </template>
    </p>

    <p v-if="error" role="alert" class="mt-4 text-body font-medium text-pretty text-status-danger">
      {{ error }}
    </p>

    <!-- Two steps in place of a dialog: the card already shows everything the dialog repeated. -->
    <div
      v-if="confirming && item.status === 'ISSUED'"
      ref="confirmGroup"
      role="group"
      tabindex="-1"
      :aria-labelledby="promptId"
      class="mt-4 border-t border-border pt-4 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
      @keydown.esc.stop="cancelConfirm"
    >
      <p :id="promptId" class="text-body font-semibold text-ink">
        Погасить <span class="font-mono tabular-nums">{{ item.code }}</span>?
      </p>
      <p class="mt-1 text-label text-pretty text-ink-secondary">
        Отменить погашение сможет администратор.
      </p>
      <UiTextarea
        v-model="note"
        class="mt-3"
        label="Заметка для коллег"
        optional-label="необязательно"
        placeholder="Например, номер чека SQNS"
        :rows="2"
        :maxlength="400"
        :disabled="pending"
      />
      <div class="mt-4 flex flex-wrap items-center gap-2 sm:flex-row-reverse sm:justify-start">
        <UiButton
          variant="primary"
          size="lg"
          class="max-sm:w-full"
          :loading="pending"
          :disabled="stale"
          @click="confirm"
        >
          Подтвердить
        </UiButton>
        <UiButton variant="ghost" size="lg" class="max-sm:w-full" @click="cancelConfirm">
          Отмена
        </UiButton>
      </div>
    </div>

    <div
      v-else-if="canRedeem || showLeadLink"
      class="flex flex-wrap items-center gap-2"
      :class="compact ? 'mt-1' : 'mt-4 sm:flex-row-reverse sm:justify-start'"
    >
      <UiButton
        v-if="canRedeem"
        ref="trigger"
        :variant="primary ? 'primary' : 'secondary'"
        size="lg"
        class="max-sm:w-full"
        :disabled="stale"
        @click="startConfirm"
      >
        Погасить подарок
      </UiButton>
      <UiButton
        v-if="showLeadLink"
        variant="ghost"
        :size="compact ? 'sm' : 'md'"
        :to="`/admin/leads/${item.leadOpaqueId}`"
        :class="compact ? '-ms-3' : ''"
      >
        Карточка заявки
      </UiButton>
    </div>
  </article>
</template>
