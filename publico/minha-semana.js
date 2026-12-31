'use strict';
// Minha semana e Metas do ano: frases com check, sem dia nem hora.

let pedidoMinhaSemana = 0;
let pedidoDoAno = 0;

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
  const { ano, itens } = await pedir('GET', `/api/ano?ano=${Number(diaAberto.slice(0, 4))}`);
  if (pedido !== pedidoDoAno) return;
  $('titulo-ano').textContent = `Metas de ${ano}`;
  $('conta-ano').textContent = contaDe(itens);
  $('lista-ano').replaceChildren(...itens.map((i) => linhaComCheck(i, DO_ANO)));
  $('sem-ano').hidden = itens.length > 0;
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
  abrirJanela($('dialogo-frase'));
}

$('form-frase').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const { i, onde } = fraseEmMudanca;
  gravarNaJanela($('dialogo-frase'), async () => {
    await pedir('PUT', `${onde.rota}/${i.id}/detalhes`, { importancia: $('frase-importancia').value, cor: fraseCor.value });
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
    await pedir('POST', '/api/ano', { ano: Number(diaAberto.slice(0, 4)), texto: campo.value, ...opcoesDe.ano.ler() });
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
