const KEY = 'spare-blocks-solved';

/** The IDs of the levels solved on this device. Empty if nothing usable is saved, or if saving isn't allowed. */
export function readSolved(): ReadonlySet<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Adds a level to the solved ones and saves them, if the device allows it. */
export function addSolved(solved: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const added = new Set([...readSolved(), ...solved, id]); // Another tab may have saved more since.
  try {
    localStorage.setItem(KEY, JSON.stringify([...added]));
  } catch {
    // Progress then lasts until the page is closed.
  }
  return added;
}
