# Puževi

Potok aplikacija sa artiljerijskom igrom za 2 do 4 igrača. Timovi puževa se smenjuju i gađaju preko ostrva iznad potoka: teren se ruši, vetar nosi rakete, a puž koji izgubi zdravlje ili upadne u potok ispada. Igra se uživo, potez traje 45 sekundi, a ostali članovi grupe gledaju.

Napravljena je po šablonu [potok-vite](https://github.com/aberged/potok-vite), na istim temeljima kao Multiplejer: Vite, TypeScript, Tailwind, daisyUI sa prefiksom `d-` i lit-html. Detalji API-ja, limiti i dev mock su u README-u šablona.

## Brzi start

```sh
npm install
npm run dev      # http://localhost:5184, uz dev mock i više igrača (vidi „Razvoj“)
npm test         # vitest: simulacija, protokol, motor stola, reči
npm run build    # tsc + vite build → dist/potok-build.html
```

## Objavljivanje

1. Pokreni `npm run build`.
2. U Potok-u otvori grupu, pa **Izmeni grupu** i uključi **Koristi API**.
3. U polje **Opis** nalepi ceo sadržaj `dist/potok-build.html` i sačuvaj.

Aplikacija može da bude i alternativni opis grupe: **Alternativni opisi**, pa **Novi opis**, uključi **Koristi API**, nalepi build i klikni **Sačuvaj opis**.

## Šta igrači vide

- **Sala** ima dugmad „Novi sto“ i „Kako se igra“, i sekcije *Tvoje partije*, *Čekaš igrače*, *Slobodni stolovi*, *Uživo* i *Završene partije*.
- **Sto** pre početka prikazuje mesta. Dugmad su *Sedi za sto*, *Ustani*, *Počni partiju* (domaćin, kad sede bar dvojica) i *Zatvori sto*. Partija počinje sama kad se sva mesta popune.
- **Igra** prikazuje timove i njihovo zdravlje, mapu sa vetrom i satom, a igraču na potezu i oružja i dugmad za telefon. Na kraju se prikaže ishod i dugme *Nova partija*.
- Sto koji ne počne za 30 minuta nestaje iz sale. Partija bez upisa duže od 10 minuta ide među završene kao *Prekinuto*.
- Potok ponovo učitava aplikaciju posle prekida veze. Aplikacija se tada vraća na sto koji je bio otvoren u poslednjih 30 minuta (`pz:screen:<profil>` u localStorage-u). Sopstveni potez se nastavlja od poslednjeg poslatog dela.

Igraju i gledaju samo članovi grupe. Gost dobija dugme „Prijavi se“ (`openLogin()`).

## Igra

- **Timovi:** 2 igrača imaju po 4 puža, 3 igrača po 3, a 4 igrača po 2. Svaki puž ima 100 zdravlja.
- **Redosled:** timovi igraju redom, a u timu svaki put sledeći živ puž. Prvi tim bira seme partije.
- **Potez:** 45 s da puž puzi, skače, nišani i opali jednom. Posle pucnja ima još 3 s da puzi. Zatim se sve smiri (najviše 20 s), mrtvi puževi nestaju i na red dolazi sledeći tim.
- **Oružja:**
  - *Raketa*: neograničena. Puni se držanjem, nosi je vetar, eksplodira kad udari.
  - *Granata*: neograničena. Odskače i eksplodira kad istekne fitilj (1 do 5 s).
  - *Dinamit*: jedan po timu. Spusti se, a posle 5 s napravi veliku rupu.
  - *Teleport*: jedan po timu, na slobodno mesto iznad vode.
  - *Preskoči*: kraj poteza.
- **Kraj:** pobeđuje poslednji tim sa živim puževima. Ako nestanu svi, nerešeno je.
- **Kontrole:**
  - Tastatura: ← → puzi, ↑ ↓ nišan, Enter skok, razmak drži pa pusti, 1–5 oružje, Q i E fitilj.
  - Telefon: dugmad ispod mape.
  - Mapa se pomera prevlačenjem i zumira sa dva prsta ili točkićem.

## Podaci

Sve su obične data vrednosti aplikacije, van kolekcija. Upisuju se samo dodavanjem, preko `window.potok.insertValue`. Svaka vrednost ima oblik `{v: 1, t, g, ...}`:

- `t` kaže šta se desilo.
- `g` je id partije: 12 znakova `[a-z0-9]`, nasumično ga pravi klijent kad otvara sto i ulazi u svaku vrednost te partije. Zato `listValues({match: {v: 1, g}})` vraća celu partiju.
- Svaki upis može da se ponovi bez dupliranja.

| `t` | polja | važi kad |
|---|---|---|
| `open` | `seats` (2–4), `p`, `r?` | prvi `open` za taj `g`; sedište 0 je domaćin. `r` su pravila (vidi „Sat“): novi stolovi pišu 2, a sto bez `r` igra po 1 |
| `join` | `p` | sto je otvoren, ima mesta, a autor ne sedi; kad se popuni, partija kreće |
| `leave` | — | igrač koji sedi (ne domaćin), pre početka |
| `cancel` | — | domaćin, pre početka |
| `start` | — | domaćin, pre popunjavanja, ako sede bar 2 |
| `in` | `n`, `k`, `d`, `end?` | igrač čiji je tim na potezu `n`; `k` je deo od 0, `d` zapis ulaza, `end: 1` zatvara potez |
| `skip` | `n` | drugi igrač koji je još u igri, posle roka, po serverskom `inserted_at` |
| `resign` | — | igrač koji je još u igri |

`p` je id autora, samo kao pomoć za pretragu („moje partije“). Vrednost čiji `p` nije njen `creator_id` se ignoriše.

### Zapis poteza

`d` je zapis dugmadi po tiku simulacije (60 u sekundi), kao tokeni spojeni tačkom ([src/sim/input.ts](src/sim/input.ts)):

- `<maska>` ili `<maska>-<n>`: dugmad iz maske (decimalni broj) držana 1 tik ili n tikova (n u osnovi 36). Bitovi: levo 1, desno 2, gore 4, dole 8, skok 16, pucanj 32.
- `w0`–`w4` bira oružje, `f1`–`f5` fitilj, a `t<x>,<y>` metu teleporta, u pikselima (osnova 36).

Primer: `0-2s.4-a.w1.f2.32-1r.0-50`.

## Kako se računa stanje

Bilo koji član može da upiše bilo šta, pa se svaka vrednost čita strogo ([src/model/protocol.ts](src/model/protocol.ts)). Ko je vrednost napisao, kaže Potok (`creator_id`), nikad sami podaci.

Stanje partije je fold svih njenih vrednosti, redom njihovih id-jeva ([src/model/table.ts](src/model/table.ts)):

- Prva vrednost koja se uklapa dobija svoje mesto. Sve ostalo se ignoriše, a razlog se čuva u `rejected`.
- Kad deo sa `end` zatvori potez, fold pušta zapis kroz simulaciju ([src/sim/](src/sim/)) i iz sveta koji dobije zna ko je sledeći na potezu i da li je kraj.
- **Simulacija je deterministička.** Ona računa stanje, a ne podaci, pa niko ne može da „teleportuje“ puža lažnom vrednošću. Svaki klijent iz istih vrednosti dobije bit-identičan svet:
  - samo celi brojevi (1 piksel = 256 jedinica);
  - sinus iz tabele u kodu (`npm run trig`);
  - sopstveni PRNG (`mulberry32`) sa semenom iz `g`;
  - bez `Math.random`, `Date` i `Math.sin` u simulaciji.
- **Keš:** fold pamti svet posle svakog poteza, pod hešom svih zapisa pre njega (`SimCache`). Novi deo poteza zato ne pokreće simulaciju celog toka.
- **Napuštanje** (`resign`, ili dva preskočena poteza zaredom) važi na kraju poteza koji je u toku. Tako se svaki potez ponavlja tačno kako ga je video igrač koji ga je odigrao. Partija za dvoje se završava odmah.

## Uživo i tajmer

- **Sopstveni potez** igra se uživo, na uređaju igrača ([src/game/screen.ts](src/game/screen.ts)). Svaki tik uzme dugmad i pomeri svet, a zapis ide kao deo `in`:
  - na svake 3 s i odmah pri pucnju;
  - sa `end` kad se ulaz završi.
  - Red ([src/store/live.ts](src/store/live.ts)) šalje delove redom i ponavlja isti deo dok ga Potok ne primi.
  - Potez ima najviše oko 17 upisa, daleko ispod limita od 30 zaredom.
- **Uživo soba Potoka** ([src/store/room.ts](src/store/room.ts)): aplikacija na početku uđe u sobu (`window.potok.joinLive`). Igrač na potezu na svakih 6 tikova (~0,1 s) pošalje iste tikove i kao prolaznu poruku (`broadcast`), koja se nikad ne čuva:
  - oblik je `{v: 1, t: 'live', g, n, s, d}`: potez `n`, tikovi od `s`, tokeni zapisa u `d`;
  - gledaoci je primaju samo od igrača čiji je tim na potezu `n` (pošiljaoca upisuje Potok);
  - delovi `in` ostaju zvaničan zapis i popunjavaju sve što poruka nije donela.
- **Tuđi potez** se reprodukuje tik po tik iz dnevnika ([src/game/ticklog.ts](src/game/ticklog.ts)), koji pune poruke uživo (desetak tikova iza igrača) i delovi (oni uvek imaju prednost).
  - Kad se ispostavi da je već odigran tik drugačiji, potez se odmah odigra ponovo od početka. To se dešava kad igrač ponovo učita stranicu i nastavi od poslednjeg dela.
  - Ko otvori partiju usred poteza, početak dobija iz sačuvanih poruka sobe ili iz prvog dela.
  - Bez sobe (stariji Potok) tuđi potez kasni oko 3 s, kao ranije.
  - Gledalac i igrač na kraju poteza imaju isti svet. U dev-u to pokazuje heš ispod mape.
- **Prisustvo:** soba kaže ko ima aplikaciju otvorenu. Uz igrače je zelena tačka, sala piše „Sada u aplikaciji: …“, a kad igrač na potezu nije tu, ostali vide obaveštenje sa odbrojavanjem do preskoka.
- **Sat:** budžet poteza je 2700 tikova i računa i tikove bez dugmadi. Ko zatvori tab ili ode, ne troši tikove, ali sme da bude preskočen. Preskok važi od prvog od ova dva trenutka (po serverskom `inserted_at`):
  - kraj vremena poteza: vrednost koja je počela potez + smirivanje prethodnog poteza + 48 s + 30 s rezerve (prvi potez ima još 15 s za učitavanje);
  - samo za stolove sa `r: 2`: 20 s posle poslednjeg dela igrača na potezu, ili posle trenutka kad je potez mogao da počne ako dela još nema. Igrač koji igra šalje deo na svake 3 s, pa 20 s tišine znači da je otišao.
  - `skip` sam upiše sledeći tim na redu ([src/store/auto.ts](src/store/auto.ts)), a ostali posle po još 5 s. Plan se pomera sa svakim novim delom.
  - Živa vrednost nema vreme, pa se partija tada ponovo pročita sa liste.
  - Stari stolovi (bez `r`) imaju samo prvo pravilo, pa se njihove partije ponavljaju kao pre.

## Učitavanje

- **Prvo** se prijavi `onNewValue`, pa se lista: najnovijih 100 stolova, pa sve vrednosti od najnovije do `open`-a 30. stola po redu (najviše 4000).
- **Posle toga** se čitaju starije partije gledaoca.
- **Uživo** stižu nove vrednosti, a vrednost nepoznate partije pokreće čitanje cele partije.

## Razvoj

U `npm run dev` [src/dev-tools.ts](src/dev-tools.ts) dodaje više igrača u više tabova istog pregledača. Mock iz šablona ostaje nepromenjen. Parametri u adresi:

- `?igrac=ana`, `marko` ili `jelena` igra kao taj član; bez parametra igra se kao `dev-user`.
- `?seed=demo` jednom upiše primere: otvoren sto za troje, star sto i završenu partiju.
- `?lag=400` kasni sa isporukom do toliko ms i meša redosled, i za poruke uživo sobe.
- `?drop=0.2` upiše vrednost, ali izgubi odgovor, kao poziv koji je istekao. Gubi i toliki deo poruka uživo sobe.
- Uživo soba radi preko dev mock-a šablona (`BroadcastChannel`), među tabovima istog pregledača.
- `?provera=1` odigra zlatnu partiju ([src/sim/golden.ts](src/sim/golden.ts)) i javi da li je heš isti kao u testovima. Tako se proverava determinizam u Safariju i Firefox-u.

Traka u donjem levom uglu otvara druge igrače u novom tabu. Dugme **Reset** briše sve vrednosti u svim tabovima. Ispod mape stoji heš sveta na početku poteza, koji mora biti isti u svim tabovima.

## Struktura

| Putanja | Šta je |
|---|---|
| [src/sim/](src/sim/) | deterministička simulacija: teren, puževi, oružja, zapis ulaza, potezi (sa testovima) |
| [src/model/](src/model/) | čiste funkcije: protokol, motor stola i keš simulacije, sala (sa testovima) |
| [src/store/](src/store/) | stanje, učitavanje, radnje, red delova poteza, uživo soba i prisustvo, automatski `skip` |
| [src/game/](src/game/) | canvas: ekran igre (petlja, uživo, reprodukcija), dnevnik tikova poteza, crtanje, kamera, kontrole |
| [src/views/](src/views/) | lit-html prikaz; `icons.ts` piše `npm run icons` |
| [src/i18n.ts](src/i18n.ts) | reči: srpski je referenca, ćirilica se računa, engleski je poseban rečnik |
| [src/potok.ts](src/potok.ts), [src/potok-dev.ts](src/potok-dev.ts), [vite.config.ts](vite.config.ts) | iz šablona, bez izmena |

## Logo

[logo/puzevi-logo.svg](logo/puzevi-logo.svg) je znak aplikacije: puž sa crvenom kućicom na ostrvu iznad potoka, a od njega isprekidana putanja hica do eksplozije na padini. Boje su iste kao u aplikaciji. [logo/puzevi-avatar-512.png](logo/puzevi-avatar-512.png) i [logo/puzevi-avatar-1024.png](logo/puzevi-avatar-1024.png) su za avatar grupe u Potoku. Podloga je preko celog kvadrata, pa se dobro vidi i kad Potok iseče sliku u krug.

## Licenca

MIT, vidi [LICENSE](LICENSE). Ikonice su iz Heroicons-a, vidi [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
