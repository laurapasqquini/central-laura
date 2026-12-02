import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarNovasLolis, chaveNova, notaNova, ehNova } from '../src/lib/lolisNovas.js';
import { delegadas } from '../src/lib/delegadas.js';

const base = () => ({ tasks: [{ id: 'x1', title: 'Outra', who: 'lolis', done: false }] });
const linha = (id, titulo, prazo, dia = '2026-12-02') => ({ dia, chave: chaveNova(id), status: 'nova', nota: notaNova(titulo, prazo) });

test('cria a tarefa da Lolis com contexto e prazo', () => {
  const s = aplicarNovasLolis(base(), [linha('a1', '  Ligar pra academia X ', '2026-12-04')]);
  const t = s.tasks[0];
  assert.equal(t.id, 'lna1');
  assert.equal(t.title, 'Ligar pra academia X');
  assert.equal(t.who, 'lolis');
  assert.equal(t.due, '2026-12-04');
  assert.equal(t.criadaPelaLolis, true);
  assert.match(t.notes, /02\/12/);
  assert.equal(s.lolisNovas.a1, '2026-12-02');
});

test('sem prazo vale o dia em que criou', () => {
  const s = aplicarNovasLolis(base(), [linha('a2', 'Postar story', null)]);
  assert.equal(s.tasks[0].due, '2026-12-02');
});

test('não cria de novo (nem se a Laura apagou) e ignora nota quebrada', () => {
  const s1 = aplicarNovasLolis(base(), [linha('a1', 'Uma', null)]);
  const s2 = aplicarNovasLolis(s1, [linha('a1', 'Uma', null)]);
  assert.equal(s2, s1);
  const apagada = { ...s1, tasks: s1.tasks.filter((t) => t.id !== 'lna1') };
  assert.equal(aplicarNovasLolis(apagada, [linha('a1', 'Uma', null)]), apagada);
  const b = base();
  assert.equal(aplicarNovasLolis(b, [{ dia: '2026-12-02', chave: 'nova:z', status: 'nova', nota: '{quebrado' }]), b);
  assert.equal(aplicarNovasLolis(b, [{ dia: '2026-12-02', chave: 't:x1', status: 'feito', nota: null }]), b);
});

test('ehNova separa das marcações', () => {
  assert.equal(ehNova('nova:abc'), true);
  assert.equal(ehNova('t:lnabc'), false);
});

test('aparece em Delegadas como criada pela Lolis', () => {
  const s = aplicarNovasLolis(base(), [linha('a3', 'Organizar planilha', null)]);
  const lista = delegadas(s.tasks, { ref: '2026-12-02', ehUtil: () => true, prazoDe: (t) => t.due, notas: {} }, { de: '2026-12-01', ate: '2026-12-02' });
  const itens = Array.isArray(lista) ? lista : lista.itens || Object.values(lista).flat();
  assert.ok(JSON.stringify(itens).includes('"origem":"Lolis"'));
});
