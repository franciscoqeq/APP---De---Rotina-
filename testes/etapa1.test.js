// Rodar: node --test testes/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { abrirBanco } = require('../banco.js');
const { criarServidor } = require('../servidor.js');

const HOJE = '2026-12-29';
const novo = (hora = '14:20') => {
  const relogio = { agora: new Date(`${HOJE}T${hora}:00`) };
  return Object.assign(abrirBanco(':memory:', () => relogio.agora, { amostra: true }), { relogio });
};
const conta = (b, data = HOJE) => {
  const t = b.dia(data).tarefas;
  return `${t.filter((x) => x.situacao === 'feita').length} de ${t.length}`;
};

test('amostra: três rotinas, duas tarefas de hoje, uma feita', () => {
  const b = novo();
  const d = b.dia(HOJE);
  assert.deepEqual(b.rotinas().rotinas.map((r) => `${r.texto} ${r.hora} ${r.dias}`), [
    'Caminhar 07:00 0111110', 'Mercado 10:00 0000001', 'Estudar 19:00 0010100']);
  assert.equal(conta(b), '1 de 2');
  assert.ok(d.tarefas.every((t) => t.amostra === 1));
});

test('a marca da amostra não fica no futuro', () => {
  assert.equal(novo('00:05').dia(HOJE).tarefas[0].feita_em, `${HOJE}T00:05`);
  assert.equal(novo('14:20').dia(HOJE).tarefas[0].feita_em, `${HOJE}T08:41`);
});

test('ordena pela hora e deixa sem horário no fim, sem inventar hora', () => {
  const b = novo();
  for (const [hora, texto] of [['22:00', 'd'], ['', 'sem'], ['06:05', 'a'], ['15:00', 'c2']]) {
    b.criarTarefa({ data: HOJE, hora, texto });
  }
  assert.deepEqual(b.dia(HOJE).tarefas.map((t) => t.hora),
    ['06:05', '08:30', '15:00', '15:00', '22:00', null]);
});

test('check conclui com a hora, repetir não muda a hora, e desfaz', () => {
  const b = novo();
  const id = b.dia(HOJE).tarefas.find((t) => t.situacao === 'pendente').id;
  assert.equal(b.marcar(id, true).feita_em, `${HOJE}T14:20`);
  assert.equal(conta(b), '2 de 2');
  b.relogio.agora = new Date(`${HOJE}T16:00:00`);
  assert.equal(b.marcar(id, true).feita_em, `${HOJE}T14:20`);
  assert.equal(b.marcar(id, false).feita_em, null);
  assert.equal(conta(b), '1 de 2');
});

test('apagar tira só a tarefa escolhida', () => {
  const b = novo();
  const t = b.criarTarefa({ data: HOJE, texto: 'minha' });
  b.apagarTarefa(t.id);
  assert.equal(conta(b), '1 de 2');
  assert.throws(() => b.apagarTarefa(t.id), /não existe mais/);
});

test('apagar a amostra preserva o que é meu', () => {
  const b = novo();
  b.criarTarefa({ data: HOJE, texto: 'minha' });
  b.apagarAmostra();
  assert.deepEqual(b.dia(HOJE).tarefas.map((x) => x.texto), ['minha']);
  assert.equal(b.dia(HOJE).amostra.rotinas, 0);
});

test('consultar dias não grava nada', () => {
  const b = novo();
  for (const d of ['1999-01-01', '2028-02-29', '2090-12-31']) assert.equal(b.dia(d).tarefas.length, 0);
  assert.equal(b.db.prepare('SELECT count(*) n FROM tarefa').get().n, 2);
  const tabelas = b.db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  assert.deepEqual(tabelas.map((t) => t.name), ['da_semana', 'do_ano', 'meta', 'rotina', 'tarefa', 'topico_do_ano']);
});

test('recusa data, hora e texto inválidos', () => {
  const b = novo();
  for (const ruim of [
    { data: '2026-02-30', texto: 'x' }, { data: HOJE, hora: '24:00', texto: 'x' },
    { data: HOJE, hora: '7:00', texto: 'x' }, { data: HOJE, texto: '   ' }]) {
    assert.throws(() => b.criarTarefa(ruim));
  }
  // e o próprio banco também recusa
  assert.throws(() => b.db.exec(`INSERT INTO tarefa (data, texto) VALUES ('2026-02-30', 'x')`));
  assert.throws(() => b.db.exec(`INSERT INTO tarefa (data, hora, texto) VALUES ('${HOJE}', '24:00', 'x')`));
  assert.throws(() => b.db.exec(`UPDATE tarefa SET situacao = 'feita', feita_em = NULL`));
});

test('o caderno nasce vazio, e fechar e abrir de novo mantém tudo', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const arquivo = path.join(pasta, 'dados', 'r.db');
  let b = abrirBanco(arquivo);
  const hoje = '2026-12-29';
  for (const t of ['tarefa', 'rotina', 'meta']) assert.equal(b.db.prepare(`SELECT count(*) n FROM ${t}`).get().n, 0);
  b.criarTarefa({ data: hoje, texto: 'fica' });
  b.fechar();
  b = abrirBanco(arquivo);
  assert.equal(conta(b, hoje), '0 de 1');
  b.fechar();
  fs.rmSync(pasta, { recursive: true });
});

test('servidor: check pela rede, e recusa pedido de outro site', async () => {
  const b = novo();
  const s = criarServidor(b);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  try {
    const dia = await (await fetch(`${base}/api/dia?data=${HOJE}`)).json();
    const id = dia.tarefas.find((t) => t.situacao === 'pendente').id;
    const r = await fetch(`${base}/api/tarefas/${id}/situacao`,
      { method: 'PUT', headers: json, body: '{"feita":true}' });
    assert.equal((await r.json()).situacao, 'feita');
    assert.equal((await fetch(`${base}/api/tarefas`,
      { method: 'POST', headers: json, body: '{"texto":""}' })).status, 400);
    assert.equal((await fetch(`${base}/api/tarefas`, { method: 'POST', body: '{}' })).status, 415);
    assert.equal((await fetch(`${base}/api/dia`)).status, 400);
    assert.equal((await fetch(`${base}/banco.js`)).status, 404);
    const http = require('node:http');
    const codigo = await new Promise((ok) => http.get(
      `${base}/api/dia?data=${HOJE}`, { headers: { Host: 'mal.example' } },
      (x) => { x.resume(); ok(x.statusCode); }));
    assert.equal(codigo, 403);
  } finally { s.close(); }
});
