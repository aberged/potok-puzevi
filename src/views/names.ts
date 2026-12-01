// Names of people as the app knows them from the values.

import { state } from '../store/state';
import { ui } from '../words';

/** A profile's name, or "you" for the viewer. */
export function personName(id: number, name: string | null): string {
  if (id === state.me?.id) return ui.t('you');
  return name ?? ui.t('unknownPlayer', { n: id });
}
