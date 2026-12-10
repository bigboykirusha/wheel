<script setup lang="ts">
import type { NuxtError } from '#app'
import { ArrowLeft, ArrowUpRight, Phone } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiButton from '~/components/ui/UiButton.vue'
import { typo } from '~~/shared/domain/typography'

const props = defineProps<{
  error: NuxtError
}>()

// Nuxt renders errors through an internal `/__nuxt_error` request, so the request URL on the
// server is not the page the visitor opened. The route keeps the original path on both sides.
const route = useRoute()
// The security middleware resolves the host once; the state carries it to the client unchanged.
// On the split public host a staff path is just a missing page, never a way into the workspace.
const hostSurface = useState<string>(
  'error-host-surface',
  () => useRequestEvent()?.context.hostSurface ?? 'combined'
)
const isAdminSurface = computed(
  () =>
    hostSurface.value === 'admin' ||
    (hostSurface.value !== 'public' && route.path.startsWith('/admin'))
)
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
      : 'Ссылка устарела или выдача сертификатов по этой акции завершена. Записаться в клинику можно онлайн или по телефону.'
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
  <!-- Public errors use the campaign's lifecycle template; staff errors keep the workspace frame. -->
  <div
    v-if="!isAdminSurface"
    data-surface="campaign"
    data-preset="brandbook-olive"
    class="flex min-h-dvh flex-col bg-[var(--cmp-canvas)] text-[var(--cmp-ink)] antialiased"
  >
    <header>
      <div class="error-header-inner">
        <RemeMark variant="wordmark" crop="trimmed" class="h-6 w-auto md:h-7" />
      </div>
    </header>
    <main class="flex flex-1 flex-col justify-center px-5 py-10 text-center">
      <div class="mx-auto w-full max-w-[36rem]">
        <h1
          class="reme-display mx-auto max-w-[22ch] text-title-lg text-balance tracking-[-0.025em] md:text-[2.75rem] md:leading-[1.08]"
        >
          {{ typo(heading) }}
        </h1>
        <p
          class="mx-auto mt-3 max-w-[40ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]"
        >
          {{ typo(description) }}
        </p>
        <div class="mx-auto mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <a
            href="https://app3.sqns.ru/booking/booking?orgid=15452"
            target="_blank"
            rel="noopener noreferrer"
            class="error-cta"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
          </a>
          <a
            href="tel:+74993722797"
            class="inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 text-body font-medium whitespace-nowrap tabular-nums hover:underline"
          >
            <Phone class="size-4" aria-hidden="true" />
            <span>+7 499 372 27 97</span>
          </a>
        </div>
      </div>
    </main>
  </div>

  <div v-else data-surface="admin" class="flex min-h-dvh flex-col bg-canvas text-ink antialiased">
    <header class="border-b border-border bg-surface">
      <div class="mx-auto flex h-15 max-w-frame items-center px-4 md:px-6">
        <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-ink" />
      </div>
    </header>

    <main class="mx-auto flex w-full max-w-frame flex-1 items-center px-4 py-12 md:px-6">
      <div class="max-w-lg space-y-4">
        <h1 class="reme-display text-title text-balance md:text-title-lg">
          {{ typo(heading) }}
        </h1>
        <p class="text-body-lg text-pretty text-ink-secondary">
          {{ typo(description) }}
        </p>
        <div class="pt-2">
          <UiButton size="lg" @click="handleBack">
            <ArrowLeft aria-hidden="true" class="size-4" />
            <span>В кабинет клиники</span>
          </UiButton>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.error-header-inner {
  display: flex;
  align-items: center;
  max-inline-size: var(--cmp-content-width);
  min-block-size: 3.5rem;
  margin-inline: auto;
  padding-inline: var(--cmp-gutter);
  background: linear-gradient(var(--cmp-hairline), var(--cmp-hairline)) bottom center /
    calc(100% - 2 * var(--cmp-gutter)) 1px no-repeat;
}

/* Same header height as the campaign page from 768px, so the brand does not jump. */
@media (min-width: 48rem) {
  .error-header-inner {
    min-block-size: 4.5rem;
  }
}

.error-cta {
  display: flex;
  min-height: 3.25rem;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding-inline: 1.25rem;
  color: var(--cmp-cta-ink);
  background: var(--cmp-cta-bg);
  border-radius: var(--radius-control-token);
  font-size: var(--text-body-lg);
  font-weight: 500;
  transition: background-color var(--duration-fast) var(--ease-out-standard);
}

@media (hover: hover) and (pointer: fine) {
  .error-cta:hover {
    background: var(--cmp-cta-bg-hover);
  }
}

.error-cta:focus-visible {
  outline: 2px solid var(--cmp-ink);
  outline-offset: 3px;
}
</style>
