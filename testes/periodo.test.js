// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirBanco } = require('../banco.js');

test('a semana traz as tarefas dos sete dias, em ordem, e não grava nada', () => {
  const b = abrirBanco(':memory:');
  for (const [data, hora, texto] of [['2026-12-26', '08:00', 'antes'], ['2027-01-02', '', 'sem hora'],
    ['2027-01-02', '09:00', 'sábado'], ['2026-12-27', '10:00', 'domingo'], ['2027-01-03', '08:00', 'depois']]) {
    b.criarTarefa({ data, hora, texto });
  }
  const mudancas = b.db.prepare('SELECT total_changes() AS n').get().n;
  assert.deepEqual(b.periodo('2026-12-27', '2027-01-02').tarefas.map((t) => t.texto), ['domingo', 'sábado', 'sem hora']);
  assert.equal(b.db.prepare('SELECT total_changes() AS n').get().n, mudancas);
  assert.throws(() => b.periodo('2027-01-02', '2026-12-27'), /1 a 31/);
  assert.throws(() => b.periodo('2026-01-01', '2026-12-31'), /1 a 31/);
  assert.throws(() => b.periodo('2026-02-30', '2026-03-01'), /não existe/);
});
