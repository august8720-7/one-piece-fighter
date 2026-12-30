import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeSheet, registerSheet, sheetHeight, sheetWidth } from '../../src/render/anime/decodeSheet';
import type Phaser from 'phaser';

const blob = new Blob([new Uint8Array(60_000)], { type: 'image/webp' });
function context() {
  const transfer = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({ transferFromImageBitmap: transfer }) };
  vi.stubGlobal('document', { createElement: () => canvas });
  const image = { width: 4096, height: 2048, close: vi.fn() };
  const create = vi.fn(async () => image);
  vi.stubGlobal('createImageBitmap', create);
  return { canvas, transfer, image, create };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('combat texture decode', () => {
  it('transfers once, keeps original density and releases the decoder handle', async () => {
    const { canvas, transfer, image, create } = context();
    const sheet = await decodeSheet(blob, 100);
    expect(sheet).toBe(canvas);
    expect(sheetWidth(sheet!)).toBe(4096);
    expect(sheetHeight(sheet!)).toBe(2048);
    expect(transfer).toHaveBeenCalledExactlyOnceWith(image);
    expect(create).toHaveBeenCalledWith(blob, { premultiplyAlpha: 'premultiply' });
    expect(image.close).toHaveBeenCalledOnce();
  });

  it('keeps the regular image path when unsupported, rejected, tiny, or outside the page size budget', async () => {
    const { image, transfer, create } = context();
    expect(await decodeSheet(new Blob(['a']), 100)).toBeNull();
    expect(create).not.toHaveBeenCalled();
    image.width++;
    expect(await decodeSheet(blob, 100)).toBeNull();
    expect(image.close).toHaveBeenCalledOnce();
    create.mockRejectedValueOnce(new Error('unsupported codec'));
    expect(await decodeSheet(blob, 100)).toBeNull();
    vi.stubGlobal('createImageBitmap', undefined);
    expect(await decodeSheet(blob, 100)).toBeNull();
    expect(transfer).not.toHaveBeenCalled();
  });

  it('does not upload an image after timeout, even if the native decoder completes late', async () => {
    vi.useFakeTimers();
    const { transfer, image, create } = context();
    let finish!: (value: typeof image) => void;
    create.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const wait = expect(decodeSheet(blob, 8000)).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(8001);
    await wait;
    finish(image);
    await vi.advanceTimersByTimeAsync(1);
    expect(transfer).not.toHaveBeenCalled();
    expect(image.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reuses registered textures, removing a partially parsed atlas before retrying', () => {
    const image = documentMock();
    const atlas = {};
    const target = {};
    const fake = { exists: vi.fn(() => false), get: vi.fn(() => target),
      create: vi.fn(() => target), addAtlasJSONHash: vi.fn(() => target), remove: vi.fn() };
    const manager = fake as unknown as Phaser.Textures.TextureManager;
    fake.addAtlasJSONHash.mockImplementationOnce(() => { throw new Error('parser failed'); });
    expect(() => registerSheet(manager, 'fighter', image, atlas)).toThrow(/parser failed/);
    expect(fake.remove).toHaveBeenCalledExactlyOnceWith('fighter');
    expect(registerSheet(manager, 'fighter', image, atlas)).toBe(target);
    fake.exists.mockReturnValue(true);
    expect(registerSheet(manager, 'fighter', image, atlas)).toBe(target);
    expect(fake.create).toHaveBeenCalledTimes(2);
    expect(fake.addAtlasJSONHash).toHaveBeenCalledTimes(2);
  });
});

function documentMock(): HTMLCanvasElement {
  return { width: 128, height: 128 } as HTMLCanvasElement;
}
