import { state, resetState } from './state.js';
import { fetchMyProfile, fetchTeamStaff } from './api/profiles.js';
import { fetchTeam } from './api/teams.js';
import { fetchRosterBySector, fetchPendingDocuments, fetchExpiringDocuments } from './api/roster.js';
import { fetchHistory, fetchLiveGame } from './api/games.js';
import { fetchNextMatch } from './api/nextMatch.js';
import { fetchStandings } from './api/standings.js';
import { fetchSectors, fetchStaffSectors, fetchPlayerSectorIds } from './api/sectors.js';
import { sectorIdsFor } from './utils/sectors.js';
import { fetchSeasons, storedSeasonId } from './api/seasons.js';
import { collegaStagione } from './api/stagione.js';
import { fetchTrainings } from './api/trainings.js';
import { fetchRecurrences } from './api/trainingRecurrences.js';
import { fetchCalendar } from './api/calendar.js';
import { fetchLinkedPlayers } from './api/family.js';
import { fetchNotifications } from './api/notifications.js';
import { fetchFiscalYears } from './api/financeFiscalYears.js';
import { fetchCategories } from './api/financeCategories.js';
import { fetchCostCenters } from './api/financeCostCenters.js';
import { fetchAccounts, fetchAccountBalances } from './api/financeAccounts.js';
import { fetchSuppliers } from './api/financeSuppliers.js';
import { fetchSponsors } from './api/financeSponsors.js';
import { isAdmin, isLinkedUser } from './utils/permissions.js';
import { daLeggere } from './utils/notifiche.js';

/* Lo strato delle API non conosce lo `state`, e non deve: e' quello che
   permette di provarlo senza montare mezza applicazione. Ma DEVE sapere in
   che stagione siamo, altrimenti ogni scrittura che se la dimentica salva una
   riga che poi nessuna lettura ritrova. Gliela si collega qui, una volta, e
   come funzione: cosi' non puo' diventare vecchia quando si cambia stagione a
   meta' sessione. */
collegaStagione(() => state.activeSeasonId);

const LAST_SECTOR_KEY = 'bbapp_active_sector';

// Il carico dell'avvio, diviso in due.
//
// Prima erano una funzione sola, e l'app restava sullo scheletro finche' non
// finiva TUTTA: sette ondate di richieste in fila — squadra, stagioni,
// documenti da approvare, documenti in scadenza, notifiche, configurazione
// della finanza (altre sette query), e poi i dati della categoria. Su una rete
// mobile sono facilmente cinque o sei secondi di schermata vuota, ogni volta.
//
// Solo la prima ondata serve a DISEGNARE: nome della societa', categorie,
// permessi. I contatori delle pastiglie, le notifiche e la finanza servono a
// pezzi di schermata che si vedono dopo, o che hanno gia' il loro scheletro.
// Quindi il guscio si apre con il nucleo, e il resto arriva mentre lo guardi.

export async function loadTeamCore() {
  const teamId = state.currentUser.team_id;
  const [team, sectors, staff, staffSectors] = await Promise.all([
    fetchTeam(teamId),
    fetchSectors(teamId),
    fetchTeamStaff(teamId),
    fetchStaffSectors(teamId)
  ]);
  state.teamProfile = team;
  const { applyTeamAccent } = await import('./utils/theme.js');
  applyTeamAccent(team);
  state.sectors = sectors;
  state.staff = staff;
  state.staffSectors = staffSectors;

  // La stagione decide il perimetro di rose, partite, presenze e classifica,
  // quindi sta nel nucleo: senza, la prima richiesta della categoria
  // chiederebbe i dati della stagione sbagliata.
  // Se la tabella non c'e' ancora (migrazione 021 non eseguita) si continua
  // senza: le query cadono sul comportamento precedente invece di fallire.
  try {
    state.seasons = await fetchSeasons(teamId);
    state.activeSeasonId = storedSeasonId(state.seasons);
  } catch (e) {
    state.seasons = [];
    state.activeSeasonId = null;
    console.error(e);
  }
}

// Tutto quello che puo' arrivare dopo che il guscio e' a schermo. Nessuna di
// queste richieste blocca piu' niente, e ognuna fallisce per conto suo: una
// notifica che non arriva non deve impedire di vedere la rosa.
export async function loadTeamExtras() {
  const teamId = state.currentUser.team_id;
  const lavori = [];

  if (!isLinkedUser(state.currentUser)) {
    lavori.push(
      fetchPendingDocuments(teamId)
        .then(d => { state.pendingDocsCount = d.length; })
        .catch(() => { state.pendingDocsCount = 0; })
    );
    lavori.push(
      fetchExpiringDocuments(teamId)
        .then(d => { state.expiringDocsCount = d.length; })
        .catch(() => { state.expiringDocsCount = 0; })
    );
  }

  lavori.push(
    fetchNotifications(teamId)
      .then(n => { state.notifications = n; })
      .catch(() => { state.notifications = []; })
  );

  if (state.currentUser.finance_role) {
    lavori.push(loadFinanceConfig().catch(e => console.error('Errore nel caricamento dati finanza:', e)));
  }

  await Promise.all(lavori);
}

// L'app precedente si aspetta che al ritorno ci sia tutto: per lei le due
// meta' restano una cosa sola.
export async function loadTeamWideData() {
  await loadTeamCore();
  await loadTeamExtras();
}

export async function loadFinanceConfig() {
  const teamId = state.teamProfile.id;
  const [fiscalYears, categories, costCenters, accounts, balances, suppliers, sponsors] = await Promise.all([
    fetchFiscalYears(teamId),
    fetchCategories(teamId),
    fetchCostCenters(teamId),
    fetchAccounts(teamId),
    fetchAccountBalances(teamId),
    fetchSuppliers(teamId),
    fetchSponsors(teamId)
  ]);
  state.financeFiscalYears = fiscalYears;
  state.financeCategories = categories;
  state.financeCostCenters = costCenters;
  state.financeAccounts = accounts;
  state.financeAccountBalances = balances;
  state.financeSuppliers = suppliers;
  state.financeSponsors = sponsors;
}

export async function refreshNotifications() {
  state.notifications = await fetchNotifications(state.teamProfile.id);
}

// Le proprie azioni non si notificano da sole: chi ha creato l'allenamento
// sa di averlo creato.
export function unseenNotificationsCount() {
  return daLeggere(state.notifications, (state.currentUser || {}).id);
}

export async function loadFamilyLinks() {
  state.linkedPlayers = await fetchLinkedPlayers(state.currentUser.id);
  const sectorIdSet = new Set();
  for (const p of state.linkedPlayers) {
    const ids = await fetchPlayerSectorIds(p.id);
    ids.forEach(id => sectorIdSet.add(id));
  }
  state.familySectorIds = [...sectorIdSet];
}

function accessibleSectorIds() {
  return sectorIdsFor(state.currentUser, {
    staffSectors: state.staffSectors,
    familySectorIds: state.familySectorIds,
    sectors: state.sectors
  });
}

function pickDefaultSectorId() {
  const accessible = accessibleSectorIds();
  if (accessible.length === 0) return null;
  const last = localStorage.getItem(LAST_SECTOR_KEY);
  if (last && accessible.includes(last)) return last;
  // preferisci l'ordine di state.sectors (sort_order) tra quelli accessibili
  const bySortOrder = state.sectors.find(s => accessible.includes(s.id));
  return bySortOrder ? bySortOrder.id : accessible[0];
}

export async function loadSectorData(sectorId) {
  const seasonId = state.activeSeasonId;
  if (!sectorId) {
    state.roster = []; state.history = []; state.liveGame = null;
    state.nextMatch = null; state.standings = []; state.trainings = []; state.calendar = [];
    state.trainingRecurrences = []; state.loghiSquadre = {}; state.leagueMatches = [];
    return;
  }
  const [roster, history, liveGame, nextMatch, standings, trainings, calendar, trainingRecurrences] = await Promise.all([
    fetchRosterBySector(sectorId, seasonId),
    fetchHistory(sectorId, seasonId),
    fetchLiveGame(sectorId),
    fetchNextMatch(sectorId),
    fetchStandings(sectorId, seasonId),
    fetchTrainings(sectorId, seasonId),
    fetchCalendar(sectorId, seasonId),
    fetchRecurrences(sectorId)
  ]);
  state.roster = roster;
  state.history = history;
  state.liveGame = liveGame;
  state.nextMatch = nextMatch;
  state.standings = standings;
  state.trainings = trainings;
  state.calendar = calendar;
  state.trainingRecurrences = trainingRecurrences;

  // I risultati del girone, a parte: se mancano si resta con la classifica
  // scritta a mano invece di far fallire il caricamento della categoria.
  try {
    const { fetchLeagueMatches } = await import('./api/leagueMatches.js');
    state.leagueMatches = await fetchLeagueMatches(sectorId, seasonId) || [];
  } catch (e) {
    console.error(e);
    state.leagueMatches = [];
  }

  /* I LOGHI, DOPO LA CLASSIFICA perché vengono da lei: una richiesta sola per
   * tutti, e se il deposito non c'è ancora — migrazione 063 non eseguita — si
   * resta senza loghi invece di far fallire il caricamento di una categoria.
   * Un logo mancante non vale una schermata vuota. */
  try {
    const { fetchTeamLogoUrls } = await import('./api/standings.js');
    state.loghiSquadre = await fetchTeamLogoUrls(standings) || {};
  } catch (e) {
    console.error(e);
    state.loghiSquadre = {};
  }
}

export async function switchSector(sectorId) {
  state.activeSectorId = sectorId;
  if (sectorId) localStorage.setItem(LAST_SECTOR_KEY, sectorId);
  await loadSectorData(sectorId);
  const { renderApp } = await import('./ui/layout.js');
  renderApp();
}

export async function boot() {
  let profile = await fetchMyProfile();
  if (!profile) {
    const { data: auth } = await (await import('./supabaseClient.js')).supabase.auth.getUser();
    const { getPendingAction, runPendingAction, clearPendingAction } = await import('./auth.js');
    const pending = getPendingAction();
    let pendingError = null;
    if (auth.user && pending) {
      // Se l'azione in sospeso fallisce (codice invito sbagliato, squadra
      // cancellata) l'eccezione usciva da boot() e la pagina restava bianca:
      // dopo aver confermato l'email non si vedeva più nulla.
      try {
        await runPendingAction(pending);
        profile = await fetchMyProfile();
      } catch (e) {
        pendingError = e;
        clearPendingAction();
      }
    }
    // Autenticato ma senza squadra: succede quando il link di conferma viene
    // aperto su un altro dispositivo (l'azione in sospeso sta nel localStorage
    // di chi si è registrato). Dalla landing non se ne usciva più.
    if (!profile && auth.user) {
      resetState();
      const { renderCompleteSignup } = await import('./ui/screens/completeSignup.js');
      renderCompleteSignup(auth.user.email, pendingError);
      return;
    }
  }
  if (!profile) {
    resetState();
    const { renderLanding } = await import('./ui/screens/landing.js');
    renderLanding();
    return;
  }
  state.currentUser = profile;
  if (profile.avatar_path) {
    const { getAvatarUrl } = await import('./api/profiles.js');
    state.myAvatarUrl = await getAvatarUrl(profile.avatar_path).catch(() => null);
  }
  await loadTeamWideData();
  // Per chiunque, non solo per genitori e atleti: il collegamento a una scheda
  // e' quello che fa vedere a un allenatore la categoria in cui gioca.
  await loadFamilyLinks().catch(() => { state.familySectorIds = []; });
  state.activeSectorId = pickDefaultSectorId();
  await loadSectorData(state.activeSectorId);
  const { renderApp } = await import('./ui/layout.js');
  renderApp();
}

export async function goLogout() {
  const { logout } = await import('./auth.js');
  await logout();
  resetState();
  const { renderLanding } = await import('./ui/screens/landing.js');
  renderLanding();
}
