'use strict';
// O que se repete: criar, mudar, ligar e desligar dias, e gerar as tarefas de hoje.

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

let rotinaEmMudanca = null; // a rotina na janela, ou null para uma nova
let pedidoSemana = 0;

async function atualizarSemana() {
  const pedido = ++pedidoSemana;
  const { rotinas } = await pedir('GET', '/api/rotinas');
  if (pedido === pedidoSemana) desenharSemana(rotinas);
}

function linhaDaRotina(r) {
  const detalhes = [r.hora];
  if (r.duracao_min) detalhes.push(`${r.duracao_min} min`);
  if (!r.dias.includes('1')) detalhes.push('parada');

  const mudar = el('button', { type: 'button', className: 'acao', id: `mudar-${r.id}`, textContent: 'Mudar' });
  mudar.setAttribute('aria-label', `Mudar ${r.texto}`);
  mudar.addEventListener('click', () => abrirRotina(r));

  const dias = el('div', { className: 'sete' }, ...SEMANA.map((nome, i) => {
    const ligado = r.dias[i] === '1';
    const b = el('button', { type: 'button', id: `r${r.id}-${i}`, textContent: LETRAS[i], title: nome });
    b.setAttribute('aria-pressed', String(ligado));
    b.setAttribute('aria-label', `${r.texto}, ${nome}`);
    b.addEventListener('click', () => ligarDia(r, i, !ligado));
    return b;
  }));
  dias.setAttribute('role', 'group');
  dias.setAttribute('aria-label', `Dias de ${r.texto}`);

  return el('li', { className: 'rotina' },
    el('div', { className: 'rotina-topo' },
      el('div', { className: 'texto' }, el('span', { className: 'nome', textContent: r.texto }),
        el('span', { className: 'nota', textContent: detalhes.join(', ') })),
      mudar),
    dias);
}

function desenharSemana(rotinas) {
  const focado = document.activeElement?.id;
  $('rotinas').replaceChildren(...rotinas.map(linhaDaRotina));
  $('sem-rotinas').hidden = rotinas.length > 0;
  $('gerar').hidden = rotinas.length === 0;
  if (focado) $(focado)?.focus({ preventScroll: true });
}

function ligarDia(r, dia, ligado) {
  return tentar(async () => {
    await pedir('PUT', `/api/rotinas/${r.id}/dia`, { dia, ligado });
    await atualizarSemana();
    $('fala').textContent = `${r.texto}, ${SEMANA[dia]}: ${ligado ? 'ligado' : 'desligado'}.`;
  });
}

/* ---------- janela da rotina ---------- */

$('rotina-sete').append(...SEMANA.map((nome, i) => {
  const caixa = el('input', { type: 'checkbox', className: 'so-leitor', value: i });
  caixa.setAttribute('aria-label', nome);
  return el('label', { title: nome }, caixa, el('span', { textContent: LETRAS[i] }));
}));
const caixasDosDias = [...$('rotina-sete').querySelectorAll('input')];
const rotinaHora = campoDeHora('rotina-hora');

// Ao mudar, os dias não aparecem: eles são ligados e desligados na própria lista.
function abrirRotina(r = null) {
  rotinaEmMudanca = r;
  $('form-rotina').reset();
  $('rotina-texto').value = r?.texto ?? '';
  rotinaHora.value = r?.hora ?? '';
  $('rotina-duracao').value = r?.duracao_min ?? '';
  $('rotina-rotulo').textContent = r ? 'Mudar rotina' : 'Nova rotina';
  $('rotina-gravar').textContent = r ? 'Salvar rotina' : 'Criar rotina';
  $('rotina-dias').hidden = r !== null;
  $('rotina-nota').hidden = r === null;
  abrirJanela($('dialogo-rotina'));
}
$('abrir-rotina').addEventListener('click', () => abrirRotina());

$('form-rotina').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const r = rotinaEmMudanca;
  const rotina = { texto: $('rotina-texto').value, hora: rotinaHora.value, duracao_min: $('rotina-duracao').value };
  gravarNaJanela($('dialogo-rotina'), async () => {
    if (r) {
      await pedir('PUT', `/api/rotinas/${r.id}`, rotina);
    } else {
      const dias = caixasDosDias.map((c) => (c.checked ? '1' : '0')).join('');
      await pedir('POST', '/api/rotinas', { ...rotina, dias });
    }
    await atualizarSemana();
    $('fala').textContent = `${rotina.texto.trim()}: rotina ${r ? 'salva' : 'criada'}.`;
  });
});

/* ---------- gerar o dia ---------- */

$('gerar').addEventListener('click', () => tentar(async () => {
  $('gerar-resposta').textContent = '';
  const { data, criadas, valem } = await pedir('POST', '/api/hoje');
  await irPara(data);
  await atualizarMetas();
  const ja = valem - criadas;
  const conta = (n, um, varios) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
  $('gerar-resposta').textContent =
    valem === 0 ? 'Nenhuma rotina vale hoje.'
      : criadas === 0 ? 'Nada novo: as rotinas de hoje já estão no dia.'
        : `${conta(criadas, 'tarefa gerada', 'tarefas geradas')}.`
          + (ja ? ` ${conta(ja, 'já estava no dia', 'já estavam no dia')}.` : '');
}));
