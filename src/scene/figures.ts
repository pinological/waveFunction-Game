import type { GeometryName } from './materials'

export interface FigurePart {
  g: GeometryName
  at: [number, number, number]
  size: [number, number, number]
  /** One of these is picked per figure. */
  color: string[]
  /** Legs swing with the stride; the sign sets which way they start. */
  leg?: number
  /** Moves with the head. */
  head?: boolean
  /** Takes the animal's own coat colour. */
  coat?: boolean
  /** Only shown on figures that carry something. */
  load?: boolean
}

const HORN = ['#ded3bd'], HOOF = ['#171313']
export const COAT = ['#2b211d', '#3a2a22', '#1f1b1b', '#6d5a4c']
const EYE = ['#0e0a0a']

/** Animals facing +z, standing on y = 0. */
export const YAK: FigurePart[] = [
  { g: 'sphere', at: [0, 0.36, -0.04], size: [0.33, 0.34, 0.6], color: COAT, coat: true },
  { g: 'sphere', at: [0, 0.46, 0.13], size: [0.25, 0.27, 0.3], color: COAT, coat: true },
  // Shaggy skirt of hair
  { g: 'robe', at: [0, 0.22, -0.03], size: [0.4, 0.24, 0.6], color: COAT, coat: true },
  { g: 'sphere', at: [0, 0.37, 0.33], size: [0.18, 0.21, 0.24], color: COAT, coat: true, head: true },
  { g: 'dome', at: [0, 0.42, 0.33], size: [0.2, 0.14, 0.2], color: COAT, coat: true, head: true },
  { g: 'sphere', at: [0, 0.31, 0.44], size: [0.13, 0.12, 0.13], color: ['#b9a797'], head: true },
  { g: 'sphere', at: [-0.03, 0.32, 0.5], size: [0.022, 0.022, 0.015], color: EYE, head: true },
  { g: 'sphere', at: [0.03, 0.32, 0.5], size: [0.022, 0.022, 0.015], color: EYE, head: true },
  { g: 'sphere', at: [-0.078, 0.4, 0.4], size: [0.026, 0.03, 0.026], color: EYE, head: true },
  { g: 'sphere', at: [0.078, 0.4, 0.4], size: [0.026, 0.03, 0.026], color: EYE, head: true },
  { g: 'sphere', at: [-0.13, 0.45, 0.33], size: [0.15, 0.045, 0.045], color: HORN, head: true },
  { g: 'sphere', at: [0.13, 0.45, 0.33], size: [0.15, 0.045, 0.045], color: HORN, head: true },
  { g: 'cone', at: [-0.19, 0.52, 0.335], size: [0.045, 0.16, 0.045], color: HORN, head: true },
  { g: 'cone', at: [0.19, 0.52, 0.335], size: [0.045, 0.16, 0.045], color: HORN, head: true },
  { g: 'cylinder', at: [0, 0.27, 0.27], size: [0.03, 0.05, 0.03], color: ['#efbe2e'], head: true },
  { g: 'sphere', at: [0, 0.28, -0.35], size: [0.11, 0.32, 0.11], color: COAT, coat: true },
  { g: 'cylinder', at: [-0.1, 0.1, 0.16], size: [0.085, 0.2, 0.085], color: HOOF, leg: 1 },
  { g: 'cylinder', at: [0.1, 0.1, 0.16], size: [0.085, 0.2, 0.085], color: HOOF, leg: -1 },
  { g: 'cylinder', at: [-0.1, 0.1, -0.21], size: [0.085, 0.2, 0.085], color: HOOF, leg: -1 },
  { g: 'cylinder', at: [0.1, 0.1, -0.21], size: [0.085, 0.2, 0.085], color: HOOF, leg: 1 },
  // Saddle blanket and packs
  { g: 'box', at: [0, 0.52, -0.07], size: [0.24, 0.05, 0.26], color: ['#c23a2e', '#d9932e'], load: true },
  { g: 'cylinder', at: [-0.2, 0.39, -0.07], size: [0.15, 0.24, 0.24], color: ['#d8c7a0', '#4c7a9c'], load: true },
  { g: 'cylinder', at: [0.2, 0.39, -0.07], size: [0.15, 0.24, 0.24], color: ['#d8c7a0', '#a9582f'], load: true },
]

export const HIDE = ['#d9c7a8', '#b98a5c', '#efe8da', '#4a3a34']
export const COW: FigurePart[] = [
  { g: 'sphere', at: [0, 0.35, -0.02], size: [0.25, 0.27, 0.58], color: HIDE, coat: true },
  { g: 'sphere', at: [0, 0.46, 0.15], size: [0.13, 0.17, 0.18], color: HIDE, coat: true },
  { g: 'sphere', at: [0, 0.42, 0.27], size: [0.12, 0.21, 0.19], color: HIDE, coat: true },
  { g: 'sphere', at: [0, 0.5, 0.36], size: [0.13, 0.15, 0.21], color: HIDE, coat: true, head: true },
  { g: 'sphere', at: [0, 0.46, 0.45], size: [0.09, 0.09, 0.09], color: ['#c9a08c'], head: true },
  { g: 'sphere', at: [-0.058, 0.52, 0.4], size: [0.022, 0.026, 0.022], color: EYE, head: true },
  { g: 'sphere', at: [0.058, 0.52, 0.4], size: [0.022, 0.026, 0.022], color: EYE, head: true },
  { g: 'sphere', at: [-0.1, 0.53, 0.31], size: [0.1, 0.035, 0.055], color: HIDE, coat: true, head: true },
  { g: 'sphere', at: [0.1, 0.53, 0.31], size: [0.1, 0.035, 0.055], color: HIDE, coat: true, head: true },
  { g: 'cone', at: [-0.05, 0.61, 0.32], size: [0.035, 0.12, 0.035], color: HORN, head: true },
  { g: 'cone', at: [0.05, 0.61, 0.32], size: [0.035, 0.12, 0.035], color: HORN, head: true },
  { g: 'cylinder', at: [0, 0.4, 0.28], size: [0.17, 0.05, 0.21], color: ['#f29a1f'] },
  { g: 'cylinder', at: [0, 0.32, -0.31], size: [0.025, 0.24, 0.025], color: HIDE, coat: true },
  { g: 'sphere', at: [0, 0.19, -0.31], size: [0.05, 0.08, 0.05], color: HOOF },
  { g: 'cylinder', at: [-0.08, 0.13, 0.16], size: [0.06, 0.26, 0.06], color: HIDE, coat: true, leg: 1 },
  { g: 'cylinder', at: [0.08, 0.13, 0.16], size: [0.06, 0.26, 0.06], color: HIDE, coat: true, leg: -1 },
  { g: 'cylinder', at: [-0.08, 0.13, -0.2], size: [0.06, 0.26, 0.06], color: HIDE, coat: true, leg: -1 },
  { g: 'cylinder', at: [0.08, 0.13, -0.2], size: [0.06, 0.26, 0.06], color: HIDE, coat: true, leg: 1 },
]
