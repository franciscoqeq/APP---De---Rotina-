'use strict';
// Minha semana: compromissos e metas da semana, sem dia nem hora.

let pedidoMinhaSemana = 0;

async function atualizarMinhaSemana() {
  const pedido = ++pedidoMinhaSemana;
  const { semana, itens } = await pedir('GET', `/api/semana?data=${diaAberto}`);
  if (pedido !== pedidoMinhaSemana) return;
  const comAno = { day: 'numeric', month: 'long', year: 'numeric' };
  $('qual-semana').textContent = `Semana de ${formatar(semana, comAno)} a ${formatar(somarDias(semana, 6), comAno)}`;
  for (const tipo of ['compromisso', 'meta']) {
    const lista = itens.filter((i) => i.tipo === tipo);
    const feitos = lista.filter((i) => i.feita_em !== null).length;
    $(`conta-${tipo}`).textContent = lista.length ? `${feitos} de ${lista.length}` : '';
    $(`lista-${tipo}`).replaceChildren(...lista.map(linhaDaSemana));
  }
}

function linhaDaSemana(i) {
  const feita = i.feita_em !== null;
  const check = el('input', { type: 'checkbox', id: `s${i.id}`, checked: feita });
  check.addEventListener('change', () => marcarDaSemana(i, check));
  const apagar = el('button', { type: 'button', className: 'acao', textContent: 'Apagar' });
  apagar.setAttribute('aria-label', `Apagar ${i.texto}`);
  apagar.addEventListener('click', async () => {
    const sim = await confirmar({ titulo: `Apagar “${i.texto}”?`, texto: 'Sai desta semana. Não dá para desfazer.' });
    if (!sim) return;
    tentar(async () => {
      await pedir('DELETE', `/api/semana/${i.id}`);
      await atualizarMinhaSemana();
    });
  });
  return el('li', { className: `tarefa ${feita ? 'feita' : 'pendente'}` }, check,
    el('div', { className: 'texto' }, el('label', { className: 'frase', htmlFor: check.id, textContent: i.texto })),
    el('div', { className: 'botoes' }, apagar));
}

async function marcarDaSemana(i, check) {
  const feita = check.checked;
  check.disabled = true;
  const deu = await tentar(async () => {
    await pedir('PUT', `/api/semana/${i.id}`, { feita });
    await atualizarMinhaSemana();
    $(check.id)?.focus({ preventScroll: true });
    $('fala').textContent = `${i.texto}: ${feita ? 'feito' : 'pendente de novo'}.`;
  });
  if (!deu) {
    check.checked = !feita;
    check.disabled = false;
  }
}

for (const form of document.querySelectorAll('#minha-semana form')) {
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const campo = form.querySelector('input');
    tentar(async () => {
      await pedir('POST', '/api/semana', { data: diaAberto, tipo: form.dataset.tipo, texto: campo.value });
      campo.value = '';
      await atualizarMinhaSemana();
    });
  });
}
