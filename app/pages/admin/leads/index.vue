<script setup lang="ts">
import ListPagination from '~/components/admin/ListPagination.vue'
import { useToast } from '~/composables/useToast'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { formatMskDateYmd } from '~~/shared/domain/msk'
import {
  AlertTriangle,
  ChevronDown,
  Download,
  FileSpreadsheet,
  SearchX,
  SlidersHorizontal,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import type { LeadListItemDTO } from '~~/shared/schemas/admin'
import { FOLLOW_UP_STATUSES } from '~~/shared/constants/domain'
import { FOLLOW_UP_STATUS_LABELS } from '~~/shared/domain/follow-up'
import { placementName } from '~~/shared/constants/placements'
import { formatTelegramDeliveryStatusRu } from '~~/shared/domain/audit-labels'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'

interface LeadsResponse {
  items: LeadListItemDTO[]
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

watch(search, (val, _, onCleanup) => {
  const searchTimer = setTimeout(() => {
    debouncedSearch.value = val.trim()
    page.value = 1
  }, 260)
  onCleanup(() => clearTimeout(searchTimer))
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
  '/api/admin/campaigns/options',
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
  status: leadsStatus,
  error: leadsError,
  refresh: refreshLeads,
} = await useFetch<LeadsResponse>('/api/admin/leads', {
  method: 'POST',
  server: false,
  body: queryParams,
})

// The client-only search starts idle on the server. Keep its first render identical during hydration.
const loading = computed(() => leadsStatus.value === 'idle' || leadsStatus.value === 'pending')
const leads = computed(() => leadsRes.value?.items ?? [])
const channelBadge = { phone: 'Сайт', telegram: 'Telegram', max: 'MAX' } as const
// Without bot gifts on the page every row would say «Сайт»: show the badge only when it tells apart.
const mixedChannels = computed(() =>
  leads.value.some((lead) => lead.giftChannel && lead.giftChannel !== 'phone')
)
// A bot gift without a phone is named by the badge, so the line itself stays short.
const who = (lead: LeadListItemDTO) =>
  lead.customerName ||
  (lead.canonicalPhone || !lead.giftChannel || lead.giftChannel === 'phone'
    ? lead.phoneFormatted
    : 'Без номера')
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
  ...FOLLOW_UP_STATUSES.map((value) => ({ value, label: FOLLOW_UP_STATUS_LABELS[value] })),
]

const exporting = ref(false)
const toast = useToast()
async function exportFile(ext: 'csv' | 'xlsx') {
  if (exporting.value) return
  exporting.value = true
  try {
    const data = await $fetch<Blob>(`/api/admin/leads/export.${ext}`, {
      method: 'POST',
      body: { ...queryParams.value, search: search.value.trim() || undefined },
      responseType: 'blob',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download = `reme-leads-${formatMskDateYmd(Date.now())}.${ext}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch (err) {
    // With responseType 'blob' the error body arrives as a Blob too: read it back into JSON so
    // the server's message shows and an ended session goes to sign-in like everywhere else.
    const failure = err as { data?: unknown }
    if (failure.data instanceof Blob) {
      failure.data = await failure.data
        .text()
        .then((text) => JSON.parse(text) as unknown)
        .catch(() => undefined)
    }
    toast.error('Не удалось выгрузить заявки', extractApiErrorMessage(err, 'Повторите попытку.'))
  } finally {
    exporting.value = false
  }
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
</script>

<template>
  <AdminShell active-section="leads" page-title="Заявки и сертификаты">
    <!-- Filters Toolbar -->
    <section aria-label="Фильтры заявок" class="border-b border-border pb-2">
      <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 @work:grid-cols-12">
        <UiInput
          v-model="search"
          type="search"
          aria-label="Поиск по имени, телефону, коду или подарку"
          placeholder="Имя, телефон, код"
          class="@work:col-span-4"
        />

        <UiButton
          variant="secondary"
          class="max-sm:size-target max-sm:px-0 @work:hidden"
          :aria-expanded="mobileFiltersOpen"
          aria-controls="lead-filters"
          @click="mobileFiltersOpen = !mobileFiltersOpen"
        >
          <SlidersHorizontal aria-hidden="true" class="size-4" />
          <span class="max-sm:sr-only">Фильтры</span>
        </UiButton>
        <div
          id="lead-filters"
          class="col-span-2 min-w-0 gap-2 @work:col-span-8 @work:grid @work:grid-cols-3"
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
          <UiCheckbox v-model="onlyTgFailed" compact class="@work:hidden">
            Только сбои Telegram
          </UiCheckbox>
        </div>
      </div>

      <div
        class="mt-2 flex min-h-target dense:min-h-9 flex-wrap items-center justify-between gap-2 text-label text-ink-secondary"
      >
        <span role="status" class="tabular-nums">
          <template v-if="loading">Загружаем заявки…</template>
          <template v-else-if="!leadsError">Найдено заявок: {{ total }}</template>
        </span>
        <div class="flex items-center gap-3">
          <UiCheckbox v-model="onlyTgFailed" compact class="@max-work:hidden">
            Только сбои Telegram
          </UiCheckbox>
          <button
            v-if="hasActiveFilters && (leads.length || leadsError)"
            type="button"
            class="min-h-11 font-medium text-accent dense:min-h-9 hover:underline"
            @click="resetFilters"
          >
            Сбросить фильтры
          </button>
        </div>
      </div>
    </section>
    <!-- Telegram Failure Banner -->
    <div
      v-if="failedTelegramCount > 0"
      class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body"
    >
      <div class="flex items-center gap-2 text-status-danger">
        <AlertTriangle aria-hidden="true" class="size-4 shrink-0" />
        <span class="font-medium">
          Заявок с ошибкой доставки в Telegram — {{ failedTelegramCount }}. Повторить отправку можно
          в карточке заявки.
        </span>
      </div>
      <UiButton
        :variant="onlyTgFailed ? 'primary' : 'secondary'"
        @click="onlyTgFailed = !onlyTgFailed"
      >
        {{ onlyTgFailed ? 'Показать все заявки' : 'Только сбои Telegram' }}
      </UiButton>
    </div>

    <!-- Loading Skeleton -->
    <div
      v-if="loading && !leadsRes"
      class="mt-5 space-y-2.5 @work:space-y-0 @work:divide-y @work:divide-border @work:bg-surface @work:rounded-card @work:border @work:border-border"
      aria-hidden="true"
    >
      <div
        v-for="n in 5"
        :key="n"
        class="rounded-card border border-border bg-surface p-4 @work:grid @work:grid-cols-6 @work:items-center @work:gap-5 @work:rounded-none @work:border-0 @work:py-6"
      >
        <UiSkeleton height-class="h-4" width-class="w-2/3" />
        <UiSkeleton class="mt-2 @work:hidden" height-class="h-3" width-class="w-1/3" /><UiSkeleton
          v-for="i in 5"
          :key="i"
          class="hidden @work:block"
          height-class="h-4"
          width-class="w-5/6"
        />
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
        <UiButton variant="secondary" @click="refreshLeads()">Повторить</UiButton>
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
          <UiButton variant="secondary" @click="resetFilters">Сбросить фильтры</UiButton>
        </template>
      </UiEmptyState>
    </div>

    <!-- Desktop Semantic Table -->
    <div v-else :aria-busy="loading" :inert="loading" class="aria-busy:opacity-60">
      <div
        class="mt-5 hidden overflow-hidden rounded-card border border-border bg-surface @work:block"
      >
        <div class="overflow-x-auto">
          <table class="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col class="w-[19%]" />
              <col class="w-[17%]" />
              <col class="w-[18%]" />
              <col class="w-36" />
              <col />
              <col class="w-28" />
            </colgroup>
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
                <td class="py-3 pr-3 pl-5">
                  <NuxtLink
                    :to="`/admin/leads/${lead.opaqueId}`"
                    class="line-clamp-2 font-medium wrap-anywhere text-ink hover:text-accent hover:underline"
                  >
                    {{ who(lead) }}
                  </NuxtLink>
                  <span v-if="lead.customerName" class="text-label text-ink-secondary tabular-nums">
                    {{ lead.phoneFormatted }}
                  </span>
                  <UiBadge
                    v-if="lead.giftChannel && mixedChannels"
                    class="mt-1"
                    size="sm"
                    :tone="lead.giftChannel === 'phone' ? 'neutral' : 'brand'"
                    >{{ channelBadge[lead.giftChannel] }}</UiBadge
                  >
                </td>
                <td class="px-3 py-3 wrap-anywhere">
                  <p class="font-medium text-pretty text-ink">{{ lead.prizeNominal }}</p>
                  <p class="font-mono text-label wrap-anywhere text-ink-secondary">
                    {{ lead.code }}
                  </p>
                </td>
                <td class="px-3 py-3">
                  <p
                    class="line-clamp-2 max-w-80 wrap-anywhere text-pretty text-ink"
                    :title="lead.campaignName"
                  >
                    {{ lead.campaignName }}
                  </p>
                  <p class="line-clamp-2 max-w-80 text-label wrap-anywhere text-ink-secondary">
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
                      {{ FOLLOW_UP_STATUS_LABELS[lead.followUpStatus] }}
                    </span>
                    <UiBadge
                      v-if="lead.telegramStatus !== 'NONE'"
                      class="max-w-full whitespace-normal wrap-anywhere"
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
                  <span class="block text-ink">{{ lead.issuedAtMsk.slice(0, 10) }}</span>{{
                    lead.issuedAtMsk.slice(12)
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Mobile Card Stack -->
      <div class="mt-5 grid gap-3 sm:grid-cols-2 @work:hidden">
        <NuxtLink
          v-for="lead in leads"
          :key="lead.opaqueId"
          :to="`/admin/leads/${lead.opaqueId}`"
          class="@container block min-w-0 rounded-card border border-border bg-surface p-4 wrap-anywhere hover:border-accent max-[22rem]:px-3"
        >
          <!-- Same order as the table row: who, status; what and code; where from and when. -->
          <div class="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <div class="min-w-0">
              <p class="text-body font-semibold text-ink @[16rem]:text-body-lg">
                {{ who(lead) }}
              </p>
              <p v-if="lead.customerName" class="mt-0.5 text-label text-ink-secondary tabular-nums">
                {{ lead.phoneFormatted }}
              </p>
              <UiBadge
                v-if="lead.giftChannel && mixedChannels"
                class="mt-1"
                size="sm"
                :tone="lead.giftChannel === 'phone' ? 'neutral' : 'brand'"
                >{{ channelBadge[lead.giftChannel] }}</UiBadge
              >
            </div>
            <UiBadge :tone="formatEntitlementStatusRu(lead.status).tone" dot size="sm">{{
              formatEntitlementStatusRu(lead.status).label
            }}</UiBadge>
          </div>
          <p
            class="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-medium wrap-anywhere text-ink"
          >
            {{ lead.prizeNominal }}
            <span class="font-mono text-label font-normal text-ink-secondary">{{ lead.code }}</span>
          </p>
          <p class="mt-1 line-clamp-2 text-label text-pretty text-ink-secondary">
            {{ lead.campaignName }}
          </p>
          <p class="mt-1 flex flex-wrap justify-between gap-x-2 text-label text-ink-secondary">
            <span>Источник: {{ placementName(lead.utmSource) }}</span>
            <span class="tabular-nums">До {{ lead.expiresAtMsk.slice(0, 10) }}</span>
          </p>
          <div
            class="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-label text-ink-secondary"
          >
            <span>
              Заявка · {{ FOLLOW_UP_STATUS_LABELS[lead.followUpStatus] }}
              <span v-if="lead.telegramStatus === 'FAILED'" class="text-status-danger">
                · сбой Telegram</span
              >
            </span>
            <span class="tabular-nums">{{ lead.issuedAtMsk }}</span>
          </div>
        </NuxtLink>
      </div>

      <ListPagination v-model="page" :total="total" :total-pages="totalPages" />
    </div>
    <details class="group mt-6 border-t border-border">
      <summary
        class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-body font-medium text-ink [&::-webkit-details-marker]:hidden"
      >
        Выгрузить заявки для бухгалтерии
        <ChevronDown
          aria-hidden="true"
          class="size-4 shrink-0 text-ink-secondary group-open:rotate-180"
        />
      </summary>
      <p class="mb-3 text-caption text-ink-secondary">
        Все страницы по текущему фильтру. В файле есть персональные данные, тип приза, стоимость и
        отметка о превышении 4 000 ₽.
      </p>
      <div class="flex flex-wrap gap-2">
        <UiButton variant="secondary" :disabled="exporting" @click="exportFile('csv')">
          <Download aria-hidden="true" class="size-4" />
          <span>Экспорт CSV</span>
        </UiButton>
        <UiButton variant="secondary" :disabled="exporting" @click="exportFile('xlsx')">
          <FileSpreadsheet aria-hidden="true" class="size-4 text-accent" />
          <span>Экспорт XLSX</span>
        </UiButton>
      </div>
    </details>
  </AdminShell>
</template>
