'use strict';
// A semana com as horas: colunas são dias, linhas são horas.
// Os dias são calculados aqui; o servidor só manda as tarefas que existem.

const ALTURA_HORA = 48; // igual a --hora no estilo.css
const MINUTOS_DO_BLOCO = 30; // tamanho mínimo, e o de quem não tem duração
const PASSO = 15; // esticar anda de 15 em 15 minutos
let esticando = false;
const CORES_DA_TAREFA = {
  cinza: '#7d7d79', azul: '#1f74d1', verde: '#2e9e62', amarelo: '#b89000', laranja: '#d9730d',
  vermelho: '#d13b3b', roxo: '#8a4fd3', rosa: '#c2468f',
};
// Cores das metas, uma para cada.
const CORES = ['#2e9e62', '#8a4fd3', '#c77700', '#1f9aa0', '#7a6a58', '#6b8e23', '#b0508f', '#a08a00'];
const IMPORTANCIAS = [
  { nome: 'Normal', marca: '', cor: null },
  { nome: 'Importante', marca: '!', cor: '#1f74d1' },
  { nome: 'Muito importante', marca: '!!', cor: '#d13b3b' },
  { nome: 'Urgente', marca: '!!!', cor: '#d9730d' },
];

const corDaMeta = (id) => (id === null ? 'var(--suave)' : CORES[(id - 1) % CORES.length]);
// A cor escolhida vem antes de tudo; sem ela, a da importância; sem ela, a da meta.
const corDaTarefa = (t) => CORES_DA_TAREFA[t.cor] ?? IMPORTANCIAS[t.importancia].cor ?? corDaMeta(t.meta_id);

function etiquetaDaImportancia(t) {
  const { nome, cor } = IMPORTANCIAS[t.importancia];
  if (!cor) return '';
  const e = el('span', { className: 'etiqueta importancia', textContent: nome });
  e.style.setProperty('--cor', cor);
  return e;
}
const emMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
const emHora = (min) => (min >= 1440 ? '24:00' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);
const horario = (t) => (t.duracao_min ? `${t.hora} às ${emHora(emMinutos(t.hora) + t.duracao_min)}` : t.hora);

let visaoEscolhida = Number(localStorage.getItem('visao')) || null; // 7, 3, 1 ou null (automática)

function visaoPelaLargura() {
  const largura = $('centro').clientWidth;
  if (largura >= 680) return 7;
  return largura >= 340 ? 3 : 1;
}
let modo = ['lista', 'semana', 'ano'].includes(localStorage.getItem('modo')) ? localStorage.getItem('modo') : 'grade';
// Fora do calendário, o período é sempre a semana inteira.
const visao = () => (modo === 'grade' ? visaoEscolhida ?? visaoPelaLargura() : 7);

// Primeiro dia à mostra para que `data` apareça.
function inicioPara(data, inicioAtual) {
  const n = visao();
  if (n === 7) return somarDias(data, -diaDaSemana(data));
  if (inicioAtual && data >= inicioAtual && data <= somarDias(inicioAtual, n - 1)) return inicioAtual;
  return data;
}

function diasAMostra(inicio) {
  const dias = Array.from({ length: visao() }, (_, i) => somarDias(inicio, i));
  return [...new Set(dias)]; // no fim do ano 9999 os dias acabam
}

/* ---------- desenho ---------- */

function blocoDaTarefa(t, prefixo) {
  const feita = t.situacao === 'feita';
  const check = el('input', { type: 'checkbox', id: `${prefixo}${t.id}`, checked: feita });
  check.setAttribute('aria-label', t.texto);
  check.addEventListener('change', () => marcar(t, check));
  const texto = el('button', { type: 'button', className: 'bloco-texto', title: [t.hora && horario(t), t.texto, t.importancia ? `(${IMPORTANCIAS[t.importancia].nome.toLowerCase()})` : ''].filter(Boolean).join(' ') });
  if (t.importancia) texto.append(el('strong', { className: 'marca', textContent: IMPORTANCIAS[t.importancia].marca }), ' ');
  texto.append(el('span', { className: 'frase', textContent: t.texto }));
  if (t.hora) texto.append(' ', el('span', { className: 'bloco-hora', textContent: horario(t) }));
  texto.addEventListener('click', () => tentar(async () => {
    await irPara(t.data);
    const linha = $(`t${t.id}`);
    linha?.scrollIntoView({ block: 'nearest' });
    linha?.focus({ preventScroll: true });
  }));
  const bloco = el('div', { className: `bloco ${t.situacao}` }, check, texto);
  bloco.style.setProperty('--cor', corDaTarefa(t));
  return bloco;
}

// Tarefas em horários próximos dividem a largura da coluna.
function arrumarLadoALado(tarefas) {
  const lugares = [];
  let grupo = [];
  let fimDoGrupo = -1;
  const fechar = () => {
    const raias = Math.max(0, ...grupo.map((g) => g.raia + 1));
    grupo.forEach((g) => { g.raias = raias; });
    grupo = [];
  };
  for (const t of tarefas) {
    const inicio = Math.min(emMinutos(t.hora), 24 * 60 - MINUTOS_DO_BLOCO);
    const fim = Math.max(inicio + MINUTOS_DO_BLOCO, emMinutos(t.hora) + (t.duracao_min ?? 0));
    if (inicio >= fimDoGrupo) fechar();
    const ocupadas = new Set(grupo.filter((g) => g.fim > inicio).map((g) => g.raia));
    let raia = 0;
    while (ocupadas.has(raia)) raia++;
    const lugar = { t, inicio, fim, raia, raias: 1 };
    grupo.push(lugar);
    lugares.push(lugar);
    fimDoGrupo = Math.max(fimDoGrupo, fim);
  }
  fechar();
  return lugares;
}

function dimensionar(bloco, minutos) {
  bloco.style.height = `${(minutos / 60) * ALTURA_HORA - 1}px`;
  bloco.classList.toggle('alto', minutos >= 45);
}

// A borda de baixo do bloco: puxar estica ou encolhe a tarefa.
// Pelo teclado, a duração está no botão Mudar da tarefa.
function puxador(t, bloco, inicio, fimAtual) {
  const p = el('div', { className: 'puxador', title: 'Puxe para esticar' });
  p.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    p.setPointerCapture(ev.pointerId);
    esticando = true;
    bloco.classList.add('esticando');
    const comecoDaTarefa = emMinutos(t.hora);
    const rotulo = bloco.querySelector('.bloco-hora');
    let fim = null;
    const mover = (e) => {
      const alvo = fimAtual + ((e.clientY - ev.clientY) / ALTURA_HORA) * 60;
      fim = Math.max(inicio + MINUTOS_DO_BLOCO, Math.min(1440, Math.round(alvo / PASSO) * PASSO));
      dimensionar(bloco, fim - inicio);
      rotulo.textContent = `${t.hora} às ${emHora(fim)}`;
    };
    const parar = (gravar) => {
      p.removeEventListener('pointermove', mover);
      esticando = false;
      bloco.classList.remove('esticando');
      tentar(async () => {
        if (gravar && fim !== null && fim !== fimAtual) {
          await pedir('PUT', `/api/tarefas/${t.id}/duracao`, { duracao_min: fim - comecoDaTarefa });
          $('fala').textContent = `${t.texto}: ${t.hora} às ${emHora(fim)}.`;
        }
        await atualizar();
      });
    };
    p.addEventListener('pointermove', mover);
    p.addEventListener('pointerup', () => parar(true), { once: true });
    p.addEventListener('pointercancel', () => parar(false), { once: true });
  });
  return p;
}

function desenharGrade(inicio, tarefas) {
  const hoje = dataDeHoje();
  const dias = diasAMostra(inicio);
  const grade = $('grade');
  grade.style.setProperty('--dias', dias.length);

  const cabecas = dias.map((data) => {
    const b = el('button', { type: 'button', className: 'cabeca-dia' },
      `${formatar(data, { weekday: 'short' }).replace('.', '')} `,
      el('span', { className: 'numero', textContent: Number(data.slice(8)) }));
    b.setAttribute('aria-label', formatar(data, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    b.setAttribute('aria-pressed', String(data === diaAberto));
    if (data === hoje) b.setAttribute('aria-current', 'date');
    b.addEventListener('click', () => tentar(() => irPara(data)));
    return b;
  });

  const semHora = dias.map((data) => el('div', { className: 'sem-hora-dia' },
    ...tarefas.filter((t) => t.data === data && t.hora === null).map((t) => blocoDaTarefa(t, 'g'))));

  $('grade-topo').replaceChildren(
    el('div', { className: 'canto' }), ...cabecas,
    el('div', { className: 'canto', textContent: 'sem hora' }), ...semHora);

  const horas = el('div', { className: 'horas' }, ...Array.from({ length: 23 }, (_, i) => {
    const h = el('span', { textContent: `${String(i + 1).padStart(2, '0')}:00` });
    h.style.top = `${(i + 1) * ALTURA_HORA}px`;
    return h;
  }));

  const colunas = dias.map((data) => {
    const coluna = el('div', { className: 'coluna' });
    coluna.dataset.data = data;
    coluna.classList.toggle('aberta', data === diaAberto && dias.length > 1);
    const doDia = tarefas.filter((t) => t.data === data && t.hora !== null);
    for (const { t, inicio: min, fim, raia, raias } of arrumarLadoALado(doDia)) {
      const b = blocoDaTarefa(t, 'g');
      b.style.top = `${(min / 60) * ALTURA_HORA}px`;
      b.style.left = `${(raia / raias) * 100}%`;
      b.style.width = `calc(${100 / raias}% - 4px)`;
      dimensionar(b, fim - min);
      b.append(puxador(t, b, min, fim));
      coluna.append(b);
    }
    if (data === hoje) coluna.append(el('div', { className: 'agora', id: 'agora' }));
    coluna.addEventListener('click', (ev) => { if (ev.target === coluna) escreverEm(data, ev.offsetY); });
    return coluna;
  });
  $('grade-corpo').replaceChildren(horas, ...colunas);
  moverAgora();
}

function moverAgora() {
  const linha = $('agora');
  if (!linha) return;
  const d = new Date();
  linha.style.top = `${((d.getHours() * 60 + d.getMinutes()) / 60) * ALTURA_HORA}px`;
}

// Mostra a parte útil do dia: perto de agora, ou a primeira tarefa se vier antes.
function rolarParaAgora() {
  const primeira = periodo.find((t) => t.data === diaAberto && t.hora !== null);
  const agora = diaAberto === dataDeHoje() ? new Date().getHours() : 8;
  const hora = Math.min(agora, primeira ? Math.floor(emMinutos(primeira.hora) / 60) : 24);
  $('grade').scrollTop = Math.max(0, hora - 1) * ALTURA_HORA;
}

// Clicar num horário vazio prepara a nova tarefa naquele dia e hora.
// Nada é gravado até a pessoa escrever e anotar.
function escreverEm(data, y) {
  const min = Math.max(0, Math.min(47, Math.floor(y / (ALTURA_HORA / 2)))) * 30;
  tentar(async () => {
    await irPara(data);
    novaHora.value = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    $('nova-texto').focus();
  });
}

/* ---------- lista em tabela ---------- */

const semAcento = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function filtrarLista(tarefas) {
  const busca = semAcento($('busca').value.trim());
  const situacao = $('filtro-situacao').value;
  const importancia = $('filtro-importancia').value;
  const lista = tarefas.filter((t) =>
    semAcento(`${t.texto} ${t.meta_nome ?? ''}`).includes(busca)
    && (situacao === '' || t.situacao === situacao)
    && (importancia === '' || t.importancia === Number(importancia)));
  // a ordem do servidor já é por dia e hora; a troca mantém essa ordem nos empates
  if ($('ordem').value === 'importancia') lista.sort((a, b) => b.importancia - a.importancia);
  return lista;
}

function desenharLista(todas) {
  const tarefas = filtrarLista(todas);
  $('tabela-linhas').replaceChildren(...tarefas.map((t) => {
    const feita = t.situacao === 'feita';
    const check = el('input', { type: 'checkbox', id: `g${t.id}`, checked: feita });
    check.setAttribute('aria-label', t.texto);
    check.addEventListener('change', () => marcar(t, check));
    const texto = el('button', { type: 'button', className: 'frase', textContent: t.texto });
    texto.addEventListener('click', () => tentar(() => irPara(t.data)));
    const linha = el('tr', { className: t.situacao },
      el('td', {}, el('div', { className: 'tabela-nome' }, check, texto)),
      el('td', {}, el('span', { className: `situacao ${t.situacao}`, textContent: feita ? 'Feita' : 'Pendente' })),
      el('td', { textContent: formatar(t.data, { weekday: 'short', day: 'numeric', month: 'short' }).replaceAll('.', '') }),
      el('td', { textContent: t.hora ? horario(t) : 'sem horário' }),
      el('td', {}, etiquetaDaImportancia(t)),
      el('td', {}, t.meta_id === null ? '' : el('span', { className: 'etiqueta', textContent: t.meta_nome })));
    linha.style.setProperty('--cor', corDaMeta(t.meta_id));
    check.style.setProperty('--cor', corDaTarefa(t));
    return linha;
  }));
  $('tabela-conta').textContent = todas.length === 0 ? 'Nenhuma tarefa nesta semana.'
    : `${contar(todas)} feitas nesta semana${tarefas.length < todas.length ? `. Mostrando ${tarefas.length} de ${todas.length} pelo filtro.` : ''}`;
}

function desenharCentro() {
  $('grade').hidden = modo !== 'grade';
  $('tabela').hidden = modo !== 'lista';
  $('minha-semana').hidden = modo !== 'semana';
  $('metas-do-ano').hidden = modo !== 'ano';
  $('visao').hidden = modo !== 'grade';
  for (const b of document.querySelectorAll('[data-modo]')) b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
  if (modo === 'lista') desenharLista(periodo);
  if (modo === 'grade') desenharGrade(inicioAberto, periodo);
}

/* ---------- comandos ---------- */

for (const b of document.querySelectorAll('[data-modo]')) {
  b.addEventListener('click', () => tentar(async () => {
    modo = b.dataset.modo;
    localStorage.setItem('modo', modo);
    await atualizar();
    if (modo === 'grade') rolarParaAgora();
  }));
}
$('busca').addEventListener('input', () => desenharLista(periodo));
for (const id of ['filtro-situacao', 'filtro-importancia', 'ordem']) {
  $(id).addEventListener('change', () => desenharLista(periodo));
}
for (const id of ['nova-rapida', 'nova-na-lista']) {
  $(id).addEventListener('click', () => $({ semana: 'novo-compromisso', ano: 'nova-meta-ano' }[modo] ?? 'nova-texto').focus());
}


function mostrarVisao() { $('visao').value = String(visao()); }

$('visao').addEventListener('change', () => tentar(async () => {
  visaoEscolhida = Number($('visao').value);
  localStorage.setItem('visao', visaoEscolhida);
  await atualizar();
}));

const passar = (n) => tentar(async () => {
  if (!diaPedido) return;
  if (modo === 'ano') { // aqui as setas passam o ano
    const [ano, mes, dia] = diaPedido.split('-').map(Number);
    if (ano + n < ANO_MIN || ano + n > ANO_MAX) return;
    const ultimo = dataUTC(ano + n, mes, 0).getUTCDate(); // 29 de fevereiro vira 28
    await irPara(escreverData(ano + n, mes - 1, Math.min(dia, ultimo)));
    return;
  }
  const passo = n * visao();
  await irPara(somarDias(diaPedido, passo), somarDias(inicioPedido, passo));
});
$('antes').addEventListener('click', () => passar(-1));
$('depois').addEventListener('click', () => passar(1));

// Mudou a largura da janela: mostra quantos dias couberem.
let visaoMostrada = null;
new ResizeObserver(() => {
  const n = visao();
  if (visaoMostrada !== null && n !== visaoMostrada && diaAberto) tentar(atualizar);
  visaoMostrada = n;
  mostrarVisao();
}).observe($('centro'));
