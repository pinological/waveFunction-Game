export interface TimeOfDay {
  sun: readonly [number, number, number]
  sunColor: string; sunPower: number; sky: string; ground: string; ambient: number
  zenith: string; horizon: string; fog: string; cloud: string
  /** Shadowed side of the painted clouds. */
  shade: string
  glow: number; stars: number; water: string
}
export type TimeName = 'Dawn' | 'Day' | 'Dusk' | 'Night'

export const TIMES: Record<TimeName, TimeOfDay> = {
  Dawn: {
    sun: [-0.85, 0.36, 0.36], sunColor: '#ffb27c', sunPower: 3.6, sky: '#b9bfe6', ground: '#8a7480', ambient: 0.95,
    zenith: '#6c86ad', horizon: '#f8cfb0', fog: '#d9bfc0', cloud: '#f7d8c8', shade: '#d9b9cf', glow: 1.4, stars: 0.1, water: '#7c9fae',
  },
  Day: {
    sun: [0.72, 0.62, 0.62], sunColor: '#ffeccb', sunPower: 3.7, sky: '#b5d3ee', ground: '#6f8790', ambient: 1,
    zenith: '#5f9fb0', horizon: '#d6e8e2', fog: '#a9cbcd', cloud: '#eef6f3', shade: '#b3c6e0', glow: 0, stars: 0, water: '#6aa9a8',
  },
  Dusk: {
    sun: [0.8, 0.3, 0.5], sunColor: '#ff8f66', sunPower: 1.25, sky: '#8496d8', ground: '#4d5480', ambient: 1.5,
    zenith: '#13214d', horizon: '#c98391', fog: '#565f88', cloud: '#7f77a0', shade: '#5a5684', glow: 4.5, stars: 0.6, water: '#7fa3cc',
  },
  Night: {
    sun: [0.4, 0.7, 0.5], sunColor: '#a9c4ff', sunPower: 1.5, sky: '#6f86cc', ground: '#333c66', ambient: 1.15,
    zenith: '#060a1e', horizon: '#26376a', fog: '#1c2a52', cloud: '#7d92cc', shade: '#2a3566', glow: 4.4, stars: 1, water: '#34507c',
  },
}
