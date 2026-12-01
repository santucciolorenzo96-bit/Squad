export const state = {
  teamProfile: null,   // { id, name, city, category, sport, logo_url, primary_color, secondary_color, invite_code }
  currentUser: null,   // profile row + email: { id, team_id, display_name, role, email, phone, avatar_path, privacy_accepted_at, finance_role, can_upload_documents, can_score_matches }
  staff: [],
  // L'atleta di cui aprire la scheda appena la sezione è pronta. Lo scrive chi
  // tocca una notifica che parla di una persona, lo legge e lo azzera
  // l'Anagrafica: un messaggio a senso unico, che vive un disegno solo.
  apriAtleta: null,
  staffSectors: {},    // { [profileId]: sectorId[] }
  sectors: [],
  activeSectorId: null,
  myAvatarUrl: null,   // URL firmato della propria foto, valido un'ora
  seasons: [],
  activeSeasonId: null,
  /* I loghi delle squadre del girone, per nome minuscolo. Stanno nello stato
   * perché li guardano due schermate — la classifica e la prossima partita in
   * Home — e chiederli due volte vorrebbe dire due richieste di URL firmati
   * per gli stessi nove file. */
  loghiSquadre: {},
  linkedPlayers: [],   // per Genitore/Atleta: i giocatori a cui è collegato
  familySectorIds: [], // per Genitore/Atleta: unione dei settori dei giocatori collegati
  roster: [],
  history: [],
  liveGame: null,
  nextMatch: null,
  standings: [],
  // I risultati del girone: da loro si calcola la classifica, anche in Home.
  leagueMatches: [],
  trainings: [],
  trainingRecurrences: [],
  calendar: [],
  notifications: [],
  pendingDocsCount: 0,
  expiringDocsCount: 0,
  presenzePeriod: 'month',
  classificaSection: 'classifica',
  pendingScoutMatch: null,  // partita di calendario scelta all'avvio dello scout
  financeSubTab: 'conti',
  financeFiscalYears: [],
  financeCategories: [],
  financeCostCenters: [],
  financeAccounts: [],
  financeAccountBalances: {},
  financeSuppliers: [],
  financeSponsors: [],
  currentTab: 'home',
  undoStack: [],
  selectedCourtId: null,
  pendingBenchId: null,
  showTovSubtypes: false
};

export function resetState() {
  state.teamProfile = null;
  state.currentUser = null;
  state.staff = [];
  state.apriAtleta = null;
  state.staffSectors = {};
  state.sectors = [];
  state.activeSectorId = null;
  state.myAvatarUrl = null;
  state.seasons = [];
  state.activeSeasonId = null;
  state.linkedPlayers = [];
  state.familySectorIds = [];
  state.roster = [];
  state.history = [];
  state.liveGame = null;
  state.nextMatch = null;
  state.standings = [];
  state.leagueMatches = [];
  state.trainings = [];
  state.trainingRecurrences = [];
  state.calendar = [];
  state.notifications = [];
  state.pendingDocsCount = 0;
  state.expiringDocsCount = 0;
  state.financeSubTab = 'conti';
  state.classificaSection = 'classifica';
  state.pendingScoutMatch = null;
  state.financeFiscalYears = [];
  state.financeCategories = [];
  state.financeCostCenters = [];
  state.financeAccounts = [];
  state.financeAccountBalances = {};
  state.financeSuppliers = [];
  state.financeSponsors = [];
  state.currentTab = 'home';
  state.undoStack = [];
  state.selectedCourtId = null;
  state.pendingBenchId = null;
  state.showTovSubtypes = false;
}
