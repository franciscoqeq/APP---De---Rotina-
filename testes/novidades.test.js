// Rodar: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { abrirBanco } = require('../banco.js');
const { criarServidor } = require('../servidor.js');
const { criarCelular, enderecosDeCasa } = require('../celular.js');

const HOJE = '2026-12-29';
const pastaNova = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));

test('esticar muda só a duração e para na meia-noite', () => {
  const b = abrirBanco(':memory:');
  const { id } = b.criarTarefa({ data: HOJE, hora: '22:00', texto: 'x', cor: 'roxo' });
  assert.deepEqual([b.esticar(id, 90).duracao_min, b.esticar(id, 120).cor], [90, 'roxo']);
  assert.throws(() => b.esticar(id, 121), /meia-noite/);
  assert.throws(() => b.esticar(b.criarTarefa({ data: HOJE, texto: 'sem hora' }).id, 60), /com hora/);
});

test('a tarefa gerada leva a duração da rotina, e mudar a rotina não a altera', () => {
  const b = abrirBanco(':memory:', () => new Date(`${HOJE}T10:00:00`));
  const r = b.criarRotina({ texto: 'Estudar', hora: '23:30', dias: '1111111', duracao_min: 60 });
  b.gerarHoje();
  assert.equal(b.dia(HOJE).tarefas[0].duracao_min, 30);
  b.mudarRotina(r.id, { texto: 'Estudar', hora: '19:00', duracao_min: 15 });
  b.gerarHoje();
  assert.deepEqual(b.dia(HOJE).tarefas.map((t) => [t.hora, t.duracao_min]), [['23:30', 30]]);
});

test('cor: aceita as da lista e recusa outras', () => {
  const b = abrirBanco(':memory:');
  const { id } = b.criarTarefa({ data: HOJE, texto: 'x' });
  assert.equal(b.detalhar(id, { cor: 'rosa' }).cor, 'rosa');
  assert.equal(b.detalhar(id, { cor: '' }).cor, null);
  assert.throws(() => b.detalhar(id, { cor: 'url(x)' }), /cores da lista/);
});

test('minha semana: vale de domingo a sábado, com check, sem criar tarefa', () => {
  const b = abrirBanco(':memory:');
  const { id } = b.criarDaSemana({ data: HOJE, tipo: 'meta', texto: 'Ler' });
  b.criarDaSemana({ data: '2027-01-02', tipo: 'compromisso', texto: 'Dentista' });
  assert.equal(b.daSemana('2026-12-27').itens.length, 2);
  assert.equal(b.daSemana('2027-01-03').itens.length, 0);
  assert.ok(b.marcarDaSemana(id, true).feita_em);
  assert.equal(b.marcarDaSemana(id, false).feita_em, null);
  assert.equal(b.periodo('2026-12-27', '2027-01-02').tarefas.length, 0);
  b.apagarDaSemana(id);
  assert.equal(b.daSemana(HOJE).itens.length, 1);
  assert.throws(() => b.criarDaSemana({ data: HOJE, tipo: 'outro', texto: 'x' }), /Escolha/);
});

test('cópia diária: abre inteira, uma por dia, e guarda só as mais novas', () => {
  const pasta = pastaNova();
  let dia = 1;
  const b = abrirBanco(':memory:', () => new Date(2026, 0, dia, 9));
  assert.equal(b.guardarCopia(pasta), null); // vazio não gera cópia
  b.criarTarefa({ data: HOJE, texto: 'guardada' });
  for (dia = 1; dia <= 5; dia++) { b.guardarCopia(pasta, 3); b.guardarCopia(pasta, 3); }
  assert.deepEqual(fs.readdirSync(pasta), ['rotina-2026-01-03.db', 'rotina-2026-01-04.db', 'rotina-2026-01-05.db']);
  const c = abrirBanco(path.join(pasta, 'rotina-2026-01-05.db'));
  assert.equal(c.dia(HOJE).tarefas[0].texto, 'guardada');
  c.fechar();
  fs.rmSync(pasta, { recursive: true });
});

test('celular só usa a rede de casa, nunca VPN nem endereço público', () => {
  const v4 = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(enderecosDeCasa({
    'Radmin VPN': v4('26.90.1.2'), 'Ethernet 2': v4('192.168.1.78'), 'vEthernet (WSL)': v4('172.20.0.1'),
    Publica: v4('200.1.2.3'), 'Loopback': v4('127.0.0.1', true), Hamachi: v4('10.1.1.1'), 'Wi-Fi': v4('10.0.0.5'),
  }), ['192.168.1.78', '10.0.0.5']);
});

test('código: vence em 10 minutos, trava em 5 erros e serve uma vez', () => {
  const pasta = pastaNova();
  let agora = 0;
  const arquivo = path.join(pasta, 'c.json');
  const c = criarCelular(arquivo, () => agora);
  const errado = (certo) => (certo === '000000' ? '111111' : '000000');
  let codigo = c.novoCodigo();
  for (let i = 0; i < 5; i++) assert.throws(() => c.entrar(errado(codigo)));
  assert.throws(() => c.entrar(codigo), /venceu/);
  codigo = c.novoCodigo();
  agora = 10 * 60_000;
  assert.throws(() => c.entrar(codigo), /venceu/);
  codigo = c.novoCodigo();
  const chave = c.entrar(`${codigo.slice(0, 3)} ${codigo.slice(3)}`);
  assert.throws(() => c.entrar(codigo), /venceu/);
  assert.ok(!fs.readFileSync(arquivo, 'utf8').includes(chave));
  assert.equal(criarCelular(arquivo).chaveValida(`a=1; rotina=${chave}`), chave); // lembra depois de reabrir
  c.esquecerAparelhos();
  assert.equal(c.chaveValida(`rotina=${chave}`), null);
  fs.rmSync(pasta, { recursive: true });
});

test('pela rede: sem entrar não lê nem grava; depois de entrar, sim', async () => {
  const pasta = pastaNova();
  const b = abrirBanco(':memory:');
  b.criarTarefa({ data: HOJE, texto: 'segredo' });
  const celular = criarCelular(path.join(pasta, 'c.json'));
  celular.ligar(true);
  const s = criarServidor(b, { celular, endereco: '127.0.0.1' });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const codigoDe = async (caminho, opcoes) => (await fetch(base + caminho, opcoes)).status;
  try {
    const porta = await (await fetch(base)).text();
    assert.match(porta, /Código de 6 números/);
    assert.equal(await codigoDe(`/api/dia?data=${HOJE}`), 401);
    assert.equal(await codigoDe('/app.js'), 401);
    assert.equal(await codigoDe('/api/tarefas', { method: 'POST', headers: json, body: '{}' }), 401);
    const r = await fetch(`${base}/entrar`, { method: 'POST', headers: json, body: JSON.stringify({ codigo: celular.novoCodigo() }) });
    const cookie = r.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const comChave = { headers: { Cookie: cookie.split(';')[0] } };
    const dia = await (await fetch(`${base}/api/dia?data=${HOJE}`, comChave)).json();
    assert.equal(dia.tarefas[0].texto, 'segredo');
    assert.equal(await codigoDe('/api/celular', comChave), 404); // o celular não controla o acesso
    const outroNome = await new Promise((ok) => http.get(base, { headers: { Host: 'mal.example' } },
      (x) => { x.resume(); ok(x.statusCode); }));
    assert.equal(outroNome, 403);
    celular.ligar(false);
    assert.equal(await codigoDe(`/api/dia?data=${HOJE}`, comChave), 401);
  } finally { s.close(); fs.rmSync(pasta, { recursive: true }); }
});
