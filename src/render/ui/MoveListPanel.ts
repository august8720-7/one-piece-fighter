import Phaser from 'phaser';
import { moveTitle } from '../../characters/crewEdition';
import { Btn, type FighterDef, type InputFrame, type MoveData, type ControlModes } from '@core/index';
import { keyLabel, type KeyBinding, type KeyConfig } from '@input/keymap';
import { LAYOUT_H as SCREEN_H, LAYOUT_W as SCREEN_W } from '../screen';
import { layoutGroup } from './layoutGroup';
import { UI } from './MenuList';
import { MOVE_GROUPS, MOVES_PER_PAGE, moveCommand, moveProperties, movesInGroup } from './moveListData';

export class MoveListPanel {
  private readonly nodes: Phaser.GameObjects.GameObject[] = [];
  private cfg: KeyConfig | null = null;
  private facing: [boolean, boolean] = [true, false];
  private groupIndex = 0;
  private page = 0;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly defs: [FighterDef, FighterDef],
    private readonly modes: ControlModes = ['classic', 'classic'],
    private readonly resolveDefs?: () => [FighterDef, FighterDef],
    private readonly onClose?: () => void,
  ) {}

  private get currentDefs(): [FighterDef, FighterDef] { return this.resolveDefs?.() ?? this.defs; }

  toggle(cfg: KeyConfig, facing: [boolean, boolean]): void {
    if (this.visible) this.hide();
    else this.show(cfg, facing);
  }

  hide(): void {
    this.visible = false;
    this.clear();
  }

  private clear(): void {
    for (const n of this.nodes) n.destroy();
    this.nodes.length = 0;
  }

  show(cfg: KeyConfig, facing: [boolean, boolean]): void {
    this.cfg = cfg;
    this.facing = facing;
    this.visible = true;
    this.draw();
  }

  /** 键盘和手柄共用方向输入，返回 true 表示请求关闭。 */
  update(input: InputFrame): boolean {
    const bits = input.p1 | input.p2;
    if (bits & Btn.B) return true;
    if (bits & (Btn.Left | Btn.Right)) {
      this.groupIndex = (this.groupIndex + (bits & Btn.Left ? MOVE_GROUPS.length - 1 : 1)) % MOVE_GROUPS.length;
      this.page = 0;
      this.draw();
    } else if (bits & (Btn.Up | Btn.Down)) {
      const pages = this.pageCount();
      this.page = (this.page + (bits & Btn.Up ? pages - 1 : 1)) % pages;
      this.draw();
    }
    return false;
  }

  private pageCount(): number {
    const group = MOVE_GROUPS[this.groupIndex]!.id;
    return Math.max(1, ...this.currentDefs.map((def) => Math.ceil(movesInGroup(def, group).length / MOVES_PER_PAGE)));
  }

  private draw(): void {
    const cfg = this.cfg;
    if (!cfg) return;
    this.clear();
    const bg = this.scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x071929, 1).setOrigin(0).setDepth(210);
    const title = this.scene.add
      .text(SCREEN_W / 2, 12, '出招表', { fontFamily: UI.font, fontSize: '26px', color: UI.text, fontStyle: 'bold' })
      .setOrigin(0.5, 0)
      .setDepth(211)
      .setStroke('#071423', 2);
    const hint = this.scene.add
      .text(SCREEN_W / 2, SCREEN_H - 18, `${keyLabel(cfg.p1.Left)} / ${keyLabel(cfg.p1.Right)} 切换分类    ${this.pageCount() > 1 ? keyLabel(cfg.p1.Up) + ' / ' + keyLabel(cfg.p1.Down) + ' 翻页    ' : ''}${keyLabel(cfg.p1.B)} / Esc 关闭    ·    方向按当前朝向显示，+ 表示同时按`, {
        fontFamily: UI.font,
        fontSize: '13px',
        color: UI.dim,
      })
      .setOrigin(0.5)
      .setDepth(211);
    this.nodes.push(bg, title, hint);
    if (this.onClose) {
      this.nodes.push(this.scene.add.text(SCREEN_W - 24, 23, '关闭   Esc', {
        fontFamily: UI.font, fontSize: '14px', color: UI.text, backgroundColor: '#294458', padding: { x: 12, y: 5 },
      }).setOrigin(1, 0).setDepth(212).setInteractive({ useHandCursor: true }).on('pointerdown', this.onClose));
    }
    MOVE_GROUPS.forEach((group, i) => {
      const active = i === this.groupIndex;
      const tab = this.scene.add.text(138 + i * 228, 70, group.label, {
        fontFamily: UI.font, fontSize: '16px', fontStyle: 'bold', color: active ? '#081c2d' : '#cbdeea',
        backgroundColor: active ? '#ffcf75' : '#153149', fixedWidth: 224, align: 'center', padding: { y: 6 },
      }).setOrigin(0.5).setDepth(211).setInteractive({ useHandCursor: true });
      tab.on('pointerdown', () => { this.groupIndex = i; this.page = 0; this.draw(); });
      this.nodes.push(tab);
    });
    const cols: [FighterDef, KeyBinding, boolean, number][] = [
      [this.currentDefs[0], cfg.p1, this.facing[0], 28],
      [this.currentDefs[1], cfg.p2, this.facing[1], SCREEN_W / 2 + 16],
    ];
    const groupId = MOVE_GROUPS[this.groupIndex]!.id;
    const rowsBySide = cols.map(([def]) => movesInGroup(def, groupId));
    const rowHeight = Math.min(51, Math.floor(320 / Math.max(1, Math.min(MOVES_PER_PAGE, Math.max(...rowsBySide.map(rows => rows.length))))));
    for (const [player, [def, bind, face, x]] of cols.entries()) {
      const rows = rowsBySide[player]!;
      const accent = player === 0 ? UI.p1 : UI.p2;
      const mode = this.modes[player] === 'simple' ? '一键技能' : '经典搓招';
      const head = this.scene.add
        .text(x, 97, `P${player + 1}    ${def.name} ${face ? '→' : '←'}`, { fontFamily: UI.font, fontSize: '17px', color: accent, fontStyle: 'bold' })
        .setDepth(211);
      const info = this.scene.add.text(x + 436, 100, `${mode}    /    ${rows.length} 招`, {
        fontFamily: UI.font, fontSize: '13px', color: UI.dim,
      }).setOrigin(1, 0).setDepth(211);
      const keys = this.scene.add.text(x, 122, `移动    ${keyLabel(bind.Left)} 左     ${keyLabel(bind.Right)} 右     ${keyLabel(bind.Up)} 跳     ${keyLabel(bind.Down)} 蹲`, {
        fontFamily: UI.font, fontSize: '13px', color: '#bfd2df',
      }).setDepth(211);
      this.nodes.push(head, info, keys);
      const pageRows = rows.slice(this.page * MOVES_PER_PAGE, (this.page + 1) * MOVES_PER_PAGE);
      pageRows.forEach((move, i) => this.drawMove(move, bind, face, x, 145 + i * rowHeight, player as 0 | 1, rowHeight, def.skillSlots));
      if (!pageRows.length) {
        this.nodes.push(this.scene.add.text(x, 163, rows.length ? '本角色的招式已在前页列出' : '本角色无此类招式', {
          fontFamily: UI.font, fontSize: '15px', color: UI.dim,
        }).setDepth(211));
      }
    }
    const pages = this.pageCount();
    const simple = this.modes.includes('simple') && (groupId === 'special' || groupId === 'super');
    const help = simple ? '手柄先按住 RT，再按对应键。出招需满足气量和动作衔接条件。'
      : groupId === 'ground' ? '下段要蹲防，中段要站防。换边后，防御方向也会改变。'
      : groupId === 'air_throw' ? '跳起后再出空中招式，投技需要贴近对手。' : '连续输入方向，再按拳或脚。注意招式所需的气量。';
    const footer = this.scene.add.text(SCREEN_W / 2, 493, pages > 1 ? `${this.page + 1} / ${pages} 页` : help, {
      fontFamily: UI.font, fontSize: '13px', color: UI.accent,
    }).setOrigin(0.5).setDepth(211);
    this.nodes.push(footer);
    if (pages > 1) {
      for (const offset of [-1, 1]) {
        const control = this.scene.add.text(SCREEN_W / 2 + offset * 300, 489, offset === -1 ? '◀ 上页' : '下页 ▶', {
          fontFamily: UI.font, fontSize: '14px', color: UI.title,
        }).setOrigin(0.5).setDepth(211).setInteractive({ useHandCursor: true });
        control.on('pointerdown', () => { this.page = (this.page + offset + pages) % pages; this.draw(); });
        this.nodes.push(control);
      }
    }
    const group = layoutGroup(this.scene, [...this.nodes], 210);
    this.nodes.length = 0;
    this.nodes.push(group);
  }

  private drawMove(move: MoveData, bind: KeyBinding, face: boolean, x: number, y: number, player: 0 | 1, height: number, slots?: readonly string[]): void {
    const tall = height >= 44;
    const center = y + (height - 2) / 2;
    const row = this.scene.add.rectangle(x - 3, y, 442, height - 2, 0x102b40).setOrigin(0).setDepth(210);
    const name = this.scene.add.text(x + 7, tall ? center - 10 : center, moveTitle(move), {
      fontFamily: UI.font, fontSize: '15px', color: UI.text, fontStyle: 'bold',
    }).setOrigin(0, 0.5).setDepth(211);
    const properties = this.scene.add.text(x + 430, tall ? center - 10 : center, moveProperties(move), {
      fontFamily: UI.font, fontSize: '13px', color: '#acc7d6',
    }).setOrigin(1, 0.5).setDepth(211);
    const command = this.scene.add.text(x + (tall ? 7 : 126), tall ? center + 10 : center,
      moveCommand(move, bind, face, this.modes[player], slots), {
        fontFamily: UI.font, fontSize: '14px', color: '#ffd47f',
      }).setOrigin(0, 0.5).setDepth(211);
    name.setScale(Math.min(1, (tall ? 226 : 115) / Math.max(1, name.width)));
    command.setScale(Math.min(1, (tall ? 418 : 294 - properties.width) / Math.max(1, command.width)));
    this.nodes.push(row, name, properties, command);
  }
}
