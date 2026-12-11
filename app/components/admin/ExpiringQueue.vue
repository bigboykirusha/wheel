<script setup lang="ts">
import { ChevronDown, ChevronUp, Phone } from '@lucide/vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import type { FollowUpStatus } from '~~/shared/constants/domain'
import { FOLLOW_UP_OUTCOME_LABELS } from '~~/shared/domain/follow-up'
import { formatDaysRu } from '~~/shared/domain/msk'
import { typo } from '~~/shared/domain/typography'
import type { FollowUpOutcome } from '~~/shared/schemas/admin'

interface ExpiringItem {
  leadOpaqueId: string
  campaignName: string
  customerName: string
  phoneFormatted: string
  phoneHref: string
  prizeNominal: string
  prizeTitle: string
  expiresAtLabel: string
  daysLeft: number
  followUpStatus: FollowUpStatus
  lastNote: string
}

interface ExpiringResponse {
  windowDays: number
  /** Leads reception may call. */
  count: number
  /** Leads in the window without a usable advertising consent: counted, never listed. */
  withoutConsent: number
  items: ExpiringItem[]
}

const toast = useToast()
const panelId = useId()
const open = ref(false)

// The count is safe to show at once; the list with phone numbers loads only when opened.
const { data: summary } = await useFetch<ExpiringResponse>('/api/admin/followups/expiring', {
  query: { summary: '1' },
  default: () => ({ windowDays: 7, count: 0, withoutConsent: 0, items: [] }),
})

const items = ref<ExpiringItem[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const savingId = ref<string | null>(null)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    const res = await $fetch<ExpiringResponse>('/api/admin/followups/expiring')
    items.value = res.items
    summary.value = { ...res, items: [] }
  } catch (err) {
    loadError.value = extractApiErrorMessage(err, 'Сервер не ответил.')
  } finally {
    loading.value = false
  }
}

async function toggle() {
  open.value = !open.value
  if (open.value) await load()
}

const OUTCOMES: FollowUpOutcome[] = ['BOOKED', 'CONTACTED', 'NO_ANSWER', 'LOST']
/** «Отказ» takes the patient out of the list: it asks once more before it does. */
const confirmingLost = ref<string | null>(null)

function outcomeLabel(item: ExpiringItem, outcome: FollowUpOutcome) {
  return outcome === 'LOST' && confirmingLost.value === item.leadOpaqueId
    ? 'Точно отказ?'
    : FOLLOW_UP_OUTCOME_LABELS[outcome]
}

async function record(item: ExpiringItem, outcome: FollowUpOutcome) {
  if (outcome === 'LOST' && confirmingLost.value !== item.leadOpaqueId) {
    confirmingLost.value = item.leadOpaqueId
    return
  }
  confirmingLost.value = null
  savingId.value = item.leadOpaqueId
  try {
    const res = await $fetch<{ followUpStatus: FollowUpStatus; lastNote: string }>(
      `/api/admin/followups/${encodeURIComponent(item.leadOpaqueId)}`,
      { method: 'POST', body: { outcome } }
    )
    if (outcome === 'BOOKED' || outcome === 'LOST') {
      items.value = items.value.filter((i) => i.leadOpaqueId !== item.leadOpaqueId)
      if (summary.value) summary.value.count = Math.max(0, summary.value.count - 1)
    } else {
      item.followUpStatus = res.followUpStatus
      item.lastNote = res.lastNote
    }
    toast.success(FOLLOW_UP_OUTCOME_LABELS[outcome], item.customerName)
  } catch (err) {
    toast.error('Не удалось сохранить', extractApiErrorMessage(err, 'Попробуйте ещё раз.'))
  } finally {
    savingId.value = null
  }
}

function daysLeftLabel(days: number) {
  if (days <= 0) return 'сгорает сегодня'
  if (days === 1) return 'сгорает завтра'
  return `через ${formatDaysRu(days)}`
}
</script>

<template>
  <section class="border-y border-border">
    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-focus"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="toggle"
    >
      <span class="min-w-0 text-body font-semibold text-ink">
        Сгорают за {{ formatDaysRu(summary?.windowDays ?? 7) }}
        <span class="ms-1 font-normal text-ink-secondary tabular-nums">{{
          summary?.count ?? 0
        }}</span>
      </span>
      <ChevronUp v-if="open" aria-hidden="true" class="size-4 shrink-0 text-ink-secondary" />
      <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0 text-ink-secondary" />
    </button>

    <div v-if="open" :id="panelId" class="pb-4">
      <p class="text-label text-pretty text-ink-secondary">
        {{
          typo(
            'Подарки без визита, которые скоро сгорят. Здесь только те, кто разрешил звонки в согласии на рекламу.'
          )
        }}
      </p>

      <div
        v-if="loading && items.length === 0"
        role="status"
        aria-label="Загружаем список"
        class="mt-4 space-y-5"
      >
        <div v-for="n in 2" :key="n" class="space-y-2">
          <UiSkeleton height-class="h-4" width-class="w-3/4" />
          <UiSkeleton height-class="h-3" width-class="w-1/2" />
          <UiSkeleton
            height-class="h-9"
            width-class="w-64 max-w-full"
            rounded-class="rounded-control"
          />
        </div>
      </div>
      <div
        v-else-if="loadError"
        role="alert"
        class="mt-4 flex flex-wrap items-center justify-between gap-3"
      >
        <p class="text-body text-status-danger">Список не загрузился. {{ loadError }}</p>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="load">
          Повторить
        </UiButton>
      </div>
      <p v-else-if="items.length === 0" class="mt-4 text-body text-ink-secondary">
        Звонить пока некому.
      </p>

      <ul v-else class="mt-4 divide-y divide-border">
        <li
          v-for="item in items"
          :key="item.leadOpaqueId"
          class="grid gap-2 py-4 first:pt-0 last:pb-0"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p class="min-w-0 text-body font-medium text-pretty wrap-anywhere text-ink">
              {{ item.customerName }} ·
              <span class="whitespace-nowrap tabular-nums">{{ item.prizeNominal }}</span>
            </p>
            <p
              class="text-label font-medium tabular-nums"
              :class="item.daysLeft <= 1 ? 'text-status-danger' : 'text-ink-secondary'"
            >
              {{ item.expiresAtLabel }} · {{ daysLeftLabel(item.daysLeft) }}
            </p>
          </div>
          <p class="text-label text-pretty wrap-anywhere text-ink-secondary">
            {{ item.campaignName }}
          </p>
          <p v-if="item.lastNote" class="text-label text-pretty wrap-anywhere text-ink-secondary">
            {{ item.lastNote }}
          </p>

          <a
            :href="item.phoneHref"
            class="inline-flex min-h-11 w-fit items-center gap-2 rounded-control text-body font-medium text-ink tabular-nums underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
          >
            <Phone aria-hidden="true" class="size-4 text-ink-muted" />
            {{ item.phoneFormatted }}
          </a>
          <div
            class="flex flex-wrap gap-2"
            role="group"
            :aria-label="`Итог звонка: ${item.customerName}`"
          >
            <UiButton
              v-for="outcome in OUTCOMES"
              :key="outcome"
              size="sm"
              :variant="
                outcome === 'LOST' && confirmingLost === item.leadOpaqueId ? 'danger' : 'secondary'
              "
              :disabled="savingId === item.leadOpaqueId"
              @click="record(item, outcome)"
            >
              {{ outcomeLabel(item, outcome) }}
            </UiButton>
          </div>
        </li>
      </ul>
      <p
        v-if="!loading && !loadError && summary && summary.withoutConsent > 0"
        class="mt-4 border-t border-border pt-4 text-label text-pretty text-ink-secondary"
      >
        Ещё {{ summary.withoutConsent }} без согласия на звонки: им подарок напомнит сам сертификат.
      </p>
    </div>
  </section>
</template>
