<script setup lang="ts">
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  ExternalLink,
  Pause,
  Play,
  Plus,
  QrCode,
  Search,
  Square,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import CampaignShareDialog from '~/components/admin/CampaignShareDialog.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import UiStockGauge from '~/components/ui/UiStockGauge.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import MiniWheelIcon from '~/components/wheel/MiniWheelIcon.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'
import {
  CURATED_PRESETS,
  formatDateRangeCompact,
  formatRuNumber,
  type CampaignStatus,
  type PresetId,
} from '~~/shared/constants/presets'
import { suggestSlugFromName } from '~~/shared/domain/audit-labels'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'

interface AdminCampaignItem {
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

interface RecentDashboardFeed {
  recentWinners: Array<{
    opaqueId: string
    customerName: string
    campaignName: string
    prizeNominal: string
    code: string
    status: string
    issuedAtMsk: string
  }>
  lowStock: Array<{
    sectorId: string
    campaignId: string
    campaignName: string
    shortLabel: string
    remaining: number
    stockCap: number
    threshold: number
  }>
  failedDeliveries: Array<{
    id: string
    eventType: string
    chatId: string
    error: string
    leadOpaqueId: string | null
    campaignName: string
    updatedAtMsk: string
  }>
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Кампании — Re’Me Clinic',
})

const { publicOrigin } = useStaffAuth()
const toast = useToast()

const {
  data: listRes,
  pending: loading,
  error: campaignsError,
  refresh: refreshCampaigns,
} = await useFetch<{ campaigns: AdminCampaignItem[] }>('/api/admin/campaigns', {
  headers: import.meta.server ? useRequestHeaders(['cookie', 'host']) : undefined,
})

const { data: recentFeed, refresh: refreshRecent } = await useFetch<RecentDashboardFeed>(
  '/api/admin/dashboard/recent',
  {
    headers: import.meta.server ? useRequestHeaders(['cookie', 'host']) : undefined,
  }
)

const campaigns = computed(() => listRes.value?.campaigns ?? [])

const statusFilter = ref<'ALL' | CampaignStatus | 'ARCHIVED'>('ALL')
const searchQuery = ref('')

// Create campaign dialog state
const createDialogOpen = ref(false)
const newCampaignName = ref('')
const selectedPresetId = ref<PresetId>('brandbook-olive')
const creatingCampaign = ref(false)

// Share / Tilda / QR dialog state
const shareCampaign = ref<AdminCampaignItem | null>(null)
const endConfirmCampaign = ref<AdminCampaignItem | null>(null)
const copiedSlug = ref<string | null>(null)
const busyId = ref<string | null>(null)

const nonArchived = computed(() => campaigns.value.filter((c) => !c.isArchived))
const archivedCount = computed(() => campaigns.value.filter((c) => c.isArchived).length)
const totalFailedTg = computed(() => recentFeed.value?.failedDeliveries.length ?? 0)
const lowStockCount = computed(() => recentFeed.value?.lowStock.length ?? 0)

const filteredCampaigns = computed(() => {
  const base =
    statusFilter.value === 'ARCHIVED'
      ? campaigns.value.filter((c) => c.isArchived)
      : nonArchived.value.filter(
          (c) => statusFilter.value === 'ALL' || c.status === statusFilter.value
        )

  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return base
  return base.filter(
    (c) => c.live.name.toLowerCase().includes(q) || c.live.slug.toLowerCase().includes(q)
  )
})

const groupedSections = computed(() => {
  const list = filteredCampaigns.value
  if (statusFilter.value !== 'ALL') {
    return [{ title: '', list }]
  }
  const sections = [
    {
      title: 'Сейчас работают',
      list: list.filter((c) => c.status === 'ACTIVE' || c.status === 'PAUSED'),
    },
    { title: 'Черновики', list: list.filter((c) => c.status === 'DRAFT') },
    { title: 'Завершённые', list: list.filter((c) => c.status === 'ENDED') },
  ]
  return sections.filter((s) => s.list.length > 0)
})

const filterTabs = computed(() => [
  { id: 'ALL', label: 'Все', count: nonArchived.value.length },
  {
    id: 'ACTIVE',
    label: 'Активные',
    count: nonArchived.value.filter((c) => c.status === 'ACTIVE').length,
  },
  {
    id: 'DRAFT',
    label: 'Черновики',
    count: nonArchived.value.filter((c) => c.status === 'DRAFT').length,
  },
  {
    id: 'PAUSED',
    label: 'На паузе',
    count: nonArchived.value.filter((c) => c.status === 'PAUSED').length,
  },
  {
    id: 'ENDED',
    label: 'Завершённые',
    count: nonArchived.value.filter((c) => c.status === 'ENDED').length,
  },
  ...(archivedCount.value > 0
    ? [{ id: 'ARCHIVED', label: 'Архив', count: archivedCount.value }]
    : []),
])

function statusMeta(status: CampaignStatus) {
  switch (status) {
    case 'ACTIVE':
      return { label: 'Активна', tone: 'success' as const }
    case 'PAUSED':
      return { label: 'На паузе', tone: 'warning' as const }
    case 'DRAFT':
      return { label: 'Черновик', tone: 'neutral' as const }
    default:
      return { label: 'Завершена', tone: 'neutral' as const }
  }
}

function worstFiniteStock(cmp: AdminCampaignItem) {
  const finite = cmp.live.sectors
    .filter((s) => s.status !== 'ARCHIVED' && s.stockCap !== null)
    .map((s) => ({
      label: s.shortLabel,
      remaining: Math.max(0, (s.stockCap ?? 0) - (s.issuedCount ?? 0)),
      cap: s.stockCap ?? 0,
      threshold: s.lowStockThreshold,
      pct: Math.round(
        (Math.max(0, (s.stockCap ?? 0) - (s.issuedCount ?? 0)) / Math.max(1, s.stockCap ?? 1)) * 100
      ),
    }))
    .sort((a, b) => a.pct - b.pct)
  return finite[0] ?? null
}

function toMiniSectors(cmp: AdminCampaignItem) {
  return cmp.live.sectors
    .filter((s) => s.status !== 'ARCHIVED')
    .map((s) => ({
      id: s.id || s.shortLabel,
      shortLabel: s.shortLabel,
      colorHex: s.colorHex,
      weight: s.weight,
      stockCap: s.stockCap,
      issuedCount: s.issuedCount ?? 0,
    }))
}

async function copyUrl(slug: string) {
  const full = `${publicOrigin.value}/c/${slug}`
  const ok = await copyTextSafely(full)
  if (ok) {
    copiedSlug.value = slug
    toast.success('Ссылка скопирована', full)
    window.setTimeout(() => {
      copiedSlug.value = null
    }, 2000)
  }
}

function openCreateDialog() {
  newCampaignName.value = ''
  selectedPresetId.value = 'brandbook-olive'
  createDialogOpen.value = true
}

async function handleCreateCampaign() {
  if (creatingCampaign.value) return
  creatingCampaign.value = true
  try {
    const cleanName = newCampaignName.value.trim()
    const suggestedSlug = cleanName
      ? `${suggestSlugFromName(cleanName)}-${Date.now().toString(36).slice(-3)}`
      : undefined

    const res = await $fetch<{ campaign: AdminCampaignItem }>('/api/admin/campaigns', {
      method: 'POST',
      body: {
        presetId: selectedPresetId.value,
        ...(cleanName.length >= 2 ? { name: cleanName, slug: suggestedSlug } : {}),
      },
    })
    createDialogOpen.value = false
    toast.success('Черновик создан', res.campaign.live.name)
    await navigateTo(`/admin/campaigns/${res.campaign.id}/edit`)
  } catch (err) {
    toast.error('Не удалось создать акцию', extractApiErrorMessage(err))
  } finally {
    creatingCampaign.value = false
  }
}

async function runCampaignAction(
  cmp: AdminCampaignItem,
  action: 'clone' | 'pause' | 'resume' | 'end' | 'archive'
) {
  if (busyId.value) return
  busyId.value = cmp.id
  try {
    const res = await $fetch<{ campaign: AdminCampaignItem }>(
      `/api/admin/campaigns/${cmp.id}/${action}`,
      { method: 'POST' }
    )
    endConfirmCampaign.value = null
    await Promise.all([refreshCampaigns(), refreshRecent()])
    if (action === 'clone') {
      toast.success('Акция дублирована', `Создан черновик «${res.campaign.live.name}»`)
    } else if (action === 'pause') {
      toast.info('Акция поставлена на паузу', cmp.live.name)
    } else if (action === 'resume') {
      toast.success('Акция возобновлена', cmp.live.name)
    } else if (action === 'end') {
      toast.info(
        'Акция завершена',
        'Новые прокрутки остановлены, выданные сертификаты действуют до своего срока.'
      )
    } else {
      toast.info(
        res.campaign.isArchived ? 'Перемещено в архив' : 'Восстановлено из архива',
        cmp.live.name
      )
    }
  } catch (err) {
    toast.error('Операция не выполнена', extractApiErrorMessage(err))
  } finally {
    busyId.value = null
  }
}

function resetFilters() {
  searchQuery.value = ''
  statusFilter.value = 'ALL'
}
</script>

<template>
  <AdminShell active-section="campaigns" page-title="Акции и колесо фортуны">
    <template #actions>
      <UiButton variant="primary" size="md" @click="openCreateDialog">
        <Plus class="h-4 w-4" />
        <span>Новая акция</span>
      </UiButton>
    </template>

    <!-- Operational Attention Strip -->
    <div
      v-if="totalFailedTg || lowStockCount"
      class="mb-4 flex flex-wrap items-center gap-x-5 rounded-control border border-status-warning-border bg-status-warning-bg px-3.5 text-sm text-status-warning"
    >
      <NuxtLink
        v-if="lowStockCount"
        :to="'/admin/campaigns/' + recentFeed?.lowStock[0]?.campaignId + '/edit'"
        class="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4"
      >
        <AlertTriangle class="size-4 shrink-0" aria-hidden="true" /> Заканчиваются призы в секторах:
        {{ lowStockCount }}
      </NuxtLink>
      <NuxtLink
        v-if="totalFailedTg"
        to="/admin/leads?tg=failed"
        class="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4"
      >
        <AlertTriangle class="size-4 shrink-0" aria-hidden="true" /> Не отправлены уведомления в
        Telegram: {{ totalFailedTg }}
      </NuxtLink>
    </div>

    <!-- Search + Status Filter -->
    <div class="flex flex-col-reverse justify-between gap-3 lg:flex-row lg:items-center">
      <UiTabs
        v-model="statusFilter"
        :items="filterTabs"
        variant="segmented"
        size="sm"
        aria-label="Фильтр статуса акций"
      />

      <div class="relative w-full sm:w-72">
        <Search
          class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
        />
        <input
          v-model="searchQuery"
          type="search"
          aria-label="Поиск по названию или адресу акции"
          placeholder="Поиск по названию…"
          class="h-11 w-full rounded-control border border-border-strong bg-surface pr-3 pl-8.5 text-base text-ink placeholder:text-ink-muted focus:border-focus focus:ring-2 focus:ring-focus/15 focus:outline-none md:h-9 md:text-[13px]"
        />
      </div>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loading" class="mt-6 space-y-3">
      <div
        v-for="n in 3"
        :key="n"
        class="flex items-center justify-between gap-4 rounded-card border border-border bg-surface p-5"
      >
        <div class="flex items-center gap-3.5">
          <UiSkeleton height-class="h-10" width-class="w-10" rounded-class="rounded-[9px]" />
          <div class="space-y-2">
            <UiSkeleton height-class="h-4" width-class="w-[min(40vw,14rem)]" />
            <UiSkeleton height-class="h-3" width-class="w-36" />
          </div>
        </div>
        <UiSkeleton height-class="h-8" width-class="w-[min(20vw,8rem)]" />
      </div>
    </div>

    <UiEmptyState v-else-if="campaignsError" class="mt-6" title="Не удалось загрузить список акций">
      <template #action>
        <UiButton variant="secondary" @click="refreshCampaigns()">Повторить</UiButton>
      </template>
    </UiEmptyState>

    <!-- Empty State -->
    <div v-else-if="filteredCampaigns.length === 0" class="mt-6">
      <UiEmptyState
        title="Акции не найдены"
        description="Сбросьте фильтр или создайте новую акцию из готового шаблона Re’Me."
      >
        <template #action>
          <UiButton variant="secondary" size="sm" @click="resetFilters">Сбросить фильтры</UiButton>
          <UiButton variant="primary" size="sm" @click="openCreateDialog">
            <Plus class="h-3.5 w-3.5" />
            Новая акция
          </UiButton>
        </template>
      </UiEmptyState>
    </div>

    <!-- Clean Scannable Campaign List -->
    <div v-else class="mt-5 space-y-6">
      <section v-for="group in groupedSections" :key="group.title || 'flat'">
        <div v-if="group.title" class="mb-2 flex items-center gap-2">
          <h2 class="text-[13px] font-semibold text-ink-secondary">{{ group.title }}</h2>
          <span class="text-xs text-ink-secondary tabular-nums">{{ group.list.length }}</span>
        </div>

        <div
          class="divide-y divide-surface-subtle overflow-hidden rounded-card border border-border bg-surface"
        >
          <div
            v-for="cmp in group.list"
            :key="cmp.id"
            class="grid grid-cols-1 items-center gap-4 px-5 py-4 transition-colors lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] [@media(hover:hover)]:hover:bg-canvas"
          >
            <div class="flex min-w-0 items-center gap-3.5">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] border border-border bg-canvas p-1"
              >
                <MiniWheelIcon :sectors="toMiniSectors(cmp)" rim-color="#52525B" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <NuxtLink
                    :to="`/admin/campaigns/${cmp.id}/edit`"
                    class="min-w-0 truncate text-[14.5px] font-semibold text-ink hover:text-accent"
                    :title="cmp.live.name"
                  >
                    {{ cmp.live.name }}
                  </NuxtLink>
                  <UiBadge :tone="statusMeta(cmp.status).tone" dot size="sm" class="shrink-0">
                    {{ statusMeta(cmp.status).label }}
                  </UiBadge>
                  <UiBadge v-if="cmp.hasPendingDraft" tone="warning" size="sm" class="shrink-0">
                    Неопубликованные правки
                  </UiBadge>
                  <NuxtLink
                    v-if="cmp.failedTelegramCount > 0"
                    to="/admin/leads?tg=failed"
                    class="shrink-0"
                  >
                    <UiBadge tone="danger" size="sm">
                      Telegram: {{ cmp.failedTelegramCount }}
                    </UiBadge>
                  </NuxtLink>
                </div>

                <div
                  class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-secondary tabular-nums"
                >
                  <button
                    type="button"
                    class="font-mono inline-flex items-center gap-1 rounded-[5px] border border-border bg-canvas px-1.5 py-0.5 text-[11px] text-ink transition-colors hover:border-border-strong"
                    title="Скопировать прямую ссылку акции"
                    @click="copyUrl(cmp.live.slug)"
                  >
                    <span>/c/{{ cmp.live.slug }}</span>
                    <Check
                      v-if="copiedSlug === cmp.live.slug"
                      class="h-3 w-3 text-status-success"
                    />
                    <Copy v-else class="h-3 w-3 text-ink-muted" />
                  </button>
                  <span>{{ formatDateRangeCompact(cmp.startsAtLabel, cmp.endsAtLabel) }}</span>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-[140px_1fr] items-center gap-4">
              <div>
                <UiStockGauge
                  v-if="worstFiniteStock(cmp)"
                  :label="worstFiniteStock(cmp)!.label"
                  :remaining="worstFiniteStock(cmp)!.remaining"
                  :cap="worstFiniteStock(cmp)!.cap"
                  :low-threshold="worstFiniteStock(cmp)!.threshold"
                  :is-live="cmp.status === 'ACTIVE' || cmp.status === 'PAUSED'"
                />
              </div>
              <div class="min-w-0 text-xs tabular-nums">
                <p class="whitespace-nowrap text-ink">
                  <strong class="font-semibold">{{ formatRuNumber(cmp.spinsCount) }}</strong>
                  <span class="text-ink-secondary"> выд. · </span>
                  <strong class="font-semibold">{{ formatRuNumber(cmp.redeemedCount) }}</strong>
                  <span class="text-ink-secondary"> погаш.</span>
                </p>
                <p class="mt-0.5 text-[11px] text-ink-secondary">
                  {{
                    cmp.spinsCount > 0
                      ? `Погашение ${Math.round((cmp.redeemedCount / cmp.spinsCount) * 100)}%`
                      : 'Ещё нет участий'
                  }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <NuxtLink
                :to="`/admin/campaigns/${cmp.id}/edit`"
                class="inline-flex min-h-9 items-center rounded-control border border-border-strong bg-surface px-3 text-xs font-medium text-ink shadow-[var(--shadow-control)] transition-colors hover:bg-surface-elevated"
              >
                Настроить
              </NuxtLink>

              <button
                type="button"
                class="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-border-strong bg-surface px-2.5 text-xs font-medium text-ink shadow-[var(--shadow-control)] hover:bg-surface-elevated"
                @click="shareCampaign = cmp"
              >
                <QrCode class="h-3.5 w-3.5 text-accent" />
                <span>Ссылка и Tilda</span>
              </button>

              <div
                class="inline-flex overflow-hidden rounded-control border border-border-strong bg-surface divide-x divide-border shadow-[var(--shadow-control)]"
              >
                <a
                  v-if="cmp.status !== 'DRAFT'"
                  :href="`${publicOrigin}/c/${cmp.live.slug}`"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Открыть публичную страницу"
                  title="Открыть публичную страницу"
                  class="inline-flex size-9 items-center justify-center text-ink-secondary hover:bg-canvas hover:text-ink"
                >
                  <ExternalLink class="h-3.5 w-3.5" />
                </a>
                <button
                  v-if="cmp.status === 'ACTIVE' || cmp.status === 'PAUSED'"
                  type="button"
                  :disabled="busyId === cmp.id"
                  :aria-label="cmp.status === 'ACTIVE' ? 'Поставить на паузу' : 'Возобновить'"
                  :title="cmp.status === 'ACTIVE' ? 'Поставить на паузу' : 'Возобновить акцию'"
                  class="inline-flex size-9 items-center justify-center text-ink-secondary hover:bg-canvas hover:text-ink disabled:opacity-40"
                  @click="runCampaignAction(cmp, cmp.status === 'ACTIVE' ? 'pause' : 'resume')"
                >
                  <Pause v-if="cmp.status === 'ACTIVE'" class="h-3.5 w-3.5" />
                  <Play v-else class="h-3.5 w-3.5" />
                </button>
                <button
                  v-if="cmp.status === 'ACTIVE' || cmp.status === 'PAUSED'"
                  type="button"
                  :disabled="busyId === cmp.id"
                  aria-label="Завершить акцию"
                  title="Завершить акцию"
                  class="inline-flex size-9 items-center justify-center text-ink-secondary hover:bg-canvas hover:text-status-danger disabled:opacity-40"
                  @click="endConfirmCampaign = cmp"
                >
                  <Square class="h-3 w-3" />
                </button>
                <button
                  type="button"
                  :disabled="busyId === cmp.id"
                  aria-label="Дублировать акцию"
                  title="Создать копию в черновиках"
                  class="inline-flex size-9 items-center justify-center text-ink-secondary hover:bg-canvas hover:text-ink disabled:opacity-40"
                  @click="runCampaignAction(cmp, 'clone')"
                >
                  <Copy class="h-3.5 w-3.5" />
                </button>
                <button
                  v-if="cmp.status === 'ENDED' || cmp.status === 'DRAFT' || cmp.status === 'PAUSED'"
                  type="button"
                  :disabled="busyId === cmp.id"
                  :aria-label="cmp.isArchived ? 'Восстановить из архива' : 'В архив'"
                  :title="cmp.isArchived ? 'Восстановить из архива' : 'Убрать в архив'"
                  class="inline-flex size-9 items-center justify-center text-ink-secondary hover:bg-canvas hover:text-ink disabled:opacity-40"
                  @click="runCampaignAction(cmp, 'archive')"
                >
                  <Archive class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Recent Certificates Strip -->
    <section
      v-if="(recentFeed?.recentWinners.length ?? 0) > 0"
      class="mt-8 border-t border-border pt-5"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-ink">Последние выданные сертификаты</h2>
        <NuxtLink to="/admin/leads" class="text-xs font-medium text-accent hover:underline">
          Все заявки →
        </NuxtLink>
      </div>
      <div class="mt-2.5 divide-y divide-border text-sm">
        <div
          v-for="w in (recentFeed?.recentWinners ?? []).slice(0, 4)"
          :key="w.opaqueId"
          class="flex min-h-10 flex-wrap items-center justify-between gap-2 py-2"
        >
          <div class="min-w-0">
            <NuxtLink
              :to="`/admin/leads/${w.opaqueId}`"
              class="font-medium text-ink hover:text-accent hover:underline"
            >
              {{ w.customerName }}
            </NuxtLink>
            <span class="text-ink-secondary"> · {{ w.prizeNominal }} · </span>
            <span class="font-mono text-[11.5px] text-ink">{{ w.code }}</span>
          </div>
          <span class="text-xs text-ink-secondary tabular-nums">{{ w.issuedAtMsk }}</span>
        </div>
      </div>
    </section>

    <!-- Streamlined New Campaign Dialog -->
    <UiDialog
      v-model:open="createDialogOpen"
      title="Новая акция Re’Me Clinic"
      description="Укажите рабочее название и выберите фирменное оформление — призы и тексты уже заполнены как удобный шаблон."
      size="lg"
    >
      <form class="space-y-4" @submit.prevent="handleCreateCampaign">
        <UiInput
          v-model="newCampaignName"
          label="Название акции"
          optional-label="можно изменить позже"
          placeholder="Например: Весеннее обновление Re’Me"
          size="md"
        />

        <div>
          <span class="mb-2 block text-xs font-medium text-ink-secondary">
            Фирменная палитра колеса
          </span>
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              v-for="preset in CURATED_PRESETS"
              :key="preset.id"
              type="button"
              class="flex items-start justify-between gap-3 rounded-card border p-3.5 text-left transition-colors"
              :class="
                selectedPresetId === preset.id
                  ? 'border-accent bg-accent/8 ring-1 ring-accent'
                  : 'border-border bg-surface hover:border-border-strong'
              "
              @click="selectedPresetId = preset.id"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <p class="text-[13px] font-semibold text-ink">{{ preset.name }}</p>
                  <UiBadge v-if="preset.id === 'brandbook-olive'" tone="brand" size="sm">
                    По умолчанию
                  </UiBadge>
                </div>
                <p class="mt-0.5 text-xs leading-snug text-ink-secondary">{{ preset.subtitle }}</p>
                <div class="mt-2.5 flex items-center gap-1.5">
                  <span
                    v-for="sw in preset.swatches"
                    :key="sw"
                    class="h-3.5 w-3.5 rounded-full border border-ink/15"
                    :style="{ backgroundColor: sw }"
                  />
                </div>
              </div>
            </button>
          </div>
        </div>
      </form>

      <template #footer>
        <UiButton variant="secondary" size="sm" @click="createDialogOpen = false">Отмена</UiButton>
        <UiButton
          variant="primary"
          size="sm"
          :loading="creatingCampaign"
          @click="handleCreateCampaign"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>Создать черновик</span>
        </UiButton>
      </template>
    </UiDialog>

    <!-- End Campaign Safety Confirmation -->
    <UiDialog
      :open="Boolean(endConfirmCampaign)"
      title="Завершить акцию?"
      :description="endConfirmCampaign?.live.name"
      size="sm"
      @update:open="(v) => !v && (endConfirmCampaign = null)"
    >
      <p class="text-xs leading-relaxed text-ink-secondary">
        Выдача новых сертификатов остановится. Если вы хотите временно приостановить акцию и затем
        включить её снова, используйте кнопку «Пауза». Ранее выданные сертификаты останутся
        действительными до конца своего срока.
      </p>
      <template #footer>
        <UiButton variant="secondary" size="sm" @click="endConfirmCampaign = null">Отмена</UiButton>
        <UiButton
          variant="danger"
          size="sm"
          :loading="Boolean(busyId)"
          @click="endConfirmCampaign && runCampaignAction(endConfirmCampaign, 'end')"
        >
          Завершить акцию
        </UiButton>
      </template>
    </UiDialog>

    <!-- Shared Tilda, Link & QR Dialog -->
    <CampaignShareDialog
      v-if="shareCampaign"
      :open="Boolean(shareCampaign)"
      :campaign-id="shareCampaign.id"
      :campaign-name="shareCampaign.live.name"
      :slug="shareCampaign.live.slug"
      :public-origin="publicOrigin"
      :is-published="shareCampaign.status !== 'DRAFT'"
      @update:open="(v) => !v && (shareCampaign = null)"
    />
  </AdminShell>
</template>
