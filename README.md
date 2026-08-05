# Ramifica — simulador de Git para a aula

Protótipo em HTML, CSS e JS puros (sem dependências) para ensinar branches,
commits, push/pull e o fluxo de pull requests de forma visual.

## Como usar

Abra o `index.html` no navegador (duplo clique funciona — não precisa de servidor).

A tela tem três painéis:

1. **Seu computador** — o grafo do repositório local, com `HEAD →`, as branches,
   as referências `origin/...` (tracejadas) e, no rodapé, a área de trabalho
   (arquivos modificados e no stage). Passe o mouse sobre um commit para ver a
   mensagem, o autor e os arquivos dele. A chave **"👤 meus commits"** no
   título realça os commits feitos por você e apaga os dos colegas, nos dois
   grafos (preferência salva no navegador); o `git log` também assina os
   commits alheios com "— por Ana".
2. **GitHub · origin** — o grafo do repositório remoto e o painel de
   **Pull requests**, com botões como no site (criar, fazer merge, fechar).
   A barra **"Simular colegas"** faz outra pessoa agir direto no remoto:
   **"✎ commit em"** envia um commit na branch do origin que você escolher
   no seletor ao lado; **"🌱 branch nova"** cria uma branch com nome no
   padrão **git flow** (`feature/…`, `bugfix/…`, `hotfix/…`, `release/…`)
   e já a deixa selecionada para o próximo commit; **"⤳ feature + PR
   mesclado"** faz uma feature inteira com PR aberto e mesclado. A cada
   clique um colega diferente é sorteado (Ana, Bruno, Carla, Diego…), e o nome
   aparece no PR, no tooltip do commit e no terminal. Os commits só chegam ao
   seu computador com `git fetch`/`git pull`, exatamente como na vida real.
   A lista de PRs é minimizável: o ▾ ao lado do título recolhe o painel
   inteiro, e clicar num card recolhe/expande só aquele PR (merged e fechados
   já nascem compactos).
3. **Terminal** (embaixo, largura toda) — os alunos digitam os comandos git.

### Comandos suportados

`editar [arquivo]` (simula uma alteração), `git add <arquivo|.>`,
`git commit -m`/`--message` (commita o que está no stage), `git branch`
(criar/listar/`-d`/`-D`), `git checkout` / `git switch` (com `-b`/`-c`,
`-` para voltar à branch anterior, e checkout de branch que só existe
no origin após um `git fetch`), `git merge`, `git log`, `git status`,
`git push`, `git fetch`, `git pull`, `git cherry-pick <id>`,
`git revert <id>`, `git reset` (sem argumentos ou com arquivo tira do
stage; `--soft`/`--mixed`/`--hard` com id de commit ou `HEAD~n` move a
branch), `git commit --amend`, `git stash` (push/pop/apply/list),
`git diff [--staged]`, `git restore [--staged]`, `git show [id]`,
`git remote -v`, `git worktree` (add/list/remove, com a regra real de
que cada branch só abre em uma worktree), `clear` (ou `cls`) e `help`. Todas as mensagens são em
português, com dicas de qual comando usar em seguida.

A lista completa fica no `help` do terminal (agrupado e em ordem
alfabética) e no botão **?** do canto superior, que abre a mesma
referência numa modal (fecha com Esc ou clicando fora).

O ciclo básico para os alunos: `editar index.html` → `git add .` →
`git commit -m "feat: descrição do que fez"`.

`git merge` de uma branch local **sempre cria um commit de merge** (como
`git merge --no-ff`), para o histórico mostrar cada integração. Já
`git merge origin/...` e `git pull` seguem o git real e fazem
fast-forward quando a branch só está atrás.

As mensagens seguem o **padrão de commits** (Conventional Commits:
`tipo: descrição`, com tipos `feat`, `fix`, `docs`, `style`, `refactor`,
`test`, `chore`). Todos os commits dos cenários e da colega Ana já vêm nesse
formato, e se o aluno commitar fora do padrão o terminal sugere a correção —
sem bloquear.

### Recursos para a aula

- **Cenário** (menu no topo): 9 situações pré-montadas — do projeto em folha
  (cenário 0, sem nenhum commit) ao PR desatualizado porque a main andou
  (cenário 7) e à faxina de branches já mescladas (cenário 8).
- **↩ Desfazer** / **↪ Refazer** desfazem e refazem o último comando ou clique;
  **⟲ Reiniciar** volta o cenário ao início — útil quando a demonstração ao
  vivo sai do trilho.
- **Salvamento automático**: o grafo é salvo no navegador a cada ação; ao
  reabrir a página, a aula continua de onde parou (links com `#cenario=...`
  ignoram o salvamento e sempre carregam a demonstração pedida).
- **✚ Novo** começa um projeto em folha; **⇩ Exportar** baixa o grafo atual
  como JSON e **⇧ Importar** o traz de volta — bom para preparar a aula em
  casa e abrir na sala, ou para receber o grafo de um aluno.
- **Minimizar/maximizar painéis**: cada painel (Seu computador, GitHub,
  Terminal) tem os botões **–** e **⛶** no título. Maximize o GitHub na hora
  do PR, ou minimize o terminal quando for só discutir o grafo; clicar no
  título de um painel minimizado o restaura.
- **Histórico**: seta ↑/↓ no terminal repete comandos.
- **Autocompletar** (ligado por padrão, chave "⇥ autocompletar" no título do
  Terminal, preferência salva no navegador): sugere o resto do comando em
  cinza enquanto se digita — subcomandos do git, nomes de branches no
  `checkout`/`merge`/`branch -d`, arquivos no `git add`, `origin` no push.
  **Tab** aceita a sugestão, como num terminal de verdade.
- **Ctrl/Cmd + J** mostra e esconde o terminal (como no VS Code).
- **Redimensionar arrastando**: os divisores entre os painéis (entre os dois
  grafos, e entre os grafos e o terminal) podem ser arrastados para ajustar
  os tamanhos; o tracinho acende ao passar o mouse.
- **Links prontos para a demonstração**: a URL pode carregar cenário e comandos:

  ```
  index.html#cenario=colega&cmds=git fetch;git status;git pull
  ```

  Chaves de cenário: `vazio`, `inicio`, `feature`, `prontoParaPR`, `prAberto`,
  `colega`, `tresBranches`, `prDesatualizado`, `limpeza`.

### Roteiro sugerido (fluxo completo de PR)

1. Cenário 1 → `git checkout -b feature-login`, depois
   `editar` + `git add .` + `git commit -m "..."` algumas vezes (veja a branch
   nascer no grafo local).
2. `git push` (a branch aparece no painel do GitHub).
3. Botão **Novo pull request** → base `main`, compare `feature-login` → criar.
4. Botão **Fazer merge** (o commit de merge surge no remoto).
5. `git checkout main` + `git pull` (o merge chega ao computador do aluno).

## Exercícios prontos

A pasta [`exercicios/`](exercicios/) tem uma série progressiva de 13 exercícios
em arquivo `.json`: o aluno clica em **⇧ Importar**, escolhe o arquivo e o
enunciado aparece no terminal (o comando `exercicio` mostra de novo a qualquer
momento). O [`exercicios/README.md`](exercicios/README.md) é o guia do
professor, com gabarito e pontos de observação de cada um. A série: 1–3 ciclo
local (commit, stage, branch), 4–6 GitHub (PR, fetch/pull, push rejeitado),
7–9 merges e o fluxo completo, 10–13 avançados (vários PRs, o pull "por
dentro", sincronizar a feature com a main e leitura de grafo).

## Estrutura do código

| Arquivo | Papel |
|---|---|
| `js/repo.js` | Motor git: commits, branches, merge, push/fetch/pull, PRs (lógica pura) |
| `js/commands.js` | Interpreta o que foi digitado e gera as respostas em português |
| `js/graph.js` | Desenha cada repositório como grafo SVG (colunas = branches) |
| `js/scenarios.js` | Cenários pré-montados |
| `js/app.js` | Interface: terminal, painel de PRs, desfazer, histórico, cenários |

Simplificações intencionais do protótipo: os arquivos não têm conteúdo de
verdade (logo, não há conflitos de merge) e o único remoto é o `origin`.
`rebase`, `reset`, `stash` e `cherry-pick` respondem com um aviso amigável.
