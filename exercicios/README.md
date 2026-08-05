# Exercícios do Ramifica — guia do professor

Cada arquivo `.json` desta pasta é um exercício pronto: o aluno abre o
`index.html`, clica em **⇧ Importar**, escolhe o arquivo e o enunciado aparece
no terminal (e pode ser revisto a qualquer momento com o comando `exercicio`).

A série é progressiva: 1 a 3 cobrem o ciclo local, 4 a 6 o trabalho com o
GitHub, 7 a 9 merges e o fluxo completo, e 10 a 13 são avançados — vários PRs,
o pull "por dentro", sincronizar a feature com a main e leitura de grafo.
Sugestão: um exercício por dupla, com o professor circulando — o botão
↩ Desfazer salva qualquer aluno perdido.

---

## 1 · O primeiro commit

**Arquivo:** `ex01-primeiro-commit.json`

**Objetivo:** Registrar a primeira versão do projeto e publicá-la no GitHub.

**Tarefas:**

1. Veja a situação do projeto com git status.
2. Leve o arquivo alterado para o stage com git add.
3. Faça o commit com mensagem no padrão (ex.: chore: início do projeto).
4. Publique no GitHub com git push.
5. Confira no grafo: o commit deve aparecer nos dois painéis.

*Dica dada ao aluno:* o ciclo é sempre: editar → git add → git commit → git push.

**O que observar:** O aluno entende o caminho arquivo → stage → commit → push e vê o commit aparecer no GitHub.

**Gabarito:**

```
git status
git add .
git commit -m "chore: início do projeto"
git push
```

---

## 2 · Um commit por assunto

**Arquivo:** `ex02-um-commit-por-assunto.json`

**Objetivo:** Dois arquivos mudaram por motivos diferentes — cada um merece o próprio commit.

**Tarefas:**

1. Veja os dois arquivos alterados com git status.
2. Adicione SÓ o menu.css e commite (style: ...).
3. Depois adicione o app.js e commite (feat: ...).
4. Envie os dois commits de uma vez com git push.

*Dica dada ao aluno:* git add <arquivo> escolhe o que entra no próximo commit.

**O que observar:** Commits pequenos e focados; o push envia vários commits juntos.

**Gabarito:**

```
git status
git add menu.css
git commit -m "style: melhora o espaçamento do menu"
git add app.js
git commit -m "feat: valida o formulário de contato"
git push
```

---

## 3 · A primeira branch

**Arquivo:** `ex03-primeira-branch.json`

**Objetivo:** Trabalhar numa novidade sem mexer na main.

**Tarefas:**

1. Crie e entre na branch feature-contato (git checkout -b).
2. Faça 2 commits nela (use editar + git add + git commit).
3. Volte para a main e rode git log: cadê seus commits?
4. Volte para a feature-contato e confira o git log de novo.

*Dica dada ao aluno:* repare no grafo: a branch nova ganha uma coluna e uma cor próprias.

**O que observar:** A main não muda enquanto se trabalha na branch; o HEAD → indica onde você está.

**Gabarito:**

```
git checkout -b feature-contato
editar contato.html
git add .
git commit -m "feat: cria a página de contato"
editar contato.css
git add .
git commit -m "style: estiliza a página de contato"
git checkout main
git log
git checkout feature-contato
git log
```

---

## 4 · O fluxo completo do pull request

**Arquivo:** `ex04-pull-request-completo.json`

**Objetivo:** Levar a feature-login até a main do jeito profissional: com PR.

**Tarefas:**

1. Publique a branch feature-login com git push.
2. No painel GitHub, abra um PR (base main ← compare feature-login).
3. Faça o merge do PR pelo painel.
4. Volte para a main e traga o resultado com git pull.
5. Apague a branch que já cumpriu o papel: git branch -d feature-login.

*Dica dada ao aluno:* o merge acontece no GitHub — o git pull traz o resultado para o seu computador.

**O que observar:** PR é o ritual de revisão; o commit de merge nasce no remoto e chega via pull.

**Gabarito:**

```
git push
(painel GitHub: Novo pull request — base main ← compare feature-login — Criar)
(painel GitHub: botão "Fazer merge" no PR aberto)
git checkout main
git pull
git branch -d feature-login
```

---

## 5 · Chegaram novidades do colega

**Arquivo:** `ex05-novidades-do-colega.json`

**Objetivo:** O Bruno enviou um commit para o GitHub — traga-o para o seu computador.

**Tarefas:**

1. Rode git status. Tudo parece em dia... será?
2. Rode git fetch e depois git status de novo. O que mudou?
3. Traga o commit do Bruno com git pull.
4. Confira com git log quem fez o quê.

*Dica dada ao aluno:* fetch só baixa a informação; pull baixa E mescla na sua branch.

**O que observar:** O computador só sabe do origin o que o último fetch trouxe — diferença entre fetch e pull.

**Gabarito:**

```
git status
git fetch
git status
git pull
git log
```

---

## 6 · O push rejeitado

**Arquivo:** `ex06-push-rejeitado.json`

**Objetivo:** Você e a Ana commitaram ao mesmo tempo — resolva o conflito de histórias.

**Tarefas:**

1. Tente enviar seu commit com git push. Leia o erro com calma.
2. Traga o trabalho da Ana com git pull (vai nascer um commit de merge).
3. Agora sim: git push.
4. Olhe o losango no grafo: as duas histórias se juntaram.

*Dica dada ao aluno:* o git nunca apaga trabalho dos outros — por isso o push é rejeitado.

**O que observar:** Rejeição de push como proteção; o merge do pull junta as duas linhas.

**Gabarito:**

```
git push   # este comando FALHA de propósito — leia o erro
git pull
git push
```

---

## 7 · O commit de merge

**Arquivo:** `ex07-fast-forward-vs-merge.json`

**Objetivo:** Entender o commit de merge e seus dois pais — e onde o fast-forward ainda aparece.

**Tarefas:**

1. Na main, rode git merge ajuste-rapido. Mesmo com a main parada, nasceu um commit de merge — aqui todo merge de branch é assim (--no-ff).
2. Rode git merge feature-galeria e compare no grafo: mais um commit com dois pais.
3. Explique com suas palavras: o que os dois pais de um commit de merge contam sobre a história?
4. Faça a faxina (git branch -d) e publique a main com git push.

*Dica dada ao aluno:* passe o mouse num commit de merge para ver os dois pais. O fast-forward ainda existe: é o que o git pull faz quando sua branch só está atrás.

**O que observar:** no simulador, merge de branch local sempre registra um commit com dois pais (como `git merge --no-ff`); o fast-forward aparece no `git pull` e no `git merge origin/...`, quando a branch só está atrás.

**Gabarito:**

```
git merge ajuste-rapido
git merge feature-galeria
git branch -d ajuste-rapido
git branch -d feature-galeria
git push
```

---

## 8 · Faxina de branches

**Arquivo:** `ex08-faxina-de-branches.json`

**Objetivo:** O projeto acumulou branches — descubra quais podem ser apagadas com segurança.

**Tarefas:**

1. Liste as branches com git branch e olhe o grafo.
2. Apague as que já foram mescladas com git branch -d.
3. Tente apagar a experimento com -d. Por que o git recusou?
4. Decida: mesclar a experimento ou forçar com git branch -D?

*Dica dada ao aluno:* o -d minúsculo é o seguro: só apaga o que já está na main.

**O que observar:** branch -d protege trabalho não mesclado; -D é decisão consciente de descartar.

**Gabarito:**

```
git branch
git branch -d feature-antiga
git branch -d fix-velho
git branch -d experimento   # este comando FALHA de propósito — leia o erro
git branch -D experimento
```

---

## 9 · Desafio final: o dia a dia de verdade

**Arquivo:** `ex09-desafio-final.json`

**Objetivo:** Seu PR está aberto, mas a main do GitHub andou com o PR da Ana. Termine o trabalho.

**Tarefas:**

1. Rode git fetch e git status para entender a situação.
2. Faça o merge do SEU pull request no painel do GitHub.
3. Volte para a main e traga tudo com git pull (o seu merge e o da Ana).
4. Apague a branch feature-login e confira o grafo final.
5. Bônus: explique o caminho de cada commit até chegar na sua main.

*Dica dada ao aluno:* use a chave "👤 meus commits" para separar o que é seu do que é da Ana.

**O que observar:** Integra tudo: fetch/status, PR, merges paralelos, pull e faxina.

**Gabarito:**

```
git fetch
git status
(painel GitHub: botão "Fazer merge" no PR aberto)
git checkout main
git pull
git branch -d feature-login
```

---

## 10 · Dois PRs em sequência

**Arquivo:** `ex10-dois-prs-em-sequencia.json`

**Objetivo:** Duas frentes prontas: leve as duas para a main, uma de cada vez, via PR.

**Tarefas:**

1. A fix-header já está no GitHub. Publique também a feature-carrinho (git push origin feature-carrinho).
2. Abra e mescle o PR da fix-header (base main ← compare fix-header).
3. Abra e mescle o PR da feature-carrinho — repare que a main de base já andou.
4. Traga tudo com git pull e faça a faxina das duas branches.

*Dica dada ao aluno:* dá para fazer push de uma branch sem estar nela: git push origin <nome>.

**O que observar:** Vários PRs convivem; o segundo merge parte de uma main que já recebeu o primeiro.

**Gabarito:**

```
git push origin feature-carrinho
(painel GitHub: Novo pull request — base main ← compare fix-header — Criar)
(painel GitHub: botão "Fazer merge" no PR aberto)
(painel GitHub: Novo pull request — base main ← compare feature-carrinho — Criar)
(painel GitHub: botão "Fazer merge" no PR aberto)
git pull
git branch -d fix-header
git branch -d feature-carrinho
```

---

## 11 · O pull por dentro: fetch + merge

**Arquivo:** `ex11-pull-por-dentro.json`

**Objetivo:** Fazer "na mão" o que o git pull faz por você.

**Tarefas:**

1. O Léo commitou no GitHub. Rode git fetch e observe a etiqueta origin/main no grafo.
2. Rode git status: sua branch está atrás.
3. Em vez de pull, mescle a referência remota você mesmo: git merge origin/main.
4. Rode git status de novo e explique: o que o git pull faz, afinal?

*Dica dada ao aluno:* origin/main é só um marcador do que o fetch viu por último no GitHub.

**O que observar:** Desmistifica o pull: é exatamente fetch + merge da referência origin/*.

**Gabarito:**

```
git fetch
git status
git merge origin/main
git status
git log
```

---

## 12 · Atualize sua feature antes do PR

**Arquivo:** `ex12-atualize-sua-feature.json`

**Objetivo:** A main do GitHub andou enquanto você trabalhava — atualize sua branch antes de abrir o PR.

**Tarefas:**

1. Você está na feature-perfil. Atualize a main local: git checkout main e git pull.
2. Volte para a feature-perfil e traga a main para ela: git merge main.
3. Publique a branch com git push e abra o PR (base main ← compare feature-perfil).
4. Mescle o PR, volte para a main, git pull e apague a branch.

*Dica dada ao aluno:* uma feature atualizada com a main gera um PR sem sustos para quem revisa.

**O que observar:** O hábito profissional de sincronizar a feature com a main antes do PR.

**Gabarito:**

```
git checkout main
git pull
git checkout feature-perfil
git merge main
git push
(painel GitHub: Novo pull request — base main ← compare feature-perfil — Criar)
(painel GitHub: botão "Fazer merge" no PR aberto)
git checkout main
git pull
git branch -d feature-perfil
```

---

## 13 · Detetive do grafo

**Arquivo:** `ex13-detetive-do-grafo.json`

**Objetivo:** Nada de commitar: este exercício é de LER o grafo e contar a história do projeto.

**Tarefas:**

1. Quantos commits de merge existem? Como você os reconhece no grafo?
2. Quais commits não são seus? Quem os fez? (passe o mouse ou use git log)
3. Qual branch ainda não entrou na main? Prove com git branch -d.
4. A etiqueta tracejada origin/main está em dia com a main? Como saber sem olhar o GitHub?
5. Conte a história: em que ordem essas coisas aconteceram?

*Dica dada ao aluno:* ligue a chave "👤 meus commits" e passe o mouse nos commits — o autor aparece.

**O que observar:** Leitura de grafo: merges, autoria, branch não mesclada e o papel do origin/main.

**Gabarito:**

```
git log
git branch
git status
git branch -d experimento   # este comando FALHA de propósito — leia o erro
```

---
