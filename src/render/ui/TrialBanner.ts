import type Phaser from 'phaser';
import type { FightSim } from '@core/index';
import { reducedMotion } from '../motionPrefs';
import { font, ui } from '../screen';
import { UI } from './MenuList';
import type { MatchReport } from './matchReport';
import { portTrials } from './portFlow';
import { STAR, factsOf, openingLine, stripLine, type GoalState } from './portTrial';

export type TrialFeed = {
  sim: FightSim;
  report: MatchReport;
  /** Fight-phase logic frames of this bout. */
  frames: () => number;
  /** Pause, settings, the move list and diagnostics own the screen. */
  hidden: () => boolean;
};

const HOLD = 90;
const FADE = 24;
const FLARE = 40;
const TONE: Readonly<Record<GoalState, string>> = { open: '#c9dbe5', done: '#ffcf75', lost: '#7f93a1' };
const FLARE_TONE = '#fff5dc';

/**
 * Opening prompt (x 250..710, y 100..130) and a one-line goal strip (x 660..940, y 78..94).
 * Timing follows the logic frame. It only reads the simulation and the match report.
 */
export function attachTrialBanner(scene: Phaser.Scene, index: number, spar: boolean, feed: TrialFeed): void {
  const hero = feed.sim.state.fighters[0].def.id;
  const held = ((portTrials().marks(hero)[index] ?? 0) & STAR.goal) !== 0;
  const lead = scene.add.text(ui(480), ui(115), openingLine(index, spar, held), {
    fontFamily: UI.font, fontSize: font(15), color: '#fff5dc', fontStyle: 'bold',
    backgroundColor: '#0b1e30', padding: { x: ui(14), y: ui(5) },
  }).setOrigin(0.5).setDepth(57);
  lead.setScale(Math.min(1, ui(456) / Math.max(1, lead.width)));
  const strip = scene.add.text(ui(940), ui(86), '', {
    fontFamily: UI.font, fontSize: font(12), color: TONE.open, fontStyle: 'bold',
    backgroundColor: '#091b2b', padding: { x: ui(7), y: ui(2) },
  }).setOrigin(1, 0.5).setDepth(57).setStroke('#06121d', ui(3)).setVisible(false);
  let shown = '';
  let tone = TONE.open;
  let doneAt = -1;

  const tick = (): void => {
    const calm = reducedMotion();
    const w = feed.sim.state;
    if (feed.hidden()) {
      lead.setVisible(false);
      strip.setVisible(false);
      return;
    }
    const opening = w.phase === 'intro' || (w.phase === 'fight' && w.phaseFrame < HOLD + (calm ? 0 : FADE));
    lead.setVisible(opening);
    if (opening) lead.setAlpha(w.phase === 'intro' || calm ? 1 : Math.min(1, (HOLD + FADE - w.phaseFrame) / FADE));
    if (w.phase === 'intro') {
      strip.setVisible(false);
      return;
    }
    const won = w.roundOver && w.roundWinner === 0;
    const line = stripLine(index, factsOf(feed.report[0], feed.report[1], w.fighters[0], feed.frames(), won));
    // Show the instruction once. An early success/failure replaces it immediately.
    if (opening && line.state === 'open') {
      strip.setVisible(false);
      return;
    }
    lead.setVisible(false);
    if (line.text !== shown) {
      shown = line.text;
      strip.setText(shown).setScale(Math.min(1, ui(280) / Math.max(1, strip.width)));
    }
    if (line.state === 'done' && doneAt < 0) doneAt = w.frame;
    // One brighter beat on completion, then the settled colour. No repeated flashing.
    const next = line.state === 'done' && !calm && w.frame - doneAt < FLARE ? FLARE_TONE : TONE[line.state];
    if (next !== tone) {
      tone = next;
      strip.setColor(tone);
    }
    strip.setVisible(true);
  };

  scene.events.on('postupdate', tick);
  scene.events.once('shutdown', () => scene.events.off('postupdate', tick));
  tick();
}
