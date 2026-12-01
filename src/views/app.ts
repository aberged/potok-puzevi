// The whole app: a bar with the app and the group (or the way back to the
// lobby), the screen, and the dialog and toast over it. It draws in Potok's
// own look: the page's theme, its icons, its pill buttons and cards.

import { html, nothing } from 'lit-html';
import { showLobby } from '../store/actions';
import { boot } from '../store/data';
import { state, update } from '../store/state';
import { ui } from '../words';
import { button, iconButton, notice, playersLine, snailIcon } from './common';
import { dialogView } from './dialogs';
import { icon } from './icons';
import { lobbyView } from './lobby';
import { tableView } from './table';

function topBar() {
  const t = ui.t;
  const screen = state.screen;
  if (screen.kind === 'lobby') {
    return html`<header class="pz-topbar" id="topbar">
      <div class="pz-topbar-row">
        <span class="pz-tile" aria-hidden="true">${snailIcon(null)}</span>
        <div class="pz-topbar-title">
          <span class="pz-topbar-name" id="app-name">${t('appName')}</span>
          <span class="pz-topbar-sub">${state.groupName ? `${state.groupName} · ${t('appTagline')}` : t('appTagline')}</span>
        </div>
      </div>
    </header>`;
  }

  const game = state.games[screen.g];
  return html`<header class="pz-topbar" id="topbar">
    <div class="pz-topbar-row">
      ${iconButton('back', t('back'), showLobby, { id: 'back', className: 'pz-back' })}
      <div class="pz-topbar-title">
        <span class="pz-topbar-name">${game ? t('tableFor', { n: game.seats }) : t('appName')}</span>
        <span class="pz-topbar-sub">${game ? playersLine(game) : t('appTagline')}</span>
      </div>
    </div>
  </header>`;
}

function phaseView() {
  const t = ui.t;
  switch (state.phase) {
    case 'loading':
      return html`<div class="pz-loading" id="app-loading" role="status">
        <span class="pz-tile pz-pulse" aria-hidden="true">${snailIcon(null)}</span>
        <span class="pz-muted">${t('loading')}</span>
      </div>`;
    case 'failed':
      return html`<div class="pz-column">
        ${notice(t('failed'), 'warning', 'app-failed')}
        <div>${button(t('retry'), () => void boot(), { kind: 'secondary', icon: 'rotate', id: 'app-retry' })}</div>
      </div>`;
    case 'outdated':
      return html`<div class="pz-column">${notice(t('outdated'), 'warning', 'app-outdated')}</div>`;
    case 'previewFrame':
      return html`<div class="pz-column">${notice(t('previewFrame'), 'info', 'app-preview')}</div>`;
    case 'denied':
      return html`<div class="pz-column">
        <div class="pz-empty" id="app-denied">
          <span class="pz-tile" aria-hidden="true">${icon('users', 'size-6')}</span>
          <strong>${t('membersOnly')}</strong>
        </div>
      </div>`;
    case 'guest':
      return html`<div class="pz-column">
        <div class="pz-empty" id="app-guest">
          <span class="pz-tile" aria-hidden="true">${icon('person', 'size-6')}</span>
          <strong>${t('guestTitle')}</strong>
          <span class="pz-muted">${t('guestText')}</span>
          ${button(t('login'), () => void window.potok.openLogin().catch(() => {}), { kind: 'primary', icon: 'login', id: 'login' })}
        </div>
      </div>`;
    default:
      return null;
  }
}

function toast() {
  const current = state.toast;
  if (!current) return nothing;
  return html`<div class="pz-toast pz-toast-${current.kind}" role="status" id="pz-toast" @click=${() => update((s) => (s.toast = null))}>
    <span class="pz-toast-icon" aria-hidden="true">${icon(current.kind === 'error' ? 'warning' : 'check', 'size-4')}</span><span>${current.text}</span>
  </div>`;
}

export function appView() {
  const phase = phaseView();
  if (phase) return html`<div class="pz-root"><main class="pz-main">${phase}</main></div>`;

  const screen = state.screen;
  const inGame = screen.kind === 'table' && (state.games[screen.g]?.phase === 'playing' || state.games[screen.g]?.phase === 'over');
  return html`<div class="pz-root">
    ${topBar()}
    <main class="pz-main">
      <div class="pz-column ${inGame ? 'pz-wide' : 'pz-narrow'}">${screen.kind === 'table' ? tableView(screen.g) : lobbyView()}</div>
    </main>
    ${dialogView()} ${toast()}
  </div>`;
}
