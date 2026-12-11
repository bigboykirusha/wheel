<script setup lang="ts">
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  SearchX,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import type { EntitlementEffectiveStatus, FollowUpStatus } from '~~/shared/constants/domain'
import { placementName } from '~~/shared/constants/placements'
import { formatTelegramDeliveryStatusRu } from '~~/shared/domain/audit-labels'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'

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
  scrollToTop: (_to, from) => from.name !== 'admin-leads-opaqueId',
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Заявки и сертификаты — Re’Me Clinic',
})

const route = useRoute()

const returnQueue = useLeadQueueReturn()
const saved =
  !Object.keys(route.query).length || route.fullPath === returnQueue.value?.sourcePath
    ? returnQueue.value
    : null
returnQueue.value = null
const mobileFiltersOpen = ref(saved?.filtersOpen ?? false)
const search = ref(
  saved?.search ?? (typeof route.query.search === 'string' ? route.query.search : '')
)
const debouncedSearch = ref(search.value)
const campaignId = ref(
  saved?.campaignId ?? (typeof route.query.campaignId === 'string' ? route.query.campaignId : 'ALL')
)
const statusFilter = ref(
  saved?.status ?? (typeof route.query.status === 'string' ? route.query.status : 'ALL')
)
const followUpFilter = ref(
  saved?.followUp ??
    (typeof route.query.followUpStatus === 'string' ? route.query.followUpStatus : 'ALL')
)
const onlyTgFailed = ref(
  saved?.onlyTgFailed ?? (route.query.tg === 'failed' || route.query.tgFailed === '1')
)
const page = ref(saved?.page ?? 1)
onBeforeRouteLeave((to) => {
  if (to.name !== 'admin-leads-opaqueId') return
  returnQueue.value = {
    sourcePath: route.fullPath,
    search: search.value,
    campaignId: campaignId.value,
    status: statusFilter.value,
    followUp: followUpFilter.value,
    onlyTgFailed: onlyTgFailed.value,
    page: page.value,
    filtersOpen: mobileFiltersOpen.value,
    scrollY: window.scrollY,
  }
})
onMounted(() => {
  requestAnimationFrame(() => window.scrollTo({ top: saved?.scrollY ?? 0, behavior: 'instant' }))
})
const pageSize = 20

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(search, (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = val.trim()
    page.value = 1
  }, 260)
})

watch(
  () => route.query,
  (q) => {
    const nextSearch = typeof q.search === 'string' ? q.search : ''
    if (nextSearch !== search.value) {
      search.value = nextSearch
      debouncedSearch.value = nextSearch.trim()
    }
    campaignId.value = typeof q.campaignId === 'string' ? q.campaignId : 'ALL'
    statusFilter.value = typeof q.status === 'string' ? q.status : 'ALL'
    followUpFilter.value = typeof q.followUpStatus === 'string' ? q.followUpStatus : 'ALL'
    onlyTgFailed.value = q.tg === 'failed' || q.tgFailed === '1'
  }
)

watch([campaignId, statusFilter, followUpFilter, onlyTgFailed], () => {
  page.value = 1
})

const { data: campaignsRes } = await useFetch<{ campaigns: CampaignOptionItem[] }>(
  '/api/admin/campaigns',
  {
    headers: import.meta.server
      ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
      : undefined,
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
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
  watch: [queryParams],
})

const leads = computed(() => leadsRes.value?.items ?? [])
const total = computed(() => leadsRes.value?.total ?? 0)
const totalPages = computed(() => leadsRes.value?.totalPages ?? 1)
watch(
  leadsRes,
  (result) => {
    if (result && result.page === page.value && page.value > Math.max(1, result.totalPages)) {
      page.value = Math.max(1, result.totalPages)
    }
  },
  { immediate: true }
)
const failedTelegramCount = computed(() => leadsRes.value?.failedTelegramCount ?? 0)

const campaignOptions = computed(() => [
  { value: 'ALL', label: 'Все акции' },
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

const hasActiveFilters = computed(
  () =>
    Boolean(search.value) ||
    campaignId.value !== 'ALL' ||
    statusFilter.value !== 'ALL' ||
    followUpFilter.value !== 'ALL' ||
    onlyTgFailed.value
)

function resetFilters() {
  search.value = ''
  debouncedSearch.value = ''
  campaignId.value = 'ALL'
  statusFilter.value = 'ALL'
  followUpFilter.value = 'ALL'
  onlyTgFailed.value = false
  page.value = 1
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

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <AdminShell active-section="leads" page-title="Заявки и сертификаты">
    <template #actions>
      <UiButton variant="secondary" size="sm" :href="buildExportUrl('csv')" external>
        <Download aria-hidden="true" class="size-4" />
        <span>Экспорт CSV</span>
      </UiButton>
      <UiButton variant="secondary" size="sm" :href="buildExportUrl('xlsx')" external>
        <FileSpreadsheet aria-hidden="true" class="size-4 text-accent" />
        <span>Экспорт XLSX</span>
      </UiButton>
    </template>

    <!-- Telegram Failure Banner -->
    <div
      v-if="failedTelegramCount > 0"
      class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body"
    >
      <div class="flex items-center gap-2 text-status-danger">
        <AlertTriangle aria-hidden="true" class="size-4 shrink-0" />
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
      <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 lg:grid-cols-12">
        <UiInput
          v-model="search"
          type="search"
          aria-label="Поиск по имени, телефону, коду или подарку"
          placeholder="Имя, телефон или код"
          class="lg:col-span-4"
        />

        <UiButton
          variant="secondary"
          size="sm"
          class="lg:hidden"
          :aria-expanded="mobileFiltersOpen"
          aria-controls="lead-filters"
          @click="mobileFiltersOpen = !mobileFiltersOpen"
        >
          Фильтры
        </UiButton>
        <div
          id="lead-filters"
          class="col-span-2 min-w-0 gap-2 lg:col-span-8 lg:grid lg:grid-cols-3"
          :class="mobileFiltersOpen ? 'grid' : 'hidden'"
        >
          <div class="min-w-0">
            <UiSelect
              v-model="campaignId"
              :options="campaignOptions"
              aria-label="Фильтр по акции"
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

          <!-- On phones the Telegram filter lives with the other filters. -->
          <UiCheckbox v-model="onlyTgFailed" compact class="lg:hidden">
            Только сбои Telegram
          </UiCheckbox>
        </div>
      </div>

      <div
        class="mt-2 flex flex-wrap items-center justify-between gap-2 text-label text-ink-secondary"
      >
        <span v-if="!leadsError" class="tabular-nums">Найдено заявок: {{ total }}</span>
        <span v-else />
        <div class="flex items-center gap-3">
          <UiCheckbox v-model="onlyTgFailed" compact class="max-lg:hidden">
            Только сбои Telegram
          </UiCheckbox>
          <button
            v-if="hasActiveFilters"
            type="button"
            class="min-h-11 font-medium text-accent dense:min-h-9 hover:underline"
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

    <UiEmptyState
      v-else-if="leadsError"
      class="mt-5"
      tone="danger"
      title="Не удалось загрузить заявки"
      description="Проверьте соединение и попробуйте ещё раз."
    >
      <template #action>
        <UiButton variant="secondary" size="sm" @click="refreshLeads()">Повторить</UiButton>
      </template>
    </UiEmptyState>

    <!-- Empty State -->
    <div v-else-if="leads.length === 0" class="mt-5">
      <UiEmptyState
        :icon="hasActiveFilters ? SearchX : undefined"
        :title="hasActiveFilters ? 'Заявок по выбранным фильтрам нет' : 'Заявок пока нет'"
        :description="
          hasActiveFilters
            ? 'Измените поиск или сбросьте фильтры.'
            : 'Они появятся здесь, как только пациенты примут участие в активной акции.'
        "
      >
        <template v-if="hasActiveFilters" #action>
          <UiButton variant="secondary" size="sm" @click="resetFilters">Сбросить фильтры</UiButton>
        </template>
      </UiEmptyState>
    </div>

    <!-- Desktop Semantic Table -->
    <template v-else>
      <div
        class="mt-5 hidden overflow-hidden rounded-card border border-border bg-surface lg:block"
      >
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left">
            <thead>
              <tr
                class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
              >
                <th class="py-2.5 pr-3 pl-5 font-medium">Пациент</th>
                <th class="px-3 py-2.5 font-medium">Подарок и код</th>
                <th class="px-3 py-2.5 font-medium">Акция</th>
                <th class="px-3 py-2.5 font-medium">Статус</th>
                <th class="px-3 py-2.5 font-medium">Этап / Telegram</th>
                <th class="py-2.5 pr-5 pl-3 text-right font-medium">Выдан</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-surface-subtle text-data">
              <tr
                v-for="lead in leads"
                :key="lead.opaqueId"
                class="transition-colors hover:bg-canvas"
              >
                <td class="max-w-64 py-3 pr-3 pl-5">
                  <NuxtLink
                    :to="`/admin/leads/${lead.opaqueId}`"
                    class="block font-medium wrap-anywhere text-ink hover:text-accent hover:underline"
                  >
                    {{ lead.customerName }}
                  </NuxtLink>
                  <span class="text-label text-ink-secondary tabular-nums">
                    {{ lead.phoneFormatted }}
                  </span>
                </td>
                <td class="min-w-36 px-3 py-3">
                  <p class="font-medium text-pretty text-ink">{{ lead.prizeNominal }}</p>
                  <p class="font-mono text-label whitespace-nowrap text-ink-secondary">
                    {{ lead.code }}
                  </p>
                </td>
                <td class="px-3 py-3">
                  <p class="line-clamp-2 max-w-80 text-pretty text-ink" :title="lead.campaignName">
                    {{ lead.campaignName }}
                  </p>
                  <p class="max-w-80 text-label wrap-anywhere text-ink-secondary">
                    Источник: {{ placementName(lead.utmSource) }}
                  </p>
                </td>
                <td class="px-3 py-3 whitespace-nowrap">
                  <UiBadge :tone="formatEntitlementStatusRu(lead.status).tone" dot size="sm">
                    {{ formatEntitlementStatusRu(lead.status).label }}
                  </UiBadge>
                  <p class="mt-1 text-label text-ink-secondary tabular-nums">
                    до {{ lead.expiresAtMsk.slice(0, 10) }}
                  </p>
                </td>
                <td class="px-3 py-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-label text-ink-secondary">
                      {{ followUpLabel(lead.followUpStatus) }}
                    </span>
                    <UiBadge
                      v-if="lead.telegramStatus !== 'NONE'"
                      :tone="formatTelegramDeliveryStatusRu(lead.telegramStatus).tone"
                      size="sm"
                    >
                      TG: {{ formatTelegramDeliveryStatusRu(lead.telegramStatus).label }}
                    </UiBadge>
                  </div>
                </td>
                <td
                  class="py-3 pr-5 pl-3 text-right text-label whitespace-nowrap text-ink-secondary tabular-nums"
                >
                  <span>{{ lead.issuedAtMsk }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Mobile Card Stack -->
      <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:hidden">
        <NuxtLink
          v-for="lead in leads"
          :key="lead.opaqueId"
          :to="`/admin/leads/${lead.opaqueId}`"
          class="block rounded-card border border-border bg-surface p-4"
        >
          <!-- Same order as the table row: who, status; what and code; where from and when. -->
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-body-lg font-semibold wrap-anywhere text-ink">
                {{ lead.customerName }}
              </p>
              <p class="mt-0.5 text-label text-ink-secondary tabular-nums">
                {{ lead.phoneFormatted }}
              </p>
            </div>
            <UiBadge :tone="formatEntitlementStatusRu(lead.status).tone" dot size="sm">{{
              formatEntitlementStatusRu(lead.status).label
            }}</UiBadge>
          </div>
          <p class="mt-3 font-medium wrap-anywhere text-ink">
            {{ lead.prizeNominal }}
            <span class="font-mono text-label font-normal text-ink-secondary">{{ lead.code }}</span>
          </p>
          <p class="mt-1 text-label text-pretty text-ink-secondary">
            {{ lead.campaignName }}
          </p>
          <div
            class="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-label text-ink-secondary"
          >
            <span>
              {{ followUpLabel(lead.followUpStatus) }}
              <span v-if="lead.telegramStatus === 'FAILED'" class="text-status-danger">
                · сбой Telegram</span
              >
            </span>
            <span class="tabular-nums">{{ lead.issuedAtMsk }}</span>
          </div>
        </NuxtLink>
      </div>

      <!-- Pagination -->
      <div
        v-if="totalPages > 1"
        class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-label"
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
            <ChevronLeft aria-hidden="true" class="size-4" />
            <span>Назад</span>
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            :disabled="page >= totalPages"
            @click="page = Math.min(totalPages, page + 1)"
          >
            <span>Вперёд</span>
            <ChevronRight aria-hidden="true" class="size-4" />
          </UiButton>
        </div>
      </div>
    </template>
  </AdminShell>
</template>
