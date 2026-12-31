'use strict';
// Base do Rootine IA: conversa com o servidor, o dia à direita e o check.

const $ = (id) => document.getElementById(id);

let diaAberto = null; // o dia que está na tela
let inicioAberto = null; // o primeiro dia da grade
let diaPedido = null; // o último dia que alguém pediu
let inicioPedido = null;
let hojeConhecido = null;
let periodo = []; // tarefas dos dias à mostra
let tituloDoDia = 'Rootine IA';
let versaoVista = null; // muda no servidor a cada gravação
let pedidoAtual = 0;

function el(nome, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(nome), props);
  e.append(...filhos);
  return e;
}

/* ---------- datas ---------- */

function dataDeHoje() {
  const d = new Date();
  const dois = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}
const formatar = (data, opcoes) =>
  new Intl.DateTimeFormat('pt-BR', { ...opcoes, timeZone: 'UTC' }).format(new Date(`${data}T00:00:00Z`));
const diaDaSemana = (data) => new Date(`${data}T00:00:00Z`).getUTCDay();
const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/* ---------- conversa com o servidor ---------- */

async function pedir(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: metodo === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new Error('O Rootine IA está fechado. Abra o arquivo Rootine IA.cmd e tente de novo.');
  }
  if (r.status === 401) { location.reload(); throw new Error('Entre de novo com o código.'); }
  if (metodo !== 'GET' || versaoVista === null) versaoVista = r.headers.get('X-Versao');
  const resposta = await r.json();
  if (!r.ok) throw new Error(resposta.erro);
  return resposta;
}

function avisar(texto) {
  $('aviso').textContent = texto || '';
  $('aviso').hidden = !texto;
}

async function tentar(acao) {
  try {
    avisar('');
    await acao();
    return true;
  } catch (e) {
    avisar(e.message);
    return false;
  }
}

/* ---------- janelas de preencher ---------- */

// O erro aparece dentro da janela, que só fecha se gravou.
async function gravarNaJanela(janela, acao) {
  const erro = janela.querySelector('.erro');
  erro.textContent = '';
  try {
    await acao();
    janela.close();
  } catch (e) {
    erro.textContent = e.message;
  }
}
function abrirJanela(janela) {
  janela.querySelector('.erro').textContent = '';
  janela.showModal();
}
for (const b of document.querySelectorAll('[data-fechar]')) {
  b.addEventListener('click', () => b.closest('dialog').close());
}

function confirmar({ titulo, texto }) {
  const d = $('confirma');
  $('confirma-titulo').textContent = titulo;
  $('confirma-texto').textContent = texto;
  d.showModal();
  return new Promise((ok) => {
    const escuta = new AbortController();
    const responder = (sim) => { escuta.abort(); if (d.open) d.close(); ok(sim); };
    const { signal } = escuta;
    $('form-confirma').addEventListener('submit', (ev) => { ev.preventDefault(); responder(true); }, { signal });
    $('confirma-nao').addEventListener('click', () => responder(false), { signal });
    d.addEventListener('cancel', () => responder(false), { signal });
  });
}

/* ---------- o dia, à direita ---------- */

function contar(tarefas) {
  const feitas = tarefas.filter((t) => t.situacao === 'feita').length;
  return `${feitas} de ${tarefas.length}`;
}

function quandoFoiFeita(t) {
  const [data, hora] = t.feita_em.split('T');
  return data === t.data ? `feita às ${hora}` : `feita em ${formatar(data, { dateStyle: 'short' })}, às ${hora}`;
}

function linhaDaTarefa(t) {
  const feita = t.situacao === 'feita';
  const check = el('input', { type: 'checkbox', id: `t${t.id}`, checked: feita });
  check.addEventListener('change', () => marcar(t, check));

  const texto = el('div', { className: 'texto' }, el('label', { className: 'frase', htmlFor: check.id, textContent: t.texto }), ' ', etiquetaDaImportancia(t));
  const detalhes = [];
  if (t.hora && t.duracao_min) detalhes.push(horario(t));
  if (feita) detalhes.push(quandoFoiFeita(t));
  if (t.meta_id !== null) detalhes.push(`meta: ${t.meta_nome}`);
  if (t.rotina_id !== null) detalhes.push('da rotina');
  if (detalhes.length) texto.append(el('span', { className: 'nota', textContent: detalhes.join(', ') }));

  const meta = el('button', { type: 'button', className: 'acao', id: `mudar-tarefa-${t.id}`, textContent: 'Mudar' });
  meta.setAttribute('aria-label', `Mudar importância e meta de ${t.texto}`);
  meta.addEventListener('click', () => abrirDetalhes(t));
  const apagar = el('button', { type: 'button', className: 'acao', textContent: 'Apagar' });
  apagar.setAttribute('aria-label', `Apagar ${t.texto}`);
  apagar.addEventListener('click', () => apagarTarefa(t));

  const linha = el('li', { className: `tarefa ${t.situacao}` },
    check, el('span', { className: 'hora', textContent: t.hora ?? '' }), texto,
    el('div', { className: 'botoes' }, meta, apagar));
  linha.style.setProperty('--cor', corDaTarefa(t));
  return linha;
}

function desenharDia() {
  const data = diaAberto;
  const ehHoje = data === dataDeHoje();
  const tarefas = periodo.filter((t) => t.data === data);
  const pendentes = tarefas.filter((t) => t.situacao === 'pendente');

  $('titulo-periodo').textContent = modo === 'ano' ? Number(data.slice(0, 4)) : maiuscula(formatar(data, { month: 'long', year: 'numeric' }).replace(' de ', ' '));
  $('dia-semana').textContent = maiuscula(formatar(data, { weekday: 'long' })) + (ehHoje ? ', hoje' : '');
  $('dia-data').textContent = formatar(data, { day: 'numeric', month: 'long', year: 'numeric' });
  $('conta').replaceChildren(el('strong', { textContent: contar(tarefas) }), ' feitas');
  $('nova-rotulo').textContent = `Nova tarefa de ${ehHoje ? 'hoje' : formatar(data, { day: 'numeric', month: 'long' })}`;
  tituloDoDia = `${contar(tarefas)} feitas, Rootine IA`;
  mostrarTitulo();

  const grupos = [
    ['bloco-pendentes', 'com-hora', pendentes.filter((t) => t.hora !== null)],
    ['bloco-sem-hora', 'sem-hora', pendentes.filter((t) => t.hora === null)],
    ['bloco-feitas', 'feitas', tarefas.filter((t) => t.situacao === 'feita')],
  ];
  for (const [bloco, lista, itens] of grupos) {
    $(lista).replaceChildren(...itens.map(linhaDaTarefa));
    $(bloco).hidden = itens.length === 0;
  }
  $('vazio').hidden = tarefas.length > 0;
}

/* ---------- abrir e mudar de dia ---------- */

async function abrirDia(data, inicio = inicioPara(data, inicioAberto)) {
  const pedido = ++pedidoAtual;
  diaPedido = data;
  inicioPedido = inicioPara(data, inicio);
  const dias = diasAMostra(inicioPedido);
  let resposta;
  try {
    resposta = await pedir('GET', `/api/periodo?de=${dias[0]}&ate=${dias.at(-1)}`);
  } catch (e) {
    if (pedido === pedidoAtual) { diaPedido = diaAberto; inicioPedido = inicioAberto; }
    throw e;
  }
  if (pedido !== pedidoAtual) return false; // chegou um pedido mais novo
  const primeiraVez = diaAberto === null;
  diaAberto = data;
  inicioAberto = inicioPedido;
  periodo = resposta.tarefas;
  desenharDia();
  desenharCentro();
  if (modo === 'semana') await atualizarMinhaSemana();
  if (modo === 'ano') await atualizarMetasDoAno();
  mostrarVisao();
  if (primeiraVez) rolarParaAgora();
  return true;
}

// Depois de gravar: relê os dias à mostra, as marcas do calendário e a conta das metas.
async function atualizar() {
  await abrirDia(diaPedido, inicioPedido);
  await atualizarCalendario();
  await atualizarMetas();
}

// Muda de dia. O endereço guarda o dia, então recarregar e "voltar" funcionam.
async function irPara(data, inicio) {
  if (!(await abrirDia(data, inicio))) return;
  const ancora = data === dataDeHoje() ? '' : `#${data}`;
  if (ancora !== location.hash) history.pushState(null, '', location.pathname + ancora);
  await mostrarMesDoDia(data);
}

$('voltar-hoje').addEventListener('click', () => tentar(async () => {
  await irPara(dataDeHoje());
  rolarParaAgora();
}));

/* ---------- marcar e apagar ---------- */

async function marcar(t, check) {
  const feita = check.checked;
  check.disabled = true;
  const deu = await tentar(async () => {
    const nova = await pedir('PUT', `/api/tarefas/${t.id}/situacao`, { feita });
    if (feita) fecharLembrete(t.id);
    await atualizar();
    $(check.id)?.focus({ preventScroll: true });
    $('fala').textContent = `${t.texto}: ${feita ? quandoFoiFeita(nova) : 'pendente de novo'}.`;
  });
  if (!deu) {
    check.checked = !feita;
    check.disabled = false;
  }
}

async function apagarTarefa(t) {
  const sim = await confirmar({
    titulo: `Apagar “${t.texto}”?`,
    texto: t.situacao === 'feita'
      ? 'Ela sai do histórico deste dia. Não dá para desfazer.'
      : 'Ela sai deste dia. Não dá para desfazer.',
  });
  if (!sim) return;
  await tentar(async () => {
    await pedir('DELETE', `/api/tarefas/${t.id}`);
    fecharLembrete(t.id);
    await atualizar();
    $('fala').textContent = `${t.texto}: apagada.`;
    $('nova-texto').focus({ preventScroll: true });
  });
}

/* ---------- nova tarefa ---------- */

// Dois campos de escolher, hora e minuto. "--" quer dizer sem hora.
function campoDeHora(id) {
  const h = $(`${id}-h`);
  const m = $(`${id}-m`);
  const numeros = (ate) => [el('option', { value: '', textContent: '--' }),
    ...Array.from({ length: ate }, (_, i) => String(i).padStart(2, '0'))
      .map((n) => el('option', { value: n, textContent: n }))];
  h.append(...numeros(24));
  m.append(...numeros(60));
  const acertar = () => {
    if (h.value === '') m.value = '';
    else if (m.value === '') m.value = '00';
    m.disabled = h.value === '';
  };
  h.addEventListener('change', acertar);
  m.addEventListener('change', acertar);
  acertar();
  return {
    get value() { return h.value === '' ? '' : `${h.value}:${m.value}`; },
    set value(texto) {
      [h.value, m.value] = texto ? texto.split(':') : ['', ''];
      acertar();
    },
  };
}
const novaHora = campoDeHora('nova-hora');

// Bolinhas de cor. A primeira, "automática", usa a cor da importância ou da meta.
function campoDeCor(id) {
  const caixa = $(id);
  const opcoes = [['', 'automática'], ...Object.keys(CORES_DA_TAREFA).map((c) => [c, c])];
  caixa.append(...opcoes.map(([valor, nome]) => {
    const radio = el('input', { type: 'radio', name: id, value: valor, className: 'so-leitor', checked: valor === '' });
    radio.setAttribute('aria-label', `Cor ${nome}`);
    const bola = el('span', { className: valor ? 'bola' : 'bola automatica' });
    if (valor) bola.style.setProperty('--cor', CORES_DA_TAREFA[valor]);
    return el('label', { title: maiuscula(nome) }, radio, bola);
  }));
  return {
    get value() { return caixa.querySelector(':checked')?.value ?? ''; },
    set value(cor) { for (const r of caixa.querySelectorAll('input')) r.checked = r.value === (cor ?? ''); },
  };
}
let novaCor;
let escolhaCor;
document.addEventListener('DOMContentLoaded', () => {
  novaCor = campoDeCor('nova-cor');
  escolhaCor = campoDeCor('escolha-cor');
});

$('nova').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const texto = $('nova-texto');
  tentar(async () => {
    await pedir('POST', '/api/tarefas', {
      data: diaAberto, hora: novaHora.value, texto: texto.value, meta_id: $('nova-meta').value,
      importancia: $('nova-importancia').value,
      cor: novaCor.value,
    });
    texto.value = '';
    $('nova-meta').value = '';
    $('nova-importancia').value = '0';
    novaCor.value = '';
    novaHora.value = '';
    texto.focus({ preventScroll: true });
    await atualizar();
  });
});

/* ---------- tela cheia e modo escuro ---------- */

const SEM_TELA_CHEIA = `Esta janela não abre em tela cheia. Abra ${location.origin} no seu navegador e aperte F11.`;
$('tela-cheia').hidden = !document.fullscreenEnabled;
$('tela-cheia').addEventListener('click', () => {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  document.documentElement.requestFullscreen().catch(() => avisar(SEM_TELA_CHEIA));
  // algumas janelas ignoram o pedido sem dar erro
  setTimeout(() => { if (!document.fullscreenElement) avisar(SEM_TELA_CHEIA); }, 1500);
});
document.addEventListener('fullscreenchange', () => {
  $('tela-cheia').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
});

function mostrarTema() {
  $('tema').textContent = document.documentElement.dataset.tema === 'escuro' ? 'Modo claro' : 'Modo escuro';
}
$('tema').addEventListener('click', () => {
  const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
  document.documentElement.dataset.tema = novo;
  localStorage.setItem('tema', novo);
  mostrarTema();
});
mostrarTema();

/* ---------- começo e virada do dia ---------- */

function diaDoEndereco() {
  const data = location.hash.slice(1);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(data) ? new Date(`${data}T00:00:00Z`) : null;
  const existe = d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data && data >= '0001';
  return existe ? data : dataDeHoje();
}

function abrirDoEndereco() {
  return tentar(async () => {
    const data = diaDoEndereco();
    await abrirDia(data);
    await mostrarMesDoDia(data);
    await atualizarSemana();
    await atualizarMetas();
  });
}

// Depois da meia-noite: quem estava em hoje passa para o novo dia;
// quem estava olhando outro dia continua nele.
function conferirVirada() {
  const hoje = dataDeHoje();
  if (document.querySelector('dialog[open]') || (diaAberto && hoje === hojeConhecido)) return;
  if (!diaAberto) { abrirDoEndereco(); return; } // a primeira abertura falhou: tenta de novo
  const estavaEmHoje = diaAberto === hojeConhecido;
  tentar(async () => {
    if (estavaEmHoje) await irPara(hoje);
    else await atualizar();
    $('gerar-resposta').textContent = '';
    hojeConhecido = hoje;
  });
}
setInterval(conferirVirada, 15_000);

// Computador e celular abertos ao mesmo tempo: se um gravou, o outro se atualiza.
async function conferirMudancas() {
  if (document.hidden || !diaAberto || esticando || document.querySelector('dialog[open]')) return;
  try {
    const nova = (await fetch('/api/versao')).headers.get('X-Versao');
    if (!nova || nova === versaoVista) return;
    versaoVista = nova;
    await atualizar();
    await atualizarSemana();
  } catch { /* o lembrete já avisa quando o Rootine IA está fechado */ }
}
setInterval(conferirMudancas, 4_000);
document.addEventListener('visibilitychange', conferirMudancas);
document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirVirada(); });
window.addEventListener('popstate', abrirDoEndereco);

hojeConhecido = dataDeHoje();
// espera os outros arquivos, que carregam depois deste
document.addEventListener('DOMContentLoaded', abrirDoEndereco);
