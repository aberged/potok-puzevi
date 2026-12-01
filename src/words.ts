// The viewer's language for the whole app, set once from <html lang>.

import { translator, type Translate } from './i18n';

export const ui: { t: Translate } = { t: translator('sr') };

export function setUi(lang: string) {
  ui.t = translator(lang);
}
