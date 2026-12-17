import { copy } from './i18n'
import type { Locale } from './types'

export const relativeTimeUnits: {
  unit: Intl.RelativeTimeFormatUnit
  milliseconds: number
}[] = [
  { unit: 'year', milliseconds: 31_536_000_000 },
  { unit: 'month', milliseconds: 2_592_000_000 },
  { unit: 'week', milliseconds: 604_800_000 },
  { unit: 'day', milliseconds: 86_400_000 },
  { unit: 'hour', milliseconds: 3_600_000 },
  { unit: 'minute', milliseconds: 60_000 },
  { unit: 'second', milliseconds: 1_000 },
]

export function formatRelativeTime(date: string, locale: Locale, now: number) {
  const timestamp = Date.parse(date)
  if (Number.isNaN(timestamp)) return copy[locale].unknownTime

  const difference = now - timestamp
  const formatter = new Intl.RelativeTimeFormat(
    locale === 'tr' ? 'tr-TR' : 'en',
    { numeric: 'auto' },
  )

  if (Math.abs(difference) < 30_000) return copy[locale].now

  const unit =
    relativeTimeUnits.find(
      (candidate) => Math.abs(difference) >= candidate.milliseconds,
    ) ?? relativeTimeUnits[relativeTimeUnits.length - 1]

  return formatter.format(
    Math.round(-difference / unit.milliseconds),
    unit.unit,
  )
}

export function formatAbsoluteTime(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date))
}
