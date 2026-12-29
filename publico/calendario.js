'use strict';
// Calendário pequeno. Os dias são calculados aqui, na hora de mostrar.
// O servidor só informa em quais deles existe tarefa pendente.

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ANO_MIN = 1;
const ANO_MAX = 9999;

const calendario = { ano: null, mes: null, pedido: 0 }; // mes de 0 a 11

const escreverData = (ano, mes, dia) =>
  `${String(ano).padStart(4, '0')}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

// Sempre em UTC, para o horário de verão nunca pular um dia.
// setUTCFullYear evita que o ano 26 vire 1926.
function dataUTC(ano, mes, dia) {
  const d = new Date(0);
  d.setUTCFullYear(ano, mes, dia);
  return d;
}

function somarDias(data, n) {
  const [a, m, d] = data.split('-').map(Number);
  const r = dataUTC(a, m - 1, d + n);
  const ano = r.getUTCFullYear();
  if (ano < ANO_MIN) return '0001-01-01';
  if (ano > ANO_MAX) return '9999-12-31';
  return escreverData(ano, r.getUTCMonth(), r.getUTCDate());
}

// Mostra um mês. Não muda o dia aberto e não grava nada.
async function mostrarMes(ano, mes) {
  const alvo = dataUTC(ano, mes, 1);
  ano = alvo.getUTCFullYear();
  mes = alvo.getUTCMonth();
  if (ano < ANO_MIN || ano > ANO_MAX) return;
  const pedido = ++calendario.pedido;
  const { pendentes } = await pedir('GET', `/api/mes?mes=${escreverData(ano, mes, 1).slice(0, 7)}`);
  if (pedido !== calendario.pedido) return;
  Object.assign(calendario, { ano, mes });
  desenharMes(pendentes);
}

const mostrarMesDoDia = (data) => mostrarMes(Number(data.slice(0, 4)), Number(data.slice(5, 7)) - 1);

async function atualizarCalendario() {
  if (calendario.ano) await mostrarMes(calendario.ano, calendario.mes);
}

function desenharMes(pendentes) {
  const { ano, mes } = calendario;
  const hoje = dataDeHoje();
  const aMostra = inicioAberto ? diasAMostra(inicioAberto) : [];
  const focado = document.activeElement?.closest('#dias') && document.activeElement.dataset.data;

  $('mes').value = mes;
  $('ano').value = ano;
  $('mes-antes').disabled = ano === ANO_MIN && mes === 0;
  $('mes-depois').disabled = ano === ANO_MAX && mes === 11;

  const primeiro = dataUTC(ano, mes, 1).getUTCDay();
  const total = dataUTC(ano, mes + 1, 0).getUTCDate();
  const datas = [];
  for (let i = 1 - primeiro; i <= total || (i + primeiro - 1) % 7 !== 0; i++) {
    const d = dataUTC(ano, mes, i);
    const a = d.getUTCFullYear();
    datas.push(a < ANO_MIN || a > ANO_MAX ? null : escreverData(a, d.getUTCMonth(), d.getUTCDate()));
  }
  // Só um dia entra na ordem do Tab; as setas andam pelos outros.
  const doMes = (data) => data?.startsWith(escreverData(ano, mes, 1).slice(0, 8));
  const alcance = [focado, diaAberto, hoje].find(doMes) ?? escreverData(ano, mes, 1);

  const celulas = datas.map((data) => {
    if (!data) return el('td');
    const n = pendentes[data] ?? 0;
    const botao = el('button', { type: 'button', textContent: Number(data.slice(8)), tabIndex: data === alcance ? 0 : -1 });
    botao.dataset.data = data;
    botao.classList.toggle('fora', !doMes(data));
    botao.classList.toggle('pendencia', n > 0);
    botao.setAttribute('aria-label', formatar(data, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      + (n ? `, ${n} ${n === 1 ? 'pendente' : 'pendentes'}` : ''));
    botao.setAttribute('aria-pressed', String(data === diaAberto));
    if (data === hoje) botao.setAttribute('aria-current', 'date');
    return el('td', { className: aMostra.length > 1 && aMostra.includes(data) ? 'a-mostra' : '' }, botao);
  });
  const semanas = [];
  for (let i = 0; i < celulas.length; i += 7) semanas.push(el('tr', {}, ...celulas.slice(i, i + 7)));
  $('dias').replaceChildren(...semanas);
  if (focado) $('dias').querySelector(`[data-data="${focado}"]`)?.focus({ preventScroll: true });
}

/* ---------- comandos ---------- */

$('mes').append(...MESES.map((nome, i) => el('option', { value: i, textContent: nome })));
$('mes').addEventListener('change', () => tentar(() => mostrarMes(calendario.ano, Number($('mes').value))));
$('mes-antes').addEventListener('click', () => tentar(() => mostrarMes(calendario.ano, calendario.mes - 1)));
$('mes-depois').addEventListener('click', () => tentar(() => mostrarMes(calendario.ano, calendario.mes + 1)));

$('ano').addEventListener('change', () => {
  const texto = $('ano').value.trim();
  const ano = Number(texto);
  if (/^\d{1,4}$/.test(texto) && ano >= ANO_MIN) return tentar(() => mostrarMes(ano, calendario.mes));
  $('ano').value = calendario.ano;
  avisar(`Escreva um ano de ${ANO_MIN} a ${ANO_MAX}.`);
});

$('dias').addEventListener('click', (ev) => {
  const data = ev.target.closest('button')?.dataset.data;
  if (data) tentar(() => irPara(data));
});

$('dias').addEventListener('keydown', (ev) => {
  const passos = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const atual = ev.target.dataset.data;
  if (!atual || !(ev.key in passos)) return;
  ev.preventDefault();
  const data = somarDias(atual, passos[ev.key]);
  const focar = () => $('dias').querySelector(`[data-data="${data}"]`)?.focus();
  if ($('dias').querySelector(`[data-data="${data}"]:not(.fora)`)) focar();
  else tentar(async () => { await mostrarMesDoDia(data); focar(); });
});
