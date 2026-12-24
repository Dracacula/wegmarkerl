const KEY = 'wegmarkerl.lastBackupAt';

export function readLastBackup(): string | null {
  return localStorage.getItem(KEY);
}

export function writeLastBackup(isoTime: string): void {
  localStorage.setItem(KEY, isoTime);
}
