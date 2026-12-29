'use strict';
// Lembrete: só existe enquanto esta página está aberta.
// A cada minuto novo, relê as tarefas de hoje e avisa as pendentes daquele minuto.

const MINUTO = 60_000;
// O navegador atrasa páginas em segundo plano em até um minuto. Passando
// disto (computador dormindo, por exemplo), o minuto foi perdido e nada é avisado.
const ATRASO_MAXIMO = 2 * MINUTO;

const inicioDoMinuto = (ms) => Math.floor(ms / MINUTO) * MINUTO;
let conferidoAte = inicioDoMinuto(Date.now()) - 1;
let conferindo = false;
let semServidor = false;
const abertos = new Map(); // id da tarefa -> tarefa

// Recarregar a página no mesmo minuto não repete o lembrete.
function jaLembrada(t) {
  const chave = `lembrada ${t.id} ${t.data} ${t.hora}`;
  if (sessionStorage.getItem(chave)) return true;
  sessionStorage.setItem(chave, '1');
  return false;
}

async function conferirLembretes() {
  const agora = Date.now();
  if (conferidoAte > agora) conferidoAte = inicioDoMinuto(agora); // o relógio voltou
  if (conferindo || inicioDoMinuto(agora) <= conferidoAte) return;
  conferindo = true;
  try {
    const { tarefas } = await pedir('GET', `/api/dia?data=${dataDeHoje()}`);
    for (const t of tarefas) {
      if (t.situacao !== 'pendente' || t.hora === null) continue;
      const alvo = new Date(`${t.data}T${t.hora}:00`).getTime();
      if (alvo > conferidoAte && alvo <= agora && agora - alvo < ATRASO_MAXIMO && !jaLembrada(t)) lembrar(t);
    }
    conferidoAte = inicioDoMinuto(agora);
    if (semServidor) avisar('');
    semServidor = false;
  } catch (e) {
    semServidor = true;
    avisar(`${e.message} Até lá, não há lembrete.`);
  } finally {
    conferindo = false;
  }
}

function lembrar(t) {
  abertos.set(t.id, t);
  desenharLembretes();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(`${t.hora} ${t.texto}`, { body: 'Rootine IA', tag: `rotina-${t.id}`, lang: 'pt-BR' });
    n.onclick = () => { window.focus(); tentar(() => irPara(t.data)); n.close(); };
  } catch { /* sem aviso do navegador, fica o da página */ }
}

function fecharLembrete(id) {
  if (abertos.delete(id)) desenharLembretes();
}

function desenharLembretes() {
  $('lembretes').replaceChildren(...[...abertos.values()].map((t) => {
    const fechar = el('button', { type: 'button', textContent: 'Fechar' });
    fechar.setAttribute('aria-label', `Fechar o lembrete de ${t.texto}`);
    fechar.addEventListener('click', () => fecharLembrete(t.id));
    return el('div', { className: 'lembrete' },
      el('strong', { textContent: t.hora }), el('span', { textContent: t.texto }), fechar);
  }));
  mostrarTitulo();
}

// Com lembrete aberto, a aba do navegador mostra a tarefa.
function mostrarTitulo() {
  const ultimo = [...abertos.values()].at(-1);
  document.title = ultimo ? `${ultimo.hora} ${ultimo.texto}` : tituloDoDia;
}

/* ---------- aviso do navegador ---------- */

function mostrarEstadoDoAviso() {
  const estado = 'Notification' in window ? Notification.permission : 'nao-tem';
  $('lembrete-pedir').hidden = estado !== 'default';
  $('lembrete-estado').textContent = {
    granted: 'O lembrete aparece nesta página e no aviso do navegador.',
    denied: 'O lembrete aparece só nesta página. O aviso do navegador está recusado.',
    default: 'O lembrete aparece nesta página. O aviso do navegador é opcional.',
    'nao-tem': 'O lembrete aparece só nesta página. Este navegador não tem aviso.',
  }[estado];
}

$('lembrete-pedir').addEventListener('click', async () => {
  try { await Notification.requestPermission(); } catch { /* fica como estava */ }
  mostrarEstadoDoAviso();
});

function rodada() {
  moverAgora();
  mostrarEstadoDoAviso();
  conferirLembretes();
}
setInterval(rodada, 5_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) rodada(); });
document.addEventListener('DOMContentLoaded', rodada);
