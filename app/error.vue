<script setup lang="ts">
import type { NuxtError } from '#app'
import { ArrowLeft, ArrowUpRight } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiButton from '~/components/ui/UiButton.vue'

const props = defineProps<{
  error: NuxtError
}>()

const url = useRequestURL()
const isAdminSurface = computed(() => url.pathname.startsWith('/admin'))
const isNotFound = computed(() => props.error?.statusCode === 404)

const heading = computed(() => {
  if (isNotFound.value) {
    return isAdminSurface.value ? 'Страница не найдена' : 'Акция или страница не найдена'
  }
  return 'Сервис временно недоступен'
})

const description = computed(() => {
  if (isNotFound.value) {
    return isAdminSurface.value
      ? 'Проверьте адрес ссылки или вернитесь в рабочий кабинет.'
      : 'Возможно, ссылка устарела или выдача сертификатов по этой акции завершена.'
  }
  return 'Не удалось открыть страницу. Попробуйте обновить её через несколько секунд.'
})

useSeoMeta({
  title: () => `${heading.value} — Re’Me Clinic`,
})

function handleBack() {
  clearError({ redirect: isAdminSurface.value ? '/admin' : '/' })
}
</script>

<template>
  <div
    :data-surface="isAdminSurface ? 'admin' : 'campaign'"
    :data-preset="isAdminSurface ? undefined : 'brandbook-olive'"
    class="flex min-h-dvh flex-col bg-canvas text-ink antialiased"
  >
    <header class="border-b border-border bg-surface">
      <div class="mx-auto flex h-15 max-w-frame items-center px-4 md:px-6">
        <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-ink" />
      </div>
    </header>

    <main class="mx-auto flex w-full max-w-frame flex-1 items-center px-4 py-12 md:px-6">
      <div class="max-w-lg space-y-4">
        <p class="font-mono text-caption font-medium text-ink-secondary tabular-nums">
          {{ error.statusCode || 500 }}
        </p>
        <h1 class="reme-display text-title font-semibold text-balance md:text-title-lg">
          {{ heading }}
        </h1>
        <p class="text-body-lg text-ink-secondary">
          {{ description }}
        </p>
        <div class="flex flex-wrap items-center gap-2.5 pt-2">
          <UiButton size="lg" @click="handleBack">
            <ArrowLeft aria-hidden="true" class="size-4" />
            <span>{{ isAdminSurface ? 'В кабинет клиники' : 'На главную' }}</span>
          </UiButton>
          <UiButton
            v-if="!isAdminSurface"
            href="https://app3.sqns.ru/booking/booking?orgid=15452"
            target="_blank"
            variant="secondary"
            size="lg"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight aria-hidden="true" class="size-4" />
          </UiButton>
        </div>
      </div>
    </main>
  </div>
</template>
