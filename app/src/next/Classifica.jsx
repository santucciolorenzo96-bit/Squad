import React, { useEffect, useState } from 'react';
import { state } from '../state.js';
import { computeRecord, computeStreak } from '../utils/stats.js';
import {
  fetchStandings, upsertStanding, removeStanding,
  uploadTeamLogo, removeTeamLogo, fetchTeamLogoUrls
} from '../api/standings.js';
import { fetchLeagueMatches, saveLeagueMatch, removeLeagueMatch } from '../api/leagueMatches.js';
import { updateCalendarMatch } from '../api/calendar.js';
import { computeStandings } from '../utils/standingsCalc.js';
import { normalizzaLogo } from '../utils/image.js';
import {
  soloRegolare, siCalcola, nostraPartita, rigaDiCalendario,
  perGiornata, giornataInCorso, partiteDi, numeriSquadra, logoDi, siamoNoi, nomeDiLega
} from '../utils/campionato.js';
import { currentSport } from '../utils/sports/index.js';
import { canEditHome, managesSector, isAdmin } from '../utils/permissions.js';
import { fetchDeletedGames, ripristinaTabellino } from '../api/games.js';
import { inCampione } from './campione.js';
import { partiteGiocate, comeTabellini } from '../utils/giocate.js';
import { nomeSquadra } from '../utils/nomiSquadra.js';
import { Pannello, Etichetta, Titolo, Pulsante, Vuoto, Amichevole, cx } from './ui.jsx';
import {
  Interruttore, Modulo, Conferma, Finestra, Campo, Testo, Data, Scelta, Spunta, useAvviso
} from './moduli.jsx';
import { IconaSezione, Chevron } from './icone.jsx';
import { Referto } from './Referto.jsx';

/* Classifica e storico.
 *
 * Due viste della stessa domanda: come stiamo andando. La classifica dice dove
 * siamo rispetto alle altre, lo storico come ci siamo arrivati.
 *
 * La riga della propria squadra è evidenziata, e non con un colore acceso: con
 * un fondo appena più chiaro e il bordo di sinistra blu. In un elenco di dieci
 * squadre serve trovarsi in un colpo d'occhio, non essere abbagliati.
 */

function fmtData(iso) {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

/* ------------------------------------------------------------- la classifica */
// Le colonne dei punti fatti e subiti non sono "basket": ogni sport dichiara le
// sue due voci con lo stesso ruolo (segnati / subiti), e qui si legge quella
// dichiarazione. Nel calcio diventano gol, nella pallavolo set.
function vociExtra() {
  const st = (currentSport().standings) || {};
  const extras = st.extras || [];
  return {
    st,
    fatti: extras.find(e => e.role === 'scored') || null,
    subiti: extras.find(e => e.role === 'conceded') || null
  };
}

function media(totale, giocate) {
  if (!giocate) return null;
  return (totale / giocate).toFixed(1).replace('.', ',');
}

function valoreExtra(riga, voce) {
  if (!voce) return 0;
  const s = riga.stats || {};
  const v = s[voce.key];
  return typeof v === 'number' ? v : (parseInt(v, 10) || 0);
}

/* LA TABELLA, DA QUALUNQUE DELLE DUE PARTI ARRIVI.
 *
 * Le righe gliele passa chi la disegna: calcolate dai risultati quando ce ne
 * sono, digitate a mano quando non ce ne sono. Le due forme combaciano —
 * `computeStandings` scrive gli extra in `stats`, come la tabella digitata —
 * quindi qui non c'e` nessun ramo: cambia la provenienza, non il disegno.
 *
 * Quello che cambia e` cosa si puo` TOCCARE. Una riga calcolata non si
 * modifica: si modifica il risultato da cui viene, altrimenti la correzione
 * sparirebbe al prossimo conto senza dire niente.
 */
function Tabellone({ righe: dafuori, calcolata, loghi, puoiModificare, onApri, onAggiungi }) {
  const nostroNome = (state.teamProfile || {}).name;
  const { st, fatti, subiti } = vociExtra();

  // A parita' di punti conta la differenza fra segnati e subiti: e' il criterio
  // che usano quasi tutti i campionati, e senza di quello due squadre appaiate
  // si ordinerebbero a caso a ogni ricaricamento.
  const righe = [...(dafuori || state.standings)].sort((a, b) =>
    (b.points - a.points)
    || (b.wins - a.wins)
    || ((valoreExtra(b, fatti) - valoreExtra(b, subiti)) - (valoreExtra(a, fatti) - valoreExtra(a, subiti)))
  );

  if (righe.length === 0) {
    return (
      <Vuoto>
        Nessuna classifica per questa categoria.
        {puoiModificare && ' Il modo che si aggiorna da solo e` inserire i RISULTATI delle'
          + ' partite del girone, da «Risultati»: la classifica viene da se`, con i punti'
          + ' dello sport. Altrimenti si possono scrivere le righe a mano, ma vanno'
          + ' riscritte ogni domenica.'}
      </Vuoto>
    );
  }

  return (
    <Pannello className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] border-collapse text-left">
          <thead>
            <tr className="border-b border-bordo/10">
              <th className="etichetta w-10 px-4 py-3.5">#</th>
              <th className="etichetta px-2 py-3.5">Squadra</th>
              <th className="etichetta px-3 py-3.5 text-right">G</th>
              <th className="etichetta px-3 py-3.5 text-right">{st.winLabel || 'V'}</th>
              {st.hasDraws && <th className="etichetta px-3 py-3.5 text-right">{st.drawLabel || 'N'}</th>}
              <th className="etichetta px-3 py-3.5 text-right">{st.lossLabel || 'P'}</th>
              {fatti && (
                <th className="etichetta px-3 py-3.5 text-right" title={'Media ' + fatti.label.toLowerCase() + ' a partita'}>
                  {fatti.short}/g
                </th>
              )}
              {subiti && (
                <th className="etichetta px-3 py-3.5 text-right" title={'Media ' + subiti.label.toLowerCase() + ' a partita'}>
                  {subiti.short}/g
                </th>
              )}
              <th className="etichetta px-4 py-3.5 text-right">Punti</th>
            </tr>
          </thead>
          <tbody>
            {righe.map((r, i) => {
              /* LA RIGA NOSTRA.
                 `is_us` quando c'e` — lo mette la classifica calcolata e lo
                 scrive il caricamento del girone — e la somiglianza quando
                 non c'e`, perche` una classifica scritta a mano puo` avere il
                 nome federale. Col confronto esatto di prima la riga della
                 nostra squadra restava senza evidenziazione per chi ha
                 caricato il calendario. */
              const nostra = r.is_us != null ? !!r.is_us : siamoNoi(r.team_name, nostroNome);
              const mf = media(valoreExtra(r, fatti), r.played);
              const ms = media(valoreExtra(r, subiti), r.played);
              return (
                <tr
                  key={r.id || r.team_name}
                  /* LA RIGA SI APRE PER TUTTI, non solo per chi modifica.
                     Prima il tocco apriva il modulo di modifica, quindi a chi
                     non amministra la riga non faceva niente: l'unico modo di
                     sapere com'era andata una squadra era guardare i numeri di
                     quella riga. Adesso porta alla sua scheda — le sue
                     partite, i suoi punti fatti e subiti — e la modifica sta
                     dentro, dove la vede chi puo' farla. */
                  onClick={() => onApri(r)}
                  className={cx(
                    'relative cursor-pointer border-b border-bordo/6 last:border-b-0',
                    nostra ? 'bg-blu/10' : 'hover:bg-pannello/8'
                  )}
                >
                  <td className="relative px-4 py-3 text-[13px] text-tenue">
                    {nostra && <span className="absolute inset-y-0 left-0 w-1 bg-blu" />}
                    {i + 1}
                  </td>
                  <td className={cx('px-2 py-3 text-[13.5px]', nostra ? 'font-bold' : 'font-medium')}>
                    {/* IL LOGO, PRIMA DEL NOME.
                        In un girone di nove società scritte tutte in
                        maiuscolo — «A.S.D. MENS SANA MASCALUCIA», «ASS.DIL.
                        POL. ARETUSA» — si riconosce la forma prima della
                        parola: il logo fa trovare la riga senza leggerla. */}
                    <span className="flex items-center gap-2">
                      <LogoSquadra
                        nome={r.team_name}
                        url={logoDi(r.team_name, loghi, {
                          nostroNome: (state.teamProfile || {}).name,
                          logoNostro: (state.teamProfile || {}).logo_url
                        })}
                        dim={22}
                      />
                      <span className="min-w-0 truncate">{nomeSquadra(r.team_name)}</span>
                    </span>
                  </td>
                  <td className="cifra px-3 py-3 text-right text-[13px] text-soffuso">{r.played}</td>
                  <td className="cifra px-3 py-3 text-right text-[13px] text-verde">{r.wins}</td>
                  {st.hasDraws && (
                    <td className="cifra px-3 py-3 text-right text-[13px] text-soffuso">{r.draws || 0}</td>
                  )}
                  <td className="cifra px-3 py-3 text-right text-[13px] text-tenue">{r.losses}</td>
                  {fatti && (
                    <td className="cifra px-3 py-3 text-right text-[13px] text-soffuso">{mf || '—'}</td>
                  )}
                  {subiti && (
                    <td className="cifra px-3 py-3 text-right text-[13px] text-soffuso">{ms || '—'}</td>
                  )}
                  <td className="cifra px-4 py-3 text-right text-[15px] font-bold">{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {puoiModificare && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bordo/10 px-4 py-3">
          <span className="text-[12.5px] text-tenue">
            Le medie si calcolano da {fatti ? fatti.label.toLowerCase() : 'segnati'} e{' '}
            {subiti ? subiti.label.toLowerCase() : 'subiti'} totali: si inseriscono modificando la riga.
          </span>
          <Pulsante className="py-1.5 text-[12.5px]" onClick={onAggiungi}>+ Squadra</Pulsante>
        </div>
      )}
    </Pannello>
  );
}

/* --------------------------------------------------- inserimento a mano */
// La classifica non arriva da nessuna parte: la si copia da quella del
// campionato. I totali si scrivono come stanno sul foglio della federazione,
// le medie le fa l'app: chiedere una media a chi ha in mano dei totali vuol
// dire chiedergli una divisione.
function ModuloSquadra({ riga, onChiudi, onFatto, onRimuovi }) {
  const { st, fatti, subiti } = vociExtra();
  const nuova = !riga;
  const [nome, setNome] = useState(riga ? riga.team_name : ((state.teamProfile || {}).name || ''));
  const [giocate, setGiocate] = useState(riga ? String(riga.played) : '0');
  const [vinte, setVinte] = useState(riga ? String(riga.wins) : '0');
  const [pari, setPari] = useState(riga ? String(riga.draws || 0) : '0');
  const [perse, setPerse] = useState(riga ? String(riga.losses) : '0');
  const [punti, setPunti] = useState(riga ? String(riga.points) : '0');
  const [tf, setTf] = useState(riga ? String(valoreExtra(riga, fatti)) : '0');
  const [ts, setTs] = useState(riga ? String(valoreExtra(riga, subiti)) : '0');
  const [nostra, setNostra] = useState(riga ? !!riga.is_us : false);

  const n = (v) => parseInt(v, 10) || 0;

  return (
    <Modulo
      titolo={nuova ? 'Aggiungi una squadra' : nomeSquadra(riga.team_name)}
      sotto={st.pointsHint}
      etichettaInvia={nuova ? 'Aggiungi' : 'Salva'}
      onChiudi={onChiudi}
      azioniExtra={!nuova && onRimuovi ? (
        <button
          type="button"
          onClick={onRimuovi}
          className="text-[13px] font-semibold text-rosso transition-opacity hover:opacity-75"
        >
          Rimuovi
        </button>
      ) : null}
      onInvia={async () => {
        if (!nome.trim()) return 'Scrivi il nome della squadra.';
        if (inCampione()) return 'Nell’anteprima con dati di esempio non si salva niente.';
        const stats = { ...((riga && riga.stats) || {}) };
        if (fatti) stats[fatti.key] = n(tf);
        if (subiti) stats[subiti.key] = n(ts);
        const dati = {
          team_name: nome.trim(),
          played: n(giocate), wins: n(vinte), draws: st.hasDraws ? n(pari) : 0,
          losses: n(perse), points: n(punti), is_us: nostra, stats
        };
        await upsertStanding(
          state.teamProfile.id, state.activeSectorId,
          riga ? { id: riga.id, ...dati } : dati,
          state.activeSeasonId
        );
        state.standings = await fetchStandings(state.activeSectorId, state.activeSeasonId);
        onFatto(nuova ? 'Squadra aggiunta' : 'Classifica aggiornata');
      }}
    >
      <Campo etichetta="Nome della squadra">
        <Testo value={nome} onChange={e => setNome(e.target.value)} autoFocus={nuova} />
      </Campo>

      <div className={cx('grid gap-3', st.hasDraws ? 'grid-cols-4' : 'grid-cols-3')}>
        <Campo etichetta="Giocate"><Testo type="number" min="0" value={giocate} onChange={e => setGiocate(e.target.value)} /></Campo>
        <Campo etichetta={st.winLabel === 'V' ? 'Vinte' : (st.winLabel || 'Vinte')}>
          <Testo type="number" min="0" value={vinte} onChange={e => setVinte(e.target.value)} />
        </Campo>
        {st.hasDraws && (
          <Campo etichetta="Pareggi"><Testo type="number" min="0" value={pari} onChange={e => setPari(e.target.value)} /></Campo>
        )}
        <Campo etichetta="Perse"><Testo type="number" min="0" value={perse} onChange={e => setPerse(e.target.value)} /></Campo>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {fatti && (
          <Campo etichetta={fatti.label}>
            <Testo type="number" min="0" value={tf} onChange={e => setTf(e.target.value)} />
          </Campo>
        )}
        {subiti && (
          <Campo etichetta={subiti.label}>
            <Testo type="number" min="0" value={ts} onChange={e => setTs(e.target.value)} />
          </Campo>
        )}
        <Campo etichetta="Punti">
          <Testo type="number" min="0" value={punti} onChange={e => setPunti(e.target.value)} />
        </Campo>
      </div>

      <p className="!mt-2 text-[12.5px] leading-relaxed text-tenue">
        Totali di tutto il campionato, non della singola partita: la media a partita la calcola l’app.
      </p>

      <Spunta
        etichetta="È la nostra squadra"
        checked={nostra}
        onChange={e => setNostra(e.target.checked)}
      />
    </Modulo>
  );
}

/* LE PARTITE ELIMINATE.
 *
 * Dalla migrazione 061 eliminare un tabellino non cancella la riga: scrive
 * quando e chi. Quella scelta vale qualcosa solo se esiste un posto da cui
 * rimetterlo, e il posto è questo.
 *
 * Sta IN FONDO allo storico e chiuso, perché non è una cosa che si guarda:
 * è una cosa che si cerca, una volta, quando una partita non si trova più.
 * Lo vede solo chi amministra, come il pulsante che le elimina.
 *
 * Il nome di chi ha eliminato è metà del motivo per cui questo esiste: la
 * domanda da cui tutto è partito — «dov'è finita la partita?» — non aveva una
 * risposta, e «eliminata» senza un nome accanto non sarebbe una risposta
 * migliore.
 */
function Cestino({ onCambiato }) {
  const [righe, setRighe] = useState(null);     // null = non ancora chiesto
  const [aperto, setAperto] = useState(false);
  const [lavora, setLavora] = useState('');
  const avvisa = useAvviso();

  // Gli hook stanno sopra, sempre: la loro quantità non può dipendere da chi
  // sta guardando.
  if (!isAdmin(state.currentUser) || inCampione()) return null;

  async function apri() {
    setAperto(true);
    if (righe !== null) return;
    try {
      setRighe(await fetchDeletedGames(state.activeSectorId, state.activeSeasonId));
    } catch (e) {
      console.error(e);
      setRighe([]);
      avvisa((e && e.message) || 'Non ho potuto leggere le partite eliminate');
    }
  }

  async function rimetti(g) {
    setLavora(g.id);
    try {
      await ripristinaTabellino(g.id);
      /* E ANCHE IN MEMORIA, come per l'eliminazione: `state.history` è quello
       * caricato all'apertura della categoria, e senza rimetterci la partita
       * bisognerebbe ricaricare l'app per vederla tornare — che è proprio il
       * dubbio che si sta cercando di togliere. In ordine di data, perché lo
       * storico è ordinato e la riga non deve comparire in fondo. */
      state.history = [...state.history, g]
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      setRighe(v => (v || []).filter(x => x.id !== g.id));
      onCambiato('Partita rimessa nello storico');
    } catch (e) {
      console.error(e);
      avvisa((e && e.message) || 'Non ho potuto rimettere la partita');
    } finally {
      setLavora('');
    }
  }

  if (!aperto) {
    return (
      <button
        onClick={apri}
        className="w-full rounded-lg px-4 py-2.5 text-[12.5px] font-semibold text-tenue transition-colors hover:text-testo"
      >
        Partite eliminate
      </button>
    );
  }

  return (
    <Pannello className="pad-pannello-stretto">
      <div className="flex items-center justify-between gap-2">
        <Etichetta>Partite eliminate</Etichetta>
        <button
          onClick={() => setAperto(false)}
          className="text-[12.5px] font-semibold text-tenue transition-colors hover:text-testo"
        >
          Chiudi
        </button>
      </div>

      {righe === null && <p className="mt-3 text-[12.5px] text-tenue">Sto guardando…</p>}

      {righe !== null && righe.length === 0 && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-tenue">
          Nessuna partita eliminata in questa categoria. Un tabellino eliminato finisce qui
          con la data e il nome di chi l’ha eliminato, e da qui si può rimettere.
        </p>
      )}

      {(righe || []).map(g => (
        <div key={g.id} className="mt-2.5 flex items-center gap-3 rounded-lg bg-pannello/8 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">
              {nomeSquadra(g.oppName) || 'Avversari'} · {g.teamScore}–{g.oppScore}
              {g.friendly ? ' · amichevole' : ''}
            </div>
            <div className="text-[12.5px] text-tenue">
              {g.date && fmtData(g.date) + ' · '}
              eliminata {g.eliminataAlle ? fmtData(g.eliminataAlle) : ''}
              {g.eliminataDa ? ' da ' + g.eliminataDa : ''}
            </div>
          </div>
          <Pulsante
            className="shrink-0 py-1.5 text-[12.5px]"
            disabled={lavora === g.id}
            onClick={() => rimetti(g)}
          >
            {lavora === g.id ? 'Attendi…' : 'Rimetti'}
          </Pulsante>
        </div>
      ))}
    </Pannello>
  );
}

/* ----------------------------------------------------------------- lo storico */
function Storico({ onCambiato }) {
  const [referto, setReferto] = useState(null);
  /* LO STESSO ELENCO DI «CALENDARIO · GIOCATE».
   *
   * Qui c'era `state.history`, cioe` i soli tabellini archiviati: una partita
   * il cui punteggio e` stato scritto a mano in calendario, senza scout, non
   * compariva. Due elenchi diversi della stessa cosa.
   *
   * Ora la regola e` una — `utils/giocate.js` — e le due schermate mostrano le
   * stesse partite. Il disegno resta diverso perche` qui serve un'altra cosa:
   * la lettera dell'esito, che scorrendo l'elenco racconta l'andamento senza
   * leggere i punteggi. */
  const partite = partiteGiocate(state.calendar, state.history);
  if (partite.length === 0) {
    /* Il cestino c'è anche a storico vuoto, e proprio lì serve: uno storico
       vuoto è esattamente il momento in cui si cerca una partita che non si
       trova più. */
    return (
      <div className="space-y-2.5">
        <Vuoto>Nessuna partita giocata. Lo storico si riempie quando i tabellini vengono chiusi.</Vuoto>
        <Cestino onCambiato={onCambiato} />
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {partite.map(g => {
        const conPunteggio = g.nostriPunti != null && g.loroPunti != null;
        const vinta = conPunteggio && g.nostriPunti > g.loroPunti;
        const pari = conPunteggio && g.nostriPunti === g.loroPunti;
        return (
          /* Quello che lo scout ha raccolto si legge aprendo la riga: dentro
             c'e` tutto — set, fasi, rotazioni, tabellino. Ma solo DOVE un
             tabellino c'e`: un risultato scritto a mano non ne ha uno, e una
             riga che si apre su una schermata vuota e` peggio di una riga che
             non si apre. */
          <Pannello
            key={g.chiave}
            onClick={g.tabellino ? () => setReferto(g.tabellino) : undefined}
            className={cx(
              'flex items-center gap-3 px-4 py-3 sm:px-5',
              g.tabellino && 'cursor-pointer transition-colors hover:bg-pannello/8'
            )}
          >
            {/* La lettera dell'esito prima di tutto: scorrendo l'elenco si
                legge l'andamento senza leggere i punteggi. */}
            <span className={cx(
              'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[13px] font-bold',
              !conPunteggio ? 'bg-pannello/10 text-tenue'
                : pari ? 'bg-pannello/14 text-soffuso'
                  : vinta ? 'bg-verde/16 text-verde' : 'bg-rosso/14 text-rosso'
            )}>
              {!conPunteggio ? '·' : pari ? 'N' : vinta ? 'V' : 'S'}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13.5px] font-semibold">{g.avversario || 'Avversari'}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-tenue">
                {g.data && <span>{fmtData(g.data)}</span>}
                {g.giornata != null && <span>{g.giornata}ª giornata</span>}
                {g.amichevole && <Amichevole />}
                {/* Il punteggio in calendario era un altro: vince il
                    tabellino, ma non si tace l'altro numero. */}
                {g.discorde && (
                  <span className="text-ambra">
                    in calendario {g.puntiCalendario.us}–{g.puntiCalendario.them}
                  </span>
                )}
              </div>
            </div>
            <div className="shrink-0 text-[16px] font-bold">
              {conPunteggio
                ? <>{g.nostriPunti}<span className="mx-1 text-tenue">–</span>{g.loroPunti}</>
                : <span className="text-[13px] font-semibold text-tenue">da inserire</span>}
            </div>
            {g.tabellino && <Chevron dim={16} className="shrink-0 text-tenue" />}
          </Pannello>
        );
      })}

      {referto && (
        <Referto
          partita={referto}
          onChiudi={() => setReferto(null)}
          onEliminata={(g) => {
            // Via dallo storico in memoria: senza, la riga resterebbe finché
            // non si ricarica, e il record continuerebbe a contarla.
            state.history = state.history.filter(x => x !== g);
            setReferto(null);
            onCambiato('Partita eliminata');
          }}
        />
      )}

      <Cestino onCambiato={onCambiato} />
    </div>
  );
}

/* ---------------------------------------------------------------- il logo */
/* Il logo di una squadra, o le sue iniziali.
 *
 * Senza logo si mostrano le iniziali e non un riquadro vuoto: un buco in una
 * colonna fa sembrare rotta la tabella, due lettere dicono «questo logo non
 * c'e' ancora». `object-contain` e non `cover`: lo stemma di una societa' non
 * si taglia per far quadrare un cerchio.
 */
function LogoSquadra({ nome, url, dim = 22 }) {
  const sigle = String(nome || '?').trim().split(/\s+/)
    .filter(w => /[A-Za-z]/.test(w))
    .map(w => w.replace(/[^A-Za-z]/g, '')[0])
    .filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-md bg-pannello/14 text-[9px] font-bold text-tenue"
      style={{ width: dim, height: dim }}
      aria-hidden="true"
    >
      {url
        ? <img src={url} alt="" className="h-full w-full object-contain" />
        : sigle}
    </span>
  );
}

/* ------------------------------------------------------- la scheda squadra */
/* COME E` ANDATA UNA SQUADRA.
 *
 * Dalla classifica si vedono nove righe di numeri. La domanda che viene dopo
 * — «con chi ha perso?», «quanti ne prende in trasferta?» — non aveva una
 * risposta: la riga era il punto di arrivo.
 *
 * Qui ci sono le sue partite in ordine di giornata, comprese quelle da
 * giocare, e i suoi numeri con le medie. I totali NON si ricontano: vengono
 * dalla riga di classifica, calcolata una volta con le regole dello sport.
 * Due aritmetiche sulla stessa cosa prima o poi dicono due numeri diversi.
 */
function SchedaSquadra({ riga, rigaSalvata, partite, sport, logo, puoiModificare, onChiudi, onModifica, onLogo }) {
  const { st, fatti, subiti } = vociExtra();
  const n = numeriSquadra(riga, sport);
  const sue = partiteDi(soloRegolare(partite), riga.team_name);
  const [lavora, setLavora] = useState('');
  const [errore, setErrore] = useState('');

  const unaCifra = (v) => (v == null ? '—' : v.toFixed(1).replace('.', ','));

  async function cambiaLogo(file) {
    if (!file) return;
    setErrore('');
    if (!rigaSalvata || !rigaSalvata.id) {
      setErrore(
        'Questa squadra non ha ancora una riga in classifica a cui attaccare il logo. '
        + 'Caricando il calendario le righe si creano da sole; altrimenti aggiungila con «+ Squadra».'
      );
      return;
    }
    setLavora('logo');
    try {
      /* UNIFORMATO PRIMA DI SALIRE.
       *
       * Nove loghi caricati come arrivano sono nove dimensioni e nove fondi
       * diversi: uno stretto intorno allo stemma, uno con due dita d'aria, uno
       * col fondo bianco che in una tabella scura e` un rettangolo bianco.
       * `normalizzaLogo` toglie il fondo, butta l'aria e centra tutto in un
       * quadrato di 512: da li` in poi qualunque riquadro li mostra alla
       * stessa scala, senza che il disegno debba sapere com'era il file.
       *
       * Un SVG non si tocca: e` gia` scalabile e senza fondo, e passarlo per
       * una tela lo trasformerebbe in un disegno a pixel — piu` grande e meno
       * nitido di quello che era. */
      const svg = /svg/i.test(file.type || '') || /[.]svg$/i.test(file.name || '');
      const pronto = svg ? file : await normalizzaLogo(file, 512);
      const aggiornata = await uploadTeamLogo(
        state.teamProfile.id, rigaSalvata.id, pronto, svg ? 'svg' : 'png'
      );
      onLogo(aggiornata);
    } catch (e) {
      console.error(e);
      setErrore((e && e.message) || 'Non e` stato possibile caricare il logo.');
    } finally {
      setLavora('');
    }
  }

  async function togliLogo() {
    setErrore('');
    setLavora('logo');
    try {
      onLogo(await removeTeamLogo(rigaSalvata.id));
    } catch (e) {
      console.error(e);
      setErrore((e && e.message) || 'Non e` stato possibile togliere il logo.');
    } finally {
      setLavora('');
    }
  }

  return (
    <Finestra
      titolo={nomeSquadra(riga.team_name)}
      sotto={n.giocate > 0
        ? n.giocate + (n.giocate === 1 ? ' partita giocata' : ' partite giocate')
          + ' · ' + n.punti + ' punti in classifica'
        : 'Nessuna partita giocata'}
      larga
      onChiudi={onChiudi}
      azioni={
        <>
          {errore && (
            <div className="mb-3 rounded-lg bg-rosso/12 px-3.5 py-2.5 text-[12.5px] leading-snug text-rosso">
              {errore}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            {puoiModificare && rigaSalvata && (
              <button
                onClick={() => { onChiudi(); onModifica(rigaSalvata); }}
                className="mr-auto text-[12.5px] font-semibold text-tenue transition-colors hover:text-testo"
              >
                Modifica la riga
              </button>
            )}
            <Pulsante onClick={onChiudi}>Chiudi</Pulsante>
          </div>
        </>
      }
    >
      {/* IL LOGO, grande, con il comando per cambiarlo accanto. */}
      <div className="flex items-center gap-4">
        <LogoSquadra nome={riga.team_name} url={logo} dim={64} />
        {puoiModificare && (
          <div className="min-w-0 flex-1">
            <label className="inline-flex cursor-pointer items-center rounded-lg vetro orlo px-3 py-2 text-[12.5px] font-semibold text-soffuso transition-colors hover:text-testo">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={e => cambiaLogo(e.target.files && e.target.files[0])}
              />
              {lavora === 'logo' ? 'Carico…' : (logo ? 'Cambia logo' : 'Carica il logo')}
            </label>
            {logo && (
              <button
                onClick={togliLogo}
                disabled={!!lavora}
                className="ml-2 text-[12.5px] font-semibold text-rosso transition-colors hover:brightness-110"
              >
                Togli
              </button>
            )}
            <p className="mt-2 text-[12px] leading-relaxed text-tenue">
              PNG, JPG, WEBP o SVG. Non viene tagliato: lo stemma si vede per intero.
            </p>
          </div>
        )}
      </div>

      {/* I NUMERI. Le medie sono la cosa che la classifica non dice: due
          squadre a pari punti con quaranta punti di differenza nei subiti sono
          due squadre diverse. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Giocate', String(n.giocate)],
          [st.winLabel === 'V' ? 'Vinte' : (st.winLabel || 'Vinte'), String(n.vinte)],
          [st.hasDraws ? 'Pari' : null, st.hasDraws ? String(n.pari) : null],
          ['Perse', String(n.perse)],
          [fatti ? fatti.label : null, fatti ? String(n.fatti) : null],
          [subiti ? subiti.label : null, subiti ? String(n.subiti) : null],
          ['Differenza', (n.differenza > 0 ? '+' : '') + n.differenza],
          [fatti ? 'Media ' + fatti.short : null, fatti ? unaCifra(n.mediaFatti) : null],
          [subiti ? 'Media ' + subiti.short : null, subiti ? unaCifra(n.mediaSubiti) : null]
        ].filter(([e, v]) => e && v != null).map(([etichetta, valore]) => (
          <div key={etichetta} className="rounded-lg bg-pannello/8 px-3 py-2.5">
            <div className="cifra text-[18px] font-bold leading-none">{valore}</div>
            <Etichetta className="mt-1.5">{etichetta}</Etichetta>
          </div>
        ))}
      </div>

      {/* LE SUE PARTITE. Anche quelle da giocare: una scheda che mostra solo
          le giocate fa sembrare finito un campionato a metà. */}
      <div>
        <Etichetta className="mb-2.5">Le sue partite</Etichetta>
        {sue.length === 0 ? (
          <Vuoto>Nessuna partita di questa squadra nei risultati inseriti.</Vuoto>
        ) : (
          <Pannello className="overflow-hidden">
            {sue.map((x, i) => (
              <div
                key={i}
                className={cx(
                  'flex items-center gap-3 px-4 py-2.5 text-[13px]',
                  i > 0 && 'border-t border-bordo/6'
                )}
              >
                <span className="cifra w-8 shrink-0 text-tenue">
                  {x.giornata == null ? '—' : x.giornata + 'ª'}
                </span>
                <span className="w-12 shrink-0 text-[11px] font-bold uppercase tracking-etichetta text-tenue">
                  {x.inCasa ? 'casa' : 'fuori'}
                </span>
                <span className="min-w-0 flex-1 truncate">{x.avversario}</span>
                {x.giocata ? (
                  <span className={cx(
                    'cifra shrink-0 rounded-lg px-2.5 py-1 text-[13px] font-bold',
                    x.pari ? 'bg-pannello/14 text-soffuso'
                      : x.vinta ? 'bg-verde/16 text-verde' : 'bg-rosso/14 text-rosso'
                  )}>
                    {x.punti} - {x.subiti}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-lg bg-pannello/10 px-2.5 py-1 text-[12px] font-semibold text-tenue">
                    da giocare
                  </span>
                )}
              </div>
            ))}
          </Pannello>
        )}
      </div>
    </Finestra>
  );
}

/* ------------------------------------------------------------- i risultati */
/* I RISULTATI DEL GIRONE, GIORNATA PER GIORNATA.
 *
 * E` la schermata che mancava, e senza la quale la classifica non si poteva
 * aggiornare: il calcolo c'era, i risultati non si potevano inserire da
 * nessuna parte.
 *
 * Si inseriscono TUTTE le partite, non solo le nostre: una classifica si fa
 * coi risultati di tutti. La nostra, quando arriva, aggiorna anche la riga di
 * calendario — perche` due schermate che si contraddicono sullo stesso evento
 * sono peggio di una sola incompleta.
 */
function Risultati({ partite, nomeLega, puoiModificare, onNuovo, onApri }) {
  const gruppi = perGiornata(partite);
  // Il nome con cui ci chiama il campionato: col nome della societa` le nostre
  // partite non si riconoscevano, e il fondo azzurro non compariva su nessuna.
  const noi = nomeLega;

  return (
    <div className="space-y-4">
      {puoiModificare && (
        <Pulsante variante="primario" className="w-full" onClick={onNuovo}>
          + Risultato
        </Pulsante>
      )}

      {gruppi.length === 0 ? (
        <Vuoto>
          Nessun risultato inserito.
          {puoiModificare && ' Si inseriscono tutte le partite del girone, non solo le nostre:'
            + ' una classifica si fa coi risultati di tutti. La nostra, quando la inserisci,'
            + ' aggiorna anche il calendario.'}
        </Vuoto>
      ) : gruppi.map(gr => (
        <div key={gr.giornata == null ? 'senza' : gr.giornata}>
          <Etichetta className="mb-2.5">
            {gr.giornata == null ? 'Senza giornata' : gr.giornata + 'ª giornata'}
          </Etichetta>
          <Pannello className="overflow-hidden">
            {gr.partite.map((m, i) => {
              const nostra = nostraPartita(m, noi);
              const daGiocare = m.home_score == null || m.away_score == null;
              return (
                <div
                  key={m.id || i}
                  onClick={puoiModificare ? () => onApri(m) : undefined}
                  className={cx(
                    'flex items-center gap-3 px-4 py-3 text-[13.5px] sm:px-5',
                    i > 0 && 'border-t border-bordo/6',
                    puoiModificare && 'cursor-pointer transition-colors hover:bg-pannello/8',
                    nostra && 'bg-blu/6'
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-right">{nomeSquadra(m.home_team)}</span>
                  <span className={cx(
                    'cifra shrink-0 rounded-lg px-2.5 py-1 text-[14px] font-bold',
                    daGiocare ? 'bg-pannello/10 text-tenue' : 'bg-pannello/14'
                  )}>
                    {daGiocare ? '–' : m.home_score + ' - ' + m.away_score}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{nomeSquadra(m.away_team)}</span>
                </div>
              );
            })}
          </Pannello>
        </div>
      ))}

      {partite.length > 0 && (
        <p className="text-[12.5px] leading-relaxed text-tenue">
          Le nostre partite hanno il fondo azzurro. Un trattino al posto del punteggio vuol dire
          che la partita e` in calendario ma non ancora giocata: la classifica la ignora.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------- modulo risultato */
function ModuloRisultato({ partita, partite, nomeLega, onChiudi, onTogli, onFatto }) {
  const sport = currentSport();
  const [giornata, setGiornata] = useState(
    partita && partita.giornata != null ? String(partita.giornata)
      : String(giornataInCorso(partite))
  );
  const [data, setData] = useState(partita ? (partita.date || '') : '');
  const [fase, setFase] = useState(partita ? (partita.phase || 'regular') : 'regular');
  const [casa, setCasa] = useState(partita ? partita.home_team : '');
  const [fuori, setFuori] = useState(partita ? partita.away_team : '');
  const [puntiCasa, setPuntiCasa] = useState(
    partita && partita.home_score != null ? String(partita.home_score) : ''
  );
  const [puntiFuori, setPuntiFuori] = useState(
    partita && partita.away_score != null ? String(partita.away_score) : ''
  );

  // Quello con cui ci chiama il campionato, non quello dell'anagrafica: e`
  // con questo che si riconosce la riga di calendario da aggiornare.
  const nostroNome = nomeLega || (state.teamProfile || {}).name || '';

  return (
    <Modulo
      titolo={partita ? 'Risultato' : 'Nuovo risultato'}
      sotto="Una partita del girone, anche fra due squadre che non siamo noi."
      etichettaInvia="Salva"
      onChiudi={onChiudi}
      azioniExtra={partita
        ? (
          <button
            onClick={onTogli}
            className="text-[12.5px] font-semibold text-rosso transition-colors hover:brightness-110"
          >
            Togli
          </button>
        )
        : null}
      onInvia={async () => {
        const c = casa.trim();
        const f = fuori.trim();
        if (!c || !f) return 'Scrivi il nome di entrambe le squadre.';
        if (c.toLowerCase() === f.toLowerCase()) return 'Le due squadre devono essere diverse.';
        const pc = puntiCasa.trim() === '' ? null : parseInt(puntiCasa, 10);
        const pf = puntiFuori.trim() === '' ? null : parseInt(puntiFuori, 10);
        /* O tutti e due o nessuno: con un punteggio solo non si sa chi ha
         * vinto, e una riga mezza riempita in classifica non ci va. Meglio
         * dirlo adesso che farla sparire dal conto senza spiegazioni. */
        if ((pc == null) !== (pf == null)) {
          return 'Scrivi tutti e due i punteggi, oppure nessuno dei due.';
        }

        const salvata = await saveLeagueMatch(state.teamProfile.id, state.activeSectorId, {
          id: partita ? partita.id : null,
          giornata: giornata.trim() ? parseInt(giornata, 10) : null,
          date: data || null,
          phase: fase,
          home_team: c,
          away_team: f,
          home_score: pc,
          away_score: pf
        }, state.activeSeasonId);

        /* SE IL RISULTATO E` NOSTRO, il calendario si allinea: quella partita
         * smette di risultare «da giocare». Se questo non riesce il risultato
         * e` comunque salvato — si dice e si va avanti, perche` un calendario
         * non allineato non vale la perdita dell'inserimento. */
        const riga = rigaDiCalendario(state.calendar, salvata, nostroNome);
        if (riga) {
          const nostra = nostraPartita(salvata, nostroNome);
          try {
            const agg = await updateCalendarMatch(riga.id, {
              played: true, team_score: nostra.nostriPunti, opp_score: nostra.loroPunti
            });
            Object.assign(riga, agg);
            onFatto('Risultato salvato, e il calendario è aggiornato');
            return undefined;
          } catch (e) {
            console.error(e);
            onFatto('Risultato salvato, ma il calendario non si è aggiornato');
            return undefined;
          }
        }
        onFatto('Risultato salvato');
        return undefined;
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Campo etichetta="Giornata">
          <Testo
            inputMode="numeric"
            value={giornata}
            onChange={e => setGiornata(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
          />
        </Campo>
        <Campo etichetta="Data">
          <Data value={data} onChange={e => setData(e.target.value)} />
        </Campo>
      </div>

      <Campo etichetta="In casa">
        <Testo value={casa} onChange={e => setCasa(e.target.value)} autoFocus />
      </Campo>
      <Campo etichetta="In trasferta">
        <Testo value={fuori} onChange={e => setFuori(e.target.value)} />
      </Campo>

      <div className="grid grid-cols-2 gap-3">
        <Campo etichetta={sport.match.scoreLabel + ' in casa'}>
          <Testo
            inputMode="numeric"
            value={puntiCasa}
            onChange={e => setPuntiCasa(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            className="text-center text-[20px] font-bold"
          />
        </Campo>
        <Campo etichetta={sport.match.scoreLabel + ' in trasferta'}>
          <Testo
            inputMode="numeric"
            value={puntiFuori}
            onChange={e => setPuntiFuori(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            className="text-center text-[20px] font-bold"
          />
        </Campo>
      </div>

      <Campo etichetta="Fase">
        <Scelta value={fase} onChange={e => setFase(e.target.value)}>
          <option value="regular">Stagione regolare</option>
          <option value="playoff">Playoff</option>
        </Scelta>
      </Campo>

      <p className="text-[12.5px] leading-relaxed text-tenue">
        Solo la stagione regolare fa classifica: i playoff sono un altro tabellone, e sommarli
        al girone darebbe una classifica che non esiste in nessun documento.
        {' '}Senza punteggi la partita resta in elenco come da giocare.
      </p>
    </Modulo>
  );
}

/* --------------------------------------------------------------------------- */
export function Classifica() {
  const sport = currentSport();
  const { st } = vociExtra();
  const [vista, setVista] = useState('classifica');
  const [modulo, setModulo] = useState(null);        // null | {} | riga
  const [daRimuovere, setDaRimuovere] = useState(null);
  const [, ridisegna] = useState(0);
  const avvisa = useAvviso();

  /* I RISULTATI DEL GIRONE.
   *
   * Non stanno nello `state` globale perche` non li guarda nessun'altra
   * schermata, e si caricano all'apertura della sezione: una tabella che puo`
   * non esistere ancora non deve impedire di consultare la classifica, quindi
   * un errore qui diventa un elenco vuoto e non una schermata rotta. */
  const [risultati, setRisultati] = useState([]);
  const [squadra, setSquadra] = useState(null);     // la scheda aperta
  const [uniformo, setUniformo] = useState('');
  const [moduloRisultato, setModuloRisultato] = useState(null);
  const [risultatoDaTogliere, setRisultatoDaTogliere] = useState(null);

  async function ricaricaRisultati() {
    if (inCampione()) { setRisultati([]); return; }
    try {
      const letti = await fetchLeagueMatches(state.activeSectorId, state.activeSeasonId) || [];
      state.leagueMatches = letti;   // Home calcola la classifica da questi
      setRisultati(letti);
    } catch (e) {
      console.error(e);
      setRisultati([]);
    }
  }

  useEffect(() => { ricaricaRisultati(); }, [state.activeSectorId, state.activeSeasonId]);

  /* I loghi stanno nello stato, caricati con la categoria: li guarda anche la
   * scheda della prossima partita in Home, e chiederli due volte vorrebbe dire
   * due richieste di URL firmati per gli stessi file. Qui si ricaricano solo
   * dopo che uno e` cambiato. */
  async function ricaricaLoghi() {
    if (inCampione()) { state.loghiSquadre = {}; return; }
    try {
      state.loghiSquadre = await fetchTeamLogoUrls(state.standings || []) || {};
    } catch (e) {
      console.error(e);
      state.loghiSquadre = {};
    }
  }

  /* UNIFORMARE I LOGHI GIA` CARICATI.
   *
   * Da adesso un logo si uniforma mentre lo si carica. Ma quelli messi prima
   * sono salvati come sono arrivati — nove dimensioni e nove fondi diversi —
   * e la risposta «ricaricali tutti a mano» fa rifare un lavoro gia` fatto.
   *
   * Qui si riprendono dal deposito, si passano per la stessa macchina e si
   * risalvano. Uno per uno e non tutti insieme: una societa` con venti squadre
   * farebbe venti caricamenti in parallelo su una rete di palestra, e il
   * conteggio che avanza dice che sta succedendo qualcosa.
   *
   * Gli SVG si saltano: sono gia` scalabili e senza fondo, e passarli per una
   * tela li trasformerebbe in disegni a pixel.
   */
  async function uniformaLoghi() {
    const conLogo = (state.standings || []).filter(r => r.logo_path);
    if (conLogo.length === 0) return;
    setUniformo('1 di ' + conLogo.length);
    let fatti = 0;
    let falliti = 0;
    for (let i = 0; i < conLogo.length; i++) {
      const riga = conLogo[i];
      setUniformo((i + 1) + ' di ' + conLogo.length);
      if (/[.]svg$/i.test(riga.logo_path)) continue;
      try {
        const url = state.loghiSquadre[String(riga.team_name || '').trim().toLowerCase()];
        if (!url) { falliti += 1; continue; }
        const risposta = await fetch(url);
        if (!risposta.ok) { falliti += 1; continue; }
        const pronto = await normalizzaLogo(await risposta.blob(), 512);
        const aggiornata = await uploadTeamLogo(state.teamProfile.id, riga.id, pronto, 'png');
        Object.assign(riga, aggiornata);
        fatti += 1;
      } catch (e) {
        console.error(e);
        falliti += 1;
      }
    }
    setUniformo('');
    await ricaricaLoghi();
    ridisegna(n => n + 1);
    avvisa(
      fatti + (fatti === 1 ? ' logo uniformato' : ' loghi uniformati')
      + (falliti > 0 ? ' · ' + falliti + ' non si sono potuti rifare' : '')
    );
  }

  /* QUALE CLASSIFICA VALE non e` una preferenza da chiedere: lo dicono i dati.
   * Appena esiste un risultato giocato si calcola; finche` non ce n'e` nessuno
   * resta quella digitata, cosi` chi aveva gia` scritto la sua tabella non la
   * perde e chi inserisce il primo risultato non deve anche ricordarsi di
   * cambiare un interruttore.
   *
   * Le righe digitate restano in gioco anche quando si calcola: servono da
   * elenco delle squadre del girone, cosi` chi non ha ancora giocato compare
   * a zero invece di non esserci. */
  /* IL NOME CON CUI CI CHIAMA QUESTO CAMPIONATO, trovato una volta.
   *
   * Da qui in avanti tutti i confronti con i risultati sono ESATTI: il nome
   * della societa` serve a mostrare, questo a confrontare. Senza, la nostra
   * partita inserita in «Risultati» non riconosceva la sua riga di calendario
   * — «Cestistica Etnea» contro «CESTISTICA ETNEA BASKET» — e quella partita
   * restava «da giocare» per sempre. */
  const nomeLega = nomeDiLega(state.standings, (state.teamProfile || {}).name);

  const calcolata = siCalcola(risultati);
  const righeClassifica = calcolata
    ? computeStandings(
      soloRegolare(risultati),
      sport,
      nomeLega,
      (state.standings || []).map(r => r.team_name)
    )
    : null;

  const puoiModificare = canEditHome(state.currentUser) && managesSector(state.currentUser, state.activeSectorId, state.staffSectors);
  /* IL BILANCIO CONTA LE STESSE PARTITE DELL'ELENCO.
   *
   * Leggeva `state.history`, cioe` i soli tabellini: una partita vinta col
   * punteggio scritto a mano in calendario non entrava nel record — la squadra
   * aveva vinto e il riquadro diceva un'altra cosa. */
  const giocate = partiteGiocate(state.calendar, state.history);
  const conPunteggio = comeTabellini(giocate);
  const record = computeRecord(conPunteggio);
  const serie = computeStreak(conPunteggio);

  return (
    <div className="sezioni">
      <Titolo sopra="Categoria">Classifica</Titolo>

      {/* Il riquadro si mostra quando ci sono partite giocate, non quando ci
          sono tabellini: con i soli risultati scritti a mano restava nascosto
          mentre i numeri c'erano. */}
      {giocate.length > 0 && (
        <Pannello className="pad-pannello-stretto">
          <div className="flex items-center gap-2.5">
            <IconaSezione id="classifica" dim={26} />
            <Etichetta>Come stiamo andando</Etichetta>
          </div>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-8 gap-y-3">
            <div>
              <div className="text-[26px] font-bold leading-none">{record.w}–{record.l}</div>
              <Etichetta className="mt-2">vinte–perse</Etichetta>
            </div>
            <div>
              <div className="text-[15px] font-semibold leading-none">{serie}</div>
              <Etichetta className="mt-2">andamento</Etichetta>
            </div>
          </div>
        </Pannello>
      )}

      <div className="flex items-center justify-between gap-3">
        <Interruttore
          valore={vista}
          onCambia={setVista}
          voci={[
            {
              id: 'classifica',
              testo: 'Classifica',
              conteggio: (righeClassifica || state.standings).length || null
            },
            { id: 'risultati', testo: 'Risultati', conteggio: risultati.length || null },
            { id: 'storico', testo: 'Storico', conteggio: giocate.length || null }
          ]}
        />
      </div>

      {vista === 'classifica' ? (
        <>
          <Tabellone
            righe={righeClassifica}
            calcolata={calcolata}
            loghi={state.loghiSquadre}
            puoiModificare={puoiModificare}
            onApri={(r) => setSquadra(r)}
            onAggiungi={() => setModulo({})}
          />
          {/* DA DOVE VIENE QUESTA TABELLA.
              Senza dirlo, chi corregge una riga a mano e la vede tornare come
              prima crede che l'app non salvi. */}
          {puoiModificare && (state.standings || []).some(r => r.logo_path) && (
            <button
              onClick={uniformaLoghi}
              disabled={!!uniformo}
              className="text-[12.5px] font-semibold text-tenue transition-colors hover:text-testo disabled:opacity-50"
            >
              {uniformo
                ? 'Uniformo i loghi… ' + uniformo
                : 'Uniforma i loghi già caricati'}
            </button>
          )}

          <p className="text-[12.5px] leading-relaxed text-tenue">
            {calcolata
              ? 'Calcolata dai risultati del girone: ' + st.pointsHint
                + ' Per correggerla si corregge il risultato, da «Risultati».'
              : 'Scritta a mano. Inserendo i risultati delle partite da «Risultati», la classifica'
                + ' si calcola da sola e non va più riscritta ogni domenica.'}
          </p>
        </>
      ) : vista === 'risultati' ? (
        <Risultati
          partite={risultati}
          nomeLega={nomeLega}
          puoiModificare={puoiModificare}
          onNuovo={() => setModuloRisultato({})}
          onApri={(m) => setModuloRisultato(m)}
        />
      ) : <Storico onCambiato={(msg) => { ridisegna(n => n + 1); avvisa(msg); }} />}

      {squadra && (
        <SchedaSquadra
          riga={squadra}
          /* La riga SALVATA, cercata per nome: e` quella che porta il logo e
             che si puo` modificare a mano. La riga mostrata in tabella puo`
             essere calcolata dai risultati, e quella non ha un id. */
          rigaSalvata={(state.standings || []).find(x =>
            String(x.team_name || '').trim().toLowerCase()
              === String(squadra.team_name || '').trim().toLowerCase()) || null}
          partite={risultati}
          sport={sport}
          /* `logoDi` e non una lettura secca della mappa: la nostra riga non
             ha un logo suo e ricade su quello della societa`. */
          logo={logoDi(squadra.team_name, state.loghiSquadre, {
            nostroNome: (state.teamProfile || {}).name,
            logoNostro: (state.teamProfile || {}).logo_url
          })}
          puoiModificare={puoiModificare}
          onChiudi={() => setSquadra(null)}
          onModifica={(r) => setModulo(r)}
          onLogo={async (aggiornata) => {
            // La riga in memoria e la mappa dei loghi: senza, il logo nuovo si
            // vedrebbe solo ricaricando l'app.
            const riga = (state.standings || []).find(x => x.id === aggiornata.id);
            if (riga) Object.assign(riga, aggiornata);
            await ricaricaLoghi();
            ridisegna(n => n + 1);
          }}
        />
      )}

      {moduloRisultato && (
        <ModuloRisultato
          partita={moduloRisultato.id ? moduloRisultato : null}
          partite={risultati}
          nomeLega={nomeLega}
          onChiudi={() => setModuloRisultato(null)}
          onTogli={() => { const m = moduloRisultato; setModuloRisultato(null); setRisultatoDaTogliere(m); }}
          onFatto={async (msg) => {
            setModuloRisultato(null);
            await ricaricaRisultati();
            ridisegna(n => n + 1);
            avvisa(msg);
          }}
        />
      )}

      {risultatoDaTogliere && (
        <Conferma
          titolo="Togliere questo risultato?"
          testo={`${nomeSquadra(risultatoDaTogliere.home_team)} – ${nomeSquadra(risultatoDaTogliere.away_team)}`
            + ' esce dal girone, e la classifica si ricalcola senza questa partita.'}
          etichetta="Togli"
          onChiudi={() => setRisultatoDaTogliere(null)}
          onConferma={async () => {
            await removeLeagueMatch(risultatoDaTogliere.id);
            setRisultatoDaTogliere(null);
            await ricaricaRisultati();
            ridisegna(n => n + 1);
            avvisa('Risultato tolto');
          }}
        />
      )}

      {modulo && (
        <ModuloSquadra
          riga={modulo.id ? modulo : null}
          onChiudi={() => setModulo(null)}
          onFatto={(msg) => { setModulo(null); ridisegna(n => n + 1); avvisa(msg); }}
          onRimuovi={() => { const r = modulo; setModulo(null); setDaRimuovere(r); }}
        />
      )}

      {daRimuovere && (
        <Conferma
          titolo={'Togliere ' + nomeSquadra(daRimuovere.team_name) + '?'}
          testo="Sparisce dalla classifica di questa categoria. Le partite giocate contro di loro restano nello storico."
          etichetta="Togli"
          onChiudi={() => setDaRimuovere(null)}
          onConferma={async () => {
            if (inCampione()) { avvisa('Nell’anteprima con dati di esempio non si cancella niente.'); return; }
            await removeStanding(daRimuovere.id);
            state.standings = state.standings.filter(x => x.id !== daRimuovere.id);
            ridisegna(n => n + 1);
            avvisa('Squadra tolta');
          }}
        />
      )}
    </div>
  );
}
