// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirBanco } = require('../banco.js');
const { criarServidor } = require('../servidor.js');

const HOJE = '2026-12-29';
const novo = () => abrirBanco(':memory:', () => new Date(`${HOJE}T14:20:00`), { amostra: true });
const conta = (b, id) => { const m = b.metas().metas.find((x) => x.id === id); return `${m.feitas} de ${m.total}`; };

test('meta tem nome e prazo opcional', () => {
  const b = novo();
  assert.equal(b.criarMeta({ nome: ' Aprender inglês ' }).nome, 'Aprender inglês');
  assert.equal(b.criarMeta({ nome: 'Viagem', prazo: '2027-03-01' }).prazo, '2027-03-01');
  assert.deepEqual(b.metas().metas.map((m) => m.nome), ['Viagem', 'Aprender inglês']);
  assert.throws(() => b.criarMeta({ nome: ' ' }), /Escreva a meta/);
  assert.throws(() => b.criarMeta({ nome: 'x', prazo: '2027-02-30' }), /não existe/);
});

test('conta as tarefas feitas da meta, em qualquer dia, e acompanha o check', () => {
  const b = novo();
  const meta = b.criarMeta({ nome: 'Viagem' }).id;
  const outra = b.criarMeta({ nome: 'Outra' }).id;
  assert.equal(conta(b, meta), '0 de 0');
  const t = ['2026-12-29', '2026-12-30', '2027-05-01'].map((data) => b.criarTarefa({ data, texto: 'x', meta_id: meta }));
  b.marcar(t[0].id, true);
  b.marcar(t[2].id, true);
  assert.equal(conta(b, meta), '2 de 3');
  b.marcar(t[0].id, false);
  assert.equal(conta(b, meta), '1 de 3');
  b.detalhar(t[2].id, { meta_id: outra });
  assert.equal(conta(b, meta), '0 de 2');
  assert.equal(conta(b, outra), '1 de 1');
  b.detalhar(t[2].id, { meta_id: null });
  assert.equal(conta(b, outra), '0 de 0');
  assert.equal(b.dia('2026-12-30').tarefas[0].meta_nome, 'Viagem');
});

test('a meta não se conclui sozinha; concluir não mexe nas tarefas', () => {
  const b = novo();
  const meta = b.criarMeta({ nome: 'Viagem' }).id;
  const t = b.criarTarefa({ data: HOJE, texto: 'x', meta_id: meta }).id;
  b.marcar(t, true);
  assert.equal(conta(b, meta), '1 de 1');
  assert.equal(b.metas().metas[0].concluida_em, null);
  b.marcar(t, false);
  assert.equal(b.concluirMeta(meta, true).concluida_em, `${HOJE}T14:20`);
  assert.equal(b.dia(HOJE).tarefas.find((x) => x.id === t).situacao, 'pendente');
  assert.equal(b.concluirMeta(meta, false).concluida_em, null);
});

test('recusa meta que não existe', () => {
  const b = novo();
  for (const id of [99, 'abc', 1.5]) assert.throws(() => b.criarTarefa({ data: HOJE, texto: 'x', meta_id: id }), /meta não existe/);
  assert.throws(() => b.concluirMeta(99, true), /não existe/);
});

test('apagar a amostra não leva as metas que eu criei', () => {
  const b = novo();
  const meta = b.criarMeta({ nome: 'Viagem' }).id;
  b.detalhar(b.dia(HOJE).tarefas[0].id, { meta_id: meta });
  assert.equal(conta(b, meta), '1 de 1');
  b.apagarAmostra();
  assert.equal(conta(b, meta), '0 de 0');
});

test('servidor: cria meta, liga à tarefa e conclui', async () => {
  const b = novo();
  const s = criarServidor(b);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const pedir = async (metodo, caminho, corpo) => (await fetch(`http://127.0.0.1:${s.address().port}${caminho}`,
    { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  try {
    const meta = await pedir('POST', '/api/metas', { nome: 'Viagem' });
    const id = b.dia(HOJE).tarefas[0].id;
    assert.equal((await pedir('PUT', `/api/tarefas/${id}/detalhes`, { meta_id: meta.id })).meta_id, meta.id);
    assert.equal((await pedir('PUT', `/api/tarefas/${id}/situacao`, { feita: false })).situacao, 'pendente');
    assert.ok((await pedir('PUT', `/api/metas/${meta.id}/situacao`, { concluida: true })).concluida_em);
  } finally { s.close(); }
});
