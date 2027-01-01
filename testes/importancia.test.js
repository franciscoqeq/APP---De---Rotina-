// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { abrirBanco } = require('../banco.js');

const HOJE = '2026-12-29';

test('a tarefa nasce normal, aceita importância e recusa valor estranho', () => {
  const b = abrirBanco(':memory:');
  assert.equal(b.criarTarefa({ data: HOJE, texto: 'a' }).importancia, 0);
  const t = b.criarTarefa({ data: HOJE, texto: 'b', importancia: '2' });
  assert.equal(t.importancia, 2);
  assert.equal(b.periodo(HOJE, HOJE).tarefas.find((x) => x.id === t.id).importancia, 2);
  for (const ruim of [4, -1, 1.5, 'alta']) assert.throws(() => b.criarTarefa({ data: HOJE, texto: 'x', importancia: ruim }), /Escolha/);
});

test('mudar a importância não mexe no check nem na meta', () => {
  const b = abrirBanco(':memory:');
  const meta = b.criarMeta({ nome: 'M' }).id;
  const { id } = b.criarTarefa({ data: HOJE, texto: 'a', meta_id: meta });
  const { feita_em } = b.marcar(id, true);
  const t = b.detalhar(id, { meta_id: meta, importancia: 1 });
  assert.deepEqual([t.importancia, t.meta_id, t.situacao, t.feita_em], [1, meta, 'feita', feita_em]);
});

test('caderno antigo ganha a importância sem perder nada', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const arquivo = path.join(pasta, 'r.db');
  let b = abrirBanco(arquivo);
  const { id } = b.criarTarefa({ data: HOJE, hora: '07:00', texto: 'antiga' });
  b.marcar(id, true);
  b.fechar();
  const cru = new DatabaseSync(arquivo); // volta para o formato anterior
  cru.exec(`ALTER TABLE tarefa DROP COLUMN importancia; ALTER TABLE tarefa DROP COLUMN duracao_min;
    ALTER TABLE tarefa DROP COLUMN cor; DROP TABLE da_semana; DROP TABLE do_ano; DROP TABLE topico_do_ano; PRAGMA user_version = 1`);
  cru.close();
  b = abrirBanco(arquivo);
  const [t] = b.dia(HOJE).tarefas;
  assert.deepEqual([t.texto, t.hora, t.situacao, t.importancia], ['antiga', '07:00', 'feita', 0]);
  b.fechar();
  fs.rmSync(pasta, { recursive: true });
});
