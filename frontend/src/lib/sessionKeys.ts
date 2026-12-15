export const LAST_NON_ATLAS_PATH_KEY = 'wegmarkerl.lastNonAtlasPath';

export function clearLastNonAtlasPath(): void {
  try {
    window.sessionStorage.removeItem(LAST_NON_ATLAS_PATH_KEY);
  } catch {
    // Ignore storage access failures.
  }
}
