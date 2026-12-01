import React from 'react';
import { state } from '../state.js';
import { computeRecord, computeTeamPPG } from '../utils/stats.js';
import { classificaCorrente, posizioneIn } from '../utils/standingsCalc.js';
import { currentSport } from '../utils/sports/index.js';
import { logoDi, nomeDiLega } from '../utils/campionato.js';
import { nomeSquadra } from '../utils/nomiSquadra.js';
import { partiteGiocate, comeTabellini } from '../utils/giocate.js';
import { canEditHome, managesSector } from '../utils/permissions.js';
import { teamInitials } from '../utils/theme.js';
import { Pannello, Etichetta, Stato, Vuoto, Titolo, Pulsante, Amichevole, cx } from './ui.jsx';
import { IconaSezione, Chevron } from './icone.jsx';
import { oggiISO } from '../utils/format.js';
import { doveSiGioca, etichettaDove, tonoDove, CASA } from '../utils/dove.js';

/* La Home.
 *
 * Un cruscotto non è "tutti i numeri disponibili disposti in griglia": è una
 * gerarchia. C'è una cosa che conta più delle altre — la prossima partita — e
 * prende il posto, l'alone e il livello di profondità che merita. Le altre
 * stanno sotto, sullo stesso piano fra loro.
 */

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];


function giorniA(iso) {
  if (!iso) return null;
  return Math.round((new Date(iso + 'T00:00:00') - new Date(oggiISO() + 'T00:00:00')) / 86400000);
}

function dataLunga(iso) {
  if (!iso) return 'Data da definire';
  const d = new Date(iso + 'T00:00:00');
  return `${GIORNI[d.getDay()]} ${d.getDate()} ${d.toLocaleDateString('it-IT', { month: 'long' })}`;
}

/* Lo stemma di una squadra. Il logo della societa' se c'e', altrimenti le sue
 * iniziali: MAI il simbolo di SQUAD, che dice in che applicazione si e' e non
 * con che squadra si gioca. Gli avversari non hanno un logo caricato da
 * nessuna parte, quindi per loro le iniziali sono la regola, non il ripiego. */
function Stemma({ nome, url }) {
  if (url) {
    return (
      <img
        src={url}
        alt=""
        className="mx-auto h-12 w-12 shrink-0 rounded-xl object-contain sm:h-16 sm:w-16"
      />
    );
  }
  return (
    <div className="mx-auto grid h-12 w-12 shrink-0 place-items-center rounded-xl vetro orlo text-[14px] font-bold text-soffuso sm:h-16 sm:w-16 sm:text-[18px]">
      {teamInitials(nome)}
    </div>
  );
}

/* ---------------------------------------------------- apertura: la partita */
function Apertura({ partita, onSezione }) {
  if (!partita) {
    return (
      <Pannello alto className="pad-pannello">
        <Etichetta>Prossima partita</Etichetta>
        <div className="mt-4">
          <Vuoto>Il calendario è vuoto. Caricalo dalla sezione Calendario e questa scheda si riempie da sola.</Vuoto>
        </div>
      </Pannello>
    );
  }

  const g = giorniA(partita.date);
  /* Dove si gioca, dal nostro punto di vista, con una definizione sola per
   * tutta l'app. Prima era `partita.home !== false`: un campo NULLO — che
   * succede davvero, con le partite caricate dal PDF del calendario —
   * risultava «in casa», cioè una supposizione presentata come un fatto. */
  const dove = doveSiGioca(partita);
  const casa = dove === CASA;
  const scaduta = g != null && g < 0;
  const noi = (state.teamProfile || {}).name || 'Noi';
  const nomeLega = nomeDiLega(state.standings, noi);
  const classifica = classificaCorrente(state.standings, state.leagueMatches, currentSport(), nomeLega);
  const posLoro = posizioneIn(classifica, partita.opponent);
  // Con il nome di lega: in classifica la nostra riga porta il nome federale,
  // e cercandola col nome dell'anagrafica la posizione non compariva.
  const posNoi = posizioneIn(classifica, nomeLega);
  const logoNostro = (state.teamProfile || {}).logo_url || null;
  /* IL LOGO DELL'AVVERSARIO, che qui non c'era mai stato: il riquadro riceveva
   * `null` dalla parte loro, perché quando questa scheda è stata scritta i
   * loghi delle altre squadre non esistevano. Adesso stanno sulla riga di
   * classifica, e la scheda della prossima partita è il posto dove uno stemma
   * serve più che altrove — è quella che si guarda il sabato. */
  const logoAvversario = logoDi(partita.opponent, state.loghiSquadre, {
    nostroNome: noi, logoNostro
  });

  // Una partita passata e mai segnata non è "giocata": è da fare, ed è
  // esattamente il caso che non deve passare inosservato.
  const conto = scaduta ? 'Risultato da inserire'
    : g === 0 ? 'Oggi' : g === 1 ? 'Domani' : g != null ? `Fra ${g} giorni` : null;

  return (
    <Pannello alto className="relative overflow-hidden">
      {/* L'alone dietro: è l'unico pannello che ce l'ha, ed è così che si
          capisce da lontano qual è la notizia della schermata. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-px opacity-70"
        style={{
          background:
            'radial-gradient(28rem 16rem at 22% -20%, rgb(var(--blu) / .30), transparent 62%),' +
            'radial-gradient(24rem 14rem at 86% 0%, rgb(var(--viola) / .26), transparent 62%)'
        }}
      />

      <div className="relative">
        {/* Va a capo invece di accavallarsi. Su telefono qui dentro possono
            stare quattro cose — icona, titolo, «amichevole», il conto alla
            rovescia — e in trecentoventi pixel non ci stanno in fila. Con
            `flex-wrap` il conto scende di una riga; senza, finiva sopra la
            pastiglia. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-bordo/10 px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <IconaSezione id="partita" dim={26} />
            <Etichetta>Prossima partita</Etichetta>
            {/* Va detto qui e non solo nel calendario: e' la scheda che si
                guarda per prima, e sapere che e' un'amichevole cambia cosa ci
                si aspetta dal risultato. */}
            {partita.friendly && <Amichevole />}
            {/* CASA O TRASFERTA SI DICE QUI, UNA VOLTA, E PARLA DELLA PARTITA.
                Stava sotto i due stemmi, attaccata a ciascuna SQUADRA: per
                una trasferta si leggeva «[Avversario] in casa», e a colpo
                d'occhio diceva il contrario del vero. Il significato era
                giusto e la lettura era rovesciata — il tipo di errore che non
                si corregge da solo, perché chi legge non ha motivo di
                dubitare. Chi ospita si vede già dall'ordine degli stemmi. */}
            <Stato tono={tonoDove(partita)}>{etichettaDove(partita, { lungo: true })}</Stato>
          </div>
          <Stato tono={scaduta ? 'fermo' : (g != null && g <= 1 ? 'attesa' : 'neutro')}>{conto}</Stato>
        </div>

        <div className="px-5 py-7 sm:px-7 sm:py-9">
          {/* I due nomi hanno lo stesso peso: sono due squadre, non un titolo
              e un sottotitolo. Il "vs" li separa piccolo in mezzo. */}
          {/* LA POSIZIONE STA IN FONDO ALLA COLONNA, NON SOTTO IL NOME.
              Era appesa al nome: con «Cestistica Etnea» su una riga e un
              avversario su tre, i due «1ª» e «2ª» stavano a quote diverse e
              non si leggevano come una coppia. Le due colonne sono alte uguale
              (il contenitore le stira) e il numero va in fondo a ciascuna:
              qualunque sia la lunghezza dei nomi, stanno sulla stessa linea. */}
          <div className="flex items-stretch gap-3 sm:gap-5">
            <div className="flex min-w-0 flex-1 flex-col items-center text-center">
              <Stemma
                nome={casa ? noi : partita.opponent}
                url={casa ? logoNostro : logoAvversario}
              />
              <div className="mt-2.5 text-[clamp(16px,3.6vw,25px)] font-bold leading-tight tracking-tight">
                {nomeSquadra(casa ? noi : partita.opponent)}
              </div>
              {/* Solo la posizione in classifica: dove si gioca lo dice la
                  pastiglia in cima, e lo dice della partita. */}
              {(casa ? posNoi : posLoro) && (
                <Etichetta className="mt-auto pt-2.5">
                  <span className="cifra text-soffuso">{casa ? posNoi : posLoro}ª</span>
                </Etichetta>
              )}
            </div>
            <div className="mt-2 grid h-9 w-9 shrink-0 place-items-center self-start rounded-full vetro orlo text-[12px] font-bold text-tenue sm:mt-3.5">
              vs
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center text-center">
              <Stemma
                nome={casa ? partita.opponent : noi}
                url={casa ? logoAvversario : logoNostro}
              />
              <div className="mt-2.5 text-[clamp(16px,3.6vw,25px)] font-bold leading-tight tracking-tight">
                {nomeSquadra(casa ? partita.opponent : noi)}
              </div>
              {(casa ? posLoro : posNoi) && (
                <Etichetta className="mt-auto pt-2.5">
                  <span className="cifra text-soffuso">{casa ? posLoro : posNoi}ª</span>
                </Etichetta>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-bordo/10 pt-4 text-[12.5px]">
            <span className="font-semibold">{dataLunga(partita.date)}</span>
            {partita.time && <span className="cifra text-soffuso">{partita.time}</span>}
            {partita.location && <span className="text-soffuso">{partita.location}</span>}
            {partita.giornata && <span className="cifra text-tenue">giornata {partita.giornata}</span>}
          </div>

          <div className="mt-6 flex justify-center">
            <Pulsante variante="primario" onClick={() => onSezione('calendario')}>
              Vedi il calendario <Chevron dim={14} />
            </Pulsante>
          </div>
        </div>
      </div>
    </Pannello>
  );
}

/* ------------------------------------------------------------- allenamento */
function ProssimoAllenamento({ onSezione }) {
  const t = [...state.trainings]
    .filter(x => x.date >= oggiISO())
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <Pannello className="pad-pannello-stretto">
      <div className="flex items-center gap-2.5">
        <IconaSezione id="allenamenti" dim={26} />
        <Etichetta>Prossimo allenamento</Etichetta>
      </div>
      {t ? (
        <button onClick={() => onSezione('allenamenti')} className="mt-3 block w-full text-left">
          <div className="text-[17px] font-bold leading-tight">{t.title}</div>
          <div className="mt-1.5 text-[12.5px] text-soffuso">
            {dataLunga(t.date)}
            {t.start_time && <> · <span className="cifra">{t.start_time}{t.end_time ? `–${t.end_time}` : ''}</span></>}
          </div>
          {t.location && <div className="mt-1 text-[12.5px] font-semibold text-testo">{t.location}</div>}
        </button>
      ) : (
        <p className="mt-3 text-[13px] text-tenue">Niente in programma.</p>
      )}
    </Pannello>
  );
}

/* ---------------------------------------------------------------- stagione */
function Stagione() {
  /* LE STESSE PARTITE CHE SI VEDONO IN «GIOCATE».
   *
   * Leggeva `state.history`, cioe` i soli tabellini archiviati: una partita
   * vinta col punteggio scritto a mano in calendario non entrava nel bilancio
   * — la squadra aveva vinto e questo riquadro diceva un'altra cosa. E` la
   * stessa correzione fatta in Classifica, portata dove il numero si guarda
   * per primo: questa e` la schermata che si apre.
   */
  const giocate = comeTabellini(partiteGiocate(state.calendar, state.history));
  const record = computeRecord(giocate);
  const ppg = computeTeamPPG(giocate);
  /* E la posizione col nome di lega: in classifica la nostra riga porta il
   * nome federale, e cercandola col nome dell'anagrafica non si trovava. */
  const nomeLega = state.teamProfile ? nomeDiLega(state.standings, state.teamProfile.name) : null;
  const pos = nomeLega
    ? posizioneIn(classificaCorrente(state.standings, state.leagueMatches, currentSport(), nomeLega), nomeLega)
    : null;
  if (giocate.length === 0 && !pos) return null;

  const celle = [
    { v: giocate.length ? `${record.w}–${record.l}` : '—', e: 'vinte–perse' },
    { v: pos ? `${pos}ª` : '—', e: 'in classifica' },
    { v: ppg ? Math.round(ppg) : '—', e: 'punti a partita' }
  ];

  return (
    <Pannello className="pad-pannello-stretto">
      <div className="flex items-center gap-2.5">
        <IconaSezione id="statistiche" dim={26} />
        <Etichetta>La stagione</Etichetta>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {celle.map((c, i) => (
          <div key={i}>
            <div className="text-[26px] font-bold leading-none tracking-tight">{c.v}</div>
            <Etichetta className="mt-2">{c.e}</Etichetta>
          </div>
        ))}
      </div>
    </Pannello>
  );
}

/* ----------------------------------------------------------- da sistemare */
// Compare solo se c'è davvero qualcosa da fare: un pannello che dice zero
// occupa lo stesso spazio di uno che dice una cosa vera.
function DaSistemare({ onSezione }) {
  const voci = [];
  if (state.pendingDocsCount > 0) {
    voci.push({ n: state.pendingDocsCount, testo: 'documenti da approvare', tono: 'attesa', vai: 'anagrafica' });
  }
  if (state.expiringDocsCount > 0) {
    voci.push({ n: state.expiringDocsCount, testo: 'certificati in scadenza', tono: 'fermo', vai: 'anagrafica' });
  }
  const daSegnare = state.calendar.filter(m => !m.played && m.date && m.date < oggiISO()).length;
  if (daSegnare > 0) {
    voci.push({ n: daSegnare, testo: 'partite senza risultato', tono: 'attesa', vai: 'calendario' });
  }
  if (voci.length === 0) return null;

  return (
    <Pannello className="pad-pannello-stretto">
      <div className="flex items-center gap-2.5">
        <IconaSezione id="situazione" dim={26} />
        <Etichetta>Da sistemare</Etichetta>
      </div>
      <div className="mt-2 divide-y divide-bordo/8">
        {voci.map((v, i) => (
          <button
            key={i}
            onClick={() => onSezione(v.vai)}
            className="group flex w-full items-center gap-3 py-2.5 text-left"
          >
            <span className={cx('w-8 shrink-0 text-[21px] font-bold leading-none',
              v.tono === 'fermo' ? 'text-rosso' : 'text-ambra')}>
              {v.n}
            </span>
            <span className="flex-1 text-[13px] text-soffuso group-hover:text-testo">{v.testo}</span>
            <Chevron dim={15} className="shrink-0 text-tenue transition-transform group-hover:translate-x-0.5 group-hover:text-testo" />
          </button>
        ))}
      </div>
    </Pannello>
  );
}

/* -------------------------------------------------------------------- Home */
export function Home({ onSezione }) {
  const utente = state.currentUser || {};
  const nome = (utente.display_name || '').trim().split(/\s+/)[0] || '';
  const ora = new Date().getHours();
  const saluto = ora < 5 ? 'Buonanotte' : ora < 13 ? 'Buongiorno' : ora < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const oggi = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  const partita = state.calendar.length > 0
    ? [...state.calendar].filter(m => !m.played).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))[0] || null
    : state.nextMatch;

  return (
    <div className="sezioni">
      <Titolo sopra={oggi}>{saluto}{nome && <>, {nome}</>}</Titolo>

      <Apertura partita={partita} onSezione={onSezione} />

      <div className="grid schede md:grid-cols-2">
        <ProssimoAllenamento onSezione={onSezione} />
        <Stagione />
        {canEditHome(utente) && managesSector(state.currentUser, state.activeSectorId, state.staffSectors) && <DaSistemare onSezione={onSezione} />}
      </div>
    </div>
  );
}
