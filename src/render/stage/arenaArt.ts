import type Phaser from 'phaser';
import { ARENA_IDS, type ArenaId } from './arenaJourney';
import { arenaChoice, matchArena, type ArenaRequest } from './arenaChoice';
import { pictureFault, type PaintedArena, type PictureFault } from './arenaTuning';
import auroraUrl from '../../../assets-src/arenas/aurora.webp?url';
import belfryUrl from '../../../assets-src/arenas/belfry.webp?url';
import forgeUrl from '../../../assets-src/arenas/forge.webp?url';
import jettyUrl from '../../../assets-src/arenas/jetty.webp?url';
import mapleUrl from '../../../assets-src/arenas/maple.webp?url';
import tempestUrl from '../../../assets-src/arenas/tempest.webp?url';

/** Addresses only: importing them fetches nothing. The legacy stage keeps its own loader. */
export const ARENA_ART: Readonly<Record<PaintedArena, string>> = {
  jetty: jettyUrl,
  belfry: belfryUrl,
  maple: mapleUrl,
  aurora: auroraUrl,
  forge: forgeUrl,
  tempest: tempestUrl,
};

export type ArenaLoadState = 'ready' | 'failed' | 'timeout' | 'stale' | PictureFault;
/** Registry key: the last picture request and how it ended, for diagnostics. */
export const ARENA_LOAD = 'arenaLoad';
/** Fighters are ready: how much longer a match may wait for its picture. */
const GRACE_MS = 2500;

let wanted: ArenaId | null = null;
const pending = new Map<ArenaId, Promise<ArenaLoadState>>();

export function arenaKey(id: ArenaId): string {
  return `arena-${id}`;
}

export function arenaUrl(id: ArenaId): string | undefined {
  return id === 'marineford' ? undefined : ARENA_ART[id];
}

export function arenaReady(scene: Phaser.Scene, id: ArenaId): boolean {
  return id !== 'marineford' && !!scene.textures?.exists(arenaKey(id));
}

/** Resolves with the work's value, or with `fallback` on rejection or after `ms`. Never rejects. */
export function settleWithin<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    const done = (value: T): void => {
      clearTimeout(timer);
      resolve(value);
    };
    work.then(done, () => done(fallback));
  });
}

function install(textures: Phaser.Textures.TextureManager, arena: ArenaId, image: HTMLImageElement): ArenaLoadState {
  const fault = pictureFault(image.naturalWidth, image.naturalHeight);
  if (fault) return fault;
  // A slow picture for an arena the player has since left is dropped, not kept in memory.
  if (wanted !== arena) return 'stale';
  try {
    if (!textures.exists(arenaKey(arena))) textures.addImage(arenaKey(arena), image);
  } catch {
    return 'failed';
  }
  return 'ready';
}

function fetchPicture(textures: Phaser.Textures.TextureManager, arena: ArenaId, url: string): Promise<ArenaLoadState> {
  let work = pending.get(arena);
  if (!work) {
    work = new Promise<ArenaLoadState>((resolve) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(install(textures, arena, image));
      image.onerror = () => resolve('failed');
      image.src = url;
    }).finally(() => {
      pending.delete(arena);
    });
    pending.set(arena, work);
  }
  return work;
}

/**
 * Starts the one picture this match needs and releases the others. Call it only after Fight has shut down.
 * Null means there is nothing to wait for. The promise never rejects and settles within the grace period;
 * the fight then uses the picture if it arrived and the legacy stage if it did not.
 */
export function prepareArena(scene: Phaser.Scene, request: ArenaRequest): Promise<void> | null {
  return beginArena(scene, request)?.() ?? null;
}

/** Start the download immediately, then allow grace time after required data is ready. */
export function beginArena(scene: Phaser.Scene, request: ArenaRequest): (() => Promise<void>) | null {
  const arena = matchArena(request, arenaChoice().get());
  const textures = scene.textures as Phaser.Textures.TextureManager | undefined;
  wanted = arena;
  if (!textures) return null;
  for (const id of ARENA_IDS) {
    if (id !== arena && textures.exists(arenaKey(id))) textures.remove(arenaKey(id));
  }
  const url = arenaUrl(arena);
  if (!url || textures.exists(arenaKey(arena)) || typeof Image === 'undefined') return null;
  const work = fetchPicture(textures, arena, url);
  return () => settleWithin<ArenaLoadState>(work, GRACE_MS, 'timeout').then((state) => {
    try {
      scene.registry.set(ARENA_LOAD, { arena, state });
    } catch { /* Diagnostics only; the game may already be gone. */ }
  });
}
