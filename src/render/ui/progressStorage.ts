import type { PortStorage } from './portRun';

/** Records and trial stars use separate keys. A successful write to one never clears a warning about the other. */
export class ProgressStorage implements PortStorage {
  private readonly unreadable = new Set<string>();
  private readonly unsaved = new Set<string>();

  constructor(private readonly open: () => PortStorage) {}

  get warning(): boolean { return this.unreadable.size > 0 || this.unsaved.size > 0; }

  getItem(key: string): string | null {
    try {
      const value = this.open().getItem(key);
      this.unreadable.delete(key);
      return value;
    } catch (error) {
      this.unreadable.add(key);
      throw error;
    }
  }

  setItem(key: string, value: string): void {
    // Do not replace an existing record that this tab could not read and merge.
    if (this.unreadable.has(key)) {
      this.unsaved.add(key);
      throw new Error('无法读取已有成绩');
    }
    try {
      this.open().setItem(key, value);
      this.unsaved.delete(key);
    } catch (error) {
      this.unsaved.add(key);
      throw error;
    }
  }
}

export const progressStorage = new ProgressStorage(() => globalThis.localStorage);
export const SAVE_WARNING = '浏览器存储受限，本次新成绩可能只在当前页面保留。';
