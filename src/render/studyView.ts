/** Display-only tools for free training. Each new match starts with its normal controls. */
export const STUDY_VIEWS = ['normal', 'clean', 'motion', 'silhouette', 'arena'] as const;
export type StudyView = (typeof STUDY_VIEWS)[number];
export interface TrainingDisplay { view: StudyView }
export const STUDY_LABELS: Record<StudyView, string> = {
  normal: '正常对战', clean: '隐藏界面', motion: '仅看动作', silhouette: '人物轮廓', arena: '只看场地',
};
export const nextStudyView = (current: StudyView, direction: 1 | -1): StudyView =>
  STUDY_VIEWS[(STUDY_VIEWS.indexOf(current) + STUDY_VIEWS.length + direction) % STUDY_VIEWS.length]!;

const SHAKE_KEY = 'opf.shake.v1';
let shake: boolean | undefined;
export function allowShake(): boolean {
  if (shake === undefined) {
    try { shake = globalThis.localStorage?.getItem(SHAKE_KEY) !== 'off'; }
    catch { shake = true; }
  }
  return shake;
}
export function toggleShake(): void {
  shake = !allowShake();
  try { globalThis.localStorage?.setItem(SHAKE_KEY, shake ? 'on' : 'off'); }
  catch { /* Use the session setting. */ }
}
