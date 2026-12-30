import { hashString } from './growth.helper.ts'
import type { WeatherId } from './types.ts'
import {
  WEATHER_CATALOG,
  WEATHER_IDS,
  WEATHER_TOTAL_WEIGHT,
  WEATHER_WINDOW_MS,
  type WeatherSpec,
} from './weather.catalog.ts'

interface WeatherWindow {
  id: WeatherId
  slot: number
  startsAt: number
  endsAt: number
  remainingMs: number
  spec: WeatherSpec
}

const pickWeatherForSlot = (slot: number): WeatherId => {
  let cursor = hashString(`qq-farm:weather:v1:${slot}`) % WEATHER_TOTAL_WEIGHT
  for (const id of WEATHER_IDS) {
    const weight = WEATHER_CATALOG[id].weight
    if (cursor < weight) return id
    cursor -= weight
  }
  return 'sunny'
}

const weatherForSlot = (slot: number, now: number): WeatherWindow => {
  const safeSlot = Math.max(0, Math.floor(slot))
  const id = pickWeatherForSlot(safeSlot)
  const startsAt = safeSlot * WEATHER_WINDOW_MS
  const endsAt = startsAt + WEATHER_WINDOW_MS
  return {
    id,
    slot: safeSlot,
    startsAt,
    endsAt,
    remainingMs: Math.max(0, endsAt - Math.max(0, now)),
    spec: WEATHER_CATALOG[id],
  }
}

const currentWeather = (now: number): WeatherWindow => {
  const safeNow = Number.isFinite(now) ? Math.max(0, now) : 0
  return weatherForSlot(Math.floor(safeNow / WEATHER_WINDOW_MS), safeNow)
}

const weatherForecast = (now: number, count = 3): WeatherWindow[] => {
  const current = currentWeather(now)
  const total = Math.max(0, Math.min(6, Math.floor(count)))
  return Array.from({ length: total }, (_, offset) =>
    weatherForSlot(current.slot + offset + 1, now),
  )
}

export { currentWeather, pickWeatherForSlot, weatherForSlot, weatherForecast }
export type { WeatherWindow }
