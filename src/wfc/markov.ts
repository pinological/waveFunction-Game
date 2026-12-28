import type { Rng } from './random'

/**
 * A small rewrite-rule interpreter in the manner of MarkovJunior by Maxim Gumin
 * (https://github.com/mxgmn/MarkovJunior, MIT). Written from its description; no code is shared.
 *
 * A rule such as "WBB=WAW" replaces one pattern of symbols with another of the same shape.
 * Rows are separated by "/", and "*" means "anything" on the left and "unchanged" on the right.
 * Every rule also applies turned and mirrored.
 */
export type Node =
  /** Apply one random match at a time, until there are none or `steps` runs out. */
  | { one: string[]; steps?: number }
  /** Apply as many non-overlapping matches as possible at once, repeatedly. */
  | { all: string[]; steps?: number }
  /** Run each node to its end, in order. */
  | { sequence: Node[] }
  /** Always run the first node that still has a match. */
  | { markov: Node[] }

export interface Grid { w: number; h: number; cells: string[]; /** Cells in the order they were last written. */ written: number[] }
interface Shape { w: number; h: number; from: string[]; to: string[] }

const cache = new Map<string, Shape[]>()
function variants(rule: string): Shape[] {
  const known = cache.get(rule)
  if (known) return known
  const [a, b] = rule.split('=').map((side) => side.split('/'))
  if (!b || a.length !== b.length || a.some((row, i) => row.length !== b[i].length || row.length !== a[0].length)) throw new Error(`Bad rule: ${rule}`)
  let shape: Shape = { w: a[0].length, h: a.length, from: [...a.join('')], to: [...b.join('')] }
  const out = new Map<string, Shape>()
  for (let i = 0; i < 8; i++) {
    out.set(`${shape.w}|${shape.from.join('')}|${shape.to.join('')}`, shape)
    const { w, h, from, to } = shape
    // Quarter turn, with a mirror after the first four
    const spin = (s: string[]) => Array.from({ length: w * h }, (_, k) => s[(h - 1 - (k % h)) * w + Math.floor(k / h)])
    shape = { w: h, h: w, from: spin(from), to: spin(to) }
    if (i === 3) {
      const flip = (s: string[]) => s.map((_, k) => s[Math.floor(k / shape.w) * shape.w + shape.w - 1 - (k % shape.w)])
      shape = { ...shape, from: flip(shape.from), to: flip(shape.to) }
    }
  }
  const list = [...out.values()]
  cache.set(rule, list)
  return list
}

function matches(g: Grid, rules: string[]): { at: number; shape: Shape }[] {
  const found: { at: number; shape: Shape }[] = []
  for (const shape of rules.flatMap(variants))
    for (let y = 0; y <= g.h - shape.h; y++)
      next: for (let x = 0; x <= g.w - shape.w; x++) {
        for (let k = 0; k < shape.from.length; k++)
          if (shape.from[k] !== '*' && g.cells[(y + Math.floor(k / shape.w)) * g.w + x + (k % shape.w)] !== shape.from[k]) continue next
        found.push({ at: y * g.w + x, shape })
      }
  return found
}

function write(g: Grid, { at, shape }: { at: number; shape: Shape }) {
  shape.to.forEach((s, k) => {
    const c = at + Math.floor(k / shape.w) * g.w + (k % shape.w)
    if (s !== '*' && g.cells[c] !== s) { g.cells[c] = s; g.written.push(c) }
  })
}

/** Run a program on the grid, in place. Returns whether anything changed. */
export function rewrite(g: Grid, node: Node, rng: Rng): boolean {
  if ('sequence' in node) return node.sequence.map((n) => rewrite(g, n, rng)).some(Boolean)
  if ('markov' in node) {
    let any = false
    while (node.markov.some((n) => rewrite(g, 'one' in n || 'all' in n ? { ...n, steps: 1 } : n, rng))) any = true
    return any
  }
  const steps = node.steps ?? Infinity
  let done = 0
  for (; done < steps; done++) {
    if ('one' in node) {
      const found = matches(g, node.one)
      if (!found.length) break
      write(g, found[Math.floor(rng() * found.length)])
    } else {
      const found = matches(g, node.all), used = new Set<number>()
      if (!found.length) break
      for (let i = found.length - 1; i >= 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[found[i], found[j]] = [found[j], found[i]]
        const { at, shape } = found[i]
        const cells = shape.from.map((_, k) => at + Math.floor(k / shape.w) * g.w + (k % shape.w))
        if (cells.some((c) => used.has(c))) continue
        cells.forEach((c) => used.add(c))
        write(g, found[i])
      }
    }
  }
  return done > 0
}

/**
 * Rules that grow a painted patch ("P") into a stack of terraces. Peaks appear inside the patch,
 * each storey spreads a little, then steps down one storey at a time towards the edge.
 */
export function hillProgram(height: number, area: number): Node {
  const top = Math.min(9, Math.max(1, Math.round(height)))
  const storeys: Node[] = []
  for (let h = top; h > 1; h--) {
    storeys.push({ one: [`${h}P=${h}${h}`], steps: Math.round(area / (top * 2.6)) })
    // A sunken court in the middle of a wide terrace
    if (h > 2) storeys.push({ one: [`${h}${h}${h}/${h}${h}${h}/${h}${h}${h}=***/*${h - 1}*/***`], steps: 1 })
    storeys.push({ all: [`${h}P=${h}${h - 1}`], steps: 1 })
  }
  return {
    sequence: [
      { one: [`PPP/PPP/PPP=***/*${top}*/***`], steps: Math.max(1, Math.round(area / 22)) },
      // Patches too thin to have an inside get one peak anywhere.
      ...(area < 14 ? [{ one: [`P=${top}`], steps: 1 }] : []),
      ...storeys,
      { one: ['1P=11'] },
      { all: [`P=${Math.min(2, top)}`] },
    ],
  }
}
