// The dialogs: a new table (how many players), the question before resigning,
// and how to play.

import { html, nothing } from 'lit-html';
import { MAX_SEATS, MIN_SEATS } from '../model/protocol';
import { snailsPerTeam } from '../sim/world';
import { chooseSeats, closeDialog, confirmNew, resign } from '../store/actions';
import { state } from '../store/state';
import { ui } from '../words';
import { button, dialog } from './common';

export function dialogView() {
  const t = ui.t;
  const current = state.dialog;
  if (!current) return nothing;

  if (current.kind === 'new') {
    const options = Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => MIN_SEATS + i);
    const body = html`<div class="pz-dialog-body">
      <p class="pz-hint">${t('newTableText')}</p>
      <div class="pz-choices" role="radiogroup" aria-label=${t('players')}>
        ${options.map(
          (seats) => html`<button
            type="button"
            role="radio"
            aria-checked=${current.seats === seats ? 'true' : 'false'}
            class="pz-choice ${current.seats === seats ? 'pz-choice-on' : ''}"
            id="seats-${seats}"
            @click=${() => chooseSeats(seats)}
          >
            <span class="pz-choice-number">${seats}</span>
            <span class="pz-grow">
              <span class="pz-game-name">${t('playersN', { n: seats })}</span>
              <span class="pz-hint pz-block">${t('snailsEach', { n: snailsPerTeam(seats) })}</span>
            </span>
          </button>`,
        )}
      </div>
    </div>`;
    const actions = html`${button(t('cancel'), closeDialog, { kind: 'text', id: 'new-cancel' })}
    ${button(t('openTable'), confirmNew, { kind: 'primary', icon: 'check', id: 'new-confirm', busy: !!state.busy.open })}`;
    return dialog(t('newTable'), body, actions, 'new-dialog', 'plus');
  }

  if (current.kind === 'help') {
    const body = html`<div class="pz-dialog-body pz-help">
      <p>${t('helpGoal')}</p>
      <p>${t('helpTurn')}</p>
      <ul>
        <li><strong>${t('weaponRocket')}</strong>: ${t('helpRocket')}</li>
        <li><strong>${t('weaponGrenade')}</strong>: ${t('helpGrenade')}</li>
        <li><strong>${t('weaponDynamite')}</strong>: ${t('helpDynamite')}</li>
        <li><strong>${t('weaponTeleport')}</strong>: ${t('helpTeleport')}</li>
        <li><strong>${t('weaponSkip')}</strong>: ${t('helpSkip')}</li>
      </ul>
      <p>${t('helpControls')}</p>
      <p class="pz-hint">${t('keysHint')}</p>
      <p class="pz-hint">${t('helpLive')}</p>
    </div>`;
    return dialog(t('howToPlay'), body, button(t('close'), closeDialog, { kind: 'primary', id: 'help-close' }), 'help-dialog', 'info');
  }

  const g = current.g;
  const body = html`<div class="pz-dialog-body"><p>${t('resignText')}</p></div>`;
  const actions = html`${button(t('cancel'), closeDialog, { kind: 'text', id: 'resign-cancel' })}
  ${button(t('resign'), () => resign(g), { kind: 'danger', icon: 'flag', id: 'resign-confirm', busy: !!state.busy[`resign:${g}`] })}`;
  return dialog(t('resignTitle'), body, actions, 'resign-dialog', 'flag');
}
