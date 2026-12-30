import type Phaser from 'phaser';

/** Rectangles are local to the approved frame. Only the exact source page
 * and frame coordinates below are eligible. Never auto-trim detached artwork. */
type Rect = readonly [x: number, y: number, width: number, height: number];
type AtlasFrame = { frame: { x: number; y: number; w: number; h: number } };
type Rule = { name: string; rect: Rect; exclude?: Rect[]; green?: Rect[] };
const REVIEWED: Readonly<Record<string, readonly Rule[]>> = {
  // Reactions: slivers of the adjacent head, boots and coat.
  '52336f19cf560d30a5f7e108d8e796f45b9337bdfb4aec142b5892dea7918e00': [
    { name: 'aokiji/hit_air/0', rect: [2409, 2850, 392, 327], exclude: [[370, 228, 22, 77]] },
    { name: 'aokiji/knockdown/0', rect: [2, 3821, 430, 194], exclude: [[0, 0, 19, 64]] },
    { name: 'aokiji/jump_back/1', rect: [1280, 2473, 367, 370], exclude: [[84, 0, 54, 16], [270, 0, 83, 7]] },
    { name: 'aokiji/block_stand/0', rect: [812, 2, 350, 425], exclude: [[240, 417, 48, 8]] },
  ],
  // Remnants of a lower row, below the feet.
  '9d5a3043a98869c5ab33db91bcbe2dd08b4900601413843571b53f3e686c319a': [
    { name: 'twinkle/roll_fwd/1', rect: [1359, 2483, 575, 384], exclude: [[200, 341, 183, 43]] },
    { name: 'twinkle/hit_crouch/0', rect: [389, 3259, 397, 379], exclude: [[158, 356, 162, 23]] },
  ],
  'd1d81d1e3e7d0a5ed2146e09fb96c31f97d32fce08ad93e4c56a939120189d94': [
    { name: 'labubu/hit_crouch/0', rect: [1666, 1716, 328, 328], exclude: [[143, 313, 90, 15]] },
  ],
  // Local green-key residue. These are small windows, not a whole-body colour key.
  '760262d0eaa142ed6b16dfb97eb992305b99f4f09a0457b45233bfaadd4adf48': [
    { name: 'akainu/sp_daifunka/3', rect: [1375, 583, 1025, 436], green: [
      [439, 11, 20, 56], [527, 11, 27, 56], [646, 11, 97, 56], [763, 11, 89, 56], [884, 11, 67, 56],
      [376, 138, 8, 80], [536, 138, 98, 80], [706, 138, 16, 80], [728, 138, 74, 80], [808, 138, 125, 80],
    ] },
    { name: 'akainu/idle/0', rect: [2367, 1028, 350, 424], green: [[70, 83, 10, 20], [265, 110, 13, 14], [66, 309, 6, 24], [285, 309, 10, 24]] },
    { name: 'akainu/block_crouch/0', rect: [3276, 2291, 381, 361], green: [[89, 54, 23, 48], [290, 54, 17, 48], [324, 293, 8, 7]] },
    { name: 'akainu/block_stand/0', rect: [1605, 1465, 336, 418], green: [[214, 41, 8, 26], [223, 72, 9, 12], [12, 318, 31, 32], [164, 318, 8, 32], [41, 405, 19, 5]] },
    { name: 'akainu/crouch/0', rect: [2040, 3027, 367, 292], green: [[114, 9, 17, 74], [265, 9, 22, 74], [277, 88, 6, 22], [299, 125, 9, 19], [41, 211, 10, 15], [9, 235, 19, 26], [63, 235, 11, 26], [314, 235, 30, 26]] },
    { name: 'akainu/hit_crouch/0', rect: [1187, 2669, 411, 322], green: [[115, 11, 19, 57], [156, 11, 24, 57], [196, 11, 15, 57], [223, 11, 25, 57], [299, 11, 32, 57], [304, 134, 7, 9], [31, 261, 43, 52]] },
    { name: 'akainu/st_a/0', rect: [2, 1465, 398, 420], green: [[112, 65, 5, 25], [70, 327, 21, 22]] },
    { name: 'akainu/st_a/1', rect: [3238, 1028, 432, 423], green: [[259, 34, 20, 12], [93, 54, 15, 37], [267, 54, 20, 37], [299, 54, 12, 37], [76, 311, 11, 26], [316, 311, 3, 26]] },
    { name: 'akainu/st_a/2', rect: [2006, 1028, 357, 424], green: [[77, 34, 24, 76], [236, 34, 29, 76], [9, 302, 7, 34], [72, 302, 7, 34], [293, 302, 11, 34]] },
    { name: 'akainu/walk_back/0', rect: [723, 1889, 398, 395], green: [[87, 76, 8, 20], [36, 321, 8, 12]] },
    { name: 'akainu/walk_back/1', rect: [3147, 1465, 390, 399], green: [[83, 64, 24, 32], [271, 64, 18, 32]] },
    { name: 'akainu/walk_back/2', rect: [2, 1889, 363, 398], green: [[77, 68, 16, 28], [283, 110, 6, 14], [60, 333, 11, 23]] },
    { name: 'akainu/walk_back/3', rect: [3541, 1465, 418, 398], green: [[85, 77, 13, 25], [15, 298, 13, 14]] },
  ],
};

export function featherAlpha(bytes: Uint8ClampedArray): void {
  for (let i = 0; i < bytes.length; i += 4) {
    const excess = bytes[i + 1]! - Math.max(bytes[i]!, bytes[i + 2]!);
    if (excess > 16) bytes[i + 3] = Math.round(bytes[i + 3]! * Math.max(0, (64 - excess) / 48));
  }
}

function sameRect(frame: AtlasFrame | undefined, [x, y, w, h]: Rect): boolean {
  const r = frame?.frame;
  return !!r && r.x === x && r.y === y && r.w === w && r.h === h;
}

export function reviewedRegions(sourceHash: string, frames: Record<string, AtlasFrame>) {
  return REVIEWED[sourceHash]?.filter(rule => sameRect(frames[rule.name], rule.rect)) ?? [];
}

/** A small draw-only page, using the same pivots, texel size, keys and page lifetime.
 * No full-page readback. The encoded file and original installed texture stay intact. */
export function installEdgeMasks(textures: Phaser.Textures.TextureManager, pageKey: string, image: CanvasImageSource,
  frames: Record<string, AtlasFrame>, sourceHash: string, mapping: Record<string, string>): void {
  const rules = reviewedRegions(sourceHash, frames);
  if (!rules.length || typeof document === 'undefined') return;
  const key = pageKey + '-edges';
  const patched: Record<string, AtlasFrame> = {};
  const positions: { rule: Rule; x: number; y: number }[] = [];
  let x = 2, y = 2, row = 0, width = 0;
  for (const rule of rules) {
    const [, , w, h] = rule.rect;
    if (x + w + 2 > 2048) { x = 2; y += row + 4; row = 0; }
    positions.push({ rule, x, y });
    for (const [name, frame] of Object.entries(frames)) if (sameRect(frame, rule.rect)) {
      patched[name] = { ...frame, frame: { x, y, w, h } };
    }
    row = Math.max(row, h);
    x += w + 4;
    width = Math.max(width, x);
  }
  if (!textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = y + row + 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    for (const entry of positions) {
      const { rule, x, y } = entry;
      const [u, v, w, h] = rule.rect;
      ctx.drawImage(image, u, v, w, h, x, y, w, h);
      for (const [dx, dy, rw, rh] of rule.exclude ?? []) ctx.clearRect(x + dx, y + dy, rw, rh);
      for (const [dx, dy, rw, rh] of rule.green ?? []) {
        const pixels = ctx.getImageData(x + dx, y + dy, rw, rh);
        featherAlpha(pixels.data);
        ctx.putImageData(pixels, x + dx, y + dy);
      }
    }
    const texture = textures.create(key, canvas);
    if (!texture || !textures.addAtlasJSONHash(key, texture, { frames: patched })) {
      if (texture) textures.remove(key);
      return;
    }
  }
  for (const name of Object.keys(patched)) mapping[name] = key;
}
