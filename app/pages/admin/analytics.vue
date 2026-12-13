<script setup lang="ts">
import type { AnalyticsResponse } from '~~/shared/domain/analytics'
import { reportPeriod, teamReport } from '~/utils/analyticsReport'
import JourneyComparison from '~/components/admin/JourneyComparison.vue'
import { copyTextSafely } from '~/utils/clipboard'
import UiDialog from '~/components/ui/UiDialog.vue'
import { Monitor, Smartphone, Tablet, CircleHelp, ClipboardList, Copy, Check } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import SectorSwatch from '~/components/wheel/SectorSwatch.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import UiStockGauge from '~/components/ui/UiStockGauge.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import { placementName } from '~~/shared/constants/placements'
import { formatRuNumber, formatRuPercent } from '~~/shared/constants/presets'

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Аналитика — Re’Me Clinic',
})

const route = useRoute()
const campaignId = ref(typeof route.query.campaignId === 'string' ? route.query.campaignId : 'ALL')
const period = ref<'today' | '7d' | '30d' | 'all' | 'custom'>(
  route.query.period === 'all' ? 'all' : '30d'
)
const customFrom = ref('')
const customTo = ref('')

const { data: campaignsRes } = await useFetch<{
  campaigns: Array<{ id: string; live: { name: string } }>
}>('/api/admin/campaigns/options', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const campaignOptions = computed(() => [
  { value: 'ALL', label: 'Все акции' },
  ...(campaignsRes.value?.campaigns ?? []).map((c) => ({
    value: c.id,
    label: c.live.name,
  })),
])

// Prizes differ between campaigns, so «Все акции» has no honest prize table once there are several.
const prizeNeedsCampaign = computed(
  () => campaignId.value === 'ALL' && (campaignsRes.value?.campaigns.length ?? 0) > 1
)

const periodTabs = [
  { id: 'today', label: 'Сегодня' },
  { id: '7d', label: '7 дней' },
  { id: '30d', label: '30 дней' },
  { id: 'all', label: 'Всё время' },
  { id: 'custom', label: 'По датам' },
]
const periodOptions = periodTabs.map(({ id, label }) => ({ value: id, label }))

watch(period, (val) => {
  if (val !== 'custom') {
    customFrom.value = ''
    customTo.value = ''
  }
})

const allHistory = computed(() => campaignId.value === 'ALL' && period.value === 'all')
function showAllHistory() {
  campaignId.value = 'ALL'
  period.value = 'all'
}

const queryParams = computed(() => ({
  campaignId: campaignId.value !== 'ALL' ? campaignId.value : undefined,
  period: period.value === 'custom' ? 'all' : period.value,
  from: period.value === 'custom' && customFrom.value ? customFrom.value : undefined,
  to: period.value === 'custom' && customTo.value ? customTo.value : undefined,
}))

const emptyRange = computed(() => period.value === 'custom' && !customFrom.value && !customTo.value)
const invalidRange = computed(
  () => period.value === 'custom' && !!customTo.value && customFrom.value > customTo.value
)
const canLoadReport = computed(() => !emptyRange.value && !invalidRange.value)
const {
  data: analytics,
  pending: loading,
  error: analyticsError,
  refresh: refreshAnalytics,
} = await useFetch<AnalyticsResponse>('/api/admin/analytics/overview', {
  query: queryParams,
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
  enabled: canLoadReport,
})

const reportOpen = ref(false)
const copyStatus = ref<'idle' | 'copied' | 'manual'>('idle')
const summary = computed(() => {
  const scope = campaignOptions.value.find((option) => option.value === campaignId.value)
  return analytics.value && scope ? teamReport(analytics.value, scope.label) : ''
})
watch([summary, reportOpen], () => {
  copyStatus.value = 'idle'
})
async function copyReport() {
  const value = summary.value
  const ok = await copyTextSafely(value)
  if (reportOpen.value && value === summary.value) copyStatus.value = ok ? 'copied' : 'manual'
}
const outcomes = computed(() => {
  if (!analytics.value) return []
  const { active, expired, voided } = analytics.value.outcomes
  return [
    { label: 'Действуют', count: active, color: 'bg-status-success' },
    { label: 'Погашены', count: analytics.value.kpis.redeemed, color: 'bg-accent' },
    { label: 'Истекли', count: expired, color: 'bg-status-warning' },
    { label: 'Аннулированы', count: voided, color: 'bg-status-danger' },
  ]
})

function deviceIcon(key: 'mobile' | 'tablet' | 'desktop' | 'unknown') {
  if (key === 'mobile') return Smartphone
  if (key === 'tablet') return Tablet
  return key === 'desktop' ? Monitor : CircleHelp
}
</script>

<template>
  <AdminShell
    active-section="analytics"
    page-title="Аналитика"
    page-subtitle="Даты и время по Москве"
  >
    <template #actions>
      <UiButton
        variant="secondary"
        size="sm"
        :disabled="!analytics?.hasData || !!analyticsError || loading || !canLoadReport || !summary"
        @click="reportOpen = true"
      >
        <ClipboardList aria-hidden="true" class="size-4" /> Сводка для команды
      </UiButton>
    </template>
    <UiDialog
      v-model:open="reportOpen"
      title="Сводка для команды"
      description="Для чата или отчёта. Только общие показатели."
    >
      <p class="select-text whitespace-pre-line wrap-anywhere text-body tabular-nums">
        {{ summary }}
      </p>
      <p v-if="copyStatus === 'manual'" role="alert" class="mt-2 text-label text-status-warning">
        Выделите текст сводки и скопируйте его вручную.
      </p>
      <template #footer>
        <UiButton variant="primary" @click="copyReport">
          <component
            :is="copyStatus === 'copied' ? Check : Copy"
            class="size-4"
            aria-hidden="true"
          />
          <span aria-live="polite">{{
            copyStatus === 'copied' ? 'Скопировано' : 'Скопировать сводку'
          }}</span>
        </UiButton>
      </template>
    </UiDialog>
    <!-- Filter Bar -->
    <section>
      <div class="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
        <div
          class="grid min-w-0 grid-cols-1 @[18rem]:grid-cols-[minmax(0,1fr)_8rem] items-end gap-2 sm:flex sm:flex-wrap sm:gap-3"
        >
          <div class="min-w-0 sm:w-64">
            <UiSelect v-model="campaignId" label="Акция" :options="campaignOptions" />
          </div>
          <div class="min-w-0 sm:hidden">
            <UiSelect v-model="period" label="Период" :options="periodOptions" />
          </div>
          <div class="hidden max-w-full min-w-0 sm:block">
            <p class="mb-1.5 text-label font-medium text-ink-secondary">Период</p>
            <UiTabs
              v-model="period"
              :items="periodTabs"
              variant="segmented"
              size="sm"
              aria-label="Период аналитики"
            />
          </div>
        </div>

        <div v-if="period === 'custom'" class="flex min-w-0 items-end gap-2">
          <div class="min-w-0 flex-1 sm:w-36 sm:flex-none">
            <UiInput v-model="customFrom" type="date" label="С даты" size="sm" />
          </div>
          <div class="min-w-0 flex-1 sm:w-36 sm:flex-none">
            <UiInput v-model="customTo" type="date" label="По дату" size="sm" />
          </div>
        </div>
      </div>
    </section>

    <p v-if="emptyRange" role="status" class="mt-3 text-data text-ink-secondary">
      Укажите дату начала или окончания периода.
    </p>
    <p v-else-if="invalidRange" role="alert" class="mt-3 text-data text-status-danger">
      Дата начала должна быть раньше окончания или совпадать с ним.
    </p>
    <div
      v-else-if="loading"
      role="status"
      aria-label="Загрузка аналитики"
      class="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-border bg-border md:grid-cols-3 lg:grid-cols-6"
    >
      <div v-for="n in 6" :key="n" class="space-y-1.5 bg-surface p-4">
        <UiSkeleton height-class="h-(--text-label--line-height)" width-class="w-20" />
        <UiSkeleton height-class="h-(--text-title--line-height)" width-class="w-16" />
      </div>
    </div>

    <UiEmptyState
      v-else-if="analyticsError"
      class="mt-6"
      tone="danger"
      title="Не удалось загрузить аналитику"
      description="Проверьте соединение и попробуйте ещё раз."
    >
      <template #action>
        <UiButton variant="secondary" size="sm" @click="refreshAnalytics()">Повторить</UiButton>
      </template>
    </UiEmptyState>

    <div v-else-if="!analytics || !analytics.hasData" class="mt-6">
      <UiEmptyState
        title="За выбранный период данных ещё нет"
        :description="
          allHistory
            ? 'Здесь появятся открытия страницы, выдачи и погашения сертификатов.'
            : 'Выберите другую акцию или расширьте период.'
        "
      >
        <template v-if="!allHistory" #action>
          <UiButton variant="secondary" size="sm" @click="showAllHistory"
            >Все акции за всё время</UiButton
          >
        </template>
      </UiEmptyState>
    </div>

    <template v-else>
      <p v-if="analytics.untrackedEntries" class="mt-4 text-label text-ink-secondary">
        Отдельно зафиксировано открытий без сохранённого идентификатора —
        {{ formatRuNumber(analytics.untrackedEntries) }}. Они не входят в расчёт конверсии.
      </p>
      <JourneyComparison
        v-if="analytics.kpis.views"
        :stats="analytics.kpis"
        :cohorts="analytics.cohorts"
      />
      <div v-else class="mt-4 text-body text-ink-secondary">
        За выбранный период нет входов, которые можно связать с выдачей.
      </div>
      <h2 class="mt-7 text-title font-semibold">Сертификаты по дате выдачи</h2>
      <p class="mt-1 text-label text-ink-secondary">
        {{ reportPeriod(analytics.window) }} · Выдано {{ formatRuNumber(analytics.kpis.issued) }}.
        Учитываем также тех, кто открыл акцию раньше.
      </p>
      <div
        v-if="analytics.kpis.issued"
        class="mt-4 grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div class="space-y-5 lg:col-span-7">
          <section class="rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 class="text-body-lg font-semibold">Статусы сертификатов</h2>
            <p class="mt-1 text-label text-pretty text-ink-secondary">
              Текущий статус всех сертификатов, выданных за выбранный период.
            </p>
            <div aria-hidden="true" class="mt-4 flex h-2.5 overflow-hidden rounded-full">
              <span
                v-for="item in outcomes"
                :key="item.label"
                :class="item.color"
                :style="{ flexGrow: item.count }"
              />
            </div>
            <dl class="mt-4 grid gap-x-5 gap-y-3 text-label sm:grid-cols-2">
              <div
                v-for="item in outcomes"
                :key="item.label"
                class="flex items-center justify-between gap-1"
              >
                <dt class="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    :class="item.color"
                    class="size-2 shrink-0 rounded-full"
                  />{{ item.label }}
                </dt>
                <dd class="font-semibold tabular-nums">{{ formatRuNumber(item.count) }}</dd>
              </div>
            </dl>
          </section>
          <section class="rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 class="text-body-lg font-semibold text-ink">Устройства участников</h2>
            <div class="mt-3 space-y-2.5 text-label">
              <div
                v-for="d in analytics.deviceSplit"
                :key="d.key"
                class="flex items-center justify-between gap-3"
              >
                <span class="inline-flex items-center gap-2 text-ink">
                  <component
                    :is="deviceIcon(d.key)"
                    aria-hidden="true"
                    class="size-4 text-ink-secondary"
                  />
                  <span>{{ d.label }}</span>
                </span>
                <span class="font-medium text-ink tabular-nums">
                  {{ d.count }}
                  <span class="text-ink-secondary">({{ formatRuPercent(d.pct) }})</span>
                </span>
              </div>
            </div>
          </section>
        </div>

        <!-- UTM & Devices -->
        <div class="space-y-5 lg:col-span-5">
          <section class="rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 class="text-body-lg font-semibold text-ink">Сертификаты по источникам</h2>
            <p v-if="!analytics.utmBreakdown.length" class="mt-3 text-caption text-ink-secondary">
              Нет выдач за выбранный период.
            </p>
            <template v-else>
              <table
                aria-label="Сертификаты по источникам"
                class="mt-3 w-full text-label tabular-nums @max-[20rem]:block @max-[20rem]:[&_:is(thead,tbody)]:block @max-[20rem]:[&_tr]:grid @max-[20rem]:[&_tr]:grid-cols-[31%_41%_28%]"
              >
                <thead class="border-b border-border text-ink-secondary">
                  <tr>
                    <th scope="col" class="pb-2 text-left font-medium @max-[20rem]:sr-only">
                      Источник
                    </th>
                    <th scope="col" class="pb-2 text-right font-medium">Выдано</th>
                    <th scope="col" class="pb-2 pl-2 text-right font-medium">Погашено</th>
                    <th scope="col" class="pb-2 pl-2 text-right font-medium">Доля</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-surface-subtle">
                  <tr v-for="u in analytics.utmBreakdown" :key="u.source">
                    <th
                      scope="row"
                      class="py-2 pr-2 text-left font-medium wrap-anywhere @max-[20rem]:col-span-full @max-[20rem]:pb-0"
                    >
                      {{ placementName(u.source) }}
                    </th>
                    <td class="py-2 text-right">{{ formatRuNumber(u.spins) }}</td>
                    <td class="py-2 text-right">{{ formatRuNumber(u.redeemed) }}</td>
                    <td class="py-2 pl-2 text-right text-ink-secondary">
                      {{ formatRuPercent(u.redeemPct) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </template>
          </section>
        </div>
      </div>

      <!-- Per-Prize Distribution -->
      <section
        v-if="prizeNeedsCampaign"
        aria-labelledby="prize-scope-heading"
        class="mt-6 rounded-card border border-border bg-surface px-5 py-4"
      >
        <h2 id="prize-scope-heading" class="text-body-lg font-semibold text-ink">
          Выдача по призам
        </h2>
        <p class="mt-1 text-label text-pretty text-ink-secondary">
          У каждой акции свои призы. Выберите акцию в фильтре выше, чтобы увидеть, сколько
          сертификатов каждого вида выдано и погашено.
        </p>
      </section>
      <section
        v-else-if="analytics.prizeDistribution.length > 0"
        class="mt-6 overflow-hidden rounded-card border border-border bg-surface"
      >
        <div class="border-b border-border px-5 py-4">
          <h2 class="text-body-lg font-semibold wrap-anywhere text-ink">
            Выдача по призам — {{ analytics.prizeScopeCampaignName }}
          </h2>
          <p class="mt-0.5 text-caption text-ink-secondary">
            Сколько сертификатов каждого вида выдано и погашено за выбранный период
          </p>
        </div>

        <div class="overflow-x-auto">
          <table class="block w-full border-collapse text-left sm:table" role="table">
            <thead class="sr-only sm:not-sr-only sm:table-header-group" role="rowgroup">
              <tr
                role="row"
                class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
              >
                <th scope="col" role="columnheader" class="py-2.5 pr-3 pl-5 font-medium">
                  Подарок
                </th>
                <th scope="col" role="columnheader" class="px-3 py-2.5 text-right font-medium">
                  Выдано за период
                </th>
                <th scope="col" role="columnheader" class="px-3 py-2.5 text-right font-medium">
                  Доля
                </th>
                <th scope="col" role="columnheader" class="px-3 py-2.5 text-right font-medium">
                  Погашено
                </th>
                <th scope="col" role="columnheader" class="py-2.5 pr-5 pl-3 font-medium">
                  Остаток тиража
                </th>
              </tr>
            </thead>
            <tbody
              role="rowgroup"
              class="block divide-y divide-surface-subtle text-label tabular-nums sm:table-row-group"
            >
              <tr
                v-for="p in analytics.prizeDistribution"
                :key="p.id"
                role="row"
                class="grid grid-cols-3 gap-x-3 gap-y-2.5 px-4 py-4 sm:table-row sm:p-0"
              >
                <td role="cell" class="col-span-3 min-w-0 sm:py-3 sm:pr-3 sm:pl-5">
                  <div class="flex items-center gap-2.5">
                    <SectorSwatch :color="p.colorHex" />
                    <div class="min-w-0">
                      <p class="font-medium text-ink">{{ p.label }}</p>
                      <p class="max-w-md text-label wrap-anywhere text-pretty text-ink-secondary">
                        {{ p.fullTitle }}
                      </p>
                    </div>
                  </div>
                </td>
                <td role="cell" class="font-medium text-ink sm:px-3 sm:py-3 sm:text-right">
                  <span aria-hidden="true" class="block text-caption text-ink-secondary sm:hidden"
                    >Выдано</span
                  >{{ p.issuedInPeriod }}
                </td>
                <td role="cell" class="text-label text-ink sm:px-3 sm:py-3 sm:text-right">
                  <span aria-hidden="true" class="block text-caption text-ink-secondary sm:hidden"
                    >Доля</span
                  >{{ formatRuPercent(p.sharePct) }}
                </td>
                <td role="cell" class="text-label text-ink sm:px-3 sm:py-3 sm:text-right">
                  <span aria-hidden="true" class="block text-caption text-ink-secondary sm:hidden"
                    >Погашено</span
                  >
                  {{ p.redeemed }}
                  <span class="text-ink-secondary">({{ formatRuPercent(p.redeemPct) }})</span>
                </td>
                <!-- The gauge names itself, so phones need no extra caption here. -->
                <td role="cell" class="col-span-3 min-w-0 sm:w-44 sm:py-3 sm:pr-5 sm:pl-3">
                  <UiStockGauge
                    v-if="p.stockCap !== null"
                    label="Остаток"
                    :remaining="Math.max(0, p.stockCap - p.totalIssued)"
                    :cap="p.stockCap"
                    :low-threshold="p.lowStockThreshold"
                    :is-live="true"
                  />
                  <span v-else class="text-caption text-ink-secondary">Без лимита</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </AdminShell>
</template>
