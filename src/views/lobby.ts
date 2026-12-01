// The lobby: a way to open a table, then the viewer's games and everyone
// else's, by section. Only games whose whole history is loaded are listed.

import { html, nothing } from 'lit-html';
import { lobbySections } from '../model/lobby';
import type { Game } from '../model/table';
import { join, openHelp, openNewDialog, showTable } from '../store/actions';
import { state } from '../store/state';
import { ui } from '../words';
import { button, gameStatus, playersLine, snailIcon } from './common';
import { icon } from './icons';

function row(game: Game, open: boolean) {
  const status = gameStatus(game);
  return html`<li>
    <div class="pz-game-row" id="game-${game.g}" role="button" tabindex="0"
      @click=${() => showTable(game.g)}
      @keydown=${(event: KeyboardEvent) => (event.key === 'Enter' || event.key === ' ') && showTable(game.g)}
    >
      <span class="pz-tile pz-tile-small pz-game-tile" aria-hidden="true">${snailIcon(null)}</span>
      <span class="pz-grow">
        <span class="pz-game-name">${ui.t('tableFor', { n: game.seats })}</span>
        <span class="pz-game-players">${playersLine(game)}</span>
      </span>
      ${open
        ? button(ui.t('sit'), (event) => {
            event.stopPropagation();
            join(game.g);
          }, { kind: 'primary', small: true, id: `sit-${game.g}`, busy: !!state.busy[`join:${game.g}`] })
        : html`<span class="pz-chip pz-chip-${status.tone}">${status.text}</span>`}
      <span class="pz-muted pz-row-arrow" aria-hidden="true">${icon('right', 'size-4')}</span>
    </div>
  </li>`;
}

function section(id: string, title: string, games: Game[], open = false) {
  if (games.length === 0) return nothing;
  return html`<section class="pz-section" id=${id}>
    <div class="pz-section-head">
      <h2 class="pz-section-title">${title}</h2>
      <span class="pz-count">${games.length}</span>
    </div>
    <ul class="pz-game-list">${games.map((game) => row(game, open))}</ul>
  </section>`;
}

/** Who else has the app open now, where Potok has a live room. */
function presentLine() {
  if (!state.room) return nothing;
  const others = Object.entries(state.present)
    .filter(([id]) => Number(id) !== state.me?.id)
    .map(([, name]) => name)
    .sort((a, b) => a.localeCompare(b));
  if (others.length === 0) return html`<p class="pz-hint" id="present-now">${ui.t('presentNobody')}</p>`;
  return html`<p class="pz-present" id="present-now"><span class="pz-dot pz-dot-on" aria-hidden="true"></span>${ui.t('presentNow', { names: others.join(', ') })}</p>`;
}

export function lobbyView() {
  const t = ui.t;
  const games = Object.values(state.games).filter((game) => state.complete[game.g]);
  const sections = lobbySections(games, state.me?.id ?? null, state.now);
  const empty = Object.values(sections).every((list) => list.length === 0);

  return html`
    <section class="pz-card pz-hero" id="lobby-hero">
      <div class="pz-card-head">
        <span class="pz-tile pz-hero-tile" aria-hidden="true">${snailIcon(0, 'pz-snail-icon pz-snail-big')}</span>
        <div class="pz-grow">
          <h2 class="pz-card-title">${t('heroTitle')}</h2>
          <p class="pz-hint">${t('heroText')}</p>
        </div>
      </div>
      ${presentLine()}
      <div class="pz-actions pz-actions-start">
        ${button(t('newTable'), () => openNewDialog(), { kind: 'primary', icon: 'plus', id: 'new-table' })}
        ${button(t('howToPlay'), openHelp, { kind: 'secondary', icon: 'info', id: 'help' })}
      </div>
    </section>
    ${section('section-mine', t('sectionMine'), sections.mine)}
    ${section('section-waiting', t('sectionWaiting'), sections.waiting)}
    ${section('section-open', t('sectionOpen'), sections.open, true)}
    ${section('section-live', t('sectionLive'), sections.live)}
    ${sections.finished.length
      ? html`<details class="pz-section pz-finished" id="section-finished">
          <summary class="pz-section-head">
            <h2 class="pz-section-title">${t('sectionFinished')}</h2>
            <span class="pz-count">${sections.finished.length}</span>
            <span class="pz-muted pz-summary-arrow" aria-hidden="true">${icon('down', 'size-4')}</span>
          </summary>
          <ul class="pz-game-list">${sections.finished.map((game) => row(game, false))}</ul>
        </details>`
      : nothing}
    ${empty && !state.loadingLobby
      ? html`<div class="pz-empty" id="lobby-empty">
          <span class="pz-tile" aria-hidden="true">${snailIcon(null)}</span>
          <strong>${t('emptyLobby')}</strong>
          <span class="pz-muted">${t('emptyLobbyHint')}</span>
        </div>`
      : nothing}
    ${state.loadingLobby ? html`<p class="pz-hint pz-center pz-pulse" id="lobby-loading">${t('loadingMore')}</p>` : nothing}
  `;
}
