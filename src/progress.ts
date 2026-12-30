// Keeps the player's progress on this device.
import { formatProgress, readProgress, type Progress } from './core/progression';

const KEY = 'spare-blocks-progress';

/** The progress saved on this device. There is none if nothing usable is saved, or if saving isn't allowed. */
export function loadProgress(): Progress {
  try {
    return readProgress(localStorage.getItem(KEY));
  } catch {
    return readProgress(null);
  }
}

/** Saves progress in place of what was saved before, if the device allows it. */
export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, formatProgress(progress));
  } catch {
    // Progress then lasts until the page is closed.
  }
}
