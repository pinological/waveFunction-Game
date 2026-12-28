import { makeSector, type Spec } from './endless'

// Solving and building a town takes long enough to drop frames, so it happens off the main thread.
const scope = self as unknown as { onmessage: (e: MessageEvent<Spec>) => void; postMessage: (m: unknown, t: Transferable[]) => void }
scope.onmessage = (e) => {
  const sector = makeSector(e.data, 'Sky')
  const buffers = sector.live.parts.flatMap((p) => [p.matrices, p.pivots, p.colors, p.delay, p.first, p.count]).map((a) => a.buffer as ArrayBuffer)
  buffers.push(...sector.lawn.flatMap((l) => [l.root.buffer as ArrayBuffer, l.look.buffer as ArrayBuffer]))
  scope.postMessage(sector, buffers)
}
