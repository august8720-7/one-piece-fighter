import rubber from './contactAtlas.json';
import magma from './magmaAtlas.json';
import type { FrameAttachments } from '../animations';

export interface ContactPage {
  file: string;
  bytes: number;
  sha256: string;
  runtime: string;
  width: number;
  height: number;
  anchors: Record<string, { x: number; y: number }>;
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
  attachments: Record<string, FrameAttachments>;
}

/** The additional drawings never replace an entry in the original animation table. */
export const CONTACT_PAGES: Readonly<Partial<Record<string, ContactPage>>> = { luffy: rubber, akainu: magma };

export function contactPage(id: string): ContactPage | undefined {
  return Object.hasOwn(CONTACT_PAGES, id) ? CONTACT_PAGES[id] : undefined;
}
