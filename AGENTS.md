# AGENTS.md

Uputstvo za AI agente koji rade u ovom repou. Šta Puževi rade, protokol podataka i dev parametri su u [README.md](README.md), a detalji API-ja, limiti i dev mock u README-u šablona [potok-vite](https://github.com/aberged/potok-vite).

## Šta je ovo

Puževi su potok aplikacija sa artiljerijskom igrom za 2 do 4 igrača koja se igra uživo. Napravljena je po šablonu potok-vite: Vite, TypeScript, Tailwind, daisyUI sa prefiksom `d-` i lit-html.

`npm run build` pravi jedan fajl, `dist/potok-build.html`, koji se nalepi u opis grupe. Potok ga pokreće u sandboxed iframe-u, bez `allow-same-origin`.

## Komande

```sh
npm install
npm run dev      # lokalno, na portu 5184, uz dev mock i više igrača (src/dev-tools.ts)
npm test         # vitest: simulacija, protokol, motor stola, reči
npm run build    # tsc + vite build → dist/potok-build.html
npm run icons    # src/views/icons.ts iz Heroicons-a
npm run trig     # src/sim/trig.ts, tabela sinusa
```

Linter ne postoji. `npm test` proverava simulaciju, model i reči, a `npm run build` tipove (`tsc` hvata i nekorišćene promenljive).

## Šta se menja

- `src/sim/`: deterministička simulacija, čiste funkcije sa testovima.
  - `config.ts`: svi brojevi igre.
  - `terrain.ts`, `snail.ts`, `weapons.ts`: teren, puž, oružja.
  - `turn.ts`, `replay.ts`: tik, potez, ceo potez iz zapisa.
  - `input.ts`: zapis ulaza.
  - `world.ts`: oblik sveta, kopija i heš.
  - `golden.ts`: zlatna partija.
- `src/model/`: čiste funkcije sa testovima.
  - `protocol.ts`: oblik vrednosti.
  - `table.ts`: motor stola, `foldGame`, `SimCache`, `worldAt`.
  - `lobby.ts`: sekcije sale.
- `src/store/`: stanje (`state.ts`), učitavanje (`data.ts`), radnje (`actions.ts`), red delova poteza (`live.ts`), uživo soba i prisustvo (`room.ts`) i automatski `skip` (`auto.ts`).
- `src/game/`: canvas. `screen.ts` je petlja, sopstveni potez uživo i reprodukcija tuđih, `ticklog.ts` dnevnik tikova poteza (delovi i poruke uživo), a `renderer.ts`, `camera.ts` i `controls.ts` crtanje, kamera i dugmad.
- `src/views/`: lit-html prikaz. `icons.ts` piše `npm run icons`, ne ručno.
- `src/i18n.ts`: reči. Srpski je referenca, ćirilica se računa, engleski je poseban rečnik sa istim ključevima.
- `src/style.css`: Tailwind, daisyUI i sopstvena `pz-` pravila u izgledu Potoka.
- `src/dev-tools.ts`: samo za dev, ne ulazi u build.

`src/potok.ts`, `src/potok-dev.ts` i `vite.config.ts` prate API potok-ide-a i wrapper. Ne menjaj ih, osim ako zadatak to izričito traži.

## Pravila

Kršenje ovih pravila obično prolazi `npm run dev`, pa i `npm run build`, a aplikacija pukne tek u Potok-u ili tek kad se igrači razilaze.

- **Simulacija mora biti ista u svakom pregledaču.** U `src/sim/`:
  - Samo celi brojevi, deljenje preko `div`/`Math.trunc`/`Math.floor`, nikad `| 0` na velikim brojevima.
  - Bez `Math.sin/cos/atan2/pow/exp/random`, `Date` i `performance`. Sinus je iz `trig.ts`, koren iz `isqrt`, slučajnost iz `rng.ts` (stanje je u svetu).
  - Samo nizovi, nikad redosled ključeva objekta.
  - Crtanje (`src/game/renderer.ts`) sme da koristi bilo šta, ali nikad ne menja svet.
- **Svaka promena pravila igre menja kako se stari potezi ponavljaju.** To važi za `config.ts`, fiziku, oružja i zapis. Promeni i `GOLDEN` u `src/sim/golden.ts`, ali samo namerno, i napiši to u opisu promene.
- **Fold i ekran igre koriste iste funkcije** (`playTokens`, `endInput`/`settleStep`, `closeTurn`). Novi korak poteza mora da ide kroz njih, da bi prikaz završio potez u istom svetu kao fold.
- **Napuštanje važi na kraju poteza** koji je u toku, nikad usred tuđeg poteza.
- **Poruke uživo sobe ne odlučuju ništa.** Prolazne su i mogu da se izgube, pa služe samo da gledaoci vide potez ranije. Zapis je u delovima `in`, i delovi uvek imaju prednost u dnevniku tikova. Igra mora da radi i bez sobe (stariji Potok, preview).
- **Pravila stola su u `open` (`r`).** Promena koja menja kako se partija savija (npr. kad preskok važi) dobija novi broj, a stari stolovi ostaju na svom.
- **Bez top-level `await`.** Wrapper ubacuje bundle u običnu funkciju. Jedini izuzetak je `if (import.meta.env.DEV)` blok na vrhu `src/main.ts`, jer ga build izbacuje.
- **Ceo JS u jednom fajlu.** Bez dinamičkog `import()` (osim u DEV bloku) i bez chunk-ova.
- **Slike i fontovi inline**, kao SVG ili canvas u kodu.
- **`potok` se ne uvozi.** Aplikacija koristi samo `window.potok` (noviji SDK). Iz `src/potok.ts` se uvoze samo tipovi (`import type`).
- **`data` je uvek JSON objekat** oblika `{v: 1, t, g, ...}`. Novo polje ili nova poruka mora da prođe `parseData` i da ima test.
- **Vrednosti se samo dodaju.** Stanje se uvek računa iz svih vrednosti partije (`foldGame`). Vrednosti stižu izvan redosleda i duplo.
- **Identitet je `creator_id`.** Nijedno polje u `data` ne određuje ko je potez odigrao.
- **Fold ne čita ništa sa uređaja**, pa ni sat. Rok za `skip` se meri serverskim `inserted_at`.
- **Limit upisa je 30 zaredom**, a obnavlja se tokom 10 s. Deo poteza ide na 3 s, a automatski upisi idu najviše jednom po tabu i ponavljaju se kasnije.
- **Canvas nije lit-html-ov.** `#pz-stage` mora ostati na istom mestu u šablonu, a `syncGameScreen()` posle svakog crtanja pravi ili gasi ekran igre.
- **daisyUI klase** (`btn`, `table`...) rade u Potok-u, ali u dev-u nisu stilizovane. Aplikacija se crta sopstvenim `pz-` klasama.

## Konvencije

- Komentari u kodu su na engleskom, a tekst u UI-ju na srpskom (iz `src/i18n.ts`, nikad upisan u prikaz).
- Rečenice o igraču ne koriste prošlo vreme ni pridev u rodu („Pobeda: ana“, ne „Ana je pobedila“), jer ime ne kaže rod.
- Imena igrača su tuđ tekst: koristi samo lit-html interpolaciju ili `fillText` na canvasu, nikad `unsafeHTML` ni `innerHTML`.
- Pozivi koji vraćaju `ok` mogu da ne uspeju: proveri `if (!reply.ok)` pre korišćenja odgovora.

## Provera

1. `npm test` i `npm run build` prolaze.
2. `dist/potok-build.html` nema `import(`, `<link` ni `<script src`.
3. Ako se menja ponašanje, proveri ga u `npm run dev`:
   - u tri taba (`?igrac=ana`, `marko`, `jelena`) i četvrtom kao gledalac (bez parametra);
   - heš ispod mape mora biti isti u svim tabovima posle svakog poteza;
   - proveri i sa `?lag=300` i `?drop=0.2`.
4. Ako se menja simulacija, otvori `?provera=1` u Chrome-u, Safariju i Firefox-u.

## Aplikacija

Artiljerijska igra za 2 do 4 igrača u grupi:

- Domaćin otvori sto (`open`), ostali sednu (`join`), a partija kreće kad se sto popuni ili kad je domaćin pokrene (`start`).
- Igrač na potezu šalje zapis dugmadi u delovima (`in`). Simulacija iz zapisa računa svet.
- Ko ne odigra na vreme, drugi ga preskače (`skip`).

Ukratko o podacima i stanju:

- **Oblik `data`:** tabela u [README.md](README.md#podaci). Vrednosti su van kolekcija, pa ih vidi i aplikacija Pregled.
- **Stanje:** `foldGame(vrednosti partije)` uz simulaciju poteza. Prva vrednost koja se uklapa dobija mesto, ostalo se ignoriše.
- **Ko vidi:** samo članovi grupe. Gost dobija „Prijavi se“.
