/**
 * Tiles are described only by the socket on each edge, in [N, E, S, W] order
 * (N = -z = uphill). Which tiles may touch is worked out from the sockets and
 * from the height difference between the two cells.
 */
export const SOCKETS = ['open', 'side', 'wall', 'path', 'up', 'door', 'joinL', 'joinR'] as const
export type Socket = (typeof SOCKETS)[number]

export type Kind =
  | 'water' | 'cap' | 'garden' | 'yaks' | 'flagpole' | 'yard'
  | 'house' | 'tower' | 'longL' | 'longR' | 'ell' | 'arch' | 'landmark'
  | 'straight' | 'corner' | 'tee' | 'cross' | 'end' | 'chorten'
  | 'stairs' | 'stairsE' | 'stairsW'

export interface Tile {
  kind: Kind
  /** Quarter turns clockwise, seen from above. */
  rot: number
  edges: Socket[]
  weight: number
}

const o: Socket = 'open', s: Socket = 'side', w: Socket = 'wall', p: Socket = 'path', u: Socket = 'up', d: Socket = 'door'

const BASE: [Kind, Socket[], number, number][] = [
  // kind, edges [N,E,S,W], weight, distinct rotations
  ['water', [o, o, o, o], 1, 1],
  ['cap', [o, o, o, o], 15, 2],
  ['garden', [o, o, o, o], 1.3, 1],
  ['yaks', [o, o, o, o], 1, 1],
  ['flagpole', [o, o, o, o], 0.35, 1],
  ['yard', [s, s, s, s], 0.45, 1],
  ['house', [w, w, d, w], 12, 4],
  ['tower', [w, w, d, w], 9, 4],
  ['longL', [w, 'joinL', d, w], 26, 4],
  ['longR', [w, w, d, 'joinR'], 26, 4],
  // Corner of an L-shaped house: a wing joins on two sides.
  ['ell', [w, 'joinL', 'joinL', w], 90, 4],
  // A lane running underneath a house.
  ['arch', [p, w, p, w], 3.5, 2],
  ['landmark', [o, o, o, o], 1, 1],
  ['straight', [p, s, p, s], 1.1, 2],
  ['corner', [p, p, s, s], 0.3, 4],
  ['tee', [p, p, s, p], 0.16, 4],
  ['cross', [p, p, p, p], 0.03, 1],
  ['end', [p, s, s, s], 0.07, 4],
  ['chorten', [p, s, s, s], 0.02, 4],
  ['stairs', [u, o, p, o], 1.2, 4],
  ['stairsE', [u, p, o, o], 0.55, 4],
  ['stairsW', [u, o, o, p], 0.55, 4],
]

export const TILES: Tile[] = BASE.flatMap(([kind, edges, weight, rots]) =>
  Array.from({ length: rots }, (_, rot) => ({
    kind, rot, weight, edges: [0, 1, 2, 3].map((dir) => edges[(dir - rot + 4) % 4]),
  })),
)

const FREE: Socket[] = ['open', 'side', 'wall']
export const EDGE_OF_MAP: Socket[] = FREE

/** Can socket a touch socket b, when b's cell is `diff` terraces above a's? */
export function fits(a: Socket, b: Socket, diff: number): boolean {
  if (FREE.includes(a) && FREE.includes(b)) return !(diff === 0 && a === 'side' && b === 'side')
  if (diff === 1) return a === 'up' && b === 'path'
  if (diff === -1) return a === 'path' && b === 'up'
  if (diff !== 0) return false
  const pair = (x: Socket, y: Socket) => (a === x && b === y) || (a === y && b === x)
  return pair('path', 'path') || pair('door', 'side') || pair('joinL', 'joinR')
}

const DECKS: Kind[] = ['straight', 'corner', 'tee', 'end', 'yard']
/** Can a bridge start from this tile, heading in this direction? */
export const isLanding = (t: number, dir: number) => DECKS.includes(TILES[t].kind) && TILES[t].edges[dir] !== 'path'
/** Low enough to sit underneath a bridge. */
export const isLow = (t: number) => [...DECKS, 'cross', 'cap', 'garden', 'yaks', 'stairs', 'stairsE', 'stairsW'].includes(TILES[t].kind)
