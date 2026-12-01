// The lobby: which games go in which section for the viewer, and how far back
// the first loading reads. Games are played live, so a table nobody starts and
// a game nobody moves in soon leave the lobby's live sections.

import { seatOf, type Game } from './table';

/** A table that does not start within half an hour leaves the lobby. */
export const OPEN_TABLE_TTL_MS = 30 * 60 * 1000;
/** A game without a move for ten minutes counts as abandoned. */
export const STALE_GAME_MS = 10 * 60 * 1000;
/** How many of the newest tables the first loading reads completely. */
export const LOBBY_TABLES = 30;
export const FINISHED_SHOWN = 20;

export type Sections = {
  /** The viewer's games in play. */
  mine: Game[];
  /** Tables the viewer sits at, waiting to start. */
  waiting: Game[];
  /** Tables the viewer may sit down at. */
  open: Game[];
  /** Other people's games, to watch. */
  live: Game[];
  /** Over, or abandoned. */
  finished: Game[];
};

const newestFirst = (a: Game, b: Game) => b.lastId - a.lastId;

/** No value for a while: nobody is playing it any more. */
export function abandoned(game: Game, now: number): boolean {
  return game.phase === 'playing' && game.lastAt !== null && now - game.lastAt > STALE_GAME_MS;
}

export function lobbySections(games: Iterable<Game>, me: number | null, now: number): Sections {
  const sections: Sections = { mine: [], waiting: [], open: [], live: [], finished: [] };

  for (const game of games) {
    const seat = seatOf(game, me);
    if (game.phase === 'cancelled') continue;

    if (game.phase === 'open') {
      const fresh = game.lastAt === null || now - game.lastAt < OPEN_TABLE_TTL_MS;
      if (seat !== null) sections.waiting.push(game);
      else if (fresh && game.players.length < game.seats) sections.open.push(game);
    } else if (game.phase === 'playing' && !abandoned(game, now)) {
      if (seat !== null) sections.mine.push(game);
      else sections.live.push(game);
    } else sections.finished.push(game);
  }

  sections.mine.sort(newestFirst);
  sections.waiting.sort(newestFirst);
  sections.open.sort(newestFirst);
  sections.live.sort(newestFirst);
  sections.finished = sections.finished.sort(newestFirst).slice(0, FINISHED_SHOWN);
  return sections;
}

/** The id below which the first loading stops: the open of the K-th newest table. */
export function lobbyCutoff(openIds: number[], k = LOBBY_TABLES): number | null {
  if (openIds.length === 0) return null;
  const newest = [...openIds].sort((a, b) => b - a);
  return newest[Math.min(k, newest.length) - 1];
}
