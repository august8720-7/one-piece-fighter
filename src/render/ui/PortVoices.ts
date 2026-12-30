import type Phaser from 'phaser';
import { sfx } from '../../audio/Sfx';
import { dialogueAuditions } from '../../audio/semanticDialogue1017';
import { waitingForVoice } from '../../characters/crewEdition';
import { ui } from '../screen';
import { portText, PORT } from './portArt';
import { UI } from './MenuList';

const SHOWCASE: Record<string, string[]> = {
  zoro: ['intro', 'sp_lion_song', 'sp_three_thousand_worlds', 'win'],
  kizaru: ['intro', 'sp_light_blade', 'ult_radiant_finale', 'win'],
  fujitora: ['intro', 'sp_horizontal_gravity', 'ult_heavenfall', 'win'],
  garp: ['intro', 'sp_cannonball', 'ult_galaxy_impact', 'win'],
  sengoku: ['intro', 'sp_palm_wave', 'ult_buddha_shock', 'win'],
  ryokugyu: ['intro', 'sp_root_sweep', 'ult_forest_crush', 'win'],
  whitebeard: ['intro', 'sp_quake_wave', 'sp_naginata_cleave', 'win'],
  bigmom: ['intro', 'sp_heavenly_fire', 'sp_thunder', 'ult_final_feast', 'win'],
  kaido: ['intro', 'sp_ragnaraku', 'ult_blast_breath', 'win'],
  luffy: ['intro', 'sp_gatling', 'ult_red_hawk', 'g5_awakening', 'win'],
  sanji: ['intro', 'sp_diable_combo', 'ult_ifrit_finale', 'win'],
  akainu: ['intro', 'sp_daifunka', 'sp_meteor_rain', 'ult_meigou_end', 'win'],
  aokiji: ['intro', 'sp_ice_mirror', 'sp_ice_pheasant', 'ult_ice_age', 'win'],
  shanks: ['intro', 'sp_divine_departure', 'ult_red_hair_finale', 'win'],
  labubu: ['intro', 'sp_pounce_rush', 'ult_monster_mayhem', 'win'],
  twinkle: ['intro', 'sp_tiny_star', 'ult_star_symphony', 'win'],
};

/** One opt-in audition at a time. Networking and playback stay with the game's real mixer. */
export class PortVoices {
  private timer: Phaser.Time.TimerEvent | undefined;
  private readonly button: Phaser.GameObjects.Text;
  private readonly caption: Phaser.GameObjects.Text;
  private turn = 0;
  private next = 0;
  private id = '';
  private auditions: readonly string[] = [];
  private closing = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.button = portText(scene, 930, 115, '试听台词    F2', 13, '#aeecf4', 1, UI.font, true)
      .setBackgroundColor('#091b2c').setPadding(ui(13), ui(8)).setDepth(9)
      .setInteractive({ useHandCursor: true }).on('pointerdown', () => this.playNext());
    this.caption = portText(scene, 670, 389, '', 14, PORT.cream, 0.5, UI.font, true)
      .setBackgroundColor('#091b2c').setPadding(ui(12), ui(5)).setDepth(9).setVisible(false);
    const kb = scene.input.keyboard;
    const key = (e: KeyboardEvent) => {
      if (!e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) this.playNext();
    };
    kb?.addCapture('F2');
    kb?.on('keydown-F2', key);
    const off = sfx().onVoice(line => {
      const show = !!line && line.cueId.startsWith(`voice.${this.id}.`) && !!line.text;
      this.caption.setText(show ? line.text : '').setVisible(show);
    });
    scene.events.once('shutdown', () => {
      this.closing = true;
      kb?.off('keydown-F2', key);
      kb?.removeCapture('F2');
      off();
      this.cancel();
    });
  }

  private cancel(): void {
    this.turn++;
    this.timer?.remove(false);
    this.timer = undefined;
    sfx().cancelPreview();
  }

  choose(id: string, initial = false): void {
    this.cancel();
    this.id = id;
    this.next = 0;
    this.auditions = waitingForVoice(id) ? [] : dialogueAuditions(id, SHOWCASE[id]);
    this.caption.setText('').setVisible(false);
    if (waitingForVoice(id)) {
      this.button.setText('日语原声待补').setColor(PORT.muted).setVisible(true).disableInteractive();
      return;
    }
    this.button.setText('试听台词    F2').setColor('#aeecf4').setVisible(this.auditions.length > 0)
      .setInteractive({ useHandCursor: true });
    // Move across several cards without starting a chorus of half-words.
    this.timer = this.scene.time.delayedCall(initial ? 950 : 220, () => {
      this.timer = undefined;
      if (!this.closing) void sfx().preview(`voice.${id}.select`).catch(() => undefined);
    });
  }

  private playNext(): void {
    const list = this.auditions;
    if (this.closing || !list.length) return;
    this.cancel();
    const part = list[this.next]!;
    const token = this.turn;
    const audio = sfx();
    const silent = audio.muted || audio.volume === 0 || audio.groupVolume('voice') === 0;
    if (silent) {
      this.caption.setText(audio.muted ? '在首页或声音设置中开启声音' : '请在声音设置中调高音量').setVisible(true);
      return;
    }
    this.button.setText('载入中…    F2');
    void audio.preview(`voice.${this.id}.${part}`).catch(() => false).then(ok => {
      if (this.closing || token !== this.turn) return;
      if (ok) {
        this.button.setText(`再听一句   ${this.next + 1}/${list.length}   F2`);
        this.next = (this.next + 1) % list.length;
      } else {
        this.button.setText('重新试听    F2');
      }
    });
  }
}
