# Rutger Schaak

Eigen schaaktrainer (Vite + TypeScript, Stockfish 19 in WebAssembly, chessground, chess.js). Geen server nodig; data staat in je browser (`localStorage`, back-up via Instellingen).

```bash
npm install
npm run dev      # ontwikkelen
npm run build    # statische site in dist/ (werkt vanaf elke host)
```

- **Analyse**: PGN plakken of partijen ophalen van je Chess.com/Lichess-account (met filters en winst/verlies-kleuren). Game review met coach: briljante/geweldige zetten, gemiste kansen, uitleg per zet, "Probeer opnieuw" en sprongen tussen sleutelmomenten. Plus evaluatiegrafiek, live engine-lijnen en proefmodus (sleep een stuk op het bord om te zien wat er met een andere zet was gebeurd).
- **Openingen**: 13 geleide cursussen (Franse, Caro-Kann, Najdorf, Scandinavisch, QGD, Slavisch, Koningsindiaas, Engels, Reti en met wit Italiaans, Spaans, London, Damegambiet). Kies of je wit of zwart speelt en waartegen, leer de opening met uitleg per zet en varianten ("als je tegenstander dit speelt, doe dan dat"), en oefen daarna tegen een willekeurige tegenstander die ook buiten de theorie kan afwijken (dan beoordeelt de engine je antwoord). Daarnaast verkennen met ~3.900 ECO-openingen en een eigen repertoire. Cursusdata: `src/courses.ts` (controle: `node --experimental-strip-types scripts/check-courses.mjs`).
- **Theorie & puzzels**: eindspelen spelen tegen Stockfish (Lucena, Philidor, matpatronen…), eigen fouten met spaced repetition, Lichess-puzzels importeren.

Openingsdata verversen: `node scripts/build-openings.mjs`.
- **Vandaag**: startscherm met één knop "Start training": een sessie die je stap voor stap door je herhaling (repertoire, puzzels), de volgende les en een valstrik leidt, met streak en dagdoel.
- **Repertoire**: bouw je eigen openingsrepertoire als boom (wit en zwart apart), met notities, valstrik-markeringen en een engine-check van elke zet die je toevoegt. Je repertoire is één lijn: op jouw beurt heb je per stelling één gekozen zet (eerdere keuzes blijven verborgen bewaard en je kunt wisselen). Verkennen voegt niets toe. In de Kaart kies je per antwoord van de tegenstander een opening uit een keuzemenu (valstrikken, je cursussen, openingen per zet); tijdens het oefenen kom je ook antwoorden tegen waar je nog niets voor hebt en kies je die meteen. Neem een cursus of een ECO-lijn over als beginpunt. Kaart: je repertoire als radiaal woordenweb (eerste zet in het midden, rood tot je de lijnen goed oefent, dan groen), met valstrikken en niet-voorbereide antwoorden als losse knopen. Oefenen met herhaling per stelling (spaced repetition), 11 klassieke valstrikken (door Stockfish gecontroleerd, als vanger én als slachtoffer) en ~3.100 echte valstrik-puzzels uit partijen, per opening. Bewaren: automatisch in de browser, plus back-up als JSON-bestand en export als PGN. Data: `public/data/opening-puzzles.json` (`scripts/build-opening-puzzles.py`), `src/traps-data.json` (`scripts/verify-traps.mjs`).
- **Lessen**: 28 lessen in 6 blokken (tactiek, mat, blunders, eindspel, winst omzetten, strategie) voor een speler rond 1300 Elo. Uitleg, een voorbeeld en 6 oefenpuzzels per les uit de open Lichess-puzzeldatabase (CC0, gebundeld in `public/data/lesson-puzzles.json`, opnieuw te maken met `scripts/build-lesson-puzzles.py`). Fout gemaakte puzzels komen terug bij Puzzels. Controle: `node --experimental-strip-types scripts/check-lessons.mjs`.
- **Dagtraining**: kies een dag, haal je Chess.com/Lichess-partijen van die dag op, analyseer ze en krijg een rapport met je meest gemaakte soorten fouten (mat toegestaan, stukken weggegeven, gemiste tactiek, opening/eindspel…), een oefenplan, openingslekken en automatisch aangemaakte puzzels per thema.

## Kalibratie op Chess.com Game Review

De publieke Chess.com-API geeft bij gereviewde partijen het veld `accuracies`. Daarmee zijn de drempels in `src/analysis.ts` (`T`) afgesteld:

- 13 gereviewde partijen (26 kanten, rating ~1000–1100): nauwkeurigheid = gemiddelde van `100·exp(−0,16·winkansverlies)`. Fout t.o.v. Chess.com: 14,7 → 5,1 punten.
- Labels (onnauwkeurig ≥5%, fout ≥12%, blunder ≥26%, geweldig = enige zet met ≥25% verschil, Miss na een fout van de tegenstander) zijn afgesteld op één partij met bekende labelaantallen. Dat is een kleine steekproef: meer voorbeelden (screenshot van de labeltelling + link) maken het beter.
- Scripts: `scripts/calibrate/` (`harvest.mjs` draait Stockfish over `cal.json`, `fit.py` fit de formule).

## Zijlijnen uit echte partijen (verkenner)

`public/data/explorer.json` bevat de eerste 14 halve zetten van ca. 825.000 Lichess-partijen (Elo van beide spelers minimaal 1400, geen bullet; CC0-data) met aantallen en uitslagen. De repertoire-kaart en de keuzelijst gebruiken die om te tonen wat tegenstanders echt spelen (met percentage), ook als de ECO-lijst er geen naam voor heeft. Zeldzame of diepe lijnen ontbreken; daarvoor is er de knop "Laat de engine suggesties geven".

Opnieuw bouwen: `python3 scripts/build-explorer.py <lichess_db_standard_rated_*.pgn.zst>` (zie het script voor opties).

## Patronen (analyse van je laatste partijen)

Tabblad "Patronen": haalt je laatste N Chess.com-partijen op (kies tempo's, bijv. 5 en 10 minuten), analyseert ze met Stockfish in de browser en telt wat je het vaakst fout doet: soort fout, fase, tactische motieven (`src/motif.ts`), weggegeven stukken, tijdnood (uit de `%clk`-tijden), verloren partijen en slechtste openingen. Analyses worden bewaard in `localStorage` (`rc.patterns`) zodat je kunt hervatten.
