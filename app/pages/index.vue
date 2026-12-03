<script setup lang="ts">
import { ArrowUpRight, Phone } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'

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
    class="flex min-h-dvh flex-col justify-between bg-[var(--cmp-footer-bg)] text-[var(--cmp-ink)] antialiased"
  >
    <header class="border-b border-[var(--cmp-header-border)] bg-[var(--cmp-header-bg)]">
      <div class="mx-auto flex h-16 max-w-[1100px] items-center justify-between px-4 sm:px-8">
        <RemeMark variant="wordmark" crop="trimmed" class="h-[22px] w-auto" />
      </div>
    </header>

    <main
      class="mx-auto flex w-full max-w-[1100px] flex-1 flex-col justify-center px-4 py-12 sm:px-8"
    >
      <div class="max-w-[42rem] border-t border-[var(--cmp-header-border)] pt-6 sm:pt-8">
        <p class="text-body text-[var(--cmp-ink-secondary)]">
          Клиника эстетической медицины · Москва, м. ЦСКА
        </p>
        <h1
          class="reme-display mt-3 text-balance text-4xl leading-[1.08] tracking-tight sm:text-5xl"
        >
          Сейчас открытых акций нет
        </h1>
        <p class="mt-3 text-body leading-relaxed text-[var(--cmp-ink-secondary)]">
          Записаться на консультацию врача-косметолога или процедуру в Re’Me Clinic можно онлайн или
          по телефону клиники.
        </p>

        <div class="mt-7 flex flex-wrap items-center gap-3">
          <a
            href="https://app3.sqns.ru/booking/booking?orgid=15452"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-accent px-6 text-body font-medium text-accent-ink transition-opacity [@media(hover:hover)]:hover:opacity-92"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="h-4 w-4" />
          </a>
          <a
            href="tel:+74993722797"
            class="inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-border-strong px-5 text-body font-medium text-[var(--cmp-ink)]"
          >
            <Phone class="h-4 w-4" />
            <span>+7 499 372 27 97</span>
          </a>
        </div>
      </div>
    </main>

    <footer
      class="border-t border-[var(--cmp-footer-border)] bg-[var(--cmp-footer-bg)] px-4 py-4 text-center sm:px-8"
    >
      <div class="mx-auto max-w-[1100px]">
        <p class="text-caption font-medium text-[var(--cmp-ink)]">
          Имеются противопоказания. Необходима консультация специалиста.
        </p>
        <p class="mt-1 text-legal text-[var(--cmp-ink-secondary)]">
          ООО «РАЗВИТИЕ» · ИНН 7728309333 · Лицензия № Л041-01137-77/00654513 · Москва, пр-д
          Берёзовой Рощи, д. 10 (м. ЦСКА)
        </p>
      </div>
    </footer>
  </div>
</template>
