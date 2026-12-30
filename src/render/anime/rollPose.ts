import type { FrameAttachments } from '../animations';

// Vertical support of the closed 575 × 384 drawing around (317, 206).
// Sampled every ten degrees at alpha >= 84, including the projecting hat.
const SUPPORT = [131,131,131,131,131,129,127,127,129,131,133,133,132,130,128,126,125,126,
  130,137,147,164,176,183,185,181,173,164,150,135,133,131,129,129,131,131] as const;
export function closedRollPose(name: string, art: FrameAttachments | undefined, frame: number, facing: 1 | -1) {
  if (!art || (name !== 'twinkle/roll_fwd/0' && name !== 'twinkle/roll_back/0')
    || art.size.width !== 575 || art.size.height !== 384 || Math.round(art.root.x) !== 317
    || Math.round(art.root.y) !== 338 || Object.keys(art.sockets).length) return null;
  // One rigid tumble over the original 20-tick roll. Preserve the original
  // drawing and the authored recovery pose. No body parts are generated.
  const t = Math.min(1, Math.max(0, frame / 19));
  const progress = t - Math.sin(t * 2 * Math.PI) * 0.24 / (2 * Math.PI);
  const turns = name === 'twinkle/roll_fwd/0' ? progress : -progress;
  const index = ((turns + 1) % 1) * SUPPORT.length;
  const step = Math.floor(index);
  const radius = SUPPORT[step]! + (SUPPORT[(step + 1) % SUPPORT.length]! - SUPPORT[step]!) * (index - step);
  return { angle: turns * facing * 2 * Math.PI, radius, origin: 206 / 384 };
}
