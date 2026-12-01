// Pieces every screen uses: buttons, notices and the dialog, each in the
// shape Potok's page gives it, and the words for a game's players and state.

import { html, nothing, type TemplateResult } from 'lit-html';
import { abandoned } from '../model/lobby';
import { seatOf, type Game } from '../model/table';
import { closeDialog } from '../store/actions';
import { state } from '../store/state';
import { TEAM_COLORS } from '../game/renderer';
import { ui } from '../words';
import { icon, type IconName } from './icons';
import { personName } from './names';

export type ButtonKind = 'primary' | 'secondary' | 'soft' | 'text' | 'danger';

export function button(
  label: string,
  onClick: (event: Event) => void,
  options: { kind?: ButtonKind; id?: string; disabled?: boolean; icon?: IconName; title?: string; busy?: boolean; small?: boolean } = {},
) {
  return html`<button
    type="button"
    id=${options.id ?? nothing}
    class="pz-button pz-button-${options.kind ?? 'text'} ${options.small ? 'pz-button-small' : ''}"
    title=${options.title ?? nothing}
    ?disabled=${options.disabled || options.busy}
    aria-busy=${options.busy ? 'true' : nothing}
    @click=${onClick}
  >
    ${options.busy ? html`<span class="pz-spinner" aria-hidden="true"></span>` : options.icon ? icon(options.icon, 'size-4') : nothing}<span
      >${label}</span
    >
  </button>`;
}

export function iconButton(name: IconName, label: string, onClick: (event: Event) => void, options: { id?: string; className?: string } = {}) {
  return html`<button
    type="button"
    id=${options.id ?? nothing}
    class="pz-icon-button ${options.className ?? ''}"
    title=${label}
    aria-label=${label}
    @click=${onClick}
  >
    ${icon(name, 'size-5')}
  </button>`;
}

/** A dialog as Potok draws one: a sheet from the bottom on a phone, a card in the middle on a wide screen. */
export function dialog(title: string, body: TemplateResult, actions: TemplateResult, id: string, symbol: IconName | null) {
  return html`<div class="pz-backdrop" @click=${closeDialog}>
    <div
      class="pz-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="${id}-title"
      id=${id}
      @click=${(event: Event) => event.stopPropagation()}
      @keydown=${(event: KeyboardEvent) => event.key === 'Escape' && closeDialog()}
    >
      <header class="pz-dialog-head">
        ${symbol ? html`<span class="pz-tile pz-tile-small" aria-hidden="true">${icon(symbol)}</span>` : nothing}
        <h2 id="${id}-title" class="pz-dialog-title">${title}</h2>
        <button type="button" class="pz-icon-button" id="${id}-close" aria-label=${ui.t('close')} @click=${closeDialog}>${icon('close')}</button>
      </header>
      ${body}
      <footer class="pz-dialog-actions">${actions}</footer>
    </div>
  </div>`;
}

export function notice(text: string | TemplateResult, kind: 'info' | 'warning' = 'info', id?: string) {
  return html`<div class="pz-notice pz-notice-${kind}" role="status" id=${id ?? nothing}>
    <span class="pz-notice-icon" aria-hidden="true">${icon(kind === 'warning' ? 'warning' : 'info', 'size-4')}</span><span>${text}</span>
  </div>`;
}

/** A snail with its shell in a team's color. */
export function snailIcon(team: number | null, className = 'pz-snail-icon'): TemplateResult {
  const color = team === null ? 'currentColor' : TEAM_COLORS[team];
  return html`<svg class=${className} viewBox="0 0 32 24" aria-hidden="true">
    <path d="M3 21c-1-3 1-4 4-4h15c1-4 3-7 5-6.5 2 .6 2 3 1 6-.5 2-1.6 4.5-4 4.5z" class="pz-snail-body" />
    <path d="M24 11l1-6M27 11.5l2.5-5" class="pz-snail-stalk" />
    <circle cx="25" cy="4.6" r="1.3" class="pz-snail-eye" /><circle cx="29.7" cy="5.8" r="1.3" class="pz-snail-eye" />
    <circle cx="13" cy="12" r="8" fill=${color} class="pz-snail-shell" />
    <path d="M13 12m-1.5 0a1.5 1.5 0 1 0 3 0a3 3 0 1 0 -6 0a4.6 4.6 0 1 0 9.2 0" class="pz-snail-spiral" />
  </svg>`;
}

/** A dot that says whether someone has the app open; nothing where Potok has no live room. */
export function presenceDot(id: number): TemplateResult | typeof nothing {
  if (!state.room) return nothing;
  const here = id in state.present;
  return html`<span
    class="pz-dot ${here ? 'pz-dot-on' : ''}"
    role="img"
    aria-label=${ui.t(here ? 'present' : 'away')}
    title=${ui.t(here ? 'present' : 'away')}
  ></span>`;
}

// --- Games in words ---

export function playerName(game: Game, seat: number): string {
  const player = game.players[seat];
  return player ? personName(player.id, player.name) : '—';
}

/** The players' names: "ana, marko, jelena". */
export function playersLine(game: Game): string {
  return game.players.map((_, seat) => playerName(game, seat)).join(', ');
}

export type Tone = 'turn' | 'wait' | 'done' | 'muted';

/** What a game is at, for the viewer, in a few words. */
export function gameStatus(game: Game): { text: string; tone: Tone } {
  const t = ui.t;
  const mySeat = seatOf(game, state.me?.id ?? null);

  switch (game.phase) {
    case 'cancelled':
      return { text: t('statusCancelled'), tone: 'muted' };
    case 'open':
      return { text: t('statusSeats', { a: game.players.length, b: game.seats }), tone: 'wait' };
    case 'playing': {
      if (abandoned(game, state.now)) return { text: t('statusAbandoned'), tone: 'muted' };
      const team = game.turn?.team ?? -1;
      if (team === mySeat) return { text: t('statusYourTurn'), tone: 'turn' };
      return { text: t('statusTurnOf', { name: playerName(game, team) }), tone: 'wait' };
    }
    case 'over': {
      const result = game.result;
      if (!result || result.winner === null) return { text: t('statusDraw'), tone: 'done' };
      if (result.winner === mySeat) return { text: t('statusYouWon'), tone: 'done' };
      return { text: t('statusWin', { name: playerName(game, result.winner) }), tone: 'done' };
    }
  }
}
