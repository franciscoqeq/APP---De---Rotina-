'use strict';
// Metas: criar, ligar a uma tarefa e contar as tarefas feitas.
// Quem conclui a meta é a pessoa. A conta só informa.
// A cor vem do número da meta e só serve para achar as tarefas dela na semana.

let metas = [];
let pedidoMetas = 0;

async function atualizarMetas() {
  const pedido = ++pedidoMetas;
  const resposta = await pedir('GET', '/api/metas');
  if (pedido !== pedidoMetas) return;
  metas = resposta.metas;
  desenharMetas();
}

function detalheDaMeta(m) {
  const partes = [m.total === 0 ? 'nenhuma tarefa ligada'
    : `${m.feitas} de ${m.total} ${m.total === 1 ? 'tarefa feita' : 'tarefas feitas'}`];
  if (m.prazo) partes.push(`prazo ${formatar(m.prazo, { dateStyle: 'short' })}`);
  if (m.concluida_em) partes.push(`concluída em ${formatar(m.concluida_em.slice(0, 10), { dateStyle: 'short' })}`);
  return partes.join(', ');
}

function linhaDaMeta(m) {
  const concluida = m.concluida_em !== null;
  const check = el('input', { type: 'checkbox', id: `m${m.id}`, checked: concluida });
  check.addEventListener('change', () => concluirMeta(m, check));
  const linha = el('li', { className: `meta ${concluida ? 'feita' : 'pendente'}` }, check,
    el('div', { className: 'texto' },
      el('label', { className: 'frase', htmlFor: check.id, textContent: m.nome }),
      el('span', { className: 'nota', textContent: detalheDaMeta(m) })));
  linha.style.setProperty('--cor', corDaMeta(m.id));
  return linha;
}

function opcoes(select, atual, vazio = 'Nenhuma') {
  const lista = metas.filter((m) => m.concluida_em === null || m.id === atual);
  select.replaceChildren(el('option', { value: '', textContent: vazio }),
    ...lista.map((m) => el('option', { value: m.id, textContent: m.nome })));
  select.value = atual ?? '';
  return lista.length;
}

function desenharMetas() {
  const focado = document.activeElement?.id;
  // abertas primeiro, na ordem do prazo; concluídas no fim
  const abertas = metas.filter((m) => m.concluida_em === null);
  const concluidas = metas.filter((m) => m.concluida_em !== null);
  $('lista-metas').replaceChildren(...[...abertas, ...concluidas].map(linhaDaMeta));
  $('sem-metas').hidden = metas.length > 0;
  $('titulo-metas').textContent = metas.length
    ? `Metas: ${concluidas.length} de ${metas.length} ${metas.length === 1 ? 'concluída' : 'concluídas'}` : 'Metas';

  const escolhida = Number($('nova-meta').value) || null;
  const aindaAberta = abertas.some((m) => m.id === escolhida);
  $('nova-meta').hidden = opcoes($('nova-meta'), aindaAberta ? escolhida : null, 'Sem meta') === 0;
  if (/^m\d+$/.test(focado)) $(focado)?.focus({ preventScroll: true });
}

async function concluirMeta(m, check) {
  const concluida = check.checked;
  check.disabled = true;
  const deu = await tentar(async () => {
    await pedir('PUT', `/api/metas/${m.id}/situacao`, { concluida });
    await atualizarMetas();
    $(`m${m.id}`)?.focus({ preventScroll: true });
    $('fala').textContent = `Meta ${m.nome}: ${concluida ? 'concluída' : 'aberta de novo'}.`;
  });
  if (!deu) {
    check.checked = !concluida;
    check.disabled = false;
  }
}

$('abrir-meta').addEventListener('click', () => {
  $('form-meta').reset();
  abrirJanela($('dialogo-meta'));
});

$('form-meta').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const nome = $('meta-nome').value;
  gravarNaJanela($('dialogo-meta'), async () => {
    await pedir('POST', '/api/metas', { nome, prazo: $('meta-prazo').value });
    await atualizarMetas();
    $('fala').textContent = `${nome.trim()}: meta criada.`;
  });
});

/* ---------- importância e meta de uma tarefa ---------- */

let tarefaDaEscolha = null;

function abrirDetalhes(t) {
  tarefaDaEscolha = t;
  const quantas = opcoes($('escolha-select'), t.meta_id);
  $('escolha-titulo').textContent = t.texto;
  $('escolha-importancia').value = String(t.importancia);
  escolhaCor.value = t.cor;
  $('escolha-duracao').value = t.duracao_min ?? '';
  $('escolha-duracao-campo').hidden = t.hora === null;
  $('escolha-campo').hidden = quantas === 0;
  $('escolha-vazia').hidden = quantas > 0;
  abrirJanela($('escolha-meta'));
}

$('form-escolha').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const t = tarefaDaEscolha;
  const valor = $('escolha-select').value;
  gravarNaJanela($('escolha-meta'), async () => {
    await pedir('PUT', `/api/tarefas/${t.id}/detalhes`, {
      meta_id: valor === '' ? null : Number(valor),
      importancia: Number($('escolha-importancia').value),
      duracao_min: $('escolha-duracao').value,
      cor: escolhaCor.value,
    });
    await atualizar();
  });
});
