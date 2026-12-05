<script setup lang="ts">
import {
  AlertTriangle,
  Archive,
  Copy,
  CopyPlus,
  ExternalLink,
  Pause,
  Play,
  Plus,
  QrCode,
  MoreHorizontal,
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
import UiMenu, { type MenuItem } from '~/components/ui/UiMenu.vue'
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
/** The name the confirmation shows, kept while the dialog animates out. */
const endConfirmName = ref('')
watch(endConfirmCampaign, (item) => {
  if (item) endConfirmName.value = item.live.name
})
const busyId = ref<string | null>(null)

const nonArchived = computed(() => campaigns.value.filter((c) => !c.isArchived))
const archivedCount = computed(() => campaigns.value.filter((c) => c.isArchived).length)
const totalFailedTg = computed(() => recentFeed.value?.failedDeliveries.length ?? 0)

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

const filterTabs = computed(() =>
  [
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
    { id: 'ARCHIVED', label: 'Архив', count: archivedCount.value },
  ].filter((tab) => tab.id === 'ALL' || tab.count > 0 || tab.id === statusFilter.value)
)

/** A short list needs no search; it appears once the list is long or a query is typed. */
const showSearch = computed(() => nonArchived.value.length > 5 || searchQuery.value !== '')

/** Of the prizes at or under their own alert threshold, the one with the fewest left. */
function lowStock(cmp: AdminCampaignItem) {
  if (cmp.status !== 'ACTIVE' && cmp.status !== 'PAUSED') return null
  return (
    cmp.live.sectors
      .filter((s) => s.status !== 'ARCHIVED' && s.stockCap !== null)
      .map((s) => ({
        label: s.shortLabel,
        remaining: Math.max(0, (s.stockCap ?? 0) - (s.issuedCount ?? 0)),
        cap: s.stockCap ?? 0,
        threshold: s.lowStockThreshold,
      }))
      .filter((s) => s.remaining <= s.threshold)
      .sort((a, b) => a.remaining - b.remaining)[0] ?? null
  )
}

/** Low-stock prizes whose campaign row the current filter or search hides. */
const hiddenLowStock = computed(() => {
  const shown = new Set(filteredCampaigns.value.map((c) => c.id))
  return (recentFeed.value?.lowStock ?? []).filter((l) => !shown.has(l.campaignId))
})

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
    toast.success('Ссылка скопирована', full)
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

// A row that moved group or left the filter takes its focused control with it.
function refocusRow(id: string) {
  void nextTick(() => {
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    const trigger = document.querySelector<HTMLElement>(
      `[data-campaign-row="${CSS.escape(id)}"] button[aria-label^="Ещё действия"]`
    )
    ;(trigger ?? document.getElementById('campaign-search'))?.focus()
  })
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
    refocusRow(cmp.id)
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

// Frequent actions stay visible on the row; the rest live in «Ещё» with text labels.
function rowMenu(cmp: AdminCampaignItem): MenuItem[] {
  const busy = busyId.value === cmp.id
  const live = cmp.status === 'ACTIVE' || cmp.status === 'PAUSED'
  const items: MenuItem[] = []
  if (cmp.status !== 'DRAFT') {
    items.push({
      id: 'open',
      label: 'Открыть страницу',
      icon: ExternalLink,
      href: `${publicOrigin.value}/c/${cmp.live.slug}`,
    })
  }
  items.push({ id: 'copy', label: 'Скопировать ссылку', icon: Copy })
  if (live) {
    items.push(
      cmp.status === 'ACTIVE'
        ? { id: 'pause', label: 'Поставить на паузу', icon: Pause, disabled: busy }
        : { id: 'resume', label: 'Возобновить', icon: Play, disabled: busy }
    )
  }
  items.push({ id: 'clone', label: 'Дублировать', icon: CopyPlus, disabled: busy })
  if (cmp.status === 'ENDED' || cmp.status === 'DRAFT' || cmp.status === 'PAUSED') {
    items.push({
      id: 'archive',
      label: cmp.isArchived ? 'Восстановить из архива' : 'В архив',
      icon: Archive,
      disabled: busy,
    })
  }
  if (live) {
    items.push({
      id: 'end',
      label: 'Завершить…',
      icon: Square,
      tone: 'danger',
      separatorBefore: true,
      disabled: busy,
    })
  }
  return items
}

function onRowMenu(cmp: AdminCampaignItem, id: string) {
  if (id === 'copy') void copyUrl(cmp.live.slug)
  else if (id === 'end') endConfirmCampaign.value = cmp
  else if (id === 'pause' || id === 'resume' || id === 'clone' || id === 'archive') {
    void runCampaignAction(cmp, id)
  }
}
</script>

<template>
  <AdminShell active-section="campaigns" page-title="Акции">
    <template #actions>
      <UiButton variant="primary" size="md" @click="openCreateDialog">
        <Plus aria-hidden="true" class="size-4" />
        <span>Новая акция</span>
      </UiButton>
    </template>

    <!-- Operational attention. A prize running out shows on its row; here only when the row is hidden. -->
    <div
      v-if="totalFailedTg || hiddenLowStock.length"
      class="mb-4 flex flex-wrap items-center gap-x-5 rounded-control border border-status-warning-border bg-status-warning-bg px-3.5 text-body text-status-warning"
    >
      <NuxtLink
        v-if="hiddenLowStock.length"
        :to="'/admin/campaigns/' + hiddenLowStock[0]!.campaignId + '/edit'"
        class="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4"
      >
        <AlertTriangle class="size-4 shrink-0" aria-hidden="true" /> Заканчиваются призы:
        {{ hiddenLowStock[0]!.campaignName }}
        <template v-if="hiddenLowStock.length > 1"> и ещё {{ hiddenLowStock.length - 1 }}</template>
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

      <UiInput
        v-if="showSearch"
        id="campaign-search"
        v-model="searchQuery"
        type="search"
        aria-label="Поиск по названию или адресу акции"
        placeholder="Поиск по названию…"
        class="w-full sm:w-72"
      />
    </div>

    <!-- Loading skeleton mirrors the row grid. -->
    <div
      v-if="loading"
      class="mt-6 divide-y divide-surface-subtle overflow-hidden rounded-card border border-border bg-surface"
    >
      <div
        v-for="n in 3"
        :key="n"
        class="grid grid-cols-1 items-center gap-4 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(14rem,1fr)_20.5rem]"
      >
        <div class="flex items-center gap-3.5">
          <UiSkeleton height-class="h-10" width-class="w-10" rounded-class="rounded-control" />
          <div class="space-y-2">
            <UiSkeleton height-class="h-4" width-class="w-[min(40vw,14rem)]" />
            <UiSkeleton height-class="h-3" width-class="w-36" />
          </div>
        </div>
        <UiSkeleton height-class="h-8" width-class="w-40" />
        <UiSkeleton height-class="h-9" width-class="w-full" />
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
          <UiButton variant="secondary" size="sm" @click="openCreateDialog">
            <Plus aria-hidden="true" class="size-4" />
            <span>Новая акция</span>
          </UiButton>
        </template>
      </UiEmptyState>
    </div>

    <!-- One grid for every row: columns line up across the whole list. -->
    <div v-else class="mt-5 space-y-6">
      <section v-for="group in groupedSections" :key="group.title || 'flat'">
        <div v-if="group.title" class="mb-2 flex items-baseline gap-2">
          <h2 class="text-label font-semibold text-ink-secondary">{{ group.title }}</h2>
          <span class="text-caption text-ink-secondary tabular-nums">{{ group.list.length }}</span>
        </div>

        <div
          class="divide-y divide-surface-subtle overflow-hidden rounded-card border border-border bg-surface"
        >
          <div
            v-for="cmp in group.list"
            :key="cmp.id"
            :data-campaign-row="cmp.id"
            class="relative grid grid-cols-1 items-center gap-4 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(14rem,1fr)_20.5rem] transition-colors duration-[var(--duration-fast)] [@media(hover:hover)]:hover:bg-canvas"
          >
            <div class="flex min-w-0 items-start gap-3.5 max-sm:pr-12">
              <div
                class="flex size-10 shrink-0 items-center justify-center rounded-control border border-border bg-canvas p-1"
              >
                <MiniWheelIcon :sectors="toMiniSectors(cmp)" rim-color="#52525B" />
              </div>
              <div class="min-w-0 flex-1">
                <!-- Padding with a matching negative margin gives the name a 44px target without moving it. -->
                <NuxtLink
                  :to="`/admin/campaigns/${cmp.id}/edit`"
                  class="-my-2.5 block py-2.5 text-body-lg font-semibold text-ink [@media(hover:hover)]:hover:text-accent"
                  :title="cmp.live.name"
                >
                  <span class="line-clamp-2 break-words max-sm:line-clamp-3">{{
                    cmp.live.name
                  }}</span>
                </NuxtLink>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <UiBadge :tone="statusMeta(cmp.status).tone" dot size="sm">
                    {{ statusMeta(cmp.status).label }}
                  </UiBadge>
                  <UiBadge v-if="cmp.hasPendingDraft" tone="warning" size="sm">
                    Неопубликованные правки
                  </UiBadge>
                  <NuxtLink
                    v-if="cmp.failedTelegramCount > 0"
                    to="/admin/leads?tg=failed"
                    class="rounded-full"
                  >
                    <UiBadge tone="danger" size="sm">
                      Telegram: {{ cmp.failedTelegramCount }}
                    </UiBadge>
                  </NuxtLink>
                </div>
                <p class="mt-1 text-label text-ink-secondary tabular-nums">
                  {{ formatDateRangeCompact(cmp.startsAtLabel, cmp.endsAtLabel) }}
                </p>
              </div>
            </div>

            <!-- One result line; a warning only when a prize is about to run out. -->
            <div class="min-w-0 text-body tabular-nums">
              <p v-if="cmp.status === 'DRAFT' && cmp.spinsCount === 0" class="text-ink-secondary">
                Ещё не опубликована
              </p>
              <p v-else class="text-ink">
                <strong class="font-semibold">{{ formatRuNumber(cmp.spinsCount) }}</strong>
                <span class="text-ink-secondary"> выдано · </span>
                <strong class="font-semibold">{{ formatRuNumber(cmp.redeemedCount) }}</strong>
                <span class="text-ink-secondary"> погашено</span>
              </p>
              <p
                v-if="lowStock(cmp)"
                class="mt-0.5 flex items-center gap-1.5 text-label font-medium text-status-warning"
              >
                <AlertTriangle aria-hidden="true" class="size-3.5 shrink-0" />
                <span v-if="lowStock(cmp)!.remaining === 0">
                  Приз «{{ lowStock(cmp)!.label }}» разобран
                </span>
                <span v-else>
                  «{{ lowStock(cmp)!.label }}»: осталось {{ lowStock(cmp)!.remaining }} из
                  {{ lowStock(cmp)!.cap }}
                </span>
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2 lg:justify-end">
              <NuxtLink
                :to="`/admin/campaigns/${cmp.id}/edit`"
                class="inline-flex min-h-11 items-center rounded-control border border-border-strong bg-surface px-3 text-label font-medium text-ink transition-colors duration-[var(--duration-fast)] dense:min-h-9 [@media(hover:hover)]:hover:bg-surface-elevated"
              >
                Настроить
              </NuxtLink>
              <UiButton variant="secondary" size="sm" @click="shareCampaign = cmp">
                <QrCode aria-hidden="true" class="size-4 text-accent" />
                <span>Ссылка и Tilda</span>
              </UiButton>
              <!-- On phones «Ещё» moves to the card's corner so the two frequent actions share a line. -->
              <div class="max-sm:absolute max-sm:top-3 max-sm:right-3">
                <UiMenu label="Ещё" :items="rowMenu(cmp)" @select="(id) => onRowMenu(cmp, id)">
                  <template #trigger>
                    <!-- Borderless: two framed actions per row are enough. -->
                    <UiButton
                      variant="ghost"
                      size="sm"
                      class="max-sm:w-11 max-sm:px-0"
                      :aria-label="`Ещё действия: ${cmp.live.name}`"
                    >
                      <MoreHorizontal aria-hidden="true" class="size-4" />
                      <span class="max-sm:sr-only">Ещё</span>
                    </UiButton>
                  </template>
                </UiMenu>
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
        <h2 class="text-body-lg font-semibold text-ink">Последние сертификаты</h2>
        <NuxtLink
          to="/admin/leads"
          class="-my-2 inline-flex min-h-11 items-center text-body font-medium text-accent dense:min-h-9 [@media(hover:hover)]:hover:underline"
        >
          Все заявки →
        </NuxtLink>
      </div>
      <div class="mt-2.5 divide-y divide-border text-body">
        <div
          v-for="w in (recentFeed?.recentWinners ?? []).slice(0, 4)"
          :key="w.opaqueId"
          class="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1.5"
        >
          <div class="min-w-0">
            <NuxtLink
              :to="`/admin/leads/${w.opaqueId}`"
              class="py-3.5 font-medium text-ink [@media(hover:hover)]:hover:text-accent [@media(hover:hover)]:hover:underline"
            >
              {{ w.customerName }}
            </NuxtLink>
            <span class="text-ink-secondary"> · {{ w.prizeNominal }} · </span>
            <span class="font-mono text-caption text-ink tabular-nums">{{ w.code }}</span>
          </div>
          <span class="text-label text-ink-secondary tabular-nums">{{ w.issuedAtMsk }}</span>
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
          <span class="mb-2 block text-label font-medium text-ink-secondary">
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
                  : 'border-border bg-surface [@media(hover:hover)]:hover:border-border-strong'
              "
              @click="selectedPresetId = preset.id"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <p class="text-body font-semibold text-ink">{{ preset.name }}</p>
                  <UiBadge v-if="preset.id === 'brandbook-olive'" tone="brand" size="sm">
                    По умолчанию
                  </UiBadge>
                </div>
                <p class="mt-0.5 text-label text-ink-secondary">{{ preset.subtitle }}</p>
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
        <UiButton size="lg" variant="secondary" @click="createDialogOpen = false">Отмена</UiButton>
        <UiButton
          size="lg"
          variant="primary"
          :loading="creatingCampaign"
          @click="handleCreateCampaign"
        >
          <Plus aria-hidden="true" class="size-4" />
          <span>Создать черновик</span>
        </UiButton>
      </template>
    </UiDialog>

    <!-- End Campaign Safety Confirmation -->
    <UiDialog
      :open="Boolean(endConfirmCampaign)"
      :title="`Завершить акцию «${endConfirmName}»?`"
      size="sm"
      @update:open="(v) => !v && (endConfirmCampaign = null)"
    >
      <p class="text-body text-ink-secondary">
        Выдача новых сертификатов остановится. Если вы хотите временно приостановить акцию и затем
        включить её снова, выберите «Поставить на паузу» в меню «Ещё». Ранее выданные сертификаты
        останутся действительными до конца своего срока.
      </p>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="endConfirmCampaign = null">
          Отмена
        </UiButton>
        <UiButton
          variant="danger"
          size="lg"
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
