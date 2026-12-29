'use strict';
// Janela "Usar no celular". Só aparece no computador.

let conectados = null; // quantos celulares havia ao abrir a janela

function mostrarCelular(s) {
  $('celular-desligado').hidden = s.ativo;
  $('celular-ligado').hidden = !s.ativo;
  $('celular-ligar').hidden = s.ativo;
  $('celular-desligar').hidden = !s.ativo;
  $('celular-novo').hidden = !s.ativo;
  $('celular-esquecer').hidden = !s.ativo || s.aparelhos === 0;
  $('celular-endereco').textContent = s.enderecos.map((e) => e.replace('http://', '')).join(' ou ') || 'sem rede de casa agora';
  $('celular-codigo').textContent = s.codigo ? `${s.codigo.slice(0, 3)} ${s.codigo.slice(3)}` : 'peça um novo código';
  const novo = conectados !== null && s.aparelhos > conectados;
  $('celular-aparelhos').textContent = novo ? 'Celular conectado.'
    : s.aparelhos === 0 ? 'Nenhum celular conectado ainda.'
      : s.aparelhos === 1 ? '1 celular já conectado.' : `${s.aparelhos} celulares já conectados.`;
  if (s.erro) $('dialogo-celular').querySelector('.erro').textContent = s.erro;
}

async function noCelular(acao) {
  const erro = $('dialogo-celular').querySelector('.erro');
  erro.textContent = '';
  try { mostrarCelular(await acao()); } catch (e) { erro.textContent = e.message; }
}

if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  const novoCodigo = () => pedir('POST', '/api/celular/codigo');
  $('abrir-celular').hidden = false;
  $('abrir-celular').addEventListener('click', () => {
    abrirJanela($('dialogo-celular'));
    noCelular(async () => {
      const s = await pedir('GET', '/api/celular');
      conectados = s.aparelhos;
      return s.ativo ? novoCodigo() : s;
    });
  });
  $('celular-ligar').addEventListener('click', () => noCelular(async () => {
    await pedir('POST', '/api/celular', { ativo: true });
    return novoCodigo();
  }));
  $('celular-desligar').addEventListener('click', () => noCelular(() => pedir('POST', '/api/celular', { ativo: false })));
  $('celular-novo').addEventListener('click', () => noCelular(async () => {
    const s = await novoCodigo();
    conectados = s.aparelhos;
    return s;
  }));
  $('celular-esquecer').addEventListener('click', () => noCelular(async () => {
    conectados = null;
    return pedir('DELETE', '/api/celular/aparelhos');
  }));
  setInterval(async () => {
    if (!$('dialogo-celular').open || $('celular-ligado').hidden) return;
    try { mostrarCelular(await pedir('GET', '/api/celular')); } catch { /* tenta de novo em seguida */ }
  }, 2_000);
}
