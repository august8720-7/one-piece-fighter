import manifest from '../../../scripts/roster_teaching1020.json';
import type { RolePlaystyle } from './rolePlaystyles';
import type { RolePracticeDef } from './rolePractice';

interface RosterTeaching {
  id: string;
  name: string;
  sources: readonly string[];
  tutorialSpecial: { moveId: string; name: string };
  playstyle: RolePlaystyle;
  practices: readonly RolePracticeDef[];
}

/** Explicit real move IDs, not a fallback for unknown or unimplemented characters. */
export const ROSTER_TEACHING1020 = manifest.characters as unknown as readonly RosterTeaching[];
export const ROSTER_TUTORIAL_SPECIALS1020 = Object.fromEntries(ROSTER_TEACHING1020.map(role => [role.id, role.tutorialSpecial]));
export const ROSTER_PLAYSTYLES1020 = Object.fromEntries(ROSTER_TEACHING1020.map(role => [role.id, role.playstyle]));
export const ROSTER_PRACTICES1020 = ROSTER_TEACHING1020.flatMap(role => role.practices);
