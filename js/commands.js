'use strict';
/* ============================================================
 * commands.js — interpreta o que o aluno digita no terminal
 * e devolve as linhas de resposta (em português).
 * ============================================================ */

function tokenizar(linha) {
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(linha))) tokens.push(m[1] ?? m[2] ?? m[3]);
  return tokens;
}

/* Cada handler devolve { linhas: [{texto, tipo}], mudou: boolean, limpar?: true }
 * tipo: 'ok' | 'erro' | 'dica' | 'info'                                        */
function executarComando(estado, linhaDigitada) {
  const linhas = [];
  const ok = (t) => linhas.push({ texto: t, tipo: 'ok' });
  const erro = (t) => linhas.push({ texto: t, tipo: 'erro' });
  const dica = (t) => linhas.push({ texto: '  dica: ' + t, tipo: 'dica' });
  const feito = (mudou = true) => ({ linhas, mudou });

  const tokens = tokenizar(linhaDigitada.trim());
  if (!tokens.length) return feito(false);

  const [cmd, ...args] = tokens;

  if (cmd === 'clear' || cmd === 'cls') return { linhas: [], mudou: false, limpar: true };

  /* "editar" simula uma alteração num arquivo do projeto. */
  if (cmd === 'editar') {
    const area = estado.arquivos;
    let nome = tokens[1];
    if (!nome) {
      nome = ARQUIVOS_EXEMPLO.find((a) => !area.modificados.includes(a) && !area.stage.includes(a))
        || `arquivo${area.modificados.length + area.stage.length + 1}.txt`;
    }
    if (area.modificados.includes(nome) || area.stage.includes(nome)) {
      linhas.push({ texto: `'${nome}' já está alterado.`, tipo: 'ok' });
      return { linhas, mudou: false };
    }
    area.modificados.push(nome);
    linhas.push({ texto: `Você editou ${nome} — o git percebeu a mudança.`, tipo: 'ok' });
    linhas.push({ texto: `  dica: git add ${nome} (ou git add .) para levar ao stage.`, tipo: 'dica' });
    return { linhas, mudou: true };
  }
  if (cmd === 'help' || (cmd === 'git' && (args[0] === 'help' || !args.length))) {
    for (const l of TEXTO_AJUDA) linhas.push(l);
    return feito(false);
  }
  if (cmd === 'exercicio') {
    if (!estado.exercicio) {
      linhas.push({ texto: 'nenhum exercício carregado — use ⇧ Importar para abrir um arquivo de exercício.', tipo: 'ok' });
      return feito(false);
    }
    for (const l of formatarExercicio(estado.exercicio)) linhas.push(l);
    return feito(false);
  }

  if (cmd !== 'git') {
    erro(`comando não reconhecido: ${cmd}`);
    dica('este terminal só entende comandos git — digite help para ver a lista.');
    return feito(false);
  }

  const sub = args[0];
  const resto = args.slice(1);
  const local = estado.local;
  const branchAtual = local.head;
  const pontaAtual = local.branches[branchAtual];

  switch (sub) {
    /* ---------------- add ---------------- */
    case 'add': {
      const area = estado.arquivos;
      const alvo = resto[0];
      if (!alvo) {
        erro('diga o que adicionar: git add . (tudo) ou git add <arquivo>');
        return feito(false);
      }
      if (alvo === '.' || alvo === '-A' || alvo === '--all') {
        if (!area.modificados.length) {
          if (area.stage.length) ok('tudo o que estava alterado já está no stage.');
          else {
            erro('não há alterações para adicionar.');
            dica('use editar <arquivo> para simular uma mudança no projeto.');
          }
          return feito(false);
        }
        const quantos = area.modificados.length;
        area.stage.push(...area.modificados);
        area.modificados = [];
        ok(`${quantos} arquivo(s) adicionados ao stage: ${area.stage.join(', ')}`);
        dica('agora é só git commit -m "mensagem"');
        return feito();
      }
      if (area.stage.includes(alvo)) { ok(`'${alvo}' já está no stage.`); return feito(false); }
      const i = area.modificados.indexOf(alvo);
      if (i === -1) {
        erro(`'${alvo}' não tem alterações.`);
        dica(`use editar ${alvo} para simular uma mudança, ou git status para ver o que existe.`);
        return feito(false);
      }
      area.modificados.splice(i, 1);
      area.stage.push(alvo);
      ok(`'${alvo}' adicionado ao stage.`);
      return feito();
    }

    /* ---------------- commit ---------------- */
    case 'commit': {
      const area = estado.arquivos;
      if (!area.stage.length) {
        erro('não há nada no stage para commitar.');
        if (area.modificados.length) {
          dica(`há alterações fora do stage (${area.modificados.join(', ')}) — use git add . primeiro.`);
        } else {
          dica('use editar <arquivo> para simular uma mudança e git add . para levar ao stage.');
        }
        return feito(false);
      }
      const iM = resto.findIndex((t) => t === '-m' || t === '--message' || t.startsWith('--message='));
      const msgInline = iM !== -1 && resto[iM].startsWith('--message=');
      const partes = msgInline
        ? [resto[iM].slice('--message='.length), ...resto.slice(iM + 1)]
        : resto.slice(iM + 1);
      let msg = partes.join(' ');
      if (msgInline) msg = msg.replace(/^["']/, '').replace(/["']$/, '');
      if (iM === -1 || !msg.trim()) {
        erro('informe a mensagem do commit.');
        dica('git commit -m "tipo: o que você fez" — ex.: git commit -m "feat: cria a tela de login"');
        dica('--message é o nome longo de -m: git commit --message "mensagem"');
        return feito(false);
      }
      const arquivosDoCommit = area.stage.slice();
      area.stage = [];
      const id = commitar(estado, msg, arquivosDoCommit);
      ok(`[${branchAtual} ${id}] ${msg}`);
      ok(`  ${arquivosDoCommit.length} arquivo(s): ${arquivosDoCommit.join(', ')}`);
      if (partes.length > 1 && !/["']/.test(linhaDigitada)) {
        dica(`no git de verdade a mensagem precisa de aspas: git commit -m "${msg}"`);
      }
      if (!PADRAO_COMMIT.test(msg)) {
        dica(`que tal seguir o padrão de commits? ex.: git commit -m "feat: ${msg}"`);
        dica('tipos: feat, fix, docs, style, refactor, test, chore');
      }
      return feito();
    }

    /* ---------------- branch ---------------- */
    case 'branch': {
      if (!resto.length) {
        for (const nome of Object.keys(local.branches).sort()) {
          ok((nome === branchAtual ? '* ' : '  ') + nome);
        }
        return feito(false);
      }
      if (resto[0] === '-d' || resto[0] === '-D') {
        const nome = resto[1];
        if (!nome) { erro('informe qual branch apagar: git branch -d <nome>'); return feito(false); }
        if (!(nome in local.branches)) { erro(`a branch '${nome}' não existe.`); return feito(false); }
        if (nome === branchAtual) {
          erro(`você está em '${nome}' — não dá para apagar a branch atual.`);
          dica('troque de branch primeiro: git checkout main');
          return feito(false);
        }
        if (resto[0] === '-d' && !ehAncestral(local, local.branches[nome], pontaAtual)) {
          erro(`a branch '${nome}' tem commits que ainda não foram mesclados em '${branchAtual}'.`);
          dica('mescle antes de apagar, ou force com git branch -D ' + nome);
          return feito(false);
        }
        delete local.branches[nome];
        ok(`Branch '${nome}' apagada.`);
        return feito();
      }
      const nome = resto[0];
      if (nome in local.branches) { erro(`a branch '${nome}' já existe.`); return feito(false); }
      if (!pontaAtual) { erro('faça um commit antes de criar branches.'); return feito(false); }
      criarBranch(estado, nome);
      ok(`Branch '${nome}' criada apontando para ${pontaAtual}.`);
      dica(`você continua em '${branchAtual}' — use git checkout ${nome} para trocar.`);
      return feito();
    }

    /* ---------------- checkout / switch ---------------- */
    case 'checkout':
    case 'switch': {
      const flagCriar = sub === 'checkout' ? '-b' : '-c';
      let criar = false;
      let nome;
      if (resto[0] === flagCriar) { criar = true; nome = resto[1]; }
      else nome = resto[0];

      const trocarPara = (destino) => {
        local.branchAnterior = branchAtual;
        local.head = destino;
      };

      if (!nome) {
        erro(`informe a branch: git ${sub} <nome>`);
        return feito(false);
      }
      if (nome === '-') {
        const anterior = local.branchAnterior;
        if (!anterior) { erro('ainda não há branch anterior — o "-" volta para a branch onde você estava antes.'); return feito(false); }
        if (!(anterior in local.branches)) { erro(`a branch anterior era '${anterior}', mas ela não existe mais.`); return feito(false); }
        if (anterior === branchAtual) { ok(`Você já está na branch '${anterior}'.`); return feito(false); }
        trocarPara(anterior);
        ok(`Trocado para a branch '${anterior}'.`);
        return feito();
      }
      if (criar) {
        if (nome in local.branches) { erro(`a branch '${nome}' já existe.`); return feito(false); }
        if (!pontaAtual) { erro('faça um commit antes de criar branches.'); return feito(false); }
        criarBranch(estado, nome);
        trocarPara(nome);
        ok(`Trocado para a nova branch '${nome}'.`);
        return feito();
      }
      if (!(nome in local.branches)) {
        if (nome.startsWith('origin/')) {
          erro(`'${nome}' é uma referência do remoto — não dá para trabalhar direto nela.`);
          const semPrefixo = nome.slice('origin/'.length);
          if (semPrefixo in local.branches) {
            dica(`use git ${sub} ${semPrefixo} para ir para a branch local correspondente.`);
          } else if (local.refsRemotas[nome]) {
            dica(`use git ${sub} ${semPrefixo} — o git cria a branch local a partir de '${nome}'.`);
          }
          return feito(false);
        }
        const ref = 'origin/' + nome;
        if (local.refsRemotas[ref]) {
          local.branches[nome] = local.refsRemotas[ref];
          laneDe(local, nome);
          trocarPara(nome);
          ok(`Branch '${nome}' criada a partir de '${ref}'.`);
          ok(`Trocado para a nova branch '${nome}'.`);
          return feito();
        }
        erro(`a branch '${nome}' não existe.`);
        dica(`para criar e já trocar: git ${sub} ${flagCriar} ${nome}`);
        return feito(false);
      }
      if (nome === branchAtual) { ok(`Você já está na branch '${nome}'.`); return feito(false); }
      trocarPara(nome);
      ok(`Trocado para a branch '${nome}'.`);
      return feito();
    }

    /* ---------------- merge ---------------- */
    case 'merge': {
      const nome = resto[0];
      if (!nome) { erro('informe o que mesclar: git merge <branch>'); return feito(false); }
      if (nome === branchAtual) { erro('não dá para mesclar uma branch nela mesma.'); return feito(false); }
      const pontaOutra = local.branches[nome] ?? local.refsRemotas[nome];
      if (!pontaOutra) { erro(`não encontrei '${nome}' (nem como branch local, nem como origin/...).`); return feito(false); }

      const r = mesclar(estado, local, pontaAtual, pontaOutra, branchAtual,
        `Merge da branch '${nome}' em '${branchAtual}'`);
      if (r.tipo === 'ja-atualizado') {
        ok('Já está atualizado — nada para mesclar.');
        return feito(false);
      }
      if (r.tipo === 'fast-forward') {
        ok(`Fast-forward: '${branchAtual}' avançou direto para ${r.id}.`);
        dica('não foi preciso criar commit de merge porque as branches não tinham divergido.');
      } else {
        ok(`Merge concluído: commit ${r.id} criado com dois pais.`);
      }
      return feito();
    }

    /* ---------------- log ---------------- */
    case 'log': {
      if (!pontaAtual) { ok('ainda não há commits nesta branch.'); return feito(false); }
      const ids = [...ancestrais(local, pontaAtual)]
        .sort((a, b) => local.commits[b].ordem - local.commits[a].ordem);
      for (const id of ids) {
        const decoracoes = [];
        if (id === pontaAtual) decoracoes.push('HEAD -> ' + branchAtual);
        for (const [nome, ponta] of Object.entries(local.branches)) {
          if (ponta === id && nome !== branchAtual) decoracoes.push(nome);
        }
        for (const [ref, ponta] of Object.entries(local.refsRemotas)) {
          if (ponta === id) decoracoes.push(ref);
        }
        const deco = decoracoes.length ? ` (${decoracoes.join(', ')})` : '';
        const c = local.commits[id];
        const quem = c.autor && c.autor !== 'você' ? `  — por ${c.autor}` : '';
        ok(`${id}${deco}  ${c.msg}${quem}`);
      }
      return feito(false);
    }

    /* ---------------- status ---------------- */
    case 'status': {
      ok(`Na branch ${branchAtual}`);
      const ref = 'origin/' + branchAtual;
      const pontaRef = local.refsRemotas[ref];
      if (!pontaRef) {
        ok(`A branch '${branchAtual}' ainda não existe no origin.`);
        dica('publique com git push');
      } else {
        const { frente, atras } = frenteAtras(local, pontaAtual, pontaRef);
        if (!frente && !atras) ok(`Sua branch está em dia com '${ref}'.`);
        if (frente && !atras) {
          ok(`Sua branch está ${frente} commit(s) à frente de '${ref}'.`);
          dica('use git push para enviar para o GitHub');
        }
        if (!frente && atras) {
          ok(`Sua branch está ${atras} commit(s) atrás de '${ref}'.`);
          dica('use git pull para atualizar');
        }
        if (frente && atras) {
          ok(`Sua branch e '${ref}' divergiram: ${frente} commit(s) só aqui, ${atras} só lá.`);
          dica('use git pull para juntar as duas e depois git push');
        }
      }
      const area = estado.arquivos;
      if (area.stage.length) {
        ok('Alterações no stage (prontas para o commit):');
        for (const a of area.stage) linhas.push({ texto: '        ' + a, tipo: 'verde' });
      }
      if (area.modificados.length) {
        ok('Alterações ainda fora do stage (use git add):');
        for (const a of area.modificados) linhas.push({ texto: '        ' + a, tipo: 'vermelho' });
      }
      if (!area.stage.length && !area.modificados.length) {
        ok('nada a commitar, área de trabalho limpa');
        dica('use editar <arquivo> para simular uma mudança no projeto.');
      }
      return feito(false);
    }

    /* ---------------- push ---------------- */
    case 'push': {
      if (resto.length && resto[0] !== 'origin') {
        erro(`só existe o remoto 'origin' neste simulador.`);
        dica('use apenas git push, ou git push origin <branch>');
        return feito(false);
      }
      const nome = resto[1] ?? branchAtual;
      if (!(nome in local.branches) || !local.branches[nome]) {
        if (nome === branchAtual) erro(`a branch '${nome}' ainda não tem commits — faça o primeiro commit antes do push.`);
        else erro(`a branch '${nome}' não existe aqui no seu computador.`);
        return feito(false);
      }
      const r = push(estado, nome);
      if (r.rejeitado) {
        erro(`push rejeitado: 'origin/${nome}' tem commits que você ainda não tem.`);
        dica('traga as novidades primeiro com git pull, depois tente o push de novo.');
        return feito(false);
      }
      if (r.jaAtualizado) { ok('Tudo atualizado — o origin já tem esses commits.'); return feito(false); }
      ok(`${r.novos.length} commit(s) enviados para origin/${nome}: ${r.novos.join(', ')}`);
      if (r.criouBranch) ok(`A branch '${nome}' agora existe no GitHub.`);
      return feito();
    }

    /* ---------------- fetch ---------------- */
    case 'fetch': {
      const { novidades } = buscarDoRemoto(estado);
      if (!novidades.length) { ok('Nenhuma novidade no origin.'); return feito(false); }
      for (const n of novidades) ok(`${n.ref} agora aponta para ${n.ponta}`);
      dica('fetch só baixa — nada mudou nas suas branches. Use git merge origin/... ou git pull.');
      return feito();
    }

    /* ---------------- pull ---------------- */
    case 'pull': {
      const ref = 'origin/' + branchAtual;
      const { novidades } = buscarDoRemoto(estado);
      const pontaRef = local.refsRemotas[ref];
      if (!pontaRef) {
        erro(`a branch '${branchAtual}' não existe no origin — não há de onde puxar.`);
        return feito(novidades.length > 0);
      }
      const r = mesclar(estado, local, local.branches[branchAtual], pontaRef, branchAtual,
        `Merge da branch '${ref}' em '${branchAtual}'`);
      if (r.tipo === 'ja-atualizado') {
        ok('Já está atualizado.');
        return feito(novidades.length > 0);
      }
      if (r.tipo === 'fast-forward') ok(`Fast-forward: '${branchAtual}' avançou para ${r.id}.`);
      else ok(`Novidades do origin mescladas: commit ${r.id} criado.`);
      return feito();
    }

    /* ---------------- comandos reais que o simulador não precisa ---------------- */
    case 'init':
    case 'clone':
      ok('o projeto já veio pronto e clonado — pode começar a trabalhar. 🙂');
      return feito(false);
    case 'rebase':
    case 'stash':
    case 'reset':
    case 'cherry-pick':
      erro(`git ${sub} ainda não existe neste simulador (fica para a próxima aula 😉).`);
      return feito(false);

    default:
      erro(`git: '${sub}' não é um comando deste simulador.`);
      dica('digite help para ver o que está disponível.');
      return feito(false);
  }
}

const ARQUIVOS_EXEMPLO = ['index.html', 'style.css', 'app.js', 'README.md', 'menu.css', 'login.js'];

/* Conventional Commits: "tipo: descrição" ou "tipo(escopo): descrição" */
const PADRAO_COMMIT = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([^)]+\))?!?: .+/;

/* Enunciado de exercício (viaja dentro do estado importado). */
function formatarExercicio(ex) {
  const linhas = [{ texto: '── Exercício: ' + ex.titulo + ' ──', tipo: 'info' }];
  if (ex.objetivo) linhas.push({ texto: 'Objetivo: ' + ex.objetivo, tipo: 'ok' });
  (ex.tarefas || []).forEach((t, i) => linhas.push({ texto: `  ${i + 1}. ${t}`, tipo: 'ok' }));
  if (ex.dica) linhas.push({ texto: '  dica: ' + ex.dica, tipo: 'dica' });
  return linhas;
}

/* ---------------- autocompletar ---------------- */

const SUBCOMANDOS_GIT = ['add', 'branch', 'checkout', 'commit', 'fetch', 'log', 'merge', 'pull', 'push', 'status', 'switch'];

/* Devolve a linha completada (ou null) para o que foi digitado até agora. */
function sugerirAutocomplete(estado, texto) {
  if (!texto || /\s$/.test(texto)) return null;
  const tokens = texto.split(/\s+/);
  const parcial = tokens[tokens.length - 1];
  if (parcial.startsWith('-')) return null;

  let candidatos = [];
  if (tokens.length === 1) {
    candidatos = ['git', 'editar', 'help', 'clear', 'cls'];
  } else if (tokens[0] === 'git' && tokens.length === 2) {
    candidatos = SUBCOMANDOS_GIT;
  } else if (tokens[0] === 'git') {
    const sub = tokens[1];
    const anterior = tokens[tokens.length - 2];
    if (anterior === '-b' || anterior === '-c') return null; // nome novo: não há o que sugerir
    if (sub === 'checkout' || sub === 'switch') {
      const remotas = Object.keys(estado.local.refsRemotas)
        .map((r) => r.replace(/^origin\//, ''))
        .filter((n) => !(n in estado.local.branches));
      candidatos = Object.keys(estado.local.branches).concat(remotas);
    } else if (sub === 'merge') {
      candidatos = Object.keys(estado.local.branches).concat(Object.keys(estado.local.refsRemotas));
    } else if (sub === 'branch' && (anterior === '-d' || anterior === '-D')) {
      candidatos = Object.keys(estado.local.branches);
    } else if (sub === 'add') {
      candidatos = estado.arquivos.modificados.concat(estado.arquivos.stage);
    } else if (sub === 'push' && tokens.length === 3) {
      candidatos = ['origin'];
    } else if (sub === 'push' && tokens.length === 4) {
      candidatos = Object.keys(estado.local.branches);
    }
  } else if (tokens[0] === 'editar' && tokens.length === 2) {
    candidatos = ARQUIVOS_EXEMPLO;
  }

  const achado = candidatos.find((c) => c.startsWith(parcial) && c !== parcial);
  return achado ? texto + achado.slice(parcial.length) : null;
}

const TEXTO_AJUDA = [
  { texto: 'Comandos disponíveis neste simulador:', tipo: 'info' },
  { texto: '  editar [arquivo]           simula uma alteração num arquivo', tipo: 'ok' },
  { texto: '  git add <arquivo | .>      leva as alterações para o stage', tipo: 'ok' },
  { texto: '  git commit -m "mensagem"   commita o que está no stage (-m ou --message)', tipo: 'ok' },
  { texto: '  git branch                 lista as branches', tipo: 'ok' },
  { texto: '  git branch <nome>          cria uma branch (sem trocar)', tipo: 'ok' },
  { texto: '  git branch -d <nome>       apaga uma branch já mesclada', tipo: 'ok' },
  { texto: '  git checkout <nome>        troca de branch (cria de origin/<nome> se preciso)', tipo: 'ok' },
  { texto: '  git checkout -b <nome>     cria a branch e já troca', tipo: 'ok' },
  { texto: '  git switch [-c] <nome>     o mesmo que checkout [-b]', tipo: 'ok' },
  { texto: '  git switch -               volta para a branch anterior', tipo: 'ok' },
  { texto: '  git merge <nome>           mescla <nome> na branch atual', tipo: 'ok' },
  { texto: '  git log                    histórico da branch atual', tipo: 'ok' },
  { texto: '  git status                 situação em relação ao origin', tipo: 'ok' },
  { texto: '  git push                   envia a branch atual para o GitHub', tipo: 'ok' },
  { texto: '  git fetch                  baixa novidades (sem mesclar)', tipo: 'ok' },
  { texto: '  git pull                   fetch + merge das novidades', tipo: 'ok' },
  { texto: '  clear (ou cls)             limpa o terminal', tipo: 'ok' },
  { texto: '  exercicio                  mostra o enunciado do exercício importado', tipo: 'ok' },
  { texto: '  Tab                        aceita a sugestão do autocompletar', tipo: 'ok' },
  { texto: '  Ctrl/Cmd + J               mostra ou esconde o terminal', tipo: 'ok' },
  { texto: 'Padrão de commits: "tipo: descrição" — feat, fix, docs, style, refactor, test, chore.', tipo: 'info' },
  { texto: 'Pull requests: use o painel "GitHub · origin", como no site de verdade.', tipo: 'info' },
];
