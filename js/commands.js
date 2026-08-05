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

/* Resolve o alvo de reset/revert/cherry-pick: id de commit (C3, aceita c3)
 * ou HEAD~n. Devolve o id, ou null se não entendeu / a história acabou. */
function resolverCommit(repo, ponta, txt) {
  if (!txt) return null;
  const id = txt.toUpperCase();
  if (repo.commits[id]) return id;
  const m = /^HEAD(?:~(\d+))?$/i.exec(txt);
  if (!m) return null;
  let n = m[1] ? parseInt(m[1], 10) : 0;
  let atual = ponta;
  while (n-- > 0 && atual) atual = repo.commits[atual].pais[0] ?? null;
  return atual;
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
    for (const l of textoAjuda()) linhas.push(l);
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
      const amend = resto.includes('--amend');
      const argsMsg = amend ? resto.filter((t) => t !== '--amend') : resto;
      const iM = argsMsg.findIndex((t) => t === '-m' || t === '--message' || t.startsWith('--message='));
      const msgInline = iM !== -1 && argsMsg[iM].startsWith('--message=');
      const partes = msgInline
        ? [argsMsg[iM].slice('--message='.length), ...argsMsg.slice(iM + 1)]
        : argsMsg.slice(iM + 1);
      let msg = partes.join(' ');
      if (msgInline) msg = msg.replace(/^["']/, '').replace(/["']$/, '');
      const temMsg = iM !== -1 && !!msg.trim();

      /* --amend: substitui o último commit (mensagem nova e/ou stage) */
      if (amend) {
        if (!pontaAtual) { erro('não há commit nesta branch para emendar.'); return feito(false); }
        const antigo = local.commits[pontaAtual];
        if (!temMsg && !area.stage.length) {
          erro('nada para emendar: o stage está vazio e não veio mensagem nova.');
          dica('git commit --amend -m "nova mensagem", ou git add <arquivo> antes para incluir mais arquivos.');
          return feito(false);
        }
        const novaMsg = temMsg ? msg : antigo.msg;
        const arquivos = [...new Set([...(antigo.arquivos || []), ...area.stage])];
        area.stage = [];
        const novo = criarCommit(estado, local, [...antigo.pais], novaMsg, branchAtual, arquivos);
        local.commits[novo].autor = 'você';
        local.branches[branchAtual] = novo;
        /* o antigo some do grafo, a menos que alguém ainda aponte para ele */
        const aindaReferenciado =
          Object.values(local.branches).includes(antigo.id) ||
          Object.values(local.refsRemotas).includes(antigo.id) ||
          Object.values(local.commits).some((c) => c.pais.includes(antigo.id));
        if (!aindaReferenciado) delete local.commits[antigo.id];
        ok(`[${branchAtual} ${novo}] ${novaMsg}`);
        ok(`  o commit ${antigo.id} foi substituído por ${novo}.`);
        if (Object.values(local.refsRemotas).includes(antigo.id)) {
          dica(`o ${antigo.id} já estava no GitHub — sua branch divergiu do origin e o push será rejeitado.`);
        } else {
          dica('amend troca o commit por um novo — por isso, só use antes do push.');
        }
        if (temMsg && !PADRAO_COMMIT.test(novaMsg)) {
          dica(`que tal seguir o padrão de commits? ex.: git commit --amend -m "feat: ${novaMsg}"`);
        }
        return feito();
      }

      if (!area.stage.length) {
        erro('não há nada no stage para commitar.');
        if (area.modificados.length) {
          dica(`há alterações fora do stage (${area.modificados.join(', ')}) — use git add . primeiro.`);
        } else {
          dica('use editar <arquivo> para simular uma mudança e git add . para levar ao stage.');
        }
        return feito(false);
      }
      if (!temMsg) {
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
        const naWorktree = (estado.worktrees || []).find((w) => w.branch === nome);
        if (naWorktree) {
          erro(`a branch '${nome}' está aberta na worktree ${naWorktree.caminho} — remova a worktree antes de apagar.`);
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
        const wkAnterior = (estado.worktrees || []).find((w) => w.branch === anterior);
        if (wkAnterior) {
          erro(`a branch '${anterior}' está aberta na worktree ${wkAnterior.caminho} — cada branch só pode estar aberta em um lugar por vez.`);
          return feito(false);
        }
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
      const emWorktree = (estado.worktrees || []).find((w) => w.branch === nome);
      if (emWorktree) {
        erro(`a branch '${nome}' já está aberta na worktree ${emWorktree.caminho} — cada branch só pode estar aberta em um lugar por vez.`);
        dica(`trabalhe nela por lá, ou libere com git worktree remove ${emWorktree.caminho}.`);
        return feito(false);
      }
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

      /* merge de branch local é sempre --no-ff (todo merge registra um commit);
       * merge de origin/... segue o git real (fast-forward quando dá), como o pull */
      const ehRefRemota = !(nome in local.branches);
      const r = mesclar(estado, local, pontaAtual, pontaOutra, branchAtual,
        `Merge da branch '${nome}' em '${branchAtual}'`, !ehRefRemota);
      if (r.tipo === 'ja-atualizado') {
        ok('Já está atualizado — nada para mesclar.');
        return feito(false);
      }
      if (r.tipo === 'fast-forward') {
        ok(`Fast-forward: '${branchAtual}' avançou direto para ${r.id}.`);
        dica('sua branch só estava atrás — o ponteiro andou, sem precisar de commit novo.');
      } else {
        ok(`Merge concluído: commit ${r.id} criado com dois pais.`);
        if (r.eraFastForward) {
          dica('as branches não tinham divergido — o git de verdade faria fast-forward; aqui todo merge de branch registra um commit, como git merge --no-ff.');
        }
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

    /* ---------------- cherry-pick ---------------- */
    case 'cherry-pick': {
      const alvo = resto[0];
      if (!alvo) { erro('informe o commit: git cherry-pick <id>'); return feito(false); }
      const id = resolverCommit(local, pontaAtual, alvo);
      const c = id && local.commits[id];
      if (!c) {
        erro(`não encontrei o commit '${alvo}' aqui no seu computador.`);
        dica('se ele está só no GitHub, rode git fetch primeiro.');
        return feito(false);
      }
      if (c.pais.length > 1) {
        erro('esse é um commit de merge — cherry-pick de merge fica para uma próxima aula.');
        return feito(false);
      }
      if (pontaAtual && ehAncestral(local, id, pontaAtual)) {
        ok(`o commit ${id} já faz parte da história de '${branchAtual}' — nada a copiar.`);
        return feito(false);
      }
      const copiaExistente = pontaAtual &&
        [...ancestrais(local, pontaAtual)].find((x) => local.commits[x].msg === c.msg);
      if (copiaExistente) {
        ok(`o commit ${id} já foi copiado para '${branchAtual}' (é o ${copiaExistente}) — nada a fazer.`);
        return feito(false);
      }
      const novo = criarCommit(estado, local, pontaAtual ? [pontaAtual] : [], c.msg, branchAtual, [...(c.arquivos || [])]);
      local.commits[novo].autor = c.autor ?? 'você'; // cherry-pick preserva o autor original
      local.branches[branchAtual] = novo;
      ok(`[${branchAtual} ${novo}] ${c.msg}`);
      ok(`  cópia do commit ${id}${c.autor && c.autor !== 'você' ? ` (autor original: ${c.autor})` : ''}`);
      dica('cherry-pick copia — o commit original continua onde estava.');
      return feito();
    }

    /* ---------------- revert ---------------- */
    case 'revert': {
      const alvo = resto[0];
      if (!alvo) { erro('informe o commit: git revert <id>'); return feito(false); }
      const id = resolverCommit(local, pontaAtual, alvo);
      const c = id && local.commits[id];
      if (!c) { erro(`não encontrei o commit '${alvo}' aqui no seu computador.`); return feito(false); }
      if (!pontaAtual || !ehAncestral(local, id, pontaAtual)) {
        erro(`o commit ${id} não está na história de '${branchAtual}' — só dá para reverter o que já entrou nela.`);
        return feito(false);
      }
      if (c.pais.length > 1) {
        erro('esse é um commit de merge — reverter merge (git revert -m) fica para uma próxima aula.');
        return feito(false);
      }
      const msg = `Revert "${c.msg}"`;
      const novo = criarCommit(estado, local, [pontaAtual], msg, branchAtual, [...(c.arquivos || [])]);
      local.commits[novo].autor = 'você';
      local.branches[branchAtual] = novo;
      ok(`[${branchAtual} ${novo}] ${msg}`);
      dica('revert não apaga nada: ele cria um commit desfazendo aquelas mudanças — seguro mesmo depois do push.');
      return feito();
    }

    /* ---------------- reset ---------------- */
    case 'reset': {
      const area = estado.arquivos;
      const flags = resto.filter((t) => t.startsWith('--'));
      const params = resto.filter((t) => !t.startsWith('--'));
      const modo = flags[0] ?? null;
      if (flags.length > 1 || (modo && !['--hard', '--soft', '--mixed'].includes(modo))) {
        erro('modos aceitos: git reset [--soft | --mixed | --hard] [alvo]');
        return feito(false);
      }
      const alvoTxt = params[0];
      const alvoId = alvoTxt ? resolverCommit(local, pontaAtual, alvoTxt) : null;

      /* sem alvo de commit: mexe só no stage (reset "mixed" clássico) */
      if (!alvoId && (!modo || modo === '--mixed')) {
        if (alvoTxt && area.stage.includes(alvoTxt)) {
          area.stage.splice(area.stage.indexOf(alvoTxt), 1);
          area.modificados.push(alvoTxt);
          ok(`'${alvoTxt}' saiu do stage (continua modificado).`);
          return feito();
        }
        if (alvoTxt && area.modificados.includes(alvoTxt)) {
          ok(`'${alvoTxt}' já está fora do stage.`);
          return feito(false);
        }
        if (alvoTxt) {
          erro(`não entendi '${alvoTxt}' — use um arquivo do stage, um id de commit (C3) ou HEAD~1.`);
          return feito(false);
        }
        if (!area.stage.length) { ok('o stage já está vazio.'); return feito(false); }
        const quantos = area.stage.length;
        area.modificados.push(...area.stage);
        area.stage = [];
        ok(`${quantos} arquivo(s) saíram do stage (continuam modificados).`);
        dica('git reset sem argumentos é o contrário de git add .');
        return feito();
      }

      /* --hard sem alvo: descarta a área de trabalho */
      if (!alvoId && modo === '--hard' && !alvoTxt) {
        if (!area.stage.length && !area.modificados.length) {
          ok('nada para descartar — a área de trabalho já está limpa.');
          return feito(false);
        }
        area.stage = [];
        area.modificados = [];
        ok('Alterações descartadas — área de trabalho limpa.');
        dica('no git de verdade o --hard joga fora o que não foi commitado, sem volta. Use com cuidado.');
        return feito();
      }

      if (!alvoId) {
        erro(`não entendi o alvo '${alvoTxt ?? ''}' — use um id de commit (C3) ou HEAD~1, HEAD~2…`);
        return feito(false);
      }
      if (!ehAncestral(local, alvoId, pontaAtual)) {
        erro(`o commit ${alvoId} não está na história de '${branchAtual}' — aqui o reset só anda para trás.`);
        return feito(false);
      }
      if (alvoId === pontaAtual) { ok(`'${branchAtual}' já está em ${alvoId}.`); return feito(false); }

      const desfeitos = [...ancestrais(local, pontaAtual)].filter((c) => !ancestrais(local, alvoId).has(c));
      const arquivosDesfeitos = [...new Set(desfeitos.flatMap((c) => local.commits[c].arquivos || []))];
      local.branches[branchAtual] = alvoId;

      if (modo === '--hard') {
        area.stage = [];
        area.modificados = [];
        ok(`HEAD agora está em ${alvoId} — ${desfeitos.length} commit(s) saíram de '${branchAtual}'.`);
        dica('se esses commits já tinham ido para o GitHub, o próximo push será rejeitado — o origin não esquece.');
      } else if (modo === '--soft') {
        for (const a of arquivosDesfeitos) if (!area.stage.includes(a)) area.stage.push(a);
        ok(`HEAD agora está em ${alvoId} — o trabalho de ${desfeitos.length} commit(s) voltou para o stage.`);
        dica('bom para refazer o último commit: ajuste o que precisar e commite de novo.');
      } else {
        for (const a of arquivosDesfeitos) {
          if (!area.modificados.includes(a) && !area.stage.includes(a)) area.modificados.push(a);
        }
        ok(`HEAD agora está em ${alvoId} — o trabalho de ${desfeitos.length} commit(s) voltou como modificado.`);
      }
      return feito();
    }

    /* ---------------- diff ---------------- */
    case 'diff': {
      const area = estado.arquivos;
      const staged = resto[0] === '--staged' || resto[0] === '--cached';
      const lista = staged ? area.stage : area.modificados;
      if (!lista.length) {
        ok(staged ? 'o stage está vazio — nada para mostrar.' : 'nenhuma alteração fora do stage.');
        if (!staged && area.stage.length) dica('para ver o que está no stage: git diff --staged');
        return feito(false);
      }
      ok(staged ? 'No stage (entrariam no próximo commit):' : 'Fora do stage (use git add para incluir):');
      for (const a of lista) linhas.push({ texto: '  ✎ ' + a, tipo: staged ? 'verde' : 'vermelho' });
      dica('o simulador não guarda o conteúdo dos arquivos — o diff de verdade mostraria as linhas mudadas.');
      return feito(false);
    }

    /* ---------------- show ---------------- */
    case 'show': {
      const alvo = resto[0] || 'HEAD';
      const id = resolverCommit(local, pontaAtual, alvo);
      const c = id && local.commits[id];
      if (!c) { erro(`não encontrei o commit '${alvo}'.`); return feito(false); }
      ok(`commit ${c.id}${c.pais.length > 1 ? '  (commit de merge)' : ''}`);
      ok(`Autor:    ${c.autor ?? 'você'}`);
      ok(`Branch:   ${c.branch}`);
      if (c.pais.length) ok(`Pai(s):   ${c.pais.join(', ')}`);
      ok(`Mensagem: ${c.msg}`);
      if (c.arquivos && c.arquivos.length) ok(`Arquivos: ${c.arquivos.join(', ')}`);
      return feito(false);
    }

    /* ---------------- restore ---------------- */
    case 'restore': {
      const area = estado.arquivos;
      const staged = resto[0] === '--staged';
      const alvo = staged ? resto[1] : resto[0];
      if (!alvo) {
        erro(`informe o arquivo: git restore ${staged ? '--staged ' : ''}<arquivo | .>`);
        return feito(false);
      }
      if (staged) {
        if (alvo === '.') {
          if (!area.stage.length) { ok('o stage já está vazio.'); return feito(false); }
          const quantos = area.stage.length;
          area.modificados.push(...area.stage);
          area.stage = [];
          ok(`${quantos} arquivo(s) saíram do stage (continuam modificados).`);
          return feito();
        }
        const i = area.stage.indexOf(alvo);
        if (i === -1) { erro(`'${alvo}' não está no stage.`); return feito(false); }
        area.stage.splice(i, 1);
        area.modificados.push(alvo);
        ok(`'${alvo}' saiu do stage (continua modificado).`);
        return feito();
      }
      if (alvo === '.') {
        if (!area.modificados.length) { ok('nenhuma alteração fora do stage para descartar.'); return feito(false); }
        const quantos = area.modificados.length;
        area.modificados = [];
        ok(`${quantos} alteração(ões) descartada(s) — os arquivos voltaram a ser como no último commit.`);
        dica('no git de verdade isso joga fora o que você editou, sem volta.');
        return feito();
      }
      const i = area.modificados.indexOf(alvo);
      if (i === -1) {
        if (area.stage.includes(alvo)) erro(`'${alvo}' está no stage — tire de lá primeiro: git restore --staged ${alvo}`);
        else erro(`'${alvo}' não tem alterações para descartar.`);
        return feito(false);
      }
      area.modificados.splice(i, 1);
      ok(`Alteração em '${alvo}' descartada — o arquivo voltou a ser como no último commit.`);
      dica('no git de verdade isso joga fora o que você editou, sem volta.');
      return feito();
    }

    /* ---------------- stash ---------------- */
    case 'stash': {
      const area = estado.arquivos;
      estado.stash = estado.stash || []; // estados antigos importados não têm o campo
      const acao = resto[0] ?? 'push';
      if (acao === 'list') {
        if (!estado.stash.length) { ok('nenhum trabalho guardado no stash.'); return feito(false); }
        estado.stash.forEach((s, i) => {
          const arqs = s.stage.concat(s.modificados);
          ok(`stash@{${i}}: ${arqs.length} arquivo(s) — ${arqs.join(', ')}`);
        });
        return feito(false);
      }
      if (acao === 'pop' || acao === 'apply') {
        if (!estado.stash.length) { erro('o stash está vazio — nada para devolver.'); return feito(false); }
        const s = acao === 'pop' ? estado.stash.shift() : estado.stash[0];
        for (const a of s.stage) if (!area.stage.includes(a)) area.stage.push(a);
        for (const a of s.modificados) if (!area.modificados.includes(a) && !area.stage.includes(a)) area.modificados.push(a);
        ok(`Trabalho devolvido para a área: ${s.stage.concat(s.modificados).join(', ')}`);
        if (acao === 'apply') dica('apply devolve e mantém a cópia no stash; pop devolve e apaga.');
        return feito();
      }
      if (acao === 'push') {
        if (!area.stage.length && !area.modificados.length) {
          erro('não há nada para guardar — a área de trabalho está limpa.');
          return feito(false);
        }
        estado.stash.unshift({ modificados: [...area.modificados], stage: [...area.stage] });
        const quantos = area.modificados.length + area.stage.length;
        area.modificados = [];
        area.stage = [];
        ok(`${quantos} arquivo(s) guardados no stash — área de trabalho limpa.`);
        dica('agora dá para trocar de branch sem medo; traga tudo de volta com git stash pop.');
        return feito();
      }
      erro(`git stash ${acao} não existe aqui — use push, pop, apply ou list.`);
      return feito(false);
    }

    /* ---------------- remote ---------------- */
    case 'remote': {
      if (resto[0] && resto[0] !== '-v') { erro('use: git remote (ou git remote -v)'); return feito(false); }
      if (resto[0] === '-v') {
        ok('origin  https://github.com/sua-turma/projeto.git (fetch)');
        ok('origin  https://github.com/sua-turma/projeto.git (push)');
      } else {
        ok('origin');
      }
      dica('origin é o apelido do repositório remoto — o painel "GitHub · origin" aqui do lado.');
      return feito(false);
    }

    /* ---------------- worktree ---------------- */
    case 'worktree': {
      estado.worktrees = estado.worktrees || []; // estados antigos não têm o campo
      const acao = resto[0] ?? 'list';
      if (acao === 'list') {
        ok(`~/projeto            ${pontaAtual ?? '(sem commits)'}  [${branchAtual}]`);
        for (const w of estado.worktrees) {
          ok(`${w.caminho.padEnd(20)} ${local.branches[w.branch] ?? '?'}  [${w.branch}]`);
        }
        if (!estado.worktrees.length) {
          dica('abra outra branch numa segunda pasta: git worktree add ../revisao <branch>');
        }
        return feito(false);
      }
      if (acao === 'add') {
        const caminho = resto[1];
        const nome = resto[2];
        if (!caminho || !nome) { erro('use: git worktree add <pasta> <branch>'); return feito(false); }
        if (!(nome in local.branches)) { erro(`a branch '${nome}' não existe.`); return feito(false); }
        if (nome === branchAtual) { erro(`'${branchAtual}' já está aberta aqui, em ~/projeto.`); return feito(false); }
        const ocupada = estado.worktrees.find((w) => w.branch === nome);
        if (ocupada) { erro(`a branch '${nome}' já está aberta na worktree ${ocupada.caminho}.`); return feito(false); }
        if (estado.worktrees.some((w) => w.caminho === caminho)) {
          erro(`já existe uma worktree em ${caminho}.`);
          return feito(false);
        }
        estado.worktrees.push({ caminho, branch: nome });
        ok(`Worktree criada em ${caminho} com a branch '${nome}' aberta.`);
        dica(`você continua em '${branchAtual}' aqui — a outra pasta deixa '${nome}' aberta ao mesmo tempo, sem stash nem troca.`);
        return feito();
      }
      if (acao === 'remove') {
        const caminho = resto[1];
        if (!caminho) { erro('use: git worktree remove <pasta>'); return feito(false); }
        const i = estado.worktrees.findIndex((w) => w.caminho === caminho);
        if (i === -1) { erro(`não encontrei a worktree ${caminho} — veja git worktree list.`); return feito(false); }
        const [w] = estado.worktrees.splice(i, 1);
        ok(`Worktree ${w.caminho} removida — a branch '${w.branch}' ficou livre de novo.`);
        return feito();
      }
      erro(`git worktree ${acao} não existe aqui — use add, list ou remove.`);
      return feito(false);
    }

    /* ---------------- comandos reais que o simulador não precisa ---------------- */
    case 'init':
    case 'clone':
      ok('o projeto já veio pronto e clonado — pode começar a trabalhar. 🙂');
      return feito(false);
    case 'rebase':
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

const SUBCOMANDOS_GIT = ['add', 'branch', 'checkout', 'cherry-pick', 'commit', 'diff', 'fetch', 'log', 'merge', 'pull', 'push', 'remote', 'reset', 'restore', 'revert', 'show', 'stash', 'status', 'switch', 'worktree'];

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
    } else if (sub === 'cherry-pick' || sub === 'revert' || sub === 'reset') {
      const ponta = estado.local.branches[estado.local.head];
      const naBranch = ponta ? ancestrais(estado.local, ponta) : new Set();
      const ids = Object.keys(estado.local.commits)
        .sort((a, b) => estado.local.commits[b].ordem - estado.local.commits[a].ordem);
      if (sub === 'cherry-pick') candidatos = ids.filter((id) => !naBranch.has(id));
      else if (sub === 'revert') candidatos = ids.filter((id) => naBranch.has(id));
      else candidatos = ['HEAD~1'].concat(estado.arquivos.stage, ids.filter((id) => naBranch.has(id)));
    } else if (sub === 'restore') {
      candidatos = anterior === '--staged' ? estado.arquivos.stage : estado.arquivos.modificados;
    } else if (sub === 'show') {
      candidatos = ['HEAD'].concat(Object.keys(estado.local.commits)
        .sort((a, b) => estado.local.commits[b].ordem - estado.local.commits[a].ordem));
    } else if (sub === 'stash') {
      candidatos = ['pop', 'list', 'apply', 'push'];
    } else if (sub === 'worktree') {
      if (tokens.length === 3) candidatos = ['add', 'list', 'remove'];
      else if (tokens[2] === 'add' && tokens.length === 5) candidatos = Object.keys(estado.local.branches);
      else if (tokens[2] === 'remove' && tokens.length === 4) candidatos = (estado.worktrees || []).map((w) => w.caminho);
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

/* Etapas do curso: o professor ensina aos poucos, então a ajuda pode ser
 * limitada ao que já foi visto. O filtro é acumulativo — escolher a etapa 2
 * mostra tudo das etapas 1 e 2. Zero = sem filtro (mostra tudo). */
const NIVEIS_AJUDA = [
  { n: 1, rotulo: 'começo', descricao: 'commits na main: editar, add, commit, log' },
  { n: 2, rotulo: 'remoto', descricao: 'conversando com o GitHub: push, pull, fetch' },
  { n: 3, rotulo: 'branches', descricao: 'branches, merge e pull requests' },
  { n: 4, rotulo: 'avançado', descricao: 'reset, revert, stash, cherry-pick, worktree' },
];

let nivelAjuda = 0; // escolha atual; o app.js guarda no localStorage

/* Fonte única da ajuda: alimenta o comando `help` do terminal
 * e a modal aberta pelo botão "?" do topo. Itens em ordem alfabética;
 * o terceiro campo é a etapa do curso em que o item entra. */
const AJUDA_GRUPOS = [
  {
    titulo: 'Comandos git',
    itens: [
      ['git add <arquivo | .>', 'leva as alterações para o stage', 1],
      ['git branch', 'lista as branches', 3],
      ['git branch <nome>', 'cria uma branch (sem trocar)', 3],
      ['git branch -d <nome>', 'apaga uma branch já mesclada', 3],
      ['git checkout <nome>', 'troca de branch (cria de origin/<nome> se preciso)', 3],
      ['git checkout -b <nome>', 'cria a branch e já troca', 3],
      ['git cherry-pick <id>', 'copia um commit para a branch atual', 4],
      ['git commit -m "mensagem"', 'commita o que está no stage (-m ou --message)', 1],
      ['git commit --amend', 'troca o último commit (mensagem e/ou stage)', 4],
      ['git diff [--staged]', 'lista o que mudou fora (ou dentro) do stage', 1],
      ['git fetch', 'baixa novidades (sem mesclar)', 2],
      ['git log', 'histórico da branch atual', 1],
      ['git merge <nome>', 'mescla <nome> na branch atual (sempre cria commit)', 3],
      ['git pull', 'fetch + merge das novidades', 2],
      ['git push', 'envia a branch atual para o GitHub', 2],
      ['git remote -v', 'mostra o remoto configurado (o origin)', 2],
      ['git reset [arquivo]', 'tira do stage (o contrário de git add)', 1],
      ['git reset --hard <id>', 'volta a branch para um commit, descartando o resto', 4],
      ['git reset --soft <id>', 'volta a branch e guarda o trabalho no stage', 4],
      ['git restore <arquivo | .>', 'descarta alterações fora do stage', 1],
      ['git restore --staged <arq>', 'tira do stage (o jeito moderno do reset)', 1],
      ['git revert <id>', 'cria um commit novo que desfaz outro', 4],
      ['git show [id]', 'detalhes de um commit (autor, arquivos, pais)', 1],
      ['git stash', 'guarda o trabalho em andamento e limpa a área', 4],
      ['git stash pop', 'devolve o trabalho guardado (list para ver)', 4],
      ['git status', 'situação em relação ao origin', 1],
      ['git switch [-c] <nome>', 'o mesmo que checkout [-b]', 3],
      ['git switch -', 'volta para a branch anterior', 3],
      ['git worktree add <pasta> <branch>', 'abre outra branch numa segunda pasta', 4],
      ['git worktree list', 'lista as pastas de trabalho do repositório', 4],
      ['git worktree remove <pasta>', 'fecha a pasta extra e libera a branch', 4],
    ],
  },
  {
    titulo: 'Simulador',
    itens: [
      ['clear (ou cls)', 'limpa o terminal', 1],
      ['editar [arquivo]', 'simula uma alteração num arquivo', 1],
      ['exercicio', 'mostra o enunciado do exercício importado', 1],
      ['help', 'mostra esta lista', 1],
    ],
  },
  {
    titulo: 'Atalhos',
    itens: [
      ['Tab', 'aceita a sugestão do autocompletar', 1],
      ['Ctrl/Cmd + J', 'mostra ou esconde o terminal', 1],
    ],
  },
];

/* Glossário da coluna direita da modal de ajuda: conceitos para quem
 * está começando, na linguagem do simulador, agrupados por tema.
 * Formato: [termo, definição, exemplos ou null, etapa do curso]. */
const DEFINICOES_GIT = [
  {
    titulo: 'Fundamentos',
    itens: [
      ['O que é o Git?', 'Um sistema de controle de versão: ele guarda o histórico do projeto como uma corrente de commits, permitindo voltar no tempo, trabalhar em paralelo e juntar tudo depois.', null, 1],
      ['Repositório', 'A pasta do projeto junto com todo o seu histórico. Aqui você vê dois: o local ("Seu computador") e o remoto no GitHub (origin).', null, 1],
      ['Commit', 'Uma foto do projeto num momento, com autor e mensagem. Cada bolinha do grafo é um commit apontando para o commit anterior (o pai dele).', null, 1],
      ['Mensagem de commit', 'Siga o padrão "tipo: descrição" (feat, fix, docs, style, refactor, test, chore) e o histórico vira um diário legível do projeto. Bons exemplos:', [
        'feat: cria a tela de login',
        'fix: corrige o link quebrado do rodapé',
        'docs: explica no README como rodar o projeto',
        'style: ajusta as cores do menu',
        'refactor: separa o cálculo do frete numa função',
        'test: cobre o cálculo do frete com testes',
        'chore: atualiza as dependências',
      ], 1],
      ['Stage (área de preparação)', 'A caixa do próximo commit. git add coloca arquivos nela, git commit fotografa o que está lá dentro, git reset tira.', null, 1],
      ['Stash', 'O bolso do git: guarda o trabalho em andamento (modificados e stage) e deixa a área limpa — perfeito para trocar de branch sem levar nada junto. git stash guarda, git stash pop devolve, git stash list mostra o que está no bolso.', null, 4],
    ],
  },
  {
    titulo: 'Branches & fluxo',
    itens: [
      ['Branch', 'Uma linha de trabalho independente: na prática, um ponteiro com nome que anda sozinho a cada commit. Criar branch é de graça — e apagar depois do merge também.', null, 3],
      ['HEAD', 'O "você está aqui" do git: aponta para a branch em que você está. Checkout e switch movem o HEAD, e o próximo commit nasce onde ele estiver. HEAD~1 é um commit antes dele.', null, 1],
      ['Merge', 'Junta duas linhas de história. Merge de branch sempre cria um commit com dois pais aqui; quando sua branch só está atrás, o pull faz fast-forward: o ponteiro apenas anda.', null, 3],
      ['Git Flow', 'Um combinado de equipe sobre como usar as branches: a main fica sempre estável, cada trabalho nasce numa branch própria com nome padronizado (feature/, bugfix/, hotfix/, release/) e volta para a main por pull request. O Git Flow completo ainda usa uma branch develop de integração — na aula praticamos a versão simplificada, direto na main (bem parecida com o "GitHub Flow" usado em muitas equipes).', null, 3],
      ['Nomes de branch (git flow)', 'Padrão "tipo/descrição-curta": minúsculas, hífens no lugar de espaços, sem acentos. feature/ para coisa nova, bugfix/ para conserto, hotfix/ para urgência já em produção e release/ para fechar uma versão. Bons exemplos:', [
        'feature/tela-de-login',
        'feature/carrinho-de-compras',
        'bugfix/rodape-desalinhado',
        'hotfix/link-quebrado',
        'release/1.2.0',
      ], 3],
      ['Worktree', 'Normalmente o repositório tem uma pasta de trabalho só — e trocar de branch troca os arquivos dela. git worktree add cria uma segunda pasta da mesma cópia, com outra branch aberta: dá para ver ou rodar duas branches lado a lado, sem stash nem troca. A regra: cada branch só pode estar aberta em uma worktree por vez.', null, 4],
    ],
  },
  {
    titulo: 'Remoto & GitHub',
    itens: [
      ['Remoto (origin)', 'A cópia do repositório que mora no GitHub e o time inteiro compartilha. "origin" é só o apelido padrão que o clone dá para ela.', null, 2],
      ['GitHub, GitLab, Bitbucket…', 'Sites que hospedam repositórios git na nuvem e somam ferramentas de equipe: pull requests, revisão de código, issues. O git é o mesmo em todos — push, pull e branch funcionam igual; muda só o site (no GitLab, o pull request chama "merge request"). Aqui simulamos o GitHub.', null, 2],
      ['push · fetch · pull', 'push envia seus commits para o GitHub; fetch baixa as novidades sem mexer nas suas branches; pull = fetch + merge, baixa e já junta.', null, 2],
      ['origin/main (etiqueta tracejada)', 'Marca onde a main do GitHub estava na última vez que você rodou git fetch. Pode estar desatualizada — o GitHub não avisa sozinho.', null, 2],
      ['Pull request (PR)', 'O jeito educado de levar sua branch para a main: você abre o pedido, o time revisa e o botão "Fazer merge" junta tudo lá no GitHub.', null, 3],
    ],
  },
];

const NOTAS_AJUDA = [
  ['HEAD: é o "você está aqui" do git — aponta para a branch em que você está (o prompt e o "HEAD -> main" do git log mostram isso). HEAD~1 é um commit antes dele, HEAD~2 dois antes, e assim vai — útil no git reset.', 1],
  ['Padrão de commits: "tipo: descrição" — feat, fix, docs, style, refactor, test, chore.', 1],
  ['Pull requests: use o painel "GitHub · origin", como no site de verdade.', 3],
];

function textoAjuda() {
  const linhas = [];
  for (const g of AJUDA_GRUPOS) {
    const itens = g.itens.filter(([, , nivel]) => !nivelAjuda || nivel <= nivelAjuda);
    if (!itens.length) continue;
    linhas.push({ texto: g.titulo + ':', tipo: 'info' });
    for (const [cmd, desc] of itens) {
      linhas.push({ texto: '  ' + cmd.padEnd(28) + desc, tipo: 'ok' });
    }
  }
  for (const [nota, nivel] of NOTAS_AJUDA) {
    if (!nivelAjuda || nivel <= nivelAjuda) linhas.push({ texto: nota, tipo: 'info' });
  }
  if (nivelAjuda) {
    const etapa = NIVEIS_AJUDA.find((e) => e.n === nivelAjuda);
    linhas.push({ texto: `mostrando até a etapa ${etapa.n} · ${etapa.rotulo} — para mudar, use o botão "?" lá em cima.`, tipo: 'dica' });
  }
  return linhas;
}
