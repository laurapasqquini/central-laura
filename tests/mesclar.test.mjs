import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesclar } from '../src/lib/mesclar.js';

const t = (id, extra = {}) => ({ id, title: `T${id}`, done: false, ...extra });

test('aparelho desatualizado não apaga o que outro fez', () => {
  // base: o que o notebook viu ontem. Hoje o celular criou b, concluiu a e chegaram os ganhadores.
  const base = { tasks: [t('a')], ganhadores: [] };
  const deles = { tasks: [t('b'), t('a', { done: true })], ganhadores: ['Ana'] };
  // o notebook (desatualizado) só criou c
  const meu = { tasks: [t('c'), t('a')], ganhadores: [] };
  const r = mesclar(base, meu, deles);
  assert.deepEqual(r.tasks.map((x) => x.id).sort(), ['a', 'b', 'c']);
  assert.equal(r.tasks.find((x) => x.id === 'a').done, true);
  assert.deepEqual(r.ganhadores, ['Ana']);
});

test('mesmo item mudado nos dois lados junta campo a campo', () => {
  const base = { tasks: [t('a')] };
  const meu = { tasks: [t('a', { notes: 'ligar 15h' })] };
  const deles = { tasks: [t('a', { done: true })] };
  assert.deepEqual(mesclar(base, meu, deles).tasks[0], t('a', { notes: 'ligar 15h', done: true }));
});

test('apagar: vale quem apagou se o outro não mexeu', () => {
  const base = { tasks: [t('a'), t('b')] };
  assert.deepEqual(mesclar(base, { tasks: [t('b')] }, { tasks: [t('a'), t('b', { done: true })] }).tasks, [t('b', { done: true })]);
  // o outro apagou a; aqui não mexi: continua apagado
  assert.deepEqual(mesclar(base, { tasks: [t('a'), t('b', { urgent: true })] }, { tasks: [t('b')] }).tasks, [t('b', { urgent: true })]);
});

test('campos simples: só um mudou, vale esse; os dois, vale o daqui', () => {
  assert.equal(mesclar({ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 3, y: 1 }).x, 3);
  assert.equal(mesclar({ x: 1 }, { x: 2 }, { x: 3 }).x, 2);
});

test('objetos por chave e listas simples', () => {
  const base = { feitos: { '2026-12-01': ['a'] }, ids: [1, 2] };
  const meu = { feitos: { '2026-12-01': ['a'], '2026-12-02': ['b'] }, ids: [1, 2, 3] };
  const deles = { feitos: { '2026-12-01': ['a', 'c'] }, ids: [2, 4] };
  const r = mesclar(base, meu, deles);
  assert.deepEqual(r.feitos, { '2026-12-01': ['a', 'c'], '2026-12-02': ['b'] });
  assert.deepEqual(r.ids, [2, 4, 3]);
});

test('sem mudança aqui fica a da nuvem inteira', () => {
  const base = { tasks: [t('a')] };
  const deles = { tasks: [] };
  assert.equal(mesclar(base, { tasks: [t('a')] }, deles), deles);
});
