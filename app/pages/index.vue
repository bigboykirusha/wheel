<script setup lang="ts">
import { ArrowUpRight, Phone } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import { CLINIC_PHONE } from '~~/shared/constants/clinic'
import { DEFAULT_SQNS_BOOKING_URL } from '~~/shared/domain/sqns'

definePageMeta({ layout: false })

const route = useRoute()
const { data } = await useFetch<{ activeCampaign: { slug: string; name: string } | null }>(
  '/api/public/active-slug'
)

if (data.value?.activeCampaign?.slug) {
  await navigateTo(
    {
      path: `/c/${data.value.activeCampaign.slug}`,
      query: route.query,
    },
    { redirectCode: 302, replace: true }
  )
}

useSeoMeta({
  title: 'Re’Me Clinic — Акции и подарочные сертификаты',
  description: 'Подарочные предложения клиники эстетической медицины Re’Me Clinic.',
})
</script>

<template>
  <div
    data-surface="campaign"
    data-preset="brandbook-olive"
    class="flex min-h-dvh flex-col justify-between bg-[var(--cmp-canvas)] text-[var(--cmp-ink)] antialiased"
    :style="{ backgroundImage: 'var(--cmp-stage-glow)' }"
  >
    <header class="border-b border-[var(--cmp-header-border)] bg-[var(--cmp-header-bg)]">
      <div
        class="mx-auto flex min-h-14 max-w-[var(--cmp-content-width)] items-center justify-between px-[var(--cmp-gutter)] sm:min-h-16"
      >
        <RemeMark variant="wordmark" crop="trimmed" class="h-6 w-auto md:h-7" />
      </div>
    </header>

    <main
      class="mx-auto flex w-full max-w-[var(--cmp-content-width)] flex-1 flex-col justify-center px-[var(--cmp-gutter)] py-12"
    >
      <div class="max-w-[42rem] border-t border-[var(--cmp-header-border)] pt-6 sm:pt-8">
        <p class="text-label font-medium text-[var(--cmp-ink-secondary)]">
          Клиника эстетической медицины · Москва, м. ЦСКА
        </p>
        <h1 class="reme-display mt-3 text-title-lg text-balance tracking-tight sm:text-hero">
          Сейчас открытых акций нет
        </h1>
        <p class="mt-3 max-w-[48ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]">
          Записаться на консультацию врача-косметолога или процедуру в Re’Me Clinic можно онлайн или
          по телефону клиники.
        </p>

        <div class="mt-7 flex flex-wrap items-center gap-3">
          <a
            :href="DEFAULT_SQNS_BOOKING_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-[var(--cmp-cta-bg)] px-6 text-body-lg font-semibold text-[var(--cmp-cta-ink)] shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--cmp-cta-bg-hover)]"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
          </a>
          <a
            :href="CLINIC_PHONE.href"
            class="inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-border-strong px-5 text-body font-medium whitespace-nowrap text-[var(--cmp-ink)] tabular-nums transition-colors duration-[var(--duration-fast)] hover:bg-[var(--reme-porcelain)]"
          >
            <Phone class="size-4 shrink-0" aria-hidden="true" />
            <span>{{ CLINIC_PHONE.display }}</span>
          </a>
        </div>
      </div>
    </main>
  </div>
</template>
