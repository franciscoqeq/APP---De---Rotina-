// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { abrirBanco } = require('../banco.js');

test('metas do ano: cada ano tem a sua lista, com check que desfaz', () => {
  const b = abrirBanco(':memory:');
  const { id } = b.criarDoAno({ ano: 2027, texto: ' Ler 12 livros ' });
  b.criarDoAno({ ano: 2026, texto: 'Outra' });
  assert.deepEqual(b.doAno('2027').itens.map((i) => i.texto), ['Ler 12 livros']);
  assert.equal(b.doAno(2028).itens.length, 0);
  assert.ok(b.marcarDoAno(id, true).feita_em);
  assert.equal(b.marcarDoAno(id, false).feita_em, null);
  b.apagarDoAno(id);
  assert.equal(b.doAno(2027).itens.length, 0);
  assert.equal(b.doAno(2026).itens.length, 1);
  for (const ano of [0, 10000, 2026.5, 'x', null]) assert.throws(() => b.criarDoAno({ ano, texto: 'x' }), /1 a 9999/);
  assert.throws(() => b.criarDoAno({ ano: 2027, texto: ' ' }), /Escreva a meta/);
});

test('caderno da versão 3 ganha as metas do ano sem perder nada', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const arquivo = path.join(pasta, 'r.db');
  let b = abrirBanco(arquivo);
  b.criarTarefa({ data: '2026-12-31', texto: 'fica', importancia: 2, cor: 'roxo' });
  b.criarDaSemana({ data: '2026-12-31', tipo: 'meta', texto: 'fica também' });
  b.fechar();
  const cru = new DatabaseSync(arquivo);
  cru.exec('DROP TABLE do_ano; ALTER TABLE da_semana DROP COLUMN importancia; ALTER TABLE da_semana DROP COLUMN cor; PRAGMA user_version = 3');
  cru.close();
  b = abrirBanco(arquivo);
  const [t] = b.dia('2026-12-31').tarefas;
  assert.deepEqual([t.texto, t.importancia, t.cor], ['fica', 2, 'roxo']);
  assert.equal(b.detalhar(t.id, { importancia: 3 }).importancia, 3);
  assert.equal(b.daSemana('2026-12-31').itens.length, 1);
  assert.equal(b.doAno(2026).itens.length, 0);
  b.fechar();
  fs.rmSync(pasta, { recursive: true });
});

test('frases da semana e do ano têm importância e cor, sem mexer no check', () => {
  const b = abrirBanco(':memory:');
  const a = b.criarDoAno({ ano: 2027, texto: 'x', importancia: '3', cor: 'azul' });
  const s = b.criarDaSemana({ data: '2026-12-31', tipo: 'meta', texto: 'y' });
  assert.deepEqual([a.importancia, a.cor, s.importancia, s.cor], [3, 'azul', 0, null]);
  const { feita_em } = b.marcarDoAno(a.id, true);
  assert.deepEqual({ ...b.detalharDoAno(a.id, { importancia: 1, cor: '' }) },
    { id: a.id, ano: 2027, texto: 'x', feita_em, importancia: 1, cor: null });
  assert.equal(b.detalharDaSemana(s.id, { importancia: 2, cor: 'verde' }).cor, 'verde');
  assert.throws(() => b.detalharDoAno(a.id, { importancia: 9 }), /Escolha/);
});
