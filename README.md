# Rootine IA

App de rotina para organizar o dia e a semana, em português do Brasil. Roda no seu computador, sem conta e sem mensalidade, e também abre no celular pela rede de casa.

O visual é inspirado no Notion Calendar. O projeto não tem ligação com o Notion.

## O que faz

- **Calendário:** semana, 3 dias ou um dia, com as horas. Clique em um horário para anotar e puxe a borda do bloco para mudar a duração.
- **Lista:** as tarefas da semana em tabela, com busca, filtros e ordem por importância.
- **Minha semana:** compromissos e metas da semana, sem dia marcado.
- **Metas do ano:** uma lista para cada ano, separada por tópicos, com check e conta.
- **Check:** risca a frase, guarda a hora em que foi feita e atualiza a conta ("3 de 8"). Dá para desfazer.
- **Rotinas:** o que se repete em certos dias. Um botão gera as tarefas de hoje, sem duplicar.
- **Metas:** ligue tarefas a uma meta e veja quantas foram feitas. Só você conclui a meta.
- **Cores e importância:** 8 cores, mais as marcas Importante, Muito importante e Urgente.
- **Modo claro e escuro.**
- **Lembrete:** avisa no minuto da tarefa, só com a página aberta.
- **Cópia diária:** guarda as 30 mais recentes em `dados/copias`.

## Como usar

Você precisa do [Node.js](https://nodejs.org). O projeto foi feito e testado no Node 26, no Windows 11. Não há nada mais para instalar.

No Windows, dê dois cliques em `Rootine IA.cmd`. Ou, no terminal:

```
node servidor.js
```

Depois, abra `http://localhost:4310` no navegador.

## No celular

1. No computador, clique em **Usar no celular** e em **Ligar acesso**.
2. Com o celular na mesma rede, abra o endereço mostrado.
3. Digite o código de 6 números.

O computador precisa estar ligado, com o aplicativo aberto. O acesso começa desligado e usa HTTP, sem criptografia: ligue só em uma rede de confiança.

## Seus dados

Tudo fica na pasta `dados`, no seu computador. Ela está no `.gitignore` e não deve ser publicada.

## Feito com

- HTML, CSS e JavaScript, sem bibliotecas externas
- Node.js, no servidor local
- SQLite, no banco de dados

## Testes

```
node --test
```

## Licença

[MIT](LICENSE): pode usar, copiar e modificar, mantendo o aviso de autoria.
