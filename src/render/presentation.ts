import uiArtManifest from './anime/uiArtManifest.json';
import { CREW_EDITION, CREW_PLAYABLE } from '../characters/crewEdition';
import { releasedPcRosterIds } from '../characters/rosterAvailability1004';

export type ArtStyle = 'legacy' | 'anime';
export type RenderQuality = 'high' | 'performance';
export type PresentationScope = 'full' | 'sample';

/** Kept outside combat state; scene navigation must carry this exact profile. */
export interface PresentationProfile {
  art: ArtStyle;
  quality: RenderQuality;
  scope: PresentationScope;
}

export type PresentationData = Partial<PresentationProfile>;
export const PRESENTATION = 'presentationProfile';
export const PRESENTATION_LOAD = 'presentationLoadResult';
export const PRESENTATION_VERSION = import.meta.env.DEV && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('rosterPreview') === '0929'
  ? '角色扩充候选 · 1013' : '四角色联动 · 0927';
type ReleaseArt = Readonly<Record<string, { image?: string; enabled?: boolean; pcRosterAccepted?: boolean }>>;
/** Count the same explicitly accepted roster used by production registration. */
export function releaseRosterVersion(records: ReleaseArt = uiArtManifest.characters): string {
  if (CREW_EDITION) return `海贼王 · ${CREW_PLAYABLE.length} 人参战`;
  const base = ['luffy', 'akainu', 'labubu', 'twinkle'];
  const ids = [...base.filter(id => records[id] && records[id]!.enabled !== false), ...releasedPcRosterIds(records)];
  if (ids.length === 6 && [...base, 'aokiji', 'shanks'].every(id => ids.includes(id))) return '六人联动 · 1017';
  if (ids.length === 4 && base.every(id => ids.includes(id))) return '四角色联动 · 0927';
  return `${ids.length}人联动`;
}
const LEGACY: PresentationProfile = { art: 'legacy', quality: 'performance', scope: 'full' };

interface Registry {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
}

export function resolvePresentation(data: PresentationData = {}, previous: PresentationProfile = LEGACY): PresentationProfile {
  const art = data.art === 'anime' || data.art === 'legacy' ? data.art : previous.art;
  return {
    art,
    quality: data.quality === 'high' || data.quality === 'performance' ? data.quality : previous.quality,
    scope: art === 'legacy' ? 'full' : data.scope === 'full' || data.scope === 'sample' ? data.scope : previous.scope,
  };
}

export function presentationFromQuery(query: URLSearchParams): PresentationProfile {
  if (CREW_EDITION) return { art: 'anime', quality: query.get('quality') === 'performance' ? 'performance' : 'high', scope: 'full' };
  const art = query.get('art') === 'anime' ? 'anime' : 'legacy';
  return resolvePresentation({
    art,
    quality: query.get('quality') === 'performance' || art === 'legacy' ? 'performance' : 'high',
    // Preserve the explicit 0912 training URL; a full request never becomes a sample silently.
    scope: query.get('scope') === 'sample' || (query.get('scope') !== 'full' && query.get('mode') === 'training' && art === 'anime') ? 'sample' : 'full',
  });
}

export function readPresentation(registry: Registry): PresentationProfile {
  return resolvePresentation((registry.get(PRESENTATION) as PresentationData | undefined) ?? {});
}

export function adoptPresentation(registry: Registry, data: PresentationData = {}): PresentationProfile {
  const profile = resolvePresentation(data, readPresentation(registry));
  registry.set(PRESENTATION, profile);
  if (typeof document !== 'undefined') document.body.dataset.art = profile.art;
  return profile;
}

export function legacyPresentation(profile: PresentationProfile): PresentationProfile {
  return { ...profile, art: 'legacy', scope: 'full' };
}

export function presentationLabel(profile: PresentationProfile): string {
  const version = profile.art === 'anime' && profile.scope === 'full' ? releaseRosterVersion() : PRESENTATION_VERSION;
  return `${version} · ${profile.art === 'anime' ? profile.scope === 'sample' ? '动漫动作内部样板' : '动漫版' : '旧版'}`;
}
