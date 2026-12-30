export const clamp01 = value => Math.max(0, Math.min(1, value));
export function smooth01(value) { const x = clamp01(value); return x * x * (3 - 2 * x); }
export function onset(config) { return .055 + (1 - config.attack / 100) * .065; }
export function lifeEnvelope(t, start = .04, rise = .13, end = .78) {
  return smooth01((t - start) / rise) * (1 - smooth01((t - end) / (1 - end)));
}
// Continuous in time: no band wrapping or modulo at a strip boundary.
export function auraFlow(x, y, t, flow = 1) {
  return [x + flow * (Math.sin(y * 5.5 + t * 8) * .075 + Math.sin(y * 11 - t * 5 + x * 2) * .025),
    y + flow * Math.sin(x * 5 + y * 3 - t * 6) * .055];
}
export function frameProgress(index, count) { return count > 1 ? index / (count - 1) : 0; }
