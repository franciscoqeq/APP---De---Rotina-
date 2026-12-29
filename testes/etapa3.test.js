// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirBanco } = require('../banco.js');

// 29/12/2026 é uma terça-feira
const novo = (dia = '2026-12-29') => {
  const relogio = { agora: new Date(`${dia}T14:20:00`) };
  return Object.assign(abrirBanco(':memory:', () => relogio.agora, { amostra: true }),
    { irPara: (d) => { relogio.agora = new Date(`${d}T14:20:00`); } });
};
const linha = (b, d) => b.dia(d).tarefas.map((t) => `${t.hora ?? 'sem'} ${t.texto}`);
const rotina = (b, texto) => b.rotinas().rotinas.find((r) => r.texto === texto);

test('gerar traz só as rotinas do dia, em ordem, e guarda a origem', () => {
  const b = novo();
  assert.deepEqual(b.gerarHoje(), { data: '2026-12-29', criadas: 2, valem: 2 });
  assert.deepEqual(linha(b, '2026-12-29'),
    ['07:00 Caminhar', '08:30 Regar as plantas', '15:00 Separar os documentos', '19:00 Estudar']);
  assert.equal(b.dia('2026-12-29').tarefas[0].rotina_id, rotina(b, 'Caminhar').id);
  assert.equal(b.dia('2026-12-29').tarefas[1].rotina_id, null);
});

test('gerar de novo não duplica, não desmarca e só acrescenta o que falta', () => {
  const b = novo();
  b.gerarHoje();
  const caminhar = b.dia('2026-12-29').tarefas[0].id;
  b.marcar(caminhar, true);
  for (let i = 0; i < 5; i++) assert.equal(b.gerarHoje().criadas, 0);
  assert.equal(b.dia('2026-12-29').tarefas.length, 4);
  assert.equal(b.dia('2026-12-29').tarefas[0].situacao, 'feita');
  b.criarRotina({ texto: 'Ler', hora: '21:30', dias: '0010000' });
  assert.deepEqual(b.gerarHoje(), { data: '2026-12-29', criadas: 1, valem: 3 });
  assert.equal(b.dia('2026-12-29').tarefas.length, 5);
});

test('o próprio banco recusa a segunda cópia', () => {
  const b = novo();
  b.gerarHoje();
  assert.throws(() => b.db.exec(
    `INSERT INTO tarefa (data, texto, rotina_id) VALUES ('2026-12-29', 'x', ${rotina(b, 'Caminhar').id})`), /UNIQUE/);
});

test('cada dia da semana recebe as rotinas certas', () => {
  const b = novo('2026-12-27'); // domingo
  const esperado = [[], ['Caminhar'], ['Caminhar', 'Estudar'], ['Caminhar'], ['Caminhar', 'Estudar'], ['Caminhar'], ['Mercado']];
  ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].forEach((d, i) => {
    b.irPara(d);
    b.gerarHoje();
    assert.deepEqual(b.dia(d).tarefas.filter((t) => t.rotina_id).map((t) => t.texto), esperado[i], d);
  });
});

test('mudar a rotina não altera o dia que já passou nem o que já foi gerado', () => {
  const b = novo();
  b.gerarHoje();
  const antes = JSON.stringify(b.dia('2026-12-29').tarefas);
  const id = rotina(b, 'Caminhar').id;
  b.mudarRotina(id, { texto: 'Correr', hora: '06:15', duracao_min: '40' });
  b.ligarDia(id, { dia: 2, ligado: false });
  b.gerarHoje();
  b.irPara('2026-12-30');
  b.gerarHoje();
  assert.equal(JSON.stringify(b.dia('2026-12-29').tarefas), antes);
  assert.deepEqual(linha(b, '2026-12-30'), ['06:15 Correr']);
});

test('liga e desliga cada um dos sete dias, sem mexer nos outros', () => {
  const b = novo();
  const id = b.criarRotina({ texto: 'x', hora: '08:00', dias: '0101010' }).id;
  for (let dia = 0; dia < 7; dia++) {
    const era = b.rotinas().rotinas.find((r) => r.id === id).dias;
    const ligado = era[dia] === '0';
    const ficou = b.ligarDia(id, { dia, ligado }).dias;
    assert.equal(ficou, era.slice(0, dia) + (ligado ? '1' : '0') + era.slice(dia + 1));
  }
  for (let dia = 0; dia < 7; dia++) b.ligarDia(id, { dia, ligado: false });
  assert.equal(rotina(b, 'x').dias, '0000000');
  assert.throws(() => b.ligarDia(id, { dia: 7, ligado: true }), /não existe/);
});

test('recusa rotina sem texto, sem hora, sem dia ou com duração inválida', () => {
  const b = novo();
  const boa = { texto: 'x', hora: '08:00', dias: '0100000' };
  for (const ruim of [{ texto: ' ' }, { hora: '' }, { hora: '25:00' }, { dias: '0000000' }, { dias: '01' }, { dias: undefined },
    { duracao_min: '0' }, { duracao_min: '1.5' }, { duracao_min: 'abc' }]) {
    assert.throws(() => b.criarRotina({ ...boa, ...ruim }), undefined, JSON.stringify(ruim));
  }
  assert.equal(b.rotinas().rotinas.length, 3);
  assert.equal(b.criarRotina({ ...boa, duracao_min: '' }).duracao_min, null);
});

test('apagar a amostra leva as tarefas geradas dela e deixa as minhas rotinas', () => {
  const b = novo();
  b.criarRotina({ texto: 'Ler', hora: '21:30', dias: '0010000' });
  b.gerarHoje();
  b.apagarAmostra();
  assert.deepEqual(linha(b, '2026-12-29'), ['21:30 Ler']);
  assert.deepEqual(b.rotinas().rotinas.map((r) => r.texto), ['Ler']);
});
