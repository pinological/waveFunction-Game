import { describe as group, expect, it } from 'vitest'
import { climate, forecast, HOURS, lampAt, lookAt, preset, SORTS, spell, sunAt, tickClimate } from './climate'

group('the sky', () => {
  it('moves the light smoothly all day, only swapping sun for moon in the dark', () => {
    let last = lampAt(0)
    for (let h = 0; h < 48; h += 0.01) {
      const now = lampAt(h), turn = Math.hypot(...now.dir.map((v, i) => v - last.dir[i]))
      if (turn > 0.02) expect(Math.max(now.strength, last.strength)).toBeLessThan(0.02)
      expect(Math.abs(now.strength - last.strength)).toBeLessThan(0.05)
      expect(now.dir[1]).toBeGreaterThan(-0.01)
      last = now
    }
  })
  it('matches each preset at its own hour', () => {
    for (const name of ['Dawn', 'Day', 'Dusk', 'Night'] as const) {
      const { from, to, mix } = lookAt(HOURS[name])
      expect(mix < 0.5 ? from : to).toBe(name)
    }
    expect(sunAt(12)[1]).toBeGreaterThan(0.7)
    expect(lampAt(23).moon).toBe(true)
  })
  it('starts fair, then brings every kind of weather without sudden jumps', () => {
    for (const theme of ['Sherpa', 'Kathmandu'] as const) {
      expect(forecast(2024, theme, 0)).toEqual(SORTS.Clear)
      expect(new Set(Array.from({ length: 80 }, (_, i) => spell(2024, theme, i))).size).toBe(4)
      let last = forecast(2024, theme, 0)
      for (let h = 0; h < 96; h += 0.02) {
        const now = forecast(2024, theme, h)
        expect(Math.abs(now.rain - last.rain) + Math.abs(now.snow - last.snow)).toBeLessThan(0.12)
        last = now
      }
    }
  })
  it('lets snow gather while it falls and rain wash it away', () => {
    preset('Day')
    climate.pick = 'Snow'
    for (let t = 0; t < 40; t += 0.1) tickClimate(0.1, true, 1, 'Sherpa', true)
    expect(climate.lying).toBeGreaterThan(0.9)
    climate.pick = 'Rain'
    for (let t = 0; t < 40; t += 0.1) tickClimate(0.1, true, 1, 'Sherpa', true)
    expect(climate.lying).toBe(0)
    expect(climate.wet).toBeGreaterThan(0.8)
    expect(climate.flash).toBe(0)
  })
})
