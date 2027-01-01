// Servidor do Rootine IA. Atende este computador e, se a pessoa ligar, o celular na rede de casa.
// Uso: node servidor.js [--porta 4310] [--banco dados/rotina.db] [--abrir]
// Só para teste: --rede 127.0.0.1 troca o endereço usado pelo celular.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { abrirBanco, ErroDeUso } = require('./banco.js');
const { criarCelular, criarRede } = require('./celular.js');

const ARQUIVOS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/estilo.css': ['estilo.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/calendario.js': ['calendario.js', 'text/javascript; charset=utf-8'],
  '/grade.js': ['grade.js', 'text/javascript; charset=utf-8'],
  '/semana.js': ['semana.js', 'text/javascript; charset=utf-8'],
  '/metas.js': ['metas.js', 'text/javascript; charset=utf-8'],
  '/lembrete.js': ['lembrete.js', 'text/javascript; charset=utf-8'],
  '/minha-semana.js': ['minha-semana.js', 'text/javascript; charset=utf-8'],
  '/celular.js': ['celular.js', 'text/javascript; charset=utf-8'],
};

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let texto = '';
    req.setEncoding('utf8');
    req.on('data', (p) => {
      texto += p;
      if (texto.length > 10_000) { reject(new ErroDeUso('Pedido grande demais.')); req.destroy(); }
    });
    req.on('end', () => {
      try {
        const corpo = JSON.parse(texto || '{}');
        if (corpo === null || typeof corpo !== 'object') throw new Error();
        resolve(corpo);
      } catch { reject(new ErroDeUso('Pedido ilegível.')); }
    });
    req.on('error', reject);
  });
}

// Sem `endereco`, atende este computador, sem senha.
// Com `endereco`, atende a rede de casa e só responde a celular que já entrou.
function criarServidor(banco, { celular = null, rede = null, endereco = null } = {}) {
  return http.createServer(async (req, res) => {
    const responder = (codigo, corpo) => {
      res.writeHead(codigo, {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Versao': banco.versaoDosDados(),
      });
      res.end(JSON.stringify(corpo));
    };
    try {
      res.setHeader('X-Rotina', '1');
      // Impede que outro site aberto no navegador leia ou grave aqui.
      const porta = req.socket.localPort;
      const nomes = endereco ? [endereco] : ['localhost', '127.0.0.1'];
      if (!nomes.some((n) => req.headers.host === `${n}:${porta}`)) {
        return responder(403, { erro: 'Endereço não permitido.' });
      }
      if (req.method !== 'GET' && !(req.headers['content-type'] || '').startsWith('application/json')) {
        return responder(415, { erro: 'Pedido fora do formato.' });
      }

      const url = new URL(req.url, 'http://localhost');
      const rota = `${req.method} ${url.pathname}`;

      if (endereco) {
        const chave = celular.ativo && celular.chaveValida(req.headers.cookie);
        if (rota === 'POST /entrar' && celular.ativo) {
          const nova = celular.entrar((await lerCorpo(req)).codigo);
          res.setHeader('Set-Cookie', celular.cookie(nova));
          return responder(200, {});
        }
        if (!chave) {
          if (rota !== 'GET /') return responder(401, { erro: 'Este celular precisa entrar de novo.' });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(fs.readFileSync(path.join(__dirname, 'publico', 'entrar.html')));
        }
        if (rota === 'GET /') res.setHeader('Set-Cookie', celular.cookie(chave)); // renova o prazo
      } else if (rede && url.pathname.startsWith('/api/celular')) {
        // só o computador liga, desliga e vê o código
        if (rota === 'POST /api/celular') { celular.ligar((await lerCorpo(req)).ativo); await rede.sincronizar(); }
        else if (rota === 'POST /api/celular/codigo') celular.novoCodigo();
        else if (rota === 'DELETE /api/celular/aparelhos') celular.esquecerAparelhos();
        else if (rota !== 'GET /api/celular') return responder(404, { erro: 'Nada neste endereço.' });
        return responder(200, rede.situacao());
      }

      if (req.method === 'GET' && Object.hasOwn(ARQUIVOS, url.pathname)) {
        const [nome, tipo] = ARQUIVOS[url.pathname];
        res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache' });
        return res.end(fs.readFileSync(path.join(__dirname, 'publico', nome)));
      }
      if (rota === 'GET /api/versao') return responder(200, {});
      if (rota === 'GET /api/dia') return responder(200, banco.dia(url.searchParams.get('data')));
      if (rota === 'GET /api/periodo') {
        return responder(200, banco.periodo(url.searchParams.get('de'), url.searchParams.get('ate')));
      }
      if (rota === 'GET /api/semana') return responder(200, banco.daSemana(url.searchParams.get('data')));
      if (rota === 'POST /api/semana') return responder(201, banco.criarDaSemana(await lerCorpo(req)));
      if (rota === 'GET /api/ano') return responder(200, banco.doAno(url.searchParams.get('ano')));
      if (rota === 'POST /api/ano') return responder(201, banco.criarDoAno(await lerCorpo(req)));
      if (rota === 'GET /api/mes') return responder(200, banco.mes(url.searchParams.get('mes')));
      if (rota === 'GET /api/rotinas') return responder(200, banco.rotinas());
      if (rota === 'POST /api/rotinas') return responder(201, banco.criarRotina(await lerCorpo(req)));
      if (rota === 'GET /api/metas') return responder(200, banco.metas());
      if (rota === 'POST /api/metas') return responder(201, banco.criarMeta(await lerCorpo(req)));
      if (rota === 'POST /api/hoje') return responder(200, banco.gerarHoje());
      if (rota === 'POST /api/tarefas') return responder(201, banco.criarTarefa(await lerCorpo(req)));

      const umaRotina = /^\/api\/rotinas\/(\d+)(\/dia)?$/.exec(url.pathname);
      if (umaRotina && req.method === 'PUT') {
        const id = Number(umaRotina[1]);
        const corpo = await lerCorpo(req);
        return responder(200, umaRotina[2] ? banco.ligarDia(id, corpo) : banco.mudarRotina(id, corpo));
      }

      const daSemana = /^\/api\/semana\/(\d+)$/.exec(url.pathname);
      if (daSemana && req.method === 'PUT') {
        return responder(200, banco.marcarDaSemana(Number(daSemana[1]), (await lerCorpo(req)).feita));
      }
      if (daSemana && req.method === 'DELETE') { banco.apagarDaSemana(Number(daSemana[1])); return responder(200, {}); }

      if (rota === 'POST /api/topicos') return responder(201, banco.criarTopico(await lerCorpo(req)));
      const topico = /^\/api\/topicos\/(\d+)$/.exec(url.pathname);
      if (topico && req.method === 'PUT') {
        return responder(200, banco.renomearTopico(Number(topico[1]), (await lerCorpo(req)).nome));
      }
      if (topico && req.method === 'DELETE') { banco.apagarTopico(Number(topico[1])); return responder(200, {}); }

      const frase = /^\/api\/(semana|ano)\/(\d+)\/detalhes$/.exec(url.pathname);
      if (frase && req.method === 'PUT') {
        const corpo = await lerCorpo(req);
        const id = Number(frase[2]);
        return responder(200, frase[1] === 'ano' ? banco.detalharDoAno(id, corpo) : banco.detalharDaSemana(id, corpo));
      }

      const doAno = /^\/api\/ano\/(\d+)$/.exec(url.pathname);
      if (doAno && req.method === 'PUT') {
        return responder(200, banco.marcarDoAno(Number(doAno[1]), (await lerCorpo(req)).feita));
      }
      if (doAno && req.method === 'DELETE') { banco.apagarDoAno(Number(doAno[1])); return responder(200, {}); }

      const umaMeta = /^\/api\/metas\/(\d+)\/situacao$/.exec(url.pathname);
      if (umaMeta && req.method === 'PUT') {
        return responder(200, banco.concluirMeta(Number(umaMeta[1]), (await lerCorpo(req)).concluida));
      }

      const umaTarefa = /^\/api\/tarefas\/(\d+)(\/situacao|\/detalhes|\/duracao)?$/.exec(url.pathname);
      if (umaTarefa) {
        const id = Number(umaTarefa[1]);
        if (req.method === 'PUT' && umaTarefa[2]) {
          const corpo = await lerCorpo(req);
          if (umaTarefa[2] === '/detalhes') return responder(200, banco.detalhar(id, corpo));
          if (umaTarefa[2] === '/duracao') return responder(200, banco.esticar(id, corpo.duracao_min));
          return responder(200, banco.marcar(id, corpo.feita));
        }
        if (req.method === 'DELETE' && !umaTarefa[2]) { banco.apagarTarefa(id); return responder(200, {}); }
      }
      responder(404, { erro: 'Nada neste endereço.' });
    } catch (e) {
      if (e instanceof ErroDeUso) return responder(400, { erro: e.message });
      console.error(e);
      responder(500, { erro: 'O Rootine IA não conseguiu gravar. Nada foi alterado.' });
    }
  });
}

function abrirNavegador(url) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
}

if (require.main === module) {
  const opcao = (nome, padrao) => {
    const i = process.argv.indexOf(nome);
    return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao;
  };
  const porta = Number(opcao('--porta', '4310'));
  const arquivo = path.resolve(opcao('--banco', path.join(__dirname, 'dados', 'rotina.db')));
  const abrir = process.argv.includes('--abrir');
  const url = `http://localhost:${porta}`;

  const pasta = path.dirname(arquivo);
  const banco = abrirBanco(arquivo);
  const celular = criarCelular(path.join(pasta, 'celular.json'));
  const deTeste = opcao('--rede', null);
  const rede = criarRede({
    ...(deTeste && { enderecos: () => [deTeste] }),
    celular, porta: porta + 10, novoServidor: (endereco) => criarServidor(banco, { celular, endereco }),
  });
  const guardar = () => {
    try { banco.guardarCopia(path.join(pasta, 'copias')); }
    catch (e) { console.error(`Não deu para guardar a cópia de hoje: ${e.message}`); }
  };

  const servidor = criarServidor(banco, { celular, rede });
  servidor.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    const jaAberto = await fetch(url).then((r) => r.headers.has('x-rotina'), () => false);
    if (jaAberto) {
      console.log(`O Rootine IA já está aberto em ${url}`);
      if (abrir) abrirNavegador(url);
      process.exitCode = 0;
    } else {
      console.error(`A porta ${porta} está ocupada por outro programa. Use: node servidor.js --porta 4320`);
      process.exitCode = 1;
    }
  });
  servidor.listen(porta, '127.0.0.1', () => {
    console.log(`Rootine IA aberto em ${url}`);
    console.log(`Dados em ${arquivo}`);
    guardar();
    setInterval(guardar, 60 * 60_000);
    rede.sincronizar().then(() => {
      for (const e of rede.situacao().enderecos) console.log(`No celular: ${e}`);
    });
    setInterval(rede.sincronizar, 60_000);
    console.log('Feche esta janela para encerrar.');
    if (abrir) abrirNavegador(url);
  });
}

module.exports = { criarServidor };
