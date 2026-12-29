// Acesso pelo celular, só na rede de casa.
// O celular entra uma vez com um código mostrado no computador e depois fica lembrado.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ErroDeUso } = require('./banco.js');

const VALIDADE = 10 * 60_000;
const TENTATIVAS = 5;
const UM_ANO = 365 * 24 * 60 * 60;

// Só endereços de rede doméstica. VPNs como o Radmin (26.x.x.x) ficam de fora.
const REDE_DE_CASA = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const PLACA_VIRTUAL = /vethernet|virtualbox|vmware|wsl|hyper-v|docker|vpn|zerotier|tailscale|hamachi/i;

function enderecosDeCasa(placas = os.networkInterfaces()) {
  return Object.entries(placas)
    .filter(([nome]) => !PLACA_VIRTUAL.test(nome))
    .flatMap(([, lista]) => lista)
    .filter((e) => e.family === 'IPv4' && !e.internal && REDE_DE_CASA.test(e.address))
    .map((e) => e.address);
}

const resumo = (texto) => crypto.createHash('sha256').update(texto).digest('hex');

function criarCelular(arquivo, agora = Date.now) {
  let estado = { ativo: false, aparelhos: [] };
  try { estado = { ...estado, ...JSON.parse(fs.readFileSync(arquivo, 'utf8')) }; } catch { /* primeira vez */ }
  let codigo = null; // { valor, ate, erros }

  function gravar() {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(`${arquivo}.novo`, JSON.stringify(estado, null, 2));
    fs.renameSync(`${arquivo}.novo`, arquivo);
  }
  const codigoValido = () => (codigo && agora() < codigo.ate && codigo.erros < TENTATIVAS ? codigo : null);

  return {
    get ativo() { return estado.ativo; },
    get aparelhos() { return estado.aparelhos.length; },
    get codigo() { return codigoValido()?.valor ?? null; },

    ligar(ativo) {
      if (typeof ativo !== 'boolean') throw new ErroDeUso('Diga se o acesso fica ligado ou não.');
      estado.ativo = ativo;
      codigo = null;
      gravar();
    },
    novoCodigo() {
      codigo = { valor: String(crypto.randomInt(1_000_000)).padStart(6, '0'), ate: agora() + VALIDADE, erros: 0 };
      return codigo.valor;
    },
    esquecerAparelhos() {
      estado.aparelhos = [];
      codigo = null;
      gravar();
    },

    // Devolve a chave do aparelho. Aqui fica guardado só o resumo dela.
    entrar(texto) {
      const c = codigoValido();
      if (!c) throw new ErroDeUso('Esse código venceu. Peça um novo no computador.');
      const digitado = String(texto ?? '').replace(/\D/g, '');
      if (resumo(digitado) !== resumo(c.valor)) {
        c.erros++;
        throw new ErroDeUso(c.erros < TENTATIVAS ? 'Código errado. Confira no computador.'
          : 'Muitas tentativas. Peça um código novo no computador.');
      }
      codigo = null; // cada código serve para um aparelho
      const chave = crypto.randomBytes(32).toString('hex');
      estado.aparelhos.push({ resumo: resumo(chave), desde: new Date(agora()).toISOString() });
      gravar();
      return chave;
    },
    chaveValida(cookies) {
      const chave = /(?:^|;\s*)rotina=([0-9a-f]{64})(?:;|$)/.exec(cookies ?? '')?.[1];
      return chave && estado.aparelhos.some((a) => a.resumo === resumo(chave)) ? chave : null;
    },
    cookie: (chave) => `rotina=${chave}; Max-Age=${UM_ANO}; Path=/; HttpOnly; SameSite=Strict`,
  };
}

// Abre uma porta em cada endereço de casa enquanto o acesso estiver ligado.
// Se o roteador trocar o endereço do computador, acompanha.
function criarRede({ celular, porta, novoServidor, enderecos = enderecosDeCasa }) {
  const abertos = new Map(); // endereço -> servidor
  let erro = null;
  async function sincronizar() {
    const desejados = celular.ativo ? enderecos() : [];
    for (const [endereco, servidor] of abertos) {
      if (desejados.includes(endereco)) continue;
      abertos.delete(endereco);
      servidor.close();
      servidor.closeAllConnections();
    }
    erro = null;
    for (const endereco of desejados.filter((e) => !abertos.has(e))) {
      const servidor = novoServidor(endereco);
      await new Promise((pronto) => {
        servidor.once('error', (e) => { erro = `Não deu para abrir em ${endereco} (${e.code}).`; pronto(); });
        servidor.listen(porta, endereco, () => { abertos.set(endereco, servidor); pronto(); });
      });
    }
  }
  return {
    sincronizar,
    situacao: () => ({
      ativo: celular.ativo,
      codigo: celular.codigo,
      aparelhos: celular.aparelhos,
      enderecos: [...abertos.keys()].map((e) => `http://${e}:${porta}`),
      erro,
    }),
  };
}

module.exports = { criarCelular, criarRede, enderecosDeCasa };
