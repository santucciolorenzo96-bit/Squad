import { describe, test, is } from './run.mjs';
import { classificaCorrente, posizioneIn } from '../src/utils/standingsCalc.js';

/* Home e Classifica devono dire la stessa posizione. Dati sintetici. */

const sport = { standings: {
  pointsFor: (a, b) => (a > b ? 2 : 0),
  extras: [{ key: 'pf', role: 'scored' }, { key: 'ps', role: 'conceded' }]
} };

const salvate = ['ALFA BASKET', 'BETA BASKET', 'GAMMA BASKET'].map(n => (
  { team_name: n, played: 0, wins: 0, draws: 0, losses: 0, points: 0, stats: {} }
));

const partita = (casa, fuori, a, b) => ({ home_team: casa, away_team: fuori, home_score: a, away_score: b, phase: 'regular' });

describe('la classifica di adesso', () => {
  const risultati = [partita('GAMMA BASKET', 'ALFA BASKET', 80, 60), partita('BETA BASKET', 'ALFA BASKET', 70, 65)];

  test('con i risultati si calcola, anche se la tabella salvata e` a zero', () => {
    const c = classificaCorrente(salvate, risultati, sport, 'ALFA BASKET');
    is(posizioneIn(c, 'GAMMA BASKET'), 1);
    is(posizioneIn(c, 'BETA BASKET'), 2);
    is(posizioneIn(c, 'ALFA BASKET'), 3);
  });

  test('prima che qualcuno giochi non c`e` nessuna posizione', () => {
    is(posizioneIn(classificaCorrente(salvate, [], sport, 'ALFA BASKET'), 'ALFA BASKET'), null);
  });

  test('senza risultati vale quella scritta a mano', () => {
    const aMano = [{ ...salvate[0], points: 2, played: 1 }, { ...salvate[1], points: 6, played: 3 }];
    is(posizioneIn(classificaCorrente(aMano, [], sport, 'ALFA BASKET'), 'ALFA BASKET'), 2);
  });

  test('una squadra che non c`e` non ha posizione', () => {
    is(posizioneIn(classificaCorrente(salvate, risultati, sport, null), 'DELTA'), null);
  });
});
