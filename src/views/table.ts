// One table: before the game, the seats and who sits in them; once it starts,
// the game screen (views/game.ts).

import { html, nothing } from 'lit-html';
import { seatOf, type Game } from '../model/table';
import { cancelTable, join, leave, showLobby, startGame } from '../store/actions';
import { state } from '../store/state';
import { ui } from '../words';
import { button, notice, playerName, presenceDot, snailIcon } from './common';
import { gameView } from './game';

function seats(game: Game) {
  const t = ui.t;
  return html`<ul class="pz-seats" id="seats">
    ${Array.from({ length: game.seats }, (_, seat) => {
      const player = game.players[seat];
      return html`<li class="pz-seat ${player ? '' : 'pz-seat-empty'}" id="seat-${seat}">
        ${snailIcon(player ? seat : null)}
        <span class="pz-grow">${player ? playerName(game, seat) : t('seatFree')}</span>
        ${player ? presenceDot(player.id) : nothing}
        ${seat === 0 && player ? html`<span class="pz-chip pz-chip-muted">${t('host')}</span>` : nothing}
      </li>`;
    })}
  </ul>`;
}

function waitingRoom(game: Game) {
  const t = ui.t;
  const g = game.g;
  const seat = seatOf(game, state.me?.id ?? null);
  const full = game.players.length >= game.seats;
  const actions = [];
  if (seat === null && !full) actions.push(button(t('sitDown'), () => join(g), { kind: 'primary', icon: 'play', id: 'sit-down', busy: !!state.busy[`join:${g}`] }));
  if (seat === 0) {
    actions.push(
      button(t('startNow'), () => startGame(g), {
        kind: 'primary',
        icon: 'play',
        id: 'start-game',
        disabled: game.players.length < 2,
        busy: !!state.busy[`start:${g}`],
      }),
    );
    actions.push(button(t('cancelTable'), () => cancelTable(g), { kind: 'secondary', icon: 'close', id: 'cancel-table', busy: !!state.busy[`cancel:${g}`] }));
  } else if (seat !== null) actions.push(button(t('standUp'), () => leave(g), { kind: 'secondary', icon: 'logout', id: 'leave-table', busy: !!state.busy[`leave:${g}`] }));

  return html`<section class="pz-card" id="waiting-room">
    <div class="pz-card-head">
      <span class="pz-tile pz-tile-small" aria-hidden="true">${snailIcon(null)}</span>
      <h2 class="pz-card-title">${t('tableFor', { n: game.seats })}</h2>
      <span class="pz-hint">${t('statusSeats', { a: game.players.length, b: game.seats })}</span>
    </div>
    ${seats(game)}
    ${notice(seat === 0 ? t('hostHint') : seat !== null ? t('seatedHint') : t('openHint'), 'info', 'waiting-hint')}
    ${actions.length ? html`<div class="pz-actions pz-actions-start" id="table-actions">${actions}</div>` : nothing}
  </section>`;
}

export function tableView(g: string) {
  const t = ui.t;
  const game = state.games[g];
  if (!game || !state.complete[g]) {
    const loading = state.fetching[g] || (!game && state.loadingLobby);
    return html`<section class="pz-card" id="table-missing">
      ${loading ? html`<p class="pz-muted pz-pulse pz-center" role="status">${t('loadingGame')}</p>` : notice(t('gameMissing'), 'warning')}
      <div>${button(t('back'), showLobby, { kind: 'secondary', icon: 'back', id: 'missing-back' })}</div>
    </section>`;
  }

  if (game.phase === 'open') return waitingRoom(game);
  if (game.phase === 'cancelled') {
    return html`<section class="pz-card" id="table-cancelled">
      ${notice(t('statusCancelled'), 'info')}
      <div>${button(t('back'), showLobby, { kind: 'secondary', icon: 'back', id: 'cancelled-back' })}</div>
    </section>`;
  }
  return gameView(game);
}
