<script setup lang="ts">
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  X,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import type { EntitlementEffectiveStatus, FollowUpStatus } from '~~/shared/constants/domain'

interface LeadListItem {
  leadId: string
  opaqueId: string
  entitlementId: string
  campaignId: string
  campaignName: string
  campaignSlug: string
  customerName: string
  canonicalPhone: string
  phoneFormatted: string
  email: string
  messenger: string
  prizeNominal: string
  prizeTitle: string
  code: string
  codeMode: 'AUTO_GENERATED' | 'STATIC'
  status: EntitlementEffectiveStatus
  followUpStatus: FollowUpStatus
  staffNote: string
  issuedAtMsk: string
  expiresAtMsk: string
  redeemedAtMsk: string | null
  telegramStatus: 'SENT' | 'FAILED' | 'PENDING' | 'CANCELLED' | 'NONE'
  telegramError: string | null
  utmSource: string
  isErased: boolean
}

interface LeadsResponse {
  items: LeadListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  failedTelegramCount: number
}

interface CampaignOptionItem {
  id: string
  live: { name: string }
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Заявки и сертификаты — Re’Me Clinic',
})

const route = useRoute()

const mobileFiltersOpen = ref(false)
const search = ref(typeof route.query.search === 'string' ? route.query.search : '')
const debouncedSearch = ref(search.value)
const campaignId = ref(typeof route.query.campaignId === 'string' ? route.query.campaignId : 'ALL')
const statusFilter = ref(typeof route.query.status === 'string' ? route.query.status : 'ALL')
const followUpFilter = ref(
  typeof route.query.followUpStatus === 'string' ? route.query.followUpStatus : 'ALL'
)
const onlyTgFailed = ref(route.query.tg === 'failed' || route.query.tgFailed === '1')
const page = ref(1)
const pageSize = 20

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(search, (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = val.trim()
    page.value = 1
  }, 260)
})

watch([campaignId, statusFilter, followUpFilter, onlyTgFailed], () => {
  page.value = 1
})

const { data: campaignsRes } = await useFetch<{ campaigns: CampaignOptionItem[] }>(
  '/api/admin/campaigns',
  {
    headers: import.meta.server ? useRequestHeaders(['cookie']) : undefined,
  }
)

const queryParams = computed(() => ({
  search: debouncedSearch.value || undefined,
  campaignId: campaignId.value !== 'ALL' ? campaignId.value : undefined,
  status: statusFilter.value !== 'ALL' ? statusFilter.value : undefined,
  followUpStatus: followUpFilter.value !== 'ALL' ? followUpFilter.value : undefined,
  tgFailed: onlyTgFailed.value ? '1' : undefined,
  page: page.value,
  pageSize,
}))

const {
  data: leadsRes,
  pending: loading,
  error: leadsError,
  refresh: refreshLeads,
} = await useFetch<LeadsResponse>('/api/admin/leads', {
  query: queryParams,
  headers: import.meta.server ? useRequestHeaders(['cookie']) : undefined,
  watch: [queryParams],
})

const leads = computed(() => leadsRes.value?.items ?? [])
const total = computed(() => leadsRes.value?.total ?? 0)
const totalPages = computed(() => leadsRes.value?.totalPages ?? 1)
const failedTelegramCount = computed(() => leadsRes.value?.failedTelegramCount ?? 0)

const campaignOptions = computed(() => [
  { value: 'ALL', label: 'Все кампании' },
  ...(campaignsRes.value?.campaigns ?? []).map((c) => ({
    value: c.id,
    label: c.live.name,
  })),
])

const statusOptions = [
  { value: 'ALL', label: 'Все статусы кода' },
  { value: 'ISSUED', label: 'Действует' },
  { value: 'REDEEMED', label: 'Погашен' },
  { value: 'EXPIRED', label: 'Истёк' },
  { value: 'VOIDED', label: 'Аннулирован' },
]

const followUpOptions = [
  { value: 'ALL', label: 'Все этапы работы' },
  { value: 'NEW', label: 'Новая' },
  { value: 'CONTACTED', label: 'Связались' },
  { value: 'BOOKED', label: 'Записан' },
  { value: 'WON', label: 'Визит состоялся' },
  { value: 'LOST', label: 'Отказ' },
]

function buildExportUrl(ext: 'csv' | 'xlsx') {
  const params = new URLSearchParams()
  if (debouncedSearch.value) params.set('search', debouncedSearch.value)
  if (campaignId.value !== 'ALL') params.set('campaignId', campaignId.value)
  if (statusFilter.value !== 'ALL') params.set('status', statusFilter.value)
  if (followUpFilter.value !== 'ALL') params.set('followUpStatus', followUpFilter.value)
  if (onlyTgFailed.value) params.set('tgFailed', '1')
  const qs = params.toString()
  return `/api/admin/leads/export.${ext}${qs ? `?${qs}` : ''}`
}

function resetFilters() {
  search.value = ''
  debouncedSearch.value = ''
  campaignId.value = 'ALL'
  statusFilter.value = 'ALL'
  followUpFilter.value = 'ALL'
  onlyTgFailed.value = false
  page.value = 1
}

function statusMeta(status: EntitlementEffectiveStatus) {
  switch (status) {
    case 'ISSUED':
      return { label: 'Действует', tone: 'success' as const }
    case 'REDEEMED':
      return { label: 'Погашен', tone: 'neutral' as const }
    case 'EXPIRED':
      return { label: 'Истёк', tone: 'warning' as const }
    default:
      return { label: 'Аннулирован', tone: 'danger' as const }
  }
}

function followUpLabel(s: FollowUpStatus) {
  const map: Record<FollowUpStatus, string> = {
    NEW: 'Новая',
    CONTACTED: 'Связались',
    BOOKED: 'Записан',
    WON: 'Визит состоялся',
    LOST: 'Отказ',
  }
  return map[s]
}

function tgBadgeMeta(status: LeadListItem['telegramStatus']) {
  switch (status) {
    case 'SENT':
      return { label: 'Отправлено', tone: 'success' as const }
    case 'FAILED':
      return { label: 'Ошибка', tone: 'danger' as const }
    case 'PENDING':
      return { label: 'В очереди', tone: 'warning' as const }
    case 'CANCELLED':
      return { label: 'Отменено', tone: 'neutral' as const }
    default:
      return { label: '—', tone: 'neutral' as const }
  }
}

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <AdminShell active-section="leads" page-title="Заявки и сертификаты">
    <template #actions>
      <a
        :href="buildExportUrl('csv')"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-control md:min-h-9 border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-elevated"
      >
        <Download class="h-3.5 w-3.5" />
        <span>Экспорт CSV</span>
      </a>
      <a
        :href="buildExportUrl('xlsx')"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-control md:min-h-9 border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-elevated"
      >
        <FileSpreadsheet class="h-3.5 w-3.5 text-accent" />
        <span>Экспорт XLSX</span>
      </a>
    </template>

    <!-- Telegram Failure Banner -->
    <div
      v-if="failedTelegramCount > 0"
      class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-xs"
    >
      <div class="flex items-center gap-2 text-status-danger">
        <AlertTriangle class="h-4 w-4 shrink-0" />
        <span class="font-medium">
          Не доставлены Telegram-уведомления по {{ failedTelegramCount }} заявкам. Откройте карточку
          для ручного повтора.
        </span>
      </div>
      <UiButton
        size="sm"
        :variant="onlyTgFailed ? 'primary' : 'secondary'"
        @click="onlyTgFailed = !onlyTgFailed"
      >
        {{ onlyTgFailed ? 'Показать все заявки' : 'Только сбои Telegram' }}
      </UiButton>
    </div>

    <!-- Filters Toolbar -->
    <section aria-label="Фильтры заявок" class="border-y border-border py-3">
      <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:grid-cols-12">
        <div class="relative md:col-span-4">
          <Search
            aria-hidden="true"
            class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
          />
          <input
            v-model="search"
            type="search"
            aria-label="Поиск по имени, телефону, коду или подарку"
            placeholder="Имя, телефон, код или подарок…"
            class="h-11 w-full rounded-control md:h-9 border border-border-strong bg-surface pr-11 pl-8 text-base text-ink placeholder:text-ink-muted focus:border-focus focus:ring-2 focus:ring-focus/15 focus:outline-none md:text-[13px]"
          />
          <button
            v-if="search"
            type="button"
            aria-label="Очистить поиск"
            class="absolute top-1/2 right-0 inline-flex size-11 md:size-9 -translate-y-1/2 items-center justify-center rounded text-ink-muted hover:text-ink"
            @click="search = ''"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>

        <UiButton
          variant="secondary"
          size="sm"
          class="md:hidden"
          :aria-expanded="mobileFiltersOpen"
          aria-controls="lead-filters"
          @click="mobileFiltersOpen = !mobileFiltersOpen"
        >
          Фильтры
        </UiButton>
        <div
          id="lead-filters"
          class="col-span-2 min-w-0 gap-2 md:col-span-8 md:grid md:grid-cols-[1fr_1fr_1fr]"
          :class="mobileFiltersOpen ? 'grid' : 'hidden'"
        >
          <div class="min-w-0">
            <UiSelect
              v-model="campaignId"
              :options="campaignOptions"
              aria-label="Фильтр по кампании"
            />
          </div>

          <div class="min-w-0">
            <UiSelect
              v-model="statusFilter"
              :options="statusOptions"
              aria-label="Фильтр по статусу сертификата"
            />
          </div>

          <div class="min-w-0">
            <UiSelect
              v-model="followUpFilter"
              :options="followUpOptions"
              aria-label="Фильтр по этапу обработки"
            />
          </div>
        </div>
      </div>

      <div
        class="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
      >
        <span class="tabular-nums">Найдено заявок: {{ total }}</span>
        <div class="flex items-center gap-3">
          <label
            class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 select-none md:min-h-8"
          >
            <input
              v-model="onlyTgFailed"
              type="checkbox"
              class="h-4 w-4 rounded border-border-strong accent-accent"
            />
            <span>Только сбои Telegram</span>
          </label>
          <button
            v-if="
              search ||
              campaignId !== 'ALL' ||
              statusFilter !== 'ALL' ||
              followUpFilter !== 'ALL' ||
              onlyTgFailed
            "
            type="button"
            class="min-h-11 font-medium text-accent hover:underline md:min-h-8"
            @click="resetFilters"
          >
            Сбросить фильтры
          </button>
        </div>
      </div>
    </section>

    <!-- Loading Skeleton -->
    <div v-if="loading" class="mt-5 space-y-2.5">
      <div v-for="n in 5" :key="n" class="rounded-card border border-border bg-surface p-4">
        <UiSkeleton height-class="h-4" width-class="w-2/3" />
        <UiSkeleton class="mt-2" height-class="h-3" width-class="w-1/3" />
      </div>
    </div>

    <UiEmptyState v-else-if="leadsError" class="mt-5" title="Не удалось загрузить заявки">
      <template #action>
        <UiButton variant="secondary" @click="refreshLeads()">Повторить</UiButton>
      </template>
    </UiEmptyState>

    <!-- Empty State -->
    <div v-else-if="leads.length === 0" class="mt-5">
      <UiEmptyState
        title="Заявок по выбранным фильтрам нет"
        description="Измените параметры фильтра или дождитесь первых участий в активной акции."
      >
        <template #action>
          <UiButton variant="secondary" size="sm" @click="resetFilters">Сбросить фильтры</UiButton>
        </template>
      </UiEmptyState>
    </div>

    <!-- Desktop Semantic Table -->
    <template v-else>
      <div
        class="mt-5 hidden overflow-hidden rounded-card border border-border bg-surface md:block"
      >
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left">
            <thead>
              <tr class="border-b border-border bg-canvas text-xs font-medium text-ink-secondary">
                <th class="py-2.5 pr-3 pl-5 font-medium">Пациент</th>
                <th class="px-3 py-2.5 font-medium">Подарок и код</th>
                <th class="px-3 py-2.5 font-medium">Кампания</th>
                <th class="px-3 py-2.5 font-medium">Статус</th>
                <th class="px-3 py-2.5 font-medium">Этап / Telegram</th>
                <th class="py-2.5 pr-5 pl-3 text-right font-medium">Выдан (МСК)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-surface-subtle text-[13px]">
              <tr
                v-for="lead in leads"
                :key="lead.opaqueId"
                class="transition-colors hover:bg-canvas"
              >
                <td class="py-3 pr-3 pl-5">
                  <NuxtLink
                    :to="`/admin/leads/${lead.opaqueId}`"
                    class="block font-medium text-ink hover:text-accent hover:underline"
                  >
                    {{ lead.customerName }}
                  </NuxtLink>
                  <span class="text-xs text-ink-secondary tabular-nums">
                    {{ lead.phoneFormatted }}
                  </span>
                </td>
                <td class="px-3 py-3">
                  <p class="font-medium text-ink">{{ lead.prizeNominal }}</p>
                  <p class="font-mono text-[11.5px] text-ink-secondary">{{ lead.code }}</p>
                </td>
                <td class="px-3 py-3">
                  <p class="max-w-[200px] truncate text-xs font-medium text-ink">
                    {{ lead.campaignName }}
                  </p>
                  <p class="text-[11px] text-ink-secondary">
                    Источник: {{ lead.utmSource === 'direct' ? 'прямой переход' : lead.utmSource }}
                  </p>
                </td>
                <td class="px-3 py-3">
                  <UiBadge :tone="statusMeta(lead.status).tone" dot size="sm">
                    {{ statusMeta(lead.status).label }}
                  </UiBadge>
                  <p class="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
                    до {{ lead.expiresAtMsk.slice(0, 10) }}
                  </p>
                </td>
                <td class="px-3 py-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span
                      class="rounded bg-surface-elevated px-1.5 py-0.5 text-[11px] text-ink-secondary"
                    >
                      {{ followUpLabel(lead.followUpStatus) }}
                    </span>
                    <UiBadge
                      v-if="lead.telegramStatus !== 'NONE'"
                      :tone="tgBadgeMeta(lead.telegramStatus).tone"
                      size="sm"
                    >
                      TG: {{ tgBadgeMeta(lead.telegramStatus).label }}
                    </UiBadge>
                  </div>
                </td>
                <td class="py-3 pr-5 pl-3 text-right text-xs text-ink-secondary tabular-nums">
                  <span>{{ lead.issuedAtMsk }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Mobile Card Stack -->
      <div class="mt-4 space-y-3 md:hidden">
        <NuxtLink
          v-for="lead in leads"
          :key="lead.opaqueId"
          :to="`/admin/leads/${lead.opaqueId}`"
          class="block rounded-card border border-border bg-surface p-4"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-ink">{{ lead.customerName }}</p>
              <p class="mt-0.5 text-xs text-ink-secondary tabular-nums">
                {{ lead.phoneFormatted }}
              </p>
            </div>
            <UiBadge :tone="statusMeta(lead.status).tone" dot size="sm">
              {{ statusMeta(lead.status).label }}
            </UiBadge>
          </div>
          <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="font-medium text-ink">
              {{ lead.prizeNominal }} · <span class="font-mono">{{ lead.code }}</span>
            </span>
            <span class="text-[11px] text-ink-secondary tabular-nums">{{ lead.issuedAtMsk }}</span>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-1.5">
            <span class="rounded bg-surface-elevated px-1.5 py-0.5 text-[11px] text-ink-secondary">
              {{ lead.campaignName }}
            </span>
            <UiBadge v-if="lead.telegramStatus === 'FAILED'" tone="danger" size="sm">
              Сбой Telegram
            </UiBadge>
          </div>
        </NuxtLink>
      </div>

      <!-- Pagination -->
      <div
        v-if="totalPages > 1"
        class="mt-5 flex items-center justify-between rounded-card border border-border bg-surface px-4 py-3 text-xs"
      >
        <span class="text-ink-secondary tabular-nums">
          Страница {{ page }} из {{ totalPages }} (всего {{ total }})
        </span>
        <div class="flex items-center gap-2">
          <UiButton
            variant="secondary"
            size="sm"
            :disabled="page <= 1"
            @click="page = Math.max(1, page - 1)"
          >
            <ChevronLeft class="h-3.5 w-3.5" />
            <span>Назад</span>
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            :disabled="page >= totalPages"
            @click="page = Math.min(totalPages, page + 1)"
          >
            <span>Вперёд</span>
            <ChevronRight class="h-3.5 w-3.5" />
          </UiButton>
        </div>
      </div>
    </template>
  </AdminShell>
</template>
