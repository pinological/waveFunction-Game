/** What the on-screen controls are asking for; read by the player each frame. */
export const pad = { x: 0, z: 0, sprint: false, jump: false, /** Look movement since last read, in pixels. */ turnX: 0, turnY: 0 }
export function resetPad() { Object.assign(pad, { x: 0, z: 0, sprint: false, jump: false, turnX: 0, turnY: 0 }) }
/** Full push sprints; a dead zone in the middle keeps a resting thumb still. */
export function steer(dx: number, dy: number, reach: number) {
  const far = Math.hypot(dx, dy), push = Math.min(1, far / reach), live = push < 0.14 ? 0 : push
  pad.x = far ? (dx / far) * live : 0
  pad.z = far ? (dy / far) * live : 0
  pad.sprint = push > 0.92
  return far > reach ? reach / far : 1
}
