<script setup lang="ts">
import { ChevronDown, Smartphone } from '@lucide/vue'
import MiniWheelIcon from '~/components/wheel/MiniWheelIcon.vue'
import {
  clinicSteps,
  participationSteps,
  modeName,
  modeMeasures,
  share,
} from '~/utils/analyticsReport'
import type { AnalyticsResponse, JourneyCohort } from '~~/shared/domain/analytics'
import { formatRuNumber, getPresetById } from '~~/shared/constants/presets'
defineProps<{ stats: AnalyticsResponse['kpis']; cohorts: JourneyCohort[] }>()

const details = {
  focused: 'Перешли к форме',
  inputs: 'Начали ввод',
  errors: 'Ошибка формы',
  spins: 'Крутили колесо',
  respins: 'Второй прокрут',
  rejected: 'Получили отказ',
  landed: 'Колесо остановилось',
  shown: 'Увидели сертификат',
  copied: 'Скопировали код',
  downloaded: 'Запустили скачивание',
  clicks: 'Перешли к записи',
  contacted: 'Удалось связаться',
  withdrawn: 'Отозвали согласие',
  bookings: 'Записались',
  visits: 'Пришли',
  redeemed: 'Погасили',
  unresolved: 'Исход неизвестен',
} satisfies Partial<Record<keyof JourneyCohort, string>>
</script>
<template>
  <div class="mt-5 grid items-start gap-4 lg:grid-cols-2">
    <section class="flex flex-col rounded-card border border-border bg-surface p-4 sm:p-5">
      <h2 class="text-body-lg font-semibold text-ink">Воронка участия</h2>
      <p class="mt-1 text-label text-ink-secondary">Доля от входов за выбранный период</p>
      <dl class="mt-4 space-y-3.5">
        <div
          v-for="step in participationSteps(stats)"
          :key="step.label"
          class="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 gap-y-1 text-label tabular-nums"
        >
          <dt class="font-medium text-ink">{{ step.label }}</dt>
          <dd class="font-semibold">{{ formatRuNumber(step.count) }}</dd>
          <dd class="min-w-14 text-right text-ink-secondary">
            {{ share(step.count, stats.views) }}
          </dd>
          <dd
            aria-hidden="true"
            class="col-span-full h-2 overflow-hidden rounded-full bg-surface-elevated"
          >
            <div
              class="analytics-bar h-full rounded-full bg-accent"
              :style="{ width: (stats.views ? (step.count / stats.views) * 100 : 0) + '%' }"
            />
          </dd>
        </div>
      </dl>
      <template v-if="stats.cohortIssued">
        <h3 class="mt-5 border-t border-border pt-4 text-label font-semibold text-ink">
          В клинике
          <span class="font-normal text-ink-secondary"
            >· из {{ formatRuNumber(stats.cohortIssued) }} выданных сертификатов</span
          >
        </h3>
        <dl class="mt-3 space-y-3.5">
          <div
            v-for="step in clinicSteps(stats)"
            :key="step.label"
            class="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 gap-y-1 text-label tabular-nums"
          >
            <dt class="font-medium text-ink">{{ step.label }}</dt>
            <dd class="font-semibold">{{ formatRuNumber(step.count) }}</dd>
            <dd class="min-w-14 text-right text-ink-secondary">
              {{ share(step.count, stats.cohortIssued) }}
            </dd>
            <dd
              aria-hidden="true"
              class="col-span-full h-2 overflow-hidden rounded-full bg-surface-elevated"
            >
              <div
                class="analytics-bar h-full rounded-full bg-status-success"
                :style="{ width: Math.min(100, (step.count / stats.cohortIssued) * 100) + '%' }"
              />
            </dd>
          </div>
        </dl>
      </template>
      <p class="mt-4 text-label text-pretty text-ink-secondary">
        Повторный вход в той же вкладке в течение 30 минут считаем один раз. Гость может прийти в
        клинику и без онлайн-записи, поэтому визиты считаем от выданных сертификатов.
      </p>
    </section>
    <section v-if="cohorts.length" class="rounded-card border border-border bg-surface p-4 sm:p-5">
      <h2 class="text-body-lg font-semibold">
        {{ cohorts.length > 1 ? 'Сравнение сценариев' : 'Сценарий участия' }}
      </h2>
      <table
        class="mt-3 w-full table-fixed border-collapse text-right text-label tabular-nums"
        aria-label="Результаты сценариев"
      >
        <thead>
          <tr>
            <th
              scope="col"
              class="w-[38%] @max-[18rem]:w-[35%] text-left align-bottom pb-2 font-normal text-ink-secondary"
            >
              Первый шаг
            </th>
            <th
              v-for="c in cohorts"
              :key="c.mode"
              scope="col"
              class="pb-2 text-pretty align-bottom font-medium @max-[18rem]:text-caption"
            >
              <Smartphone
                v-if="c.mode === 'form_first'"
                class="mb-1 ml-auto size-6 text-accent"
                aria-hidden="true"
              />
              <MiniWheelIcon
                v-else
                class="mb-1 ml-auto size-6"
                :colors="getPresetById('brandbook-olive').wedgePalette"
              />
              {{ modeName(c.mode) }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border border-y border-border">
          <tr>
            <th scope="row" class="py-2.5 text-left font-normal text-ink-secondary">Входы</th>
            <td v-for="c in cohorts" :key="c.mode" class="font-semibold">
              {{ formatRuNumber(c.entries) }}
            </td>
          </tr>
          <tr v-for="item in modeMeasures" :key="item.label">
            <th scope="row" class="py-3 text-left font-medium text-pretty">{{ item.label }}</th>
            <td v-for="c in cohorts" :key="c.mode" class="py-2.5">
              <template v-if="c[item.base]">
                <strong class="block text-body font-semibold sm:text-title">{{
                  share(c[item.count], c[item.base])
                }}</strong>
                <span class="text-caption text-ink-secondary"
                  >{{ formatRuNumber(c[item.count]) }} из {{ formatRuNumber(c[item.base]) }}</span
                >
              </template>
              <template v-else>
                <span aria-hidden="true" class="text-ink-muted">—</span>
                <span class="sr-only">Нет данных</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="mt-3 text-label text-pretty text-ink-secondary">
        Вторую попытку считаем от тех, кто крутил колесо.
        {{
          cohorts.some((c) => c.mature)
            ? 'Визиты сравниваем, когда с момента входа прошло 30 дней.'
            : 'Для оценки визитов за 30 дней ещё рано.'
        }}
      </p>
      <details class="group mt-2">
        <summary
          class="flex min-h-11 cursor-pointer items-center justify-between text-label font-medium"
        >
          Все шаги и ошибки
          <ChevronDown
            aria-hidden="true"
            class="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <table
          aria-label="Все шаги и ошибки по сценариям"
          class="w-full table-fixed text-right text-label tabular-nums"
        >
          <thead>
            <tr>
              <th class="w-[44%] @max-[18rem]:w-[36%] text-left font-medium" scope="col">
                Действие
              </th>
              <th
                v-for="c in cohorts"
                :key="c.mode"
                scope="col"
                class="pb-1 text-pretty font-medium @max-[18rem]:text-caption"
              >
                {{ modeName(c.mode) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(label, key) in details" :key="key" class="border-t border-border">
              <th
                scope="row"
                class="py-1.5 text-left font-normal text-ink-secondary @max-[18rem]:text-caption wrap-anywhere"
              >
                {{ label }}
              </th>
              <td v-for="c in cohorts" :key="c.mode">{{ formatRuNumber(c[key]) }}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </section>
  </div>
</template>
<style scoped>
@keyframes analytics-bar-grow {
  from {
    transform: scaleX(0);
  }
}

.analytics-bar {
  transform-origin: left;
  animation: analytics-bar-grow var(--duration-reveal) var(--ease-out-standard) both;
}

@media (prefers-reduced-motion: reduce) {
  .analytics-bar {
    animation-name: reme-fade-in;
  }
}
</style>
