import type { PresetId } from '../constants/presets'
export const mechanics = ['wheel', 'envelope', 'scratch'] as const
export type Mechanic = (typeof mechanics)[number]

export const mechanicLabels = {
  wheel: 'Колесо',
  envelope: 'Конверт',
  scratch: 'Открытка',
}

export const mechanicCopy = {
  wheel: {
    ctaLabel: 'Крутить колесо',
    metaTitle: 'Колесо фортуны — Re’Me Clinic',
    metaDescription: 'Крутите колесо и узнайте, какой подарок можно получить в Re’Me Clinic.',
  },
  envelope: {
    ctaLabel: 'Открыть конверт',
    metaTitle: 'Конверт с подарком — Re’Me Clinic',
    metaDescription: 'Откройте конверт и узнайте, какой подарок вас ждёт в Re’Me Clinic.',
  },
  scratch: {
    ctaLabel: 'Получить открытку',
    metaTitle: 'Подарочная открытка — Re’Me Clinic',
    metaDescription: 'Сотрите золотое покрытие и откройте подарок от Re’Me Clinic.',
  },
}

// Preserve a marketer’s own copy when switching the interaction.
export function changeMechanic(
  appearance: typeof mechanicCopy.wheel & { mechanic: Mechanic },
  next: Mechanic
) {
  for (const key of ['ctaLabel', 'metaTitle', 'metaDescription'] as const) {
    if (appearance[key] === mechanicCopy[appearance.mechanic][key])
      appearance[key] = mechanicCopy[next][key]
  }
  appearance.mechanic = next
}

export const paperColors: Record<PresetId, string> = {
  'brandbook-olive': '#535337',
  'warm-travertine': '#796041',
  'mineral-fig': '#352631',
  'botanical-sage': '#385044',
  'warm-terracotta': '#883d30',
  'new-year-fir': '#6e2333',
}
