export interface SaveEnvelope<T> { schemaVersion: number; savedAt: string; payload: T }

export class LocalSaveStore {
  constructor(private readonly key = 'bor-onsen-save-v1') {}

  write<T>(payload: T): void {
    const envelope: SaveEnvelope<T> = { schemaVersion: 1, savedAt: new Date().toISOString(), payload };
    localStorage.setItem(this.key, JSON.stringify(envelope));
  }

  read<T>(): T | null {
    const raw = localStorage.getItem(this.key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('schemaVersion' in value) || value.schemaVersion !== 1 || !('payload' in value)) {
      throw new Error('存档损坏或版本不兼容');
    }
    return value.payload as T;
  }
}
