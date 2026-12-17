import { describe, expect, it } from 'vitest';
import { adoptPresentation, legacyPresentation, presentationFromQuery, readPresentation, releaseRosterVersion, resolvePresentation } from '../../src/render/presentation';
import { NEW_PC_ROSTER_IDS } from '../../src/characters/rosterAvailability1004';

describe('presentation navigation', () => {
  it('keeps art and quality through scenes that have no new data, including settings return', () => {
    const values = new Map<string, unknown>();
    const registry = { get: (key: string) => values.get(key), set: (key: string, value: unknown) => values.set(key, value) };
    const profile = presentationFromQuery(new URLSearchParams('art=anime&quality=performance&scope=full'));
    adoptPresentation(registry, profile);
    for (let navigation = 0; navigation < 5; navigation++) expect(adoptPresentation(registry)).toEqual(profile);
    expect(readPresentation(registry)).toEqual(profile);
    expect(resolvePresentation({ scope: 'sample' }, profile)).toEqual({ ...profile, scope: 'sample' });
  });

  it('distinguishes an explicit training sample from a full anime request', () => {
    expect(presentationFromQuery(new URLSearchParams('art=anime&mode=training'))).toEqual({ art: 'anime', quality: 'high', scope: 'sample' });
    expect(presentationFromQuery(new URLSearchParams('art=anime&mode=training&scope=full')).scope).toBe('full');
    expect(presentationFromQuery(new URLSearchParams('art=anime&mode=cpu')).scope).toBe('full');
    expect(presentationFromQuery(new URLSearchParams('art=anime')).scope).toBe('full');
  });

  it('changes to legacy only through the explicit action and restores full mode', () => {
    const anime = presentationFromQuery(new URLSearchParams('art=anime&mode=training'));
    expect(legacyPresentation(anime)).toEqual({ art: 'legacy', scope: 'full', quality: 'high' });
    expect(anime.art).toBe('anime');
  });

  it('keeps the accepted original four and six release titles', () => {
    const base = Object.fromEntries(['luffy', 'akainu', 'labubu', 'twinkle'].map(id => [id, { image: id }]));
    expect(releaseRosterVersion(base)).toBe('四角色联动 · 0927');
    expect(releaseRosterVersion({ ...base, aokiji: { pcRosterAccepted: true }, shanks: { pcRosterAccepted: true } })).toBe('六人联动 · 1017');
  });

  it('counts seven accepted fighters and excludes unaccepted, disabled and unknown entries', () => {
    const seven = Object.fromEntries(['luffy', 'akainu', 'labubu', 'twinkle', 'aokiji', 'shanks', 'sanji']
      .map(id => [id, { image: id, pcRosterAccepted: true }]));
    expect(releaseRosterVersion({ ...seven, zoro: { pcRosterAccepted: false }, kizaru: { pcRosterAccepted: true, enabled: false }, unknown: { pcRosterAccepted: true } })).toBe('7人联动');
  });

  it('continues counting the full 23-person roster when every actual entry is accepted', () => {
    const complete = Object.fromEntries(['luffy', 'akainu', 'labubu', 'twinkle', ...NEW_PC_ROSTER_IDS]
      .map(id => [id, { image: id, pcRosterAccepted: true }]));
    expect(releaseRosterVersion(complete)).toBe('23人联动');
  });
});
