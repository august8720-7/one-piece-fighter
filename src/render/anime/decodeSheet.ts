import type Phaser from 'phaser';

export type Sheet = HTMLCanvasElement | HTMLImageElement;
export const sheetWidth = (image: Sheet): number => 'naturalWidth' in image ? image.naturalWidth : image.width;
export const sheetHeight = (image: Sheet): number => 'naturalHeight' in image ? image.naturalHeight : image.height;

/** Share one decode between the GPU upload, alpha checks and display geometry.
 * No change of size or resampling. A transferred bitmap belongs to the canvas.
 * Browsers without bitmap rendering retain the HTMLImageElement path. */
export async function decodeSheet(blob: Blob, timeout: number): Promise<HTMLCanvasElement | null> {
  if (blob.size < 50_000 || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('bitmaprenderer');
  if (!context?.transferFromImageBitmap) return null;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error('Image decode timed out'));
    }, timeout);
  });
  try {
    const work = createImageBitmap(blob, { premultiplyAlpha: 'premultiply' }).then(bitmap => {
      try {
        if (expired || !bitmap.width || !bitmap.height || Math.max(bitmap.width, bitmap.height) > 4096) return null;
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        context.transferFromImageBitmap(bitmap);
        return canvas;
      } finally { bitmap.close(); }
    }).catch(() => null);
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function registerSheet(textures: Phaser.Textures.TextureManager, key: string, sheet: Sheet, atlas: object) {
  if (textures.exists(key)) return textures.get(key);
  if ('naturalWidth' in sheet) return textures.addAtlas(key, sheet, atlas);
  const texture = textures.create(key, sheet);
  if (!texture) return null;
  try {
    const ready = textures.addAtlasJSONHash(key, texture, atlas);
    if (!ready) textures.remove(key);
    return ready;
  } catch (error) {
    textures.remove(key);
    throw error;
  }
}
