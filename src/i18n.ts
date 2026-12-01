// The app's words. Potok's page says its language on the frame's <html lang>
// ("sr", "sr-Cyrl" or "en"), and nothing else tells an app. Serbian is the
// reference, as in Potok, and Cyrillic comes from it. `{n}`, `{a}`, `{b}`,
// `{name}` and the like are filled in. Past tense in Serbian says whether a
// person is a man or a woman, and a player's name does not, so no sentence
// about a player uses it.

export type Lang = 'sr' | 'sr-Cyrl' | 'en';

const sr = {
  appName: 'Puževi',
  appTagline: 'Artiljerija za 2 do 4 igrača',
  loading: 'Učitavam partije…',
  failed: 'Aplikacija se nije učitala. Pokušaj ponovo.',
  retry: 'Pokušaj ponovo',
  outdated: 'Otvori stranicu ponovo da bi aplikacija radila.',
  previewFrame: 'U pregledu podešavanja aplikacija ne radi. Sačuvaj grupu i otvori opis.',
  membersOnly: 'Partije igraju i gledaju samo članovi grupe.',
  guestTitle: 'Prijavi se da igraš',
  guestText: 'Partije igraju i gledaju samo prijavljeni članovi grupe.',
  login: 'Prijavi se',
  close: 'Zatvori',
  cancel: 'Otkaži',
  back: 'Nazad u salu',

  heroTitle: 'Bitka puževa',
  heroText: 'Timovi puževa se smenjuju i gađaju preko ostrva iznad potoka. Otvori sto za 2 do 4 igrača ili sedi za tuđi. Igra se uživo, a ostali članovi grupe gledaju.',
  newTable: 'Novi sto',
  howToPlay: 'Kako se igra',
  sectionMine: 'Tvoje partije',
  sectionWaiting: 'Čekaš igrače',
  sectionOpen: 'Slobodni stolovi',
  sectionLive: 'Uživo',
  sectionFinished: 'Završene partije',
  emptyLobby: 'Još nema partija',
  emptyLobbyHint: 'Otvori prvi sto i pozovi ostale da sednu.',
  loadingMore: 'Učitavam starije partije…',

  tableFor: 'Sto za {n}',
  sit: 'Sedi',
  statusSeats: '{a} od {b} igrača',
  statusCancelled: 'Sto je zatvoren',
  statusAbandoned: 'Prekinuto',
  statusYourTurn: 'Tvoj potez',
  statusTurnOf: 'Na potezu: {name}',
  statusDraw: 'Nerešeno',
  statusYouWon: 'Pobeda je tvoja',
  statusWin: 'Pobeda: {name}',
  reasonLeft: 'Ostali igrači više nisu u igri.',
  you: 'ti',
  unknownPlayer: 'igrač {n}',

  seatFree: 'Slobodno mesto',
  host: 'domaćin',
  sitDown: 'Sedi za sto',
  startNow: 'Počni partiju',
  cancelTable: 'Zatvori sto',
  standUp: 'Ustani',
  hostHint: 'Partija počinje sama kad se sva mesta popune. Možeš da je pokreneš i ranije, čim sede bar dva igrača.',
  seatedHint: 'Sediš za stolom. Partija počinje kad se mesta popune ili kad je domaćin pokrene, pa ostani na ovoj strani.',
  openHint: 'Sedi za sto da igraš. Igra se uživo, pa ostani tu dok partija traje.',
  loadingGame: 'Učitavam partiju…',
  gameMissing: 'Ova partija nije pronađena.',

  teamLeft: 'van igre',
  wind: 'Vetar',
  catchingUp: 'sustiže',
  weapons: 'Oružje',
  weaponRocket: 'Raketa',
  weaponGrenade: 'Granata',
  weaponDynamite: 'Dinamit',
  weaponTeleport: 'Teleport',
  weaponSkip: 'Preskoči',
  fuseShorter: 'Kraći fitilj',
  fuseLonger: 'Duži fitilj',
  fuse: 'Fitilj: {n} s',
  teleportReady: 'Mesto je izabrano. Pritisni Pucaj.',
  teleportPick: 'Dodirni mapu tamo gde puž treba da se stvori.',
  retreat: 'Beži! Još malo možeš da puziš.',
  power: 'Snaga',
  sending: 'Šaljem potez…',
  jump: 'Skok',
  fire: 'Pucaj',
  keysHint: 'Tastatura: ← → puzi · ↑ ↓ nišan · Enter skok · razmak drži pa pusti za pucanj · 1–5 oružje · Q i E fitilj.',
  resign: 'Napusti partiju',
  resignTitle: 'Napuštaš partiju?',
  resignText: 'Tvoji puževi nestaju na kraju poteza koji je u toku. Ovo ne može da se poništi.',
  playAgain: 'Nova partija',
  abandonedHint: 'U ovoj partiji niko nije igrao više od 10 minuta.',
  spectating: 'Gledaš ovu partiju uživo.',
  present: 'u aplikaciji',
  away: 'nije u aplikaciji',
  presentNow: 'Sada u aplikaciji: {names}',
  presentNobody: 'Niko drugi trenutno nije u aplikaciji.',
  awayTurn: 'Na potezu je {name}, ali nije u aplikaciji.',
  skipIn: 'Ako se ne vrati, potez se preskače za {n} s.',
  skipSoon: 'Ako se ne vrati, potez se uskoro preskače.',

  newTableText: 'Izaberi koliko igrača sedi za sto. Svaki igrač vodi svoj tim puževa.',
  players: 'Igrači',
  playersN: '{n} igrača',
  snailsEach: 'po {n} puža u timu',
  openTable: 'Otvori sto',

  helpGoal: 'Cilj: tvoj tim puževa ostaje poslednji na ostrvu. Puž bez zdravlja ili u potoku ispada.',
  helpTurn: 'Timovi igraju redom, a u timu svaki put sledeći puž. Potez traje 45 sekundi: puzi, skači, nišani i opali jednom. Posle pucnja imaš 3 sekunde da se skloniš.',
  helpRocket: 'leti onoliko jako koliko je napuniš (drži Pucaj), a nosi je vetar. Eksplodira kad udari.',
  helpGrenade: 'odskače i eksplodira kad istekne fitilj, od 1 do 5 sekundi. Vetar je ne nosi.',
  helpDynamite: 'jedan po timu. Spusti ga i beži: posle 5 sekundi napravi veliku rupu.',
  helpTeleport: 'jedan po timu. Dodirni mapu, pa Pucaj, i puž se stvori tamo.',
  helpSkip: 'završava potez bez pucnja.',
  helpControls: 'Na telefonu koristi dugmad ispod mape. Mapu pomeraš prevlačenjem, a zumiraš sa dva prsta ili točkićem miša.',
  helpLive: 'Igra se uživo. Ko ne odigra potez na vreme ili izađe iz aplikacije, sledeći igrač ga preskače (posle 20 sekundi bez poteza), a posle dva preskočena poteza zaredom tim ispada.',

  rateLimited: 'Previše upisa za kratko vreme. Sačekaj par sekundi.',
  sendFailed: 'Nije poslato. Pokušaj ponovo.',
  staleApp: 'Aplikacija je u međuvremenu promenjena. Otvori stranicu ponovo.',
  notMember: 'Igraju samo članovi grupe.',
};

type Key = keyof typeof sr;

const en: Record<Key, string> = {
  appName: 'Snails',
  appTagline: 'Artillery for 2 to 4 players',
  loading: 'Loading games…',
  failed: 'The app did not load. Try again.',
  retry: 'Try again',
  outdated: 'Reload the page for the app to work.',
  previewFrame: 'The app does not run in the settings preview. Save the group and open the description.',
  membersOnly: 'Only members of the group play and watch games.',
  guestTitle: 'Sign in to play',
  guestText: 'Only signed-in members of the group play and watch games.',
  login: 'Sign in',
  close: 'Close',
  cancel: 'Cancel',
  back: 'Back to the lobby',

  heroTitle: 'Battle of the snails',
  heroText: 'Teams of snails take turns shooting across an island above the creek. Open a table for 2 to 4 players, or sit down at someone else’s. Games are played live, and the rest of the group watches.',
  newTable: 'New table',
  howToPlay: 'How to play',
  sectionMine: 'Your games',
  sectionWaiting: 'Waiting for players',
  sectionOpen: 'Open tables',
  sectionLive: 'Live',
  sectionFinished: 'Finished games',
  emptyLobby: 'No games yet',
  emptyLobbyHint: 'Open the first table and invite the others to sit down.',
  loadingMore: 'Loading older games…',

  tableFor: 'Table for {n}',
  sit: 'Sit',
  statusSeats: '{a} of {b} players',
  statusCancelled: 'The table is closed',
  statusAbandoned: 'Abandoned',
  statusYourTurn: 'Your turn',
  statusTurnOf: 'Up: {name}',
  statusDraw: 'Draw',
  statusYouWon: 'You won',
  statusWin: 'Winner: {name}',
  reasonLeft: 'The other players are out of the game.',
  you: 'you',
  unknownPlayer: 'player {n}',

  seatFree: 'Free seat',
  host: 'host',
  sitDown: 'Sit down',
  startNow: 'Start the game',
  cancelTable: 'Close the table',
  standUp: 'Stand up',
  hostHint: 'The game starts by itself once every seat is taken. You may start it earlier, as soon as two players sit.',
  seatedHint: 'You sit at the table. The game starts when the seats fill up or the host starts it, so stay on this page.',
  openHint: 'Sit down to play. Games are played live, so stay here while the game goes on.',
  loadingGame: 'Loading the game…',
  gameMissing: 'This game was not found.',

  teamLeft: 'out',
  wind: 'Wind',
  catchingUp: 'catching up',
  weapons: 'Weapons',
  weaponRocket: 'Rocket',
  weaponGrenade: 'Grenade',
  weaponDynamite: 'Dynamite',
  weaponTeleport: 'Teleport',
  weaponSkip: 'Skip',
  fuseShorter: 'Shorter fuse',
  fuseLonger: 'Longer fuse',
  fuse: 'Fuse: {n} s',
  teleportReady: 'The spot is picked. Press Fire.',
  teleportPick: 'Tap the map where the snail should appear.',
  retreat: 'Run! You may crawl a little longer.',
  power: 'Power',
  sending: 'Sending the turn…',
  jump: 'Jump',
  fire: 'Fire',
  keysHint: 'Keyboard: ← → crawl · ↑ ↓ aim · Enter jump · hold and release Space to fire · 1–5 weapon · Q and E fuse.',
  resign: 'Leave the game',
  resignTitle: 'Leave the game?',
  resignText: 'Your snails go away at the end of the turn in play. This cannot be undone.',
  playAgain: 'New game',
  abandonedHint: 'Nobody has played in this game for more than 10 minutes.',
  spectating: 'You are watching this game live.',
  present: 'in the app',
  away: 'not in the app',
  presentNow: 'In the app now: {names}',
  presentNobody: 'Nobody else is in the app right now.',
  awayTurn: 'It is the turn of {name}, who is not in the app.',
  skipIn: 'Unless they come back, the turn is skipped in {n} s.',
  skipSoon: 'Unless they come back, the turn is skipped soon.',

  newTableText: 'Choose how many players sit at the table. Each player leads a team of snails.',
  players: 'Players',
  playersN: '{n} players',
  snailsEach: '{n} snails per team',
  openTable: 'Open the table',

  helpGoal: 'The goal: your team of snails is the last one on the island. A snail without health, or in the creek, is out.',
  helpTurn: 'Teams play in turn, and within a team the next snail each time. A turn lasts 45 seconds: crawl, jump, aim and fire once. After the shot you have 3 seconds to take cover.',
  helpRocket: 'flies as hard as you charge it (hold Fire), and the wind carries it. It goes off when it hits.',
  helpGrenade: 'bounces and goes off when its fuse runs out, from 1 to 5 seconds. The wind does not carry it.',
  helpDynamite: 'one per team. Drop it and run: after 5 seconds it blows a big hole.',
  helpTeleport: 'one per team. Tap the map, then Fire, and the snail appears there.',
  helpSkip: 'ends the turn without a shot.',
  helpControls: 'On a phone, use the buttons under the map. Drag the map to look around, and zoom with two fingers or the mouse wheel.',
  helpLive: 'Games are played live. A player who does not play a turn in time, or leaves the app, is skipped by the next one (after 20 seconds without a move), and after two skipped turns in a row the team is out.',

  rateLimited: 'Too many writes in a short time. Wait a few seconds.',
  sendFailed: 'Not sent. Try again.',
  staleApp: 'The app has changed in the meantime. Reload the page.',
  notMember: 'Only members of the group play.',
};

const LETTERS: Record<string, string> = {
  a: 'а', b: 'б', c: 'ц', č: 'ч', ć: 'ћ', d: 'д', đ: 'ђ', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и',
  j: 'ј', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', š: 'ш', t: 'т', u: 'у',
  v: 'в', z: 'з', ž: 'ж',
};

const PAIRS: Record<string, string> = { lj: 'љ', nj: 'њ', dž: 'џ' };

// Words the Latin text keeps as they are: placeholders and names.
const KEPT = /(\{[a-z]+\}|Potok)/g;

/** Serbian Latin as Cyrillic: the app's own words, never what people typed. */
export function toCyrillic(text: string): string {
  return text
    .split(KEPT)
    .map((part, index) =>
      index % 2 === 1
        ? part.startsWith('Potok')
          ? 'Поток'
          : part
        : part.replace(/lj|nj|dž|[a-zčćđšž]/giu, (latin) => {
            const lower = latin.toLowerCase();
            const cyrillic = PAIRS[lower] ?? LETTERS[lower] ?? latin;

            return latin[0] === latin[0].toUpperCase() && latin[0] !== latin[0].toLowerCase()
              ? cyrillic.toUpperCase()
              : cyrillic;
          }),
    )
    .join('');
}

export function language(tag: string): Lang {
  if (tag === 'en') return 'en';
  return tag === 'sr-Cyrl' ? 'sr-Cyrl' : 'sr';
}

export type Values = Record<string, string | number>;

const fill = (text: string, values?: Values) =>
  values ? text.replace(/\{([a-z]+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : text;

export type WordKey = Key;

export function translator(tag: string) {
  const lang = language(tag);
  const word = (key: Key): string => (lang === 'en' ? en[key] : lang === 'sr-Cyrl' ? toCyrillic(sr[key]) : sr[key]);

  const t = (key: Key, values?: Values): string => fill(word(key), values);
  t.lang = lang;

  return t;
}

export type Translate = ReturnType<typeof translator>;

export const keys = { sr: Object.keys(sr), en: Object.keys(en) };
