import { SUBPIXEL, type FighterState, type HitEvent } from '@core/index';
import type { CharacterPresentation } from '../animations';

type Pose = { anim: string; index: number };
const MAGMA_CONTACT: Pose = { anim: 'sp_daifunka', index: 6 };
// Five calibrated lengths for each high/low pose, shared by both volleys.
// Choose once per hit from the measured wrist centres. A whiff never enters here.
const VOLLEY = Array.from({ length: 10 }, (_, i) => ({ anim: 'sp_gatling', index: i + 7 }));
type Arm = Pick<FighterState, 'x' | 'facing' | 'moveId' | 'moveInstance' | 'state' | 'stateFrame' | 'hitMask' | 'form'>;
interface ContactLength { id: string; instance: number; distance: number; segment: number; tick: number; launch: boolean }

/**
 * Pick an existing whole drawing at actual contact. Ranges come from the measured
 * wrist/root distances of the same move. Never shorten a miss or stretch a limb.
 */
export class PunchReach {
  private last: ContactLength | null = null;

  clear(): void { this.last = null; }

  observe(hit: HitEvent, f: Arm, segment: number): void {
    if (hit.projectile || !['hit', 'armor', 'block'].includes(hit.kind) || hit.moveId !== f.moveId || f.form) return;
    const distance = (hit.x - f.x) * f.facing / SUBPIXEL;
    if (distance <= 0 || !Number.isFinite(distance)) return;
    this.last = { id: hit.moveId, instance: f.moveInstance, distance, segment, tick: f.stateFrame, launch: hit.kind === 'hit' };
  }

  select(id: string, f: Arm, pose: Pose, art: CharacterPresentation | null, active: number | null): Pose {
    const last = this.last;
    if (!last || !art || art.style !== 'anime' || f.form || f.state !== 'attack' || f.moveInstance !== last.instance
      || f.moveId !== last.id || pose.anim !== last.id || !f.hitMask || (active !== null && active !== last.segment)) return pose;
    const { distance } = last;
    const { anim, index } = pose;
    let next = index;
    if (id === 'luffy') {
      if (anim === 'st_c' && index >= 1 && index <= 5) {
        // Further recovery frames must not extend a retracted punch again.
        // The next two authored fists are 36 and 61 world pixels from the root.
        // Using the 61px pose against a touching guard puts the fist beyond the torso.
        next = Math.max(index, distance <= 48 ? 6 : distance <= 78 ? 5 : distance <= 106 ? 4 : distance <= 123 ? 3 : distance <= 139 ? 2 : 1);
      } else if (active !== null && anim === 'sp_gigant_pistol' && index === 1) {
        // The short inflated fist holds during hitstop. The larger follow-through
        // appears on release only. A block never gets an unearned extension.
        if (distance <= 84 && (!last.launch || f.stateFrame - last.tick < 3)) next = 2;
        else next = distance < 167 ? 4 : distance < 227 ? 5 : 1;
      } else if (active === 2 && anim === 'ult_red_hawk' && index === 2) {
        if (distance <= 82 && (!last.launch || f.stateFrame - last.tick < 3)) next = 1;
        else next = distance < 138 ? 4 : distance < 185 ? 5 : 2;
      } else if (active !== null && anim === 'sp_bazooka' && index === 1) {
        if (distance <= 59 && (!last.launch || f.stateFrame - last.tick < 2)) next = 2;
        else next = distance < 115 ? 4 : distance < 148 ? 5 : 1;
      } else if (active !== null && anim === 'sp_rifle' && index === 1) {
        next = distance <= 48 ? 3 : distance <= 79 ? 2 : distance < 113 ? 5 : distance < 145 ? 6 : 1;
      } else if (anim === 'sp_gatling' || anim === 'sp_storm') {
        if (active !== null && (index === 1 || index === 3 || index === 4)) {
          if (distance < 70) next = distance <= 48 ? 5 : 2;
          else if (distance < (index === 3 ? 141 : 139)) {
            const range = distance < 86.5 ? 0 : distance < 101 ? 1 : distance < 114.5 ? 2 : distance < 127.5 ? 3 : 4;
            const choice = VOLLEY[(index === 3 ? 5 : 0) + range]!;
            if (art.attachments['luffy/sp_gatling/' + choice.index]) return choice;
          }
        } else if (active === null && index === 2 && distance <= 63) next = 5;
      } else if (anim === 'sp_rifle' && active === null && index === 2 && distance <= 63) {
        next = 3;
      }
    } else if (id === 'akainu') {
      // The untouched painting ends at 131px, between the release (92) and the long
      // fists (165/180/194). Reuse the exact same drawing across the three routes.
      const straight = (anim === 'st_c' && index === 1)
        || (anim === 'sp_daifunka' && index === 3)
        || (anim === 'sp_daifunka_ren' && (index === 3 || index === 4 || index === 7));
      const short = distance <= 96;
      if (straight && active !== null && !short && distance <= 138
        && art.attachments['akainu/sp_daifunka/6']) return MAGMA_CONTACT;
      if (anim === 'st_c' && index >= 1 && index <= 3) {
        next = Math.max(index, distance <= 51 ? 3 : short ? 2 : 1);
      } else if (active !== null && straight && short) {
        next = distance > 51 ? 2 : anim === 'sp_daifunka' ? 4 : 5;
      }
    }
    if (index === next || !art.attachments[`${id}/${anim}/${next}`]) return pose;
    return { anim, index: next };
  }
}
