<script setup lang="ts">
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import {
  formatAuditActionRu,
  formatAuditCategoryRu,
  formatAuditEntityRu,
} from '~~/shared/domain/audit-labels'

interface AuditEntryDTO {
  id: number
  category: 'CONFIG' | 'ENTITLEMENT' | 'ACCESS' | 'AUTH'
  action: string
  actorName: string
  actorRole: string
  entityType: string
  entityId: string
  reason: string
  timestampMsk: string
}

const auditCategory = ref<'ALL' | 'CONFIG' | 'ENTITLEMENT' | 'ACCESS' | 'AUTH'>('ALL')
const auditSearch = ref('')
const auditCategoryTabs = [
  { id: 'ALL', label: 'Все' },
  { id: 'ENTITLEMENT', label: 'Сертификаты' },
  { id: 'CONFIG', label: 'Акции и настройки' },
  { id: 'AUTH', label: 'Вход и сотрудники' },
  { id: 'ACCESS', label: 'Выгрузки и данные' },
]

const auditQuery = computed(() => ({
  category: auditCategory.value !== 'ALL' ? auditCategory.value : undefined,
  search: auditSearch.value.trim() || undefined,
  limit: 80,
}))

const {
  data: auditRes,
  pending: auditLoading,
  error: auditError,
  refresh: refreshAudit,
} = useFetch<{ entries: AuditEntryDTO[] }>('/api/admin/audit-logs', {
  lazy: true,
  query: auditQuery,
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})
const auditEntries = computed(() => auditRes.value?.entries ?? [])
</script>
<template>
  <section class="mt-6 space-y-4">
    <div class="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
      <UiTabs
        v-model="auditCategory"
        :items="auditCategoryTabs"
        variant="segmented"
        size="sm"
        wrap
        aria-label="Категория событий"
      />
      <UiInput
        v-model="auditSearch"
        type="search"
        aria-label="Поиск по журналу действий"
        placeholder="Сотрудник, причина…"
        class="sm:w-64"
      />
    </div>

    <div
      v-if="auditLoading"
      class="space-y-2 rounded-card border border-border bg-surface p-4"
      role="status"
      aria-label="Загрузка журнала"
    >
      <UiSkeleton v-for="n in 4" :key="n" height-class="h-9" />
    </div>
    <UiEmptyState
      v-else-if="auditError"
      tone="danger"
      title="Не удалось загрузить журнал действий"
      description="Проверьте соединение и попробуйте ещё раз."
    >
      <template #action>
        <UiButton variant="secondary" size="sm" @click="refreshAudit()">Повторить</UiButton>
      </template>
    </UiEmptyState>
    <UiEmptyState v-else-if="auditEntries.length === 0" title="Записей по выбранному фильтру нет" />
    <div v-else class="overflow-hidden rounded-card border border-border bg-surface">
      <table class="block w-full border-collapse text-left lg:table" role="table">
        <thead class="sr-only lg:not-sr-only lg:table-header-group" role="rowgroup">
          <tr
            role="row"
            class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
          >
            <th scope="col" role="columnheader" class="py-2.5 pr-3 pl-5 font-medium">
              Время (МСК)
            </th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Событие</th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Сотрудник</th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Раздел</th>
            <th scope="col" role="columnheader" class="py-2.5 pr-5 pl-3 font-medium">
              Комментарий
            </th>
          </tr>
        </thead>
        <tbody
          class="block divide-y divide-surface-subtle text-label lg:table-row-group"
          role="rowgroup"
        >
          <tr
            v-for="e in auditEntries"
            :key="e.id"
            class="grid grid-cols-2 gap-x-3 gap-y-2 p-4 lg:table-row lg:p-0"
            role="row"
          >
            <td
              role="cell"
              class="col-span-2 text-caption text-ink-secondary tabular-nums lg:py-3 lg:pr-3 lg:pl-5 lg:whitespace-nowrap"
            >
              {{ e.timestampMsk }}
            </td>
            <td role="cell" class="col-span-2 min-w-0 lg:px-3 lg:py-3">
              <div class="flex flex-wrap items-center gap-1.5">
                <UiBadge tone="neutral" size="sm">{{ formatAuditCategoryRu(e.category) }}</UiBadge>
                <span class="font-medium text-ink">{{ formatAuditActionRu(e.action) }}</span>
              </div>
            </td>
            <td role="cell" class="min-w-0 wrap-anywhere text-ink lg:px-3 lg:py-3">
              <span aria-hidden="true" class="block text-caption text-ink-secondary lg:hidden"
                >Сотрудник</span
              >
              {{ e.actorName }}
            </td>
            <td role="cell" class="min-w-0 wrap-anywhere text-ink-secondary lg:px-3 lg:py-3">
              <span aria-hidden="true" class="block text-caption lg:hidden">Раздел</span>
              {{ formatAuditEntityRu(e.entityType) }}
            </td>
            <td
              role="cell"
              class="col-span-2 min-w-0 wrap-anywhere text-ink-secondary lg:py-3 lg:pr-5 lg:pl-3"
              :class="{ 'max-lg:sr-only': !e.reason }"
            >
              <span v-if="e.reason" aria-hidden="true" class="block text-caption lg:hidden"
                >Комментарий</span
              >
              <span v-if="e.reason">{{ e.reason }}</span>
              <span v-else>—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
