// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirBanco } = require('../banco.js');

const HOJE = '2026-12-29';
const novo = () => abrirBanco(':memory:', () => new Date(`${HOJE}T14:20:00`), { amostra: true });
const retrato = (b) => JSON.stringify(['tarefa', 'rotina', 'meta'].map((t) => b.db.prepare(`SELECT * FROM ${t}`).all()));

test('o mês mostra só dias com pendência', () => {
  const b = novo();
  assert.deepEqual(b.mes('2026-12').pendentes, { [HOJE]: 1 });
  b.criarTarefa({ data: '2026-12-31', texto: 'fim' });
  b.criarTarefa({ data: '2026-12-31', texto: 'fim 2' });
  b.criarTarefa({ data: '2027-01-01', texto: 'começo' });
  assert.deepEqual(b.mes('2026-12').pendentes, { [HOJE]: 1, '2026-12-31': 2 });
  assert.deepEqual(b.mes('2027-01').pendentes, { '2027-01-01': 1 });
});

test('a marca some quando a última pendente é feita e volta ao desmarcar', () => {
  const b = novo();
  const id = b.dia(HOJE).tarefas.find((t) => t.situacao === 'pendente').id;
  b.marcar(id, true);
  assert.deepEqual(b.mes('2026-12').pendentes, {});
  b.marcar(id, false);
  assert.deepEqual(b.mes('2026-12').pendentes, { [HOJE]: 1 });
});

test('navegar por 20 anos, dia a dia, não grava nada', () => {
  const b = novo();
  const antes = retrato(b);
  const mudancas = b.db.prepare('SELECT total_changes() AS n').get().n;
  let dias = 0;
  for (let d = new Date('2020-01-01T00:00:00Z'); d.getUTCFullYear() < 2040; d.setUTCDate(d.getUTCDate() + 1)) {
    const data = d.toISOString().slice(0, 10);
    b.dia(data);
    if (data.endsWith('-01')) b.mes(data.slice(0, 7));
    dias++;
  }
  assert.equal(dias, 7305);
  assert.equal(retrato(b), antes);
  assert.equal(b.db.prepare('SELECT total_changes() AS n').get().n, mudancas);
});

test('aceita do ano 1 ao 9999 e recusa mês e dia que não existem', () => {
  const b = novo();
  for (const d of ['0001-01-01', '0026-05-10', '2000-02-29', '9999-12-31']) {
    b.criarTarefa({ data: d, texto: 'x' });
    assert.deepEqual(b.mes(d.slice(0, 7)).pendentes, { [d]: 1 });
  }
  for (const d of ['0000-01-01', '1900-02-29', '2027-02-29', '2026-13-01']) assert.throws(() => b.dia(d), /não existe/);
  for (const m of ['2026-13', '2026', '', null, '2026-00']) assert.throws(() => b.mes(m), /não existe/);
});
