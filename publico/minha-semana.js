'use strict';
// Minha semana e Metas do ano: frases com check, sem dia nem hora.

let pedidoMinhaSemana = 0;
let pedidoDoAno = 0;
let topicosDoAno = [];

const DA_SEMANA = { id: 's', rota: '/api/semana', sai: 'desta semana', atualizar: () => atualizarMinhaSemana() };
const DO_ANO = { id: 'a', rota: '/api/ano', sai: 'das metas do ano', atualizar: () => atualizarMetasDoAno() };

// Importância e cor de uma frase nova, em cada um dos três formulários.
const opcoesDe = {};
for (const id of ['compromisso', 'meta', 'ano']) {
  const cor = campoDeCor(`cor-${id}`);
  opcoesDe[id] = {
    ler: () => ({ importancia: $(`importancia-${id}`).value, cor: cor.value }),
    limpar: () => { $(`importancia-${id}`).value = '0'; cor.value = ''; },
  };
}

const contaDe = (itens) => (itens.length ? `${itens.filter((i) => i.feita_em !== null).length} de ${itens.length}` : '');

async function atualizarMinhaSemana() {
  const pedido = ++pedidoMinhaSemana;
  const { semana, itens } = await pedir('GET', `/api/semana?data=${diaAberto}`);
  if (pedido !== pedidoMinhaSemana) return;
  const comAno = { day: 'numeric', month: 'long', year: 'numeric' };
  $('qual-semana').textContent = `Semana de ${formatar(semana, comAno)} a ${formatar(somarDias(semana, 6), comAno)}`;
  for (const tipo of ['compromisso', 'meta']) {
    const lista = itens.filter((i) => i.tipo === tipo);
    $(`conta-${tipo}`).textContent = contaDe(lista);
    $(`lista-${tipo}`).replaceChildren(...lista.map((i) => linhaComCheck(i, DA_SEMANA)));
  }
}

async function atualizarMetasDoAno() {
  const pedido = ++pedidoDoAno;
  const { ano, itens, topicos } = await pedir('GET', `/api/ano?ano=${Number(diaAberto.slice(0, 4))}`);
  if (pedido !== pedidoDoAno) return;
  $('titulo-ano').textContent = `Metas de ${ano}`;
  $('conta-ano').textContent = contaDe(itens);
  topicosDoAno = topicos;
  const escolhido = topicos.some((t) => t.id === Number($('topico-ano').value)) ? $('topico-ano').value : '';
  opcoesDeTopico($('topico-ano'), escolhido);
  $('topico-ano').hidden = topicos.length === 0;
  const soltas = itens.filter((i) => i.topico_id === null);
  const grupos = topicos.map((t) => grupoDoTopico(t, itens.filter((i) => i.topico_id === t.id)));
  if (soltas.length) grupos.push(grupoDoTopico(null, soltas));
  $('lista-ano').replaceChildren(...grupos);
  $('sem-ano').hidden = itens.length + topicos.length > 0;
}

/* ---------- tópicos das metas do ano ---------- */

function opcoesDeTopico(select, atual) {
  select.replaceChildren(el('option', { value: '', textContent: 'Sem tópico' }),
    ...topicosDoAno.map((t) => el('option', { value: t.id, textContent: t.nome })));
  select.value = atual ?? '';
}

// `t` é null para as metas sem tópico.
function grupoDoTopico(t, itens) {
  const lista = el('ul', {}, ...itens.map((i) => linhaComCheck(i, DO_ANO)));
  if (!t && topicosDoAno.length === 0) return lista; // sem nenhum tópico, a lista fica como era
  const cabeca = el('div', { className: 'cabeca-topico' },
    el('h3', { textContent: t ? t.nome : 'Sem tópico' }), el('span', { className: 'nota', textContent: contaDe(itens) }));
  if (t) {
    const botao = (texto, rotulo, acao) => {
      const b = el('button', { type: 'button', className: 'acao', textContent: texto });
      b.setAttribute('aria-label', rotulo);
      b.addEventListener('click', acao);
      return b;
    };
    cabeca.append(el('div', { className: 'acoes-topico' },
      botao('+ Meta', `Nova meta em ${t.nome}`, () => { $('topico-ano').value = t.id; $('nova-meta-ano').focus(); }),
      botao('Renomear', `Renomear ${t.nome}`, () => abrirTopico(t)),
      botao('Apagar', `Apagar o tópico ${t.nome}`, () => apagarTopico(t, itens.length))));
  }
  if (itens.length === 0) lista.append(el('li', { className: 'nota topico-vazio', textContent: 'Nenhuma meta aqui ainda.' }));
  return el('section', { className: 'topico' }, cabeca, lista);
}

let topicoEmMudanca = null;

function abrirTopico(t = null) {
  topicoEmMudanca = t;
  $('topico-titulo').textContent = t ? 'Renomear tópico' : 'Novo tópico';
  $('topico-gravar').textContent = t ? 'Salvar' : 'Criar tópico';
  $('topico-nome').value = t?.nome ?? '';
  abrirJanela($('dialogo-topico'));
}
$('novo-topico').addEventListener('click', () => abrirTopico());

$('form-topico').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const t = topicoEmMudanca;
  const nome = $('topico-nome').value;
  let novo = null;
  await gravarNaJanela($('dialogo-topico'), async () => {
    if (t) await pedir('PUT', `/api/topicos/${t.id}`, { nome });
    else novo = await pedir('POST', '/api/topicos', { ano: Number(diaAberto.slice(0, 4)), nome });
    await atualizarMetasDoAno();
  });
  if (novo) { // já deixa pronto para escrever a primeira meta dele
    $('topico-ano').value = novo.id;
    $('nova-meta-ano').focus();
  }
});

async function apagarTopico(t, quantas) {
  const sim = await confirmar({
    titulo: `Apagar o tópico “${t.nome}”?`,
    texto: quantas ? 'As metas dele não são apagadas: vão para “Sem tópico”.' : 'Ele está vazio.',
  });
  if (!sim) return;
  tentar(async () => {
    await pedir('DELETE', `/api/topicos/${t.id}`);
    await atualizarMetasDoAno();
  });
}

function linhaComCheck(i, onde) {
  const feita = i.feita_em !== null;
  const check = el('input', { type: 'checkbox', id: `${onde.id}${i.id}`, checked: feita });
  check.addEventListener('change', () => marcarFrase(i, check, onde));
  const mudar = el('button', { type: 'button', className: 'acao', id: `mudar-${onde.id}${i.id}`, textContent: 'Mudar' });
  mudar.setAttribute('aria-label', `Mudar importância e cor de ${i.texto}`);
  mudar.addEventListener('click', () => mudarFrase(i, onde));
  const apagar = el('button', { type: 'button', className: 'acao', textContent: 'Apagar' });
  apagar.setAttribute('aria-label', `Apagar ${i.texto}`);
  apagar.addEventListener('click', async () => {
    const sim = await confirmar({ titulo: `Apagar “${i.texto}”?`, texto: `Sai ${onde.sai}. Não dá para desfazer.` });
    if (!sim) return;
    tentar(async () => {
      await pedir('DELETE', `${onde.rota}/${i.id}`);
      await onde.atualizar();
    });
  });
  const linha = el('li', { className: `tarefa ${feita ? 'feita' : 'pendente'}` }, check,
    el('div', { className: 'texto' }, el('label', { className: 'frase', htmlFor: check.id, textContent: i.texto }), ' ', etiquetaDaImportancia(i)),
    el('div', { className: 'botoes' }, mudar, apagar));
  if (i.cor || i.importancia) {
    linha.classList.add('colorida');
    linha.style.setProperty('--cor', corDaTarefa({ ...i, meta_id: null }));
  }
  return linha;
}

let fraseEmMudanca = null;
const fraseCor = campoDeCor('frase-cor');

function mudarFrase(i, onde) {
  fraseEmMudanca = { i, onde };
  $('frase-titulo').textContent = i.texto;
  $('frase-importancia').value = String(i.importancia);
  fraseCor.value = i.cor;
  $('frase-topico-campo').hidden = onde !== DO_ANO || topicosDoAno.length === 0;
  opcoesDeTopico($('frase-topico'), i.topico_id);
  abrirJanela($('dialogo-frase'));
}

$('form-frase').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const { i, onde } = fraseEmMudanca;
  gravarNaJanela($('dialogo-frase'), async () => {
    await pedir('PUT', `${onde.rota}/${i.id}/detalhes`, {
      importancia: $('frase-importancia').value,
      cor: fraseCor.value,
      ...(onde === DO_ANO && { topico_id: $('frase-topico').value }),
    });
    await onde.atualizar();
  });
});

async function marcarFrase(i, check, onde) {
  const feita = check.checked;
  check.disabled = true;
  const deu = await tentar(async () => {
    await pedir('PUT', `${onde.rota}/${i.id}`, { feita });
    await onde.atualizar();
    $(check.id)?.focus({ preventScroll: true });
    $('fala').textContent = `${i.texto}: ${feita ? 'feito' : 'pendente de novo'}.`;
  });
  if (!deu) {
    check.checked = !feita;
    check.disabled = false;
  }
}

$('form-ano').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const campo = $('nova-meta-ano');
  tentar(async () => {
    await pedir('POST', '/api/ano', { ano: Number(diaAberto.slice(0, 4)), texto: campo.value, topico_id: $('topico-ano').value, ...opcoesDe.ano.ler() });
    campo.value = '';
    opcoesDe.ano.limpar();
    await atualizarMetasDoAno();
  });
});

for (const form of document.querySelectorAll('#minha-semana form')) {
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const campo = form.querySelector('input');
    tentar(async () => {
      await pedir('POST', '/api/semana', { data: diaAberto, tipo: form.dataset.tipo, texto: campo.value, ...opcoesDe[form.dataset.tipo].ler() });
      campo.value = '';
      opcoesDe[form.dataset.tipo].limpar();
      await atualizarMinhaSemana();
    });
  });
}
