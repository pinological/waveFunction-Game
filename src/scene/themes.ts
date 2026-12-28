import { TIMES, type TimeName, type TimeOfDay } from './times'

export type ThemeName = 'Sherpa' | 'Kathmandu'

/** The Kathmandu valley is warmer and hazier than the high lake. */
const VALLEY: Record<TimeName, Partial<TimeOfDay>> = {
  Dawn: { zenith: '#7f8fb5', horizon: '#ffcf9c', fog: '#e0bfa6', cloud: '#fbdcc2', sky: '#cdbfd8', ground: '#8f7763' },
  Day: { sunColor: '#ffe9c4', ambient: 1.4, zenith: '#5b95c4', horizon: '#e6e3d2', fog: '#bccbc8', cloud: '#fbf5e8', sky: '#d6e3ea', ground: '#8a7f68' },
  Dusk: { zenith: '#241f4f', horizon: '#e08a62', fog: '#7a5f78', cloud: '#a07c8c', sky: '#8f8bd0', ground: '#5c4c5c' },
  Night: { horizon: '#3a3762', fog: '#262a50' },
}

export type SettingName = 'Sky' | 'Ground'

/** Painted skies for the floating towns. */
const SKY: Record<TimeName, Partial<TimeOfDay>> = {
  Dawn: { zenith: '#8ea6dc', horizon: '#ffd2b4', fog: '#f3c9bd', cloud: '#fff3e6', shade: '#dfbfd2', ambient: 1.2, glow: 0.8, stars: 0 },
  Day: { zenith: '#4a90d2', horizon: '#c4e2f2', fog: '#c2dcec', cloud: '#fffaf0', shade: '#b4c8e4', ambient: 1.25 },
  Dusk: {
    sun: [-0.72, 0.5, 0.62], sunColor: '#ffc293', sunPower: 3, sky: '#e8b4c6', ground: '#cf9a90', ambient: 1.55,
    zenith: '#94659f', horizon: '#ff7650', fog: '#f29a86', cloud: '#fff0e2', shade: '#c9b4cb', glow: 2.6, stars: 0,
  },
  Night: { horizon: '#34427e', fog: '#26346a', cloud: '#8fa2dc', shade: '#323c74', ambient: 1.3 },
}

export function lightFor(theme: ThemeName, time: TimeName, setting: SettingName): TimeOfDay {
  if (setting === 'Sky') return { ...TIMES[time], ...SKY[time] }
  return theme === 'Kathmandu' ? { ...TIMES[time], ...VALLEY[time] } : TIMES[time]
}
