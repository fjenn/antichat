/**
 * Settings > Advanced "Web search", app-wide: off, the web tools are never
 * offered to the model (no forced search either) and the + sheet hides its
 * Search entry. The setting itself lives in `ui/settings/store.ts`, which
 * applies it here.
 */
import {Emitter} from '../../contracts/common';

/** The tools that reach the web for the user's words. */
export const WEB_TOOLS: ReadonlySet<string> = new Set([
  'web_search',
  'read_url',
  'image_search',
]);

class WebSearchSwitch extends Emitter {
  allowed = true;

  setAllowed(allowed: boolean): void {
    if (allowed === this.allowed) {
      return;
    }
    this.allowed = allowed;
    this.emit();
  }
}

export const webSearchSwitch = new WebSearchSwitch();

/** The tool may be offered (always true for non-web tools). */
export function webToolAllowed(name: string): boolean {
  return webSearchSwitch.allowed || !WEB_TOOLS.has(name);
}
