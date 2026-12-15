import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotinasDoDia } from '../src/data/calendarios.js';
import { addDays } from '../src/lib/dates.js';

const posts = (d) => rotinasDoDia(d, addDays).filter((x) => !x.id.startsWith('aviso'));

test('última rodada da etapa vira campeões da etapa, com arte', () => {
  const l = posts('2026-12-14'); // segunda depois do domingo 13/12, fim da etapa
  assert.ok(l.length > 0);
  assert.ok(l.every((x) => x.id.startsWith('campeoes-') && /^Campeões da etapa · .+ · fazer a arte e postar/.test(x.title)));
});

test('rodada comum continua melhores da rodada', () => {
  const l = posts('2026-12-01');
  assert.ok(l.length > 0);
  assert.ok(l.every((x) => x.title.startsWith('Melhores da rodada')));
});
