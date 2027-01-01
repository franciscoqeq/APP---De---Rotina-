// Banco do Rootine IA. Seis tabelas: rotina, tarefa, meta, da_semana, do_ano e topico_do_ano.
// O que foi marcado fica na própria tarefa (situacao e feita_em).
// Nenhum dia é gravado: a data só existe na tarefa que alguém escreveu.
'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const TABELAS = `
CREATE TABLE meta (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  nome         TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  prazo        TEXT CHECK (prazo IS NULL OR prazo IS date(prazo)),
  concluida_em TEXT,
  amostra      INTEGER NOT NULL DEFAULT 0 CHECK (amostra IN (0, 1))
);

CREATE TABLE rotina (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  texto       TEXT NOT NULL CHECK (length(trim(texto)) > 0),
  hora        TEXT NOT NULL CHECK (hora IS strftime('%H:%M', hora)),
  duracao_min INTEGER CHECK (duracao_min IS NULL OR duracao_min > 0),
  -- sete posições, de domingo a sábado: 1 vale, 0 não vale
  dias        TEXT NOT NULL CHECK (dias GLOB '[01][01][01][01][01][01][01]'),
  amostra     INTEGER NOT NULL DEFAULT 0 CHECK (amostra IN (0, 1))
);

-- texto e hora são copiados da rotina, não lidos dela:
-- mudar a rotina não mexe no dia que já passou.
CREATE TABLE tarefa (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  data      TEXT NOT NULL CHECK (data IS date(data)),
  hora      TEXT CHECK (hora IS NULL OR hora IS strftime('%H:%M', hora)),
  texto     TEXT NOT NULL CHECK (length(trim(texto)) > 0),
  situacao  TEXT NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'feita')),
  feita_em  TEXT,
  meta_id   INTEGER REFERENCES meta (id),
  rotina_id INTEGER REFERENCES rotina (id),
  amostra   INTEGER NOT NULL DEFAULT 0 CHECK (amostra IN (0, 1)),
  CHECK ((situacao = 'feita') = (feita_em IS NOT NULL))
);

CREATE INDEX tarefa_por_data ON tarefa (data);
-- uma rotina gera no máximo uma tarefa por dia
CREATE UNIQUE INDEX tarefa_unica_da_rotina ON tarefa (rotina_id, data)
  WHERE rotina_id IS NOT NULL;
`;

const CORES = ['cinza', 'azul', 'verde', 'amarelo', 'laranja', 'vermelho', 'roxo', 'rosa'];

class ErroDeUso extends Error {}

const dois = (n) => String(n).padStart(2, '0');
const dataLocal = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const horaLocal = (d) => `${dois(d.getHours())}:${dois(d.getMinutes())}`;
const momentoLocal = (d) => `${dataLocal(d)}T${horaLocal(d)}`;

function validarData(data) {
  // do ano 1 ao 9999
  if (/^\d{4}-\d{2}-\d{2}$/.test(data ?? '') && data >= '0001') {
    const d = new Date(`${data}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data) return data;
  }
  throw new ErroDeUso('Essa data não existe.');
}

function validarHora(hora) {
  if (hora === undefined || hora === null || hora === '') return null;
  if (typeof hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return hora;
  throw new ErroDeUso('Essa hora não existe. Use de 00:00 a 23:59 ou deixe em branco.');
}

function validarTexto(texto, oQue = 'tarefa') {
  const limpo = typeof texto === 'string' ? texto.trim() : '';
  if (!limpo) throw new ErroDeUso(`Escreva a ${oQue} antes de gravar.`);
  if (limpo.length > 200) throw new ErroDeUso(`A ${oQue} passou de 200 letras. Encurte o texto.`);
  return limpo;
}

function validarHoraDaRotina(hora) {
  const h = validarHora(hora);
  if (h === null) throw new ErroDeUso('Toda rotina tem hora. Preencha a hora.');
  return h;
}

function validarDuracao(min) {
  if (min === undefined || min === null || min === '') return null;
  const n = Number(min);
  if (Number.isInteger(n) && n >= 1 && n <= 1440) return n;
  throw new ErroDeUso('A duração vai de 1 a 1440 minutos, ou fica em branco.');
}

// O caderno nasce vazio. A amostra só entra nos testes, com { amostra: true }.
function abrirBanco(arquivo, agora = () => new Date(), { amostra = false } = {}) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  const inicio = Date.now();
  db.exec('PRAGMA foreign_keys = ON');

  function emTransacao(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  function gravarAmostra() {
    const d = agora();
    const hoje = dataLocal(d);
    const rotina = db.prepare('INSERT INTO rotina (texto, hora, dias, amostra) VALUES (?, ?, ?, 1)');
    rotina.run('Caminhar', '07:00', '0111110');
    rotina.run('Estudar', '19:00', '0010100');
    rotina.run('Mercado', '10:00', '0000001');

    // A marca da amostra nunca fica no futuro.
    const marcada = [`${hoje}T08:41`, momentoLocal(d)].sort()[0];
    const tarefa = db.prepare(
      'INSERT INTO tarefa (data, hora, texto, situacao, feita_em, amostra) VALUES (?, ?, ?, ?, ?, 1)');
    tarefa.run(hoje, '15:00', 'Separar os documentos', 'pendente', null);
    tarefa.run(hoje, '08:30', 'Regar as plantas', 'feita', marcada);
  }

  const versao = () => db.prepare('PRAGMA user_version').get().user_version;
  // versão 1 = tabelas criadas
  if (versao() === 0) {
    emTransacao(() => {
      db.exec(TABELAS);
      if (amostra) gravarAmostra();
      db.exec('PRAGMA user_version = 1');
    });
  }
  // versão 2 = importância: 0 normal, 1 importante, 2 muito importante
  if (versao() === 1) {
    emTransacao(() => {
      db.exec(`ALTER TABLE tarefa ADD COLUMN importancia INTEGER NOT NULL DEFAULT 0
               CHECK (importancia IN (0, 1, 2))`);
      db.exec('PRAGMA user_version = 2');
    });
  }
  // versão 3 = duração (o tamanho do bloco; vazia: sem hora de fim), cor escolhida
  // e o que é da semana, sem dia. `semana` é sempre o domingo dela.
  if (versao() === 2) {
    emTransacao(() => {
      db.exec(`ALTER TABLE tarefa ADD COLUMN duracao_min INTEGER
               CHECK (duracao_min IS NULL OR duracao_min BETWEEN 1 AND 1440)`);
      db.exec(`ALTER TABLE tarefa ADD COLUMN cor TEXT CHECK (cor IS NULL OR cor IN (${CORES.map((c) => `'${c}'`)}))`);
      db.exec(`CREATE TABLE da_semana (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        semana   TEXT NOT NULL CHECK (semana IS date(semana) AND strftime('%w', semana) = '0'),
        tipo     TEXT NOT NULL CHECK (tipo IN ('compromisso', 'meta')),
        texto    TEXT NOT NULL CHECK (length(trim(texto)) > 0),
        feita_em TEXT
      )`);
      db.exec('CREATE INDEX da_semana_por_semana ON da_semana (semana)');
      db.exec('PRAGMA user_version = 3');
    });
  }
  // versão 4 = metas do ano, nível urgente (3), e cor e importância também nas frases
  // da semana e do ano
  if (versao() === 3) {
    emTransacao(() => {
      db.exec(`CREATE TABLE do_ano (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        ano      INTEGER NOT NULL CHECK (ano BETWEEN 1 AND 9999),
        texto    TEXT NOT NULL CHECK (length(trim(texto)) > 0),
        feita_em TEXT
      )`);
      db.exec('CREATE INDEX do_ano_por_ano ON do_ano (ano)');
      const NIVEL = 'INTEGER NOT NULL DEFAULT 0 CHECK (nivel IN (0, 1, 2, 3))';
      const COR = `TEXT CHECK (cor IS NULL OR cor IN (${CORES.map((c) => `'${c}'`)}))`;
      // troca a coluna antiga, que só aceitava até 2, levando os valores
      db.exec(`ALTER TABLE tarefa ADD COLUMN nivel ${NIVEL};
               UPDATE tarefa SET nivel = importancia;
               ALTER TABLE tarefa DROP COLUMN importancia;
               ALTER TABLE tarefa RENAME COLUMN nivel TO importancia`);
      for (const tabela of ['da_semana', 'do_ano']) {
        db.exec(`ALTER TABLE ${tabela} ADD COLUMN nivel ${NIVEL};
                 ALTER TABLE ${tabela} RENAME COLUMN nivel TO importancia;
                 ALTER TABLE ${tabela} ADD COLUMN cor ${COR}`);
      }
      db.exec('PRAGMA user_version = 4');
    });
  }
  // versão 5 = tópicos das metas do ano
  if (versao() === 4) {
    emTransacao(() => {
      db.exec(`CREATE TABLE topico_do_ano (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        ano  INTEGER NOT NULL CHECK (ano BETWEEN 1 AND 9999),
        nome TEXT NOT NULL CHECK (length(trim(nome)) > 0)
      )`);
      db.exec('ALTER TABLE do_ano ADD COLUMN topico_id INTEGER REFERENCES topico_do_ano (id)');
      db.exec('PRAGMA user_version = 5');
    });
  }

  const buscar = (id) => {
    const t = db.prepare('SELECT * FROM tarefa WHERE id = ?').get(id);
    if (!t) throw new ErroDeUso('Essa tarefa não existe mais.');
    return t;
  };

  const buscarRotina = (id) => {
    const r = db.prepare('SELECT * FROM rotina WHERE id = ?').get(id);
    if (!r) throw new ErroDeUso('Essa rotina não existe mais.');
    return r;
  };

  const buscarMeta = (id) => {
    const m = db.prepare('SELECT * FROM meta WHERE id = ?').get(id);
    if (!m) throw new ErroDeUso('Essa meta não existe.');
    return m;
  };
  function validarMeta(id) {
    if (id === undefined || id === null || id === '') return null;
    return buscarMeta(Number.isInteger(Number(id)) ? Number(id) : 0).id;
  }

  function validarImportancia(n) {
    if (n === undefined || n === null || n === '') return 0;
    if ([0, 1, 2, 3].includes(Number(n))) return Number(n);
    throw new ErroDeUso('Escolha normal, importante, muito importante ou urgente.');
  }

  function validarCor(cor) {
    if (cor === undefined || cor === null || cor === '') return null;
    if (CORES.includes(cor)) return cor;
    throw new ErroDeUso('Escolha uma das cores da lista.');
  }
  function domingoDe(data) {
    const d = new Date(`${validarData(data)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return validarData(d.toISOString().slice(0, 10));
  }
  function validarAno(ano) {
    const n = Number(ano);
    if (Number.isInteger(n) && n >= 1 && n <= 9999) return n;
    throw new ErroDeUso('Escreva um ano de 1 a 9999.');
  }
  const buscarDoAno = (id) => {
    const i = db.prepare('SELECT * FROM do_ano WHERE id = ?').get(id);
    if (!i) throw new ErroDeUso('Essa meta não existe mais.');
    return i;
  };
  const buscarTopico = (id) => {
    const t = db.prepare('SELECT * FROM topico_do_ano WHERE id = ?').get(id);
    if (!t) throw new ErroDeUso('Esse tópico não existe mais.');
    return t;
  };
  function validarTopico(id, ano) {
    if (id === undefined || id === null || id === '') return null;
    const t = buscarTopico(Number.isInteger(Number(id)) ? Number(id) : 0);
    if (t.ano !== ano) throw new ErroDeUso('Esse tópico é de outro ano.');
    return t.id;
  }
  function validarNomeDoTopico(nome, ano, menos = 0) {
    const limpo = typeof nome === 'string' ? nome.trim() : '';
    if (!limpo) throw new ErroDeUso('Escreva o nome do tópico.');
    if (limpo.length > 80) throw new ErroDeUso('O nome do tópico passou de 80 letras.');
    const iguais = db.prepare('SELECT nome FROM topico_do_ano WHERE ano = ? AND id <> ?').all(ano, menos)
      .some((t) => t.nome.toLowerCase() === limpo.toLowerCase());
    if (iguais) throw new ErroDeUso(`Já existe um tópico “${limpo}” em ${ano}.`);
    return limpo;
  }
  const buscarDaSemana = (id) => {
    const i = db.prepare('SELECT * FROM da_semana WHERE id = ?').get(id);
    if (!i) throw new ErroDeUso('Esse item não existe mais.');
    return i;
  };

  const minutosAteMeiaNoite = (hora) => 1440 - Number(hora.slice(0, 2)) * 60 - Number(hora.slice(3));
  function validarDuracaoDaTarefa(min, hora) {
    const n = validarDuracao(min);
    if (n !== null && hora !== null && n > minutosAteMeiaNoite(hora)) {
      throw new ErroDeUso('A tarefa precisa acabar até a meia-noite.');
    }
    return n;
  }

  return {
    db,

    // Muda a cada gravação. Serve para uma tela saber que a outra gravou algo.
    versaoDosDados: () => `${inicio}-${db.prepare('SELECT total_changes() AS n').get().n}`,

    // Uma cópia por dia, refeita enquanto o dia corre. Guarda as 30 mais novas.
    guardarCopia(pasta, manter = 30) {
      const temAlgo = db.prepare(`SELECT EXISTS (SELECT 1 FROM tarefa) OR EXISTS (SELECT 1 FROM rotina)
                                  OR EXISTS (SELECT 1 FROM meta) OR EXISTS (SELECT 1 FROM da_semana)
                                  OR EXISTS (SELECT 1 FROM do_ano)
                                  OR EXISTS (SELECT 1 FROM topico_do_ano) AS v`).get().v;
      if (!temAlgo) return null;
      fs.mkdirSync(pasta, { recursive: true });
      const destino = path.join(pasta, `rotina-${dataLocal(agora())}.db`);
      fs.rmSync(`${destino}.novo`, { force: true });
      db.prepare('VACUUM INTO ?').run(`${destino}.novo`);
      fs.renameSync(`${destino}.novo`, destino);
      const copias = fs.readdirSync(pasta).filter((n) => /^rotina-\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort();
      for (const velha of copias.slice(0, -manter)) fs.rmSync(path.join(pasta, velha));
      return destino;
    },

    fechar: () => db.close(),

    dia(data) {
      validarData(data);
      return {
        data,
        tarefas: db.prepare(`
          SELECT t.id, t.data, t.hora, t.texto, t.situacao, t.feita_em, t.meta_id, t.rotina_id,
                 t.importancia, t.duracao_min, t.cor, t.amostra, m.nome AS meta_nome
          FROM tarefa t LEFT JOIN meta m ON m.id = t.meta_id
          WHERE t.data = ?
          ORDER BY t.hora IS NULL, t.hora, t.id`).all(data),
        amostra: {
          rotinas: db.prepare('SELECT count(*) AS n FROM rotina WHERE amostra = 1').get().n,
          tarefas: db.prepare('SELECT count(*) AS n FROM tarefa WHERE amostra = 1').get().n,
          dias: db.prepare(
            'SELECT DISTINCT data FROM tarefa WHERE amostra = 1 ORDER BY data').all().map((t) => t.data),
        },
      };
    },

    // Tarefas de vários dias seguidos, para a semana. Só lê.
    periodo(de, ate) {
      validarData(de);
      validarData(ate);
      const dias = (Date.parse(ate) - Date.parse(de)) / 86_400_000 + 1;
      if (dias < 1 || dias > 31) throw new ErroDeUso('Peça de 1 a 31 dias.');
      return { de, ate, tarefas: db.prepare(`
        SELECT t.id, t.data, t.hora, t.texto, t.situacao, t.feita_em, t.meta_id, t.rotina_id,
               t.importancia, t.duracao_min, t.cor, m.nome AS meta_nome
        FROM tarefa t LEFT JOIN meta m ON m.id = t.meta_id
        WHERE t.data BETWEEN ? AND ?
        ORDER BY t.data, t.hora IS NULL, t.hora, t.id`).all(de, ate) };
    },

    // Quantas pendentes há em cada dia do mês. Só lê: dia sem tarefa não aparece.
    mes(mes) {
      validarData(`${mes}-01`);
      const linhas = db.prepare(`
        SELECT data, count(*) AS n FROM tarefa
        WHERE situacao = 'pendente' AND data BETWEEN ? AND ?
        GROUP BY data ORDER BY data`).all(`${mes}-01`, `${mes}-31`);
      return { mes, pendentes: Object.fromEntries(linhas.map((l) => [l.data, l.n])) };
    },

    rotinas() {
      return { rotinas: db.prepare(`
        SELECT id, texto, hora, duracao_min, dias, amostra FROM rotina ORDER BY hora, id`).all() };
    },

    criarRotina({ texto, hora, duracao_min, dias }) {
      const valores = [validarTexto(texto, 'rotina'), validarHoraDaRotina(hora), validarDuracao(duracao_min)];
      if (typeof dias !== 'string' || !/^[01]{7}$/.test(dias) || !dias.includes('1')) {
        throw new ErroDeUso('Escolha pelo menos um dia da semana.');
      }
      const r = db.prepare('INSERT INTO rotina (texto, hora, duracao_min, dias) VALUES (?, ?, ?, ?)')
        .run(...valores, dias);
      return buscarRotina(Number(r.lastInsertRowid));
    },

    // Só mexe na tabela rotina. As tarefas já geradas têm cópia própria do texto e da hora.
    mudarRotina(id, { texto, hora, duracao_min }) {
      buscarRotina(id);
      db.prepare('UPDATE rotina SET texto = ?, hora = ?, duracao_min = ? WHERE id = ?')
        .run(validarTexto(texto, 'rotina'), validarHoraDaRotina(hora), validarDuracao(duracao_min), id);
      return buscarRotina(id);
    },

    // dia: 0 é domingo, 6 é sábado
    ligarDia(id, { dia, ligado }) {
      if (!Number.isInteger(dia) || dia < 0 || dia > 6 || typeof ligado !== 'boolean') {
        throw new ErroDeUso('Esse dia da semana não existe.');
      }
      buscarRotina(id);
      db.prepare('UPDATE rotina SET dias = substr(dias, 1, ?) || ? || substr(dias, ?) WHERE id = ?')
        .run(dia, ligado ? '1' : '0', dia + 2, id);
      return buscarRotina(id);
    },

    // Gera as tarefas de hoje. O índice tarefa_unica_da_rotina impede a segunda
    // cópia, então gerar de novo só acrescenta o que falta.
    gerarHoje() {
      const d = agora();
      const data = dataLocal(d);
      return emTransacao(() => {
        const valem = db.prepare(`
          SELECT id, texto, hora, duracao_min, amostra FROM rotina
          WHERE substr(dias, ?, 1) = '1' ORDER BY hora, id`).all(d.getDay() + 1);
        const inserir = db.prepare(`
          INSERT INTO tarefa (data, hora, texto, rotina_id, amostra, duracao_min) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (rotina_id, data) WHERE rotina_id IS NOT NULL DO NOTHING`);
        let criadas = 0;
        for (const r of valem) {
          const duracao = r.duracao_min && Math.min(r.duracao_min, minutosAteMeiaNoite(r.hora));
          criadas += Number(inserir.run(data, r.hora, r.texto, r.id, r.amostra, duracao).changes);
        }
        return { data, criadas, valem: valem.length };
      });
    },

    // A conta sai das tarefas ligadas, na hora de mostrar. Ela nunca conclui a meta.
    metas() {
      return { metas: db.prepare(`
        SELECT m.id, m.nome, m.prazo, m.concluida_em, m.amostra,
               count(t.id) AS total, count(t.feita_em) AS feitas
        FROM meta m LEFT JOIN tarefa t ON t.meta_id = m.id
        GROUP BY m.id ORDER BY m.prazo IS NULL, m.prazo, m.id`).all() };
    },

    criarMeta({ nome, prazo }) {
      const r = db.prepare('INSERT INTO meta (nome, prazo) VALUES (?, ?)')
        .run(validarTexto(nome, 'meta'), prazo ? validarData(prazo) : null);
      return buscarMeta(Number(r.lastInsertRowid));
    },

    concluirMeta(id, concluida) {
      if (typeof concluida !== 'boolean') throw new ErroDeUso('Diga se a meta está concluída ou não.');
      buscarMeta(id);
      if (concluida) {
        db.prepare('UPDATE meta SET concluida_em = ? WHERE id = ? AND concluida_em IS NULL')
          .run(momentoLocal(agora()), id);
      } else {
        db.prepare('UPDATE meta SET concluida_em = NULL WHERE id = ?').run(id);
      }
      return buscarMeta(id);
    },

    detalhar(id, { meta_id, importancia, duracao_min, cor }) {
      const { hora } = buscar(id);
      db.prepare('UPDATE tarefa SET meta_id = ?, importancia = ?, duracao_min = ?, cor = ? WHERE id = ?')
        .run(validarMeta(meta_id), validarImportancia(importancia), validarDuracaoDaTarefa(duracao_min, hora),
          validarCor(cor), id);
      return buscar(id);
    },

    // Metas do ano: só o texto, o ano e o check.
    doAno(ano) {
      const n = validarAno(ano);
      return {
        ano: n,
        topicos: db.prepare('SELECT id, nome FROM topico_do_ano WHERE ano = ? ORDER BY id').all(n),
        itens: db.prepare(
          'SELECT id, texto, feita_em, importancia, cor, topico_id FROM do_ano WHERE ano = ? ORDER BY id').all(n),
      };
    },
    criarTopico({ ano, nome }) {
      const n = validarAno(ano);
      const r = db.prepare('INSERT INTO topico_do_ano (ano, nome) VALUES (?, ?)').run(n, validarNomeDoTopico(nome, n));
      return buscarTopico(Number(r.lastInsertRowid));
    },
    renomearTopico(id, nome) {
      const { ano } = buscarTopico(id);
      db.prepare('UPDATE topico_do_ano SET nome = ? WHERE id = ?').run(validarNomeDoTopico(nome, ano, id), id);
      return buscarTopico(id);
    },
    // Apagar o tópico nunca apaga as metas: elas ficam sem tópico.
    apagarTopico(id) {
      buscarTopico(id);
      emTransacao(() => {
        db.prepare('UPDATE do_ano SET topico_id = NULL WHERE topico_id = ?').run(id);
        db.prepare('DELETE FROM topico_do_ano WHERE id = ?').run(id);
      });
    },
    criarDoAno({ ano, texto, importancia, cor, topico_id }) {
      const r = db.prepare('INSERT INTO do_ano (ano, texto, importancia, cor, topico_id) VALUES (?, ?, ?, ?, ?)')
        .run(validarAno(ano), validarTexto(texto, 'meta'), validarImportancia(importancia), validarCor(cor),
          validarTopico(topico_id, validarAno(ano)));
      return buscarDoAno(Number(r.lastInsertRowid));
    },
    marcarDoAno(id, feita) {
      if (typeof feita !== 'boolean') throw new ErroDeUso('Diga se está feita ou não.');
      buscarDoAno(id);
      if (feita) {
        db.prepare('UPDATE do_ano SET feita_em = ? WHERE id = ? AND feita_em IS NULL').run(momentoLocal(agora()), id);
      } else {
        db.prepare('UPDATE do_ano SET feita_em = NULL WHERE id = ?').run(id);
      }
      return buscarDoAno(id);
    },
    detalharDoAno(id, { importancia, cor, topico_id }) {
      const { ano } = buscarDoAno(id);
      db.prepare('UPDATE do_ano SET importancia = ?, cor = ?, topico_id = ? WHERE id = ?')
        .run(validarImportancia(importancia), validarCor(cor), validarTopico(topico_id, ano), id);
      return buscarDoAno(id);
    },
    apagarDoAno(id) {
      buscarDoAno(id);
      db.prepare('DELETE FROM do_ano WHERE id = ?').run(id);
    },

    // Compromissos e metas da semana: não têm dia nem hora.
    daSemana(data) {
      const semana = domingoDe(data);
      return { semana, itens: db.prepare(
        'SELECT id, tipo, texto, feita_em, importancia, cor FROM da_semana WHERE semana = ? ORDER BY id').all(semana) };
    },
    criarDaSemana({ data, tipo, texto, importancia, cor }) {
      if (!['compromisso', 'meta'].includes(tipo)) throw new ErroDeUso('Escolha compromisso ou meta.');
      const r = db.prepare('INSERT INTO da_semana (semana, tipo, texto, importancia, cor) VALUES (?, ?, ?, ?, ?)')
        .run(domingoDe(data), tipo, validarTexto(texto, 'frase'), validarImportancia(importancia), validarCor(cor));
      return buscarDaSemana(Number(r.lastInsertRowid));
    },
    marcarDaSemana(id, feita) {
      if (typeof feita !== 'boolean') throw new ErroDeUso('Diga se está feito ou não.');
      buscarDaSemana(id);
      if (feita) {
        db.prepare('UPDATE da_semana SET feita_em = ? WHERE id = ? AND feita_em IS NULL').run(momentoLocal(agora()), id);
      } else {
        db.prepare('UPDATE da_semana SET feita_em = NULL WHERE id = ?').run(id);
      }
      return buscarDaSemana(id);
    },
    detalharDaSemana(id, { importancia, cor }) {
      buscarDaSemana(id);
      db.prepare('UPDATE da_semana SET importancia = ?, cor = ? WHERE id = ?')
        .run(validarImportancia(importancia), validarCor(cor), id);
      return buscarDaSemana(id);
    },
    apagarDaSemana(id) {
      buscarDaSemana(id);
      db.prepare('DELETE FROM da_semana WHERE id = ?').run(id);
    },

    // Esticar o bloco na semana muda só a duração.
    esticar(id, duracao) {
      const { hora } = buscar(id);
      if (hora === null) throw new ErroDeUso('Só dá para esticar uma tarefa com hora.');
      db.prepare('UPDATE tarefa SET duracao_min = ? WHERE id = ?').run(validarDuracaoDaTarefa(duracao, hora), id);
      return buscar(id);
    },

    criarTarefa({ data, hora, texto, meta_id, importancia, cor }) {
      const r = db.prepare('INSERT INTO tarefa (data, hora, texto, meta_id, importancia, cor) VALUES (?, ?, ?, ?, ?, ?)')
        .run(validarData(data), validarHora(hora), validarTexto(texto), validarMeta(meta_id),
          validarImportancia(importancia), validarCor(cor));
      return buscar(Number(r.lastInsertRowid));
    },

    // Marcar de novo o que já está feito mantém a primeira hora.
    marcar(id, feita) {
      if (typeof feita !== 'boolean') throw new ErroDeUso('Diga se a tarefa está feita ou não.');
      buscar(id);
      if (feita) {
        db.prepare(`UPDATE tarefa SET situacao = 'feita', feita_em = ?
                    WHERE id = ? AND situacao = 'pendente'`).run(momentoLocal(agora()), id);
      } else {
        db.prepare(`UPDATE tarefa SET situacao = 'pendente', feita_em = NULL WHERE id = ?`).run(id);
      }
      return buscar(id);
    },

    apagarTarefa(id) {
      buscar(id);
      db.prepare('DELETE FROM tarefa WHERE id = ?').run(id);
    },

    apagarAmostra() {
      emTransacao(() => {
        db.exec('DELETE FROM tarefa WHERE amostra = 1');
        db.exec('DELETE FROM rotina WHERE amostra = 1');
        db.exec('DELETE FROM meta WHERE amostra = 1');
      });
    },
  };
}

module.exports = { abrirBanco, ErroDeUso, dataLocal };
