'use strict';
/* ============================================================
 * app.js — liga tudo: terminal, grafos, painel de PRs,
 * cenários, desfazer e histórico de comandos.
 * ============================================================ */

let estado = null;
let cenarioAtual = 'inicio';
const pilhaDesfazer = [];
const pilhaRefazer = [];
const historico = [];
let posHistorico = 0;

/* ids de commits presentes na última renderização (para animar só os novos) */
let idsAnteriores = { local: new Set(), remoto: new Set() };

const el = (id) => document.getElementById(id);
const saida = el('saida');
const entrada = el('entrada');

/* ---------------- terminal ---------------- */

function linhaHtmlPrompt() {
  const branch = estado.local.head;
  const cor = corDaLane(laneDe(estado.local, branch));
  return `<span class="p-user">aluno@aula</span><span class="p-sep">:</span>` +
    `<span class="p-caminho">~/projeto</span> ` +
    `<span class="p-branch" style="color:${cor}">(${branch})</span><span class="p-sep">$</span>`;
}

function imprimir(texto, tipo = 'ok') {
  const div = document.createElement('div');
  div.className = 'linha linha-' + tipo;
  div.textContent = texto;
  saida.appendChild(div);
}

function imprimirEco(comando) {
  const div = document.createElement('div');
  div.className = 'linha linha-cmd';
  div.innerHTML = linhaHtmlPrompt() + ' ';
  div.appendChild(document.createTextNode(comando));
  saida.appendChild(div);
}

function rolarTerminal() { saida.scrollTop = saida.scrollHeight; }

/* ---------------- desfazer / snapshots ---------------- */

function salvarSnapshot() {
  pilhaDesfazer.push(JSON.stringify(estado));
  if (pilhaDesfazer.length > 100) pilhaDesfazer.shift();
}

function desfazer() {
  if (!pilhaDesfazer.length) {
    imprimir('nada para desfazer.', 'dica');
    rolarTerminal();
    return;
  }
  pilhaRefazer.push(JSON.stringify(estado));
  estado = JSON.parse(pilhaDesfazer.pop());
  imprimir('↩ última ação desfeita.', 'info');
  render(false);
  rolarTerminal();
}

function refazer() {
  if (!pilhaRefazer.length) {
    imprimir('nada para refazer.', 'dica');
    rolarTerminal();
    return;
  }
  pilhaDesfazer.push(JSON.stringify(estado));
  estado = JSON.parse(pilhaRefazer.pop());
  imprimir('↪ ação refeita.', 'info');
  render(false);
  rolarTerminal();
}

/* ---------------- renderização ---------------- */

function idsDe(repo) { return new Set(Object.keys(repo.commits)); }

function render(animar = true) {
  const novosLocal = new Set();
  const novosRemoto = new Set();
  if (animar) {
    for (const id of idsDe(estado.local)) if (!idsAnteriores.local.has(id)) novosLocal.add(id);
    for (const id of idsDe(estado.remoto)) if (!idsAnteriores.remoto.has(id)) novosRemoto.add(id);
  }
  desenharGrafo(estado.local, el('grafo-local'), { ehLocal: true, novos: novosLocal });
  desenharGrafo(estado.remoto, el('grafo-remoto'), { ehLocal: false, novos: novosRemoto });
  idsAnteriores = { local: idsDe(estado.local), remoto: idsDe(estado.remoto) };

  if (novosLocal.size) rolarParaFim('scroll-local');
  if (novosRemoto.size) rolarParaFim('scroll-remoto');

  el('prompt').innerHTML = linhaHtmlPrompt();
  el('desfazer').disabled = !pilhaDesfazer.length;
  el('refazer').disabled = !pilhaRefazer.length;
  renderArquivos();
  renderPRs();
  renderColegaBranches();
  salvarAutomatico();
}

/* ---------------- salvamento automático ---------------- */

const CHAVE_SALVA = 'ramifica-grafo';

function salvarAutomatico() {
  try {
    localStorage.setItem(CHAVE_SALVA, JSON.stringify({ v: 1, cenario: cenarioAtual, estado }));
  } catch (e) { /* navegador sem localStorage — segue sem salvar */ }
}

function lerSalvo() {
  try {
    const bruto = localStorage.getItem(CHAVE_SALVA);
    if (!bruto) return null;
    const salvo = JSON.parse(bruto);
    if (salvo && salvo.estado && salvo.estado.local && salvo.estado.remoto) return salvo;
  } catch (e) { /* dado corrompido — ignora */ }
  return null;
}

/* Faixa "área de trabalho" no painel do repositório local. */
function renderArquivos() {
  const div = el('arquivos');
  const { modificados, stage } = estado.arquivos;
  div.innerHTML = '';
  if (!modificados.length && !stage.length) {
    div.innerHTML = '<span class="arq-vazio">área de trabalho limpa — digite <code>editar</code> no terminal para simular uma mudança</span>';
    return;
  }
  for (const a of stage) {
    const s = document.createElement('span');
    s.className = 'arq arq-stage';
    s.textContent = '▣ ' + a + ' · no stage';
    div.appendChild(s);
  }
  for (const a of modificados) {
    const s = document.createElement('span');
    s.className = 'arq arq-mod';
    s.textContent = '✎ ' + a + ' · modificado';
    div.appendChild(s);
  }
}

function rolarParaFim(id) {
  const c = el(id);
  c.scrollTop = c.scrollHeight;
}

/* ---------------- execução de comandos ---------------- */

function executar(comando) {
  imprimirEco(comando);
  if (comando.trim()) {
    historico.push(comando);
    posHistorico = historico.length;
  }

  salvarSnapshot();
  const r = executarComando(estado, comando);
  if (!r.mudou) pilhaDesfazer.pop();
  else pilhaRefazer.length = 0; // uma ação nova invalida o "refazer"

  if (r.limpar) saida.innerHTML = '';
  for (const l of r.linhas) imprimir(l.texto, l.tipo);

  render(r.mudou);
  rolarTerminal();
}

/* ---------------- autocompletar ---------------- */

const CHAVE_AUTOCOMPLETE = 'ramifica-autocomplete';
const chkAutocomplete = el('autocomplete-chk');
let autocompleteAtivo = true;
try { autocompleteAtivo = localStorage.getItem(CHAVE_AUTOCOMPLETE) !== '0'; } catch (e) {}
chkAutocomplete.checked = autocompleteAtivo;
let sugestaoAtual = null;

chkAutocomplete.addEventListener('change', () => {
  autocompleteAtivo = chkAutocomplete.checked;
  try { localStorage.setItem(CHAVE_AUTOCOMPLETE, autocompleteAtivo ? '1' : '0'); } catch (e) {}
  atualizarFantasma();
  entrada.focus();
});

function atualizarFantasma() {
  sugestaoAtual = autocompleteAtivo && estado ? sugerirAutocomplete(estado, entrada.value) : null;
  /* se o texto passou da largura do campo, o input rola e o fantasma não —
   * melhor esconder a sugestão do que mostrá-la desalinhada */
  if (entrada.scrollWidth > entrada.clientWidth) {
    el('fantasma-digitado').textContent = '';
    el('fantasma-resto').textContent = '';
    return;
  }
  el('fantasma-digitado').textContent = entrada.value;
  el('fantasma-resto').textContent = sugestaoAtual ? sugestaoAtual.slice(entrada.value.length) : '';
}

entrada.addEventListener('input', atualizarFantasma);

/* ---------------- destacar meus commits ---------------- */

const CHAVE_MEUS = 'ramifica-destacar-meus';
const chkMeus = el('meus-chk');
let destacarMeus = false;
try { destacarMeus = localStorage.getItem(CHAVE_MEUS) === '1'; } catch (e) {}
chkMeus.checked = destacarMeus;
document.body.classList.toggle('destacar-meus', destacarMeus);

chkMeus.addEventListener('change', () => {
  destacarMeus = chkMeus.checked;
  document.body.classList.toggle('destacar-meus', destacarMeus);
  try { localStorage.setItem(CHAVE_MEUS, destacarMeus ? '1' : '0'); } catch (e) {}
});

entrada.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    executar(entrada.value);
    entrada.value = '';
    atualizarFantasma();
  } else if (ev.key === 'Tab') {
    if (autocompleteAtivo) {
      ev.preventDefault();
      if (sugestaoAtual) {
        entrada.value = sugestaoAtual;
        atualizarFantasma();
      }
    }
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (posHistorico > 0) entrada.value = historico[--posHistorico];
    atualizarFantasma();
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (posHistorico < historico.length - 1) entrada.value = historico[++posHistorico];
    else { posHistorico = historico.length; entrada.value = ''; }
    atualizarFantasma();
  }
});

el('painel-terminal').addEventListener('click', (ev) => {
  if (window.getSelection().toString()) return; // deixa copiar texto
  if (ev.target.tagName !== 'INPUT') entrada.focus();
});

/* ---------------- painel de pull requests ---------------- */

/* Preferências de exibição dos PRs (só interface — o undo não mexe nelas). */
let prAreaMinimizada = false;
const prExpandidoOverride = {}; // numero -> true/false (vence o padrão)

function prEstaExpandido(pr) {
  if (pr.numero in prExpandidoOverride) return prExpandidoOverride[pr.numero];
  return pr.estado === 'aberto'; // abertos expandidos; merged/fechados compactos
}

function renderPRs() {
  const lista = el('lista-prs');
  lista.innerHTML = '';

  const abertos = estado.prs.filter((p) => p.estado === 'aberto').length;
  el('pr-contador').textContent = estado.prs.length
    ? `· ${estado.prs.length} no total, ${abertos} aberto(s)` : '';

  const toggle = el('pr-toggle');
  toggle.textContent = prAreaMinimizada ? '▸' : '▾';
  toggle.setAttribute('aria-expanded', String(!prAreaMinimizada));
  lista.hidden = prAreaMinimizada;
  if (prAreaMinimizada) formPR.hidden = true;

  if (prAreaMinimizada) return;

  if (!estado.prs.length) {
    lista.innerHTML = '<p class="pr-vazio">Nenhum pull request por aqui ainda.</p>';
  }

  for (const pr of estado.prs) {
    const card = document.createElement('div');
    const expandido = prEstaExpandido(pr);
    card.className = 'pr-card pr-' + pr.estado + (expandido ? '' : ' pr-compacto');

    const rotulos = { aberto: 'Aberto', merged: 'Merged', fechado: 'Fechado' };
    const icones = { aberto: '◉', merged: '⤳', fechado: '⊘' };
    const qtd = pr.estado === 'aberto' ? commitsDoPR(estado, pr.origem, pr.alvo).length : null;

    const linha1 = document.createElement('div');
    linha1.className = 'pr-linha1';
    linha1.innerHTML =
      `<span class="pr-badge pr-badge-${pr.estado}">${icones[pr.estado]} ${rotulos[pr.estado]}</span>` +
      `<span class="pr-titulo"></span>` +
      `<span class="pr-chevron">${expandido ? '▾' : '▸'}</span>`;
    linha1.querySelector('.pr-titulo').textContent = `#${pr.numero} ${pr.titulo}`;
    linha1.title = expandido ? 'Clique para minimizar' : 'Clique para expandir';
    linha1.addEventListener('click', () => {
      prExpandidoOverride[pr.numero] = !expandido;
      renderPRs();
    });
    card.appendChild(linha1);

    if (expandido) {
      const linha2 = document.createElement('div');
      linha2.className = 'pr-linha2';
      linha2.innerHTML =
        `<code>${pr.origem}</code> → <code>${pr.alvo}</code>` +
        (pr.autor ? ` · por ${pr.autor}` : '') +
        (qtd !== null ? ` · ${qtd} commit(s)` : '') +
        (pr.commitMerge ? ` · commit de merge <code>${pr.commitMerge}</code>` : '');
      card.appendChild(linha2);

      if (pr.estado === 'aberto') {
        const acoes = document.createElement('div');
        acoes.className = 'pr-acoes';

        const btnMerge = document.createElement('button');
        btnMerge.className = 'botao botao-verde';
        btnMerge.textContent = 'Fazer merge';
        btnMerge.addEventListener('click', () => acaoMergePR(pr.numero));

        const btnFechar = document.createElement('button');
        btnFechar.className = 'botao';
        btnFechar.textContent = 'Fechar sem merge';
        btnFechar.addEventListener('click', () => acaoFecharPR(pr.numero));

        acoes.append(btnMerge, btnFechar);
        card.appendChild(acoes);
      }

      if (pr.estado === 'fechado') {
        const acoes = document.createElement('div');
        acoes.className = 'pr-acoes';
        const btnReabrir = document.createElement('button');
        btnReabrir.className = 'botao';
        btnReabrir.textContent = 'Reabrir';
        btnReabrir.addEventListener('click', () => acaoReabrirPR(pr.numero));
        acoes.appendChild(btnReabrir);
        card.appendChild(acoes);
      }
    }
    lista.appendChild(card);
  }
}

el('pr-toggle').addEventListener('click', () => {
  prAreaMinimizada = !prAreaMinimizada;
  renderPRs();
});

/* ---------------- tooltip dos commits ---------------- */

const dicaCommit = el('dica-commit');

document.addEventListener('pointermove', (ev) => {
  const no = ev.target.closest ? ev.target.closest('.no') : null;
  if (!no) {
    dicaCommit.hidden = true;
    return;
  }
  if (dicaCommit.dataset.para !== no.dataset.id + no.dataset.msg) {
    dicaCommit.dataset.para = no.dataset.id + no.dataset.msg;
    dicaCommit.innerHTML = '';
    const titulo = document.createElement('div');
    titulo.className = 'dica-commit-titulo';
    titulo.textContent = no.dataset.id + (no.dataset.merge ? ' · commit de merge' : '');
    const msg = document.createElement('div');
    msg.textContent = no.dataset.msg;
    dicaCommit.append(titulo, msg);
    if (no.dataset.autor) {
      const autor = document.createElement('div');
      autor.className = 'dica-commit-arqs';
      autor.textContent = 'autor: ' + no.dataset.autor;
      dicaCommit.appendChild(autor);
    }
    if (no.dataset.arqs) {
      const arqs = document.createElement('div');
      arqs.className = 'dica-commit-arqs';
      arqs.textContent = 'arquivos: ' + no.dataset.arqs;
      dicaCommit.appendChild(arqs);
    }
  }
  dicaCommit.hidden = false;
  const margem = 14;
  const w = dicaCommit.offsetWidth;
  const h = dicaCommit.offsetHeight;
  let x = ev.clientX + margem;
  let y = ev.clientY + margem;
  if (x + w > window.innerWidth - 8) x = ev.clientX - w - margem;
  if (y + h > window.innerHeight - 8) y = ev.clientY - h - margem;
  dicaCommit.style.left = x + 'px';
  dicaCommit.style.top = y + 'px';
});

function acaoMergePR(numero) {
  const pr = estado.prs.find((p) => p.numero === numero);
  if (!pr) return;
  if (!commitsDoPR(estado, pr.origem, pr.alvo).length) {
    imprimir(`GitHub: o PR #${pr.numero} não tem nada novo para mesclar.`, 'info');
    rolarTerminal();
    return;
  }
  salvarSnapshot();
  pilhaRefazer.length = 0;
  const id = mesclarPR(estado, pr);
  prExpandidoOverride[pr.numero] = true; // recém-mesclado continua à vista
  imprimir(`GitHub: pull request #${pr.numero} mesclado em '${pr.alvo}' → commit ${id}.`, 'info');
  imprimir('  dica: use git pull para trazer o merge para o seu computador.', 'dica');
  render();
  rolarTerminal();
}

function acaoFecharPR(numero) {
  const pr = estado.prs.find((p) => p.numero === numero);
  if (!pr) return;
  salvarSnapshot();
  pilhaRefazer.length = 0;
  pr.estado = 'fechado';
  imprimir(`GitHub: pull request #${pr.numero} fechado sem merge.`, 'info');
  render(false);
  rolarTerminal();
}

function acaoReabrirPR(numero) {
  const pr = estado.prs.find((p) => p.numero === numero);
  if (!pr || pr.estado !== 'fechado') return;
  if (!(pr.origem in estado.remoto.branches)) {
    imprimir(`GitHub: não dá para reabrir o PR #${pr.numero} — a branch '${pr.origem}' não existe mais no origin.`, 'info');
    rolarTerminal();
    return;
  }
  const duplicado = estado.prs.find((p) => p.estado === 'aberto' && p.origem === pr.origem && p.alvo === pr.alvo);
  if (duplicado) {
    imprimir(`GitHub: já existe o PR #${duplicado.numero} aberto de '${pr.origem}' para '${pr.alvo}'.`, 'info');
    rolarTerminal();
    return;
  }
  salvarSnapshot();
  pilhaRefazer.length = 0;
  pr.estado = 'aberto';
  prExpandidoOverride[pr.numero] = true;
  imprimir(`GitHub: pull request #${pr.numero} reaberto (${pr.origem} → ${pr.alvo}).`, 'info');
  render(false);
  rolarTerminal();
}

/* --- formulário de novo PR --- */

const formPR = el('form-pr');

function abrirFormularioPR() {
  const branches = Object.keys(estado.remoto.branches).sort();
  if (branches.length < 2) {
    mostrarErroPR('O GitHub só conhece ' + (branches.length ? `a branch '${branches[0]}'` : 'nenhuma branch') +
      '. Envie outra com git push para poder abrir um PR.');
    formPR.hidden = false;
    return;
  }
  preencherSelect(el('pr-alvo'), branches, 'main');
  preencherSelect(el('pr-origem'), branches, branches.find((b) => b !== el('pr-alvo').value));
  el('pr-titulo').value = '';
  mostrarErroPR('');
  formPR.hidden = false;
  el('pr-origem').focus();
}

function preencherSelect(select, opcoes, valor) {
  select.innerHTML = '';
  for (const o of opcoes) {
    const opt = document.createElement('option');
    opt.value = opt.textContent = o;
    select.appendChild(opt);
  }
  if (valor) select.value = valor;
}

function mostrarErroPR(msg) {
  const p = el('pr-erro');
  p.textContent = msg;
  p.hidden = !msg;
}

el('novo-pr').addEventListener('click', () => {
  if (prAreaMinimizada) { prAreaMinimizada = false; renderPRs(); }
  if (formPR.hidden) abrirFormularioPR();
  else formPR.hidden = true;
});
el('pr-cancelar').addEventListener('click', () => { formPR.hidden = true; });

formPR.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const alvo = el('pr-alvo').value;
  const origem = el('pr-origem').value;
  if (!origem || !alvo) return;
  if (origem === alvo) {
    mostrarErroPR('Escolha branches diferentes — não dá para mesclar uma branch nela mesma.');
    return;
  }
  if (!commitsDoPR(estado, origem, alvo).length) {
    mostrarErroPR(`Não há nada para mesclar: '${origem}' não tem commits novos em relação a '${alvo}'.`);
    return;
  }
  const jaExiste = estado.prs.find((p) => p.estado === 'aberto' && p.origem === origem && p.alvo === alvo);
  if (jaExiste) {
    mostrarErroPR(`Já existe o PR #${jaExiste.numero} aberto de '${origem}' para '${alvo}'.`);
    return;
  }
  salvarSnapshot();
  pilhaRefazer.length = 0;
  const pr = abrirPR(estado, origem, alvo, el('pr-titulo').value.trim());
  formPR.hidden = true;
  imprimir(`GitHub: pull request #${pr.numero} aberto (${origem} → ${alvo}).`, 'info');
  render(false);
  rolarTerminal();
});

/* ---------------- simular colegas ---------------- */

const NOMES_COLEGAS = [
  'Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Felipe', 'Gabi', 'Hugo',
  'Íris', 'João', 'Karen', 'Léo', 'Marina', 'Nina', 'Otávio', 'Paula',
  'Rafa', 'Sofia', 'Tiago', 'Vera',
];
let ultimoColega = null;

function sortearColega() {
  let nome;
  do {
    nome = NOMES_COLEGAS[Math.floor(Math.random() * NOMES_COLEGAS.length)];
  } while (nome === ultimoColega && NOMES_COLEGAS.length > 1);
  ultimoColega = nome;
  return nome;
}

const COMMITS_DA_COLEGA = [
  'fix: corrige o rodapé',
  'docs: atualiza o README',
  'style: melhora as cores do menu',
  'refactor: remove código antigo',
  'test: ajusta os testes',
];

/* Nomes no padrão git flow: tipo/descrição (feature, bugfix, hotfix, release). */
const BRANCHES_GITFLOW = [
  'feature/carrinho-de-compras',
  'feature/pagina-de-perfil',
  'bugfix/rodape-desalinhado',
  'feature/avaliacoes',
  'hotfix/link-quebrado',
  'release/1.1.0',
  'feature/modo-noturno',
  'bugfix/menu-mobile',
];

const FEATURES_DA_COLEGA = [
  { branch: 'feature-navbar', titulo: 'Nova barra de navegação', msgs: ['feat: cria a navbar', 'feat: deixa a navbar responsiva'] },
  { branch: 'feature-busca', titulo: 'Campo de busca no site', msgs: ['feat: adiciona o campo de busca'] },
  { branch: 'fix-imagens', titulo: 'Conserta as imagens quebradas', msgs: ['fix: corrige os caminhos das imagens'] },
];

function colegaPodeAgir() {
  if (estado.remoto.branches.main) return true;
  imprimir('GitHub: a main ainda não existe no origin — faça um git push primeiro.', 'info');
  rolarTerminal();
  return false;
}

/* Select "commit em <branch>": sempre espelha as branches do origin. */
const selColegaBranch = el('colega-branch-alvo');

function renderColegaBranches() {
  const branches = Object.keys(estado.remoto.branches).sort();
  const nomes = branches.length ? branches : ['main'];
  const atual = selColegaBranch.value;
  selColegaBranch.innerHTML = '';
  for (const b of nomes) {
    const opt = document.createElement('option');
    opt.value = opt.textContent = b;
    selColegaBranch.appendChild(opt);
  }
  selColegaBranch.value = nomes.includes(atual) ? atual
    : (nomes.includes('main') ? 'main' : nomes[0]);
}

el('colega-commit').addEventListener('click', () => {
  if (!colegaPodeAgir()) return;
  const branch = selColegaBranch.value;
  if (!(branch in estado.remoto.branches)) { renderColegaBranches(); return; }
  salvarSnapshot();
  pilhaRefazer.length = 0;
  const nome = sortearColega();
  const msg = COMMITS_DA_COLEGA[estado.contador % COMMITS_DA_COLEGA.length];
  const id = colegaCommita(estado, branch, msg, nome);
  const onde = branch === 'main' ? 'na main' : `na branch ${branch}`;
  imprimir(`GitHub: ${nome} enviou o commit ${id} ${onde} — "${msg}".`, 'info');
  if (branch === 'main') {
    imprimir('  dica: seu computador ainda não sabe disso — use git fetch para ver, ou git pull para trazer.', 'dica');
  } else {
    imprimir(`  dica: git fetch baixa a novidade; na branch ${branch}, git pull traz o commit para a sua cópia.`, 'dica');
  }
  render();
  rolarTerminal();
});

el('colega-branch').addEventListener('click', () => {
  if (!colegaPodeAgir()) return;
  salvarSnapshot();
  pilhaRefazer.length = 0;
  const nome = sortearColega();
  const branch = BRANCHES_GITFLOW.find((b) => !(b in estado.remoto.branches))
    || 'feature/ideia-de-' + nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '-' + (estado.contador + 1);
  colegaCriaBranch(estado, branch);
  imprimir(`GitHub: ${nome} criou a branch ${branch} a partir da main.`, 'info');
  imprimir(`  dica: use "✎ commit em ${branch}" para o colega trabalhar nela, e git fetch + git checkout ${branch} para você.`, 'dica');
  render();
  selColegaBranch.value = branch; // já deixa pronta para o próximo commit do colega
  rolarTerminal();
});

el('colega-pr').addEventListener('click', () => {
  if (!colegaPodeAgir()) return;
  salvarSnapshot();
  pilhaRefazer.length = 0;
  const nome = sortearColega();
  const escolha = FEATURES_DA_COLEGA.find((f) => !(f.branch in estado.remoto.branches));
  const dados = escolha || {
    branch: `feature-${nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}-${estado.prContador + 1}`,
    titulo: `Melhorias de ${nome}`,
    msgs: ['chore: faz melhorias no projeto'],
  };
  const { pr, idMerge } = colegaCriaFeatureEMesclaPR(estado, dados.branch, dados.titulo, dados.msgs, nome);
  imprimir(`GitHub: ${nome} criou a branch ${dados.branch}, abriu o PR #${pr.numero} e fez o merge → commit ${idMerge} na main.`, 'info');
  imprimir(`  dica: use git pull na main para trazer o trabalho de ${nome} para o seu computador.`, 'dica');
  render();
  rolarTerminal();
});

/* ---------------- modal de ajuda ---------------- */

const modalAjuda = el('modal-ajuda');

/* Monta a célula do comando com "sintaxe" destacada: o git recua,
 * o subcomando fala, placeholders (<id>, [arquivo]…) sussurram. */
function celulaDeComando(grupo, cmd) {
  const td = document.createElement('td');
  if (grupo.titulo === 'Atalhos') {
    cmd.split(' + ').forEach((parte, i) => {
      if (i) td.appendChild(document.createTextNode(' + '));
      const k = document.createElement('kbd');
      k.className = 'tecla';
      k.textContent = parte;
      td.appendChild(k);
    });
    return td;
  }
  cmd.split(' ').forEach((token, i) => {
    if (i) td.appendChild(document.createTextNode(' '));
    const s = document.createElement('span');
    if (i === 0 && token === 'git') s.className = 'aj-git';
    else if (/[<>\[\]|"()]/.test(token)) s.className = 'aj-arg';
    else s.className = 'aj-cmd';
    s.textContent = token;
    td.appendChild(s);
  });
  return td;
}

(function montarAjuda() {
  const corpo = el('ajuda-conteudo');
  AJUDA_GRUPOS.forEach((grupo, i) => {
    const sec = document.createElement('section');
    sec.className = 'ajuda-grupo';
    sec.style.setProperty('--cor-grupo', corDaLane(i)); // cores das lanes do grafo
    const h = document.createElement('h3');
    h.textContent = grupo.titulo;
    sec.appendChild(h);
    const tabela = document.createElement('table');
    tabela.className = 'ajuda-tabela';
    for (const [cmd, desc, nivel] of grupo.itens) {
      const tr = document.createElement('tr');
      tr.dataset.nivel = nivel;
      const tdDesc = document.createElement('td');
      tdDesc.textContent = desc;
      tr.append(celulaDeComando(grupo, cmd), tdDesc);
      tabela.appendChild(tr);
    }
    sec.appendChild(tabela);
    corpo.appendChild(sec);
  });
})();

(function montarDefinicoes() {
  const cont = el('ajuda-defs');
  DEFINICOES_GIT.forEach((grupo, gi) => {
  const sec = document.createElement('section');
  sec.className = 'ajuda-grupo';
  /* as cores continuam a sequência de lanes da coluna de comandos */
  sec.style.setProperty('--cor-grupo', corDaLane(AJUDA_GRUPOS.length + gi));
  const h = document.createElement('h3');
  h.textContent = grupo.titulo;
  sec.appendChild(h);
  for (const [termo, definicao, exemplos, nivel] of grupo.itens) {
    const item = document.createElement('details'); // FAQ: fechado por padrão,
    item.className = 'def-item';                    // e vários podem ficar abertos
    item.dataset.nivel = nivel;
    const t = document.createElement('summary');
    t.className = 'def-termo';
    t.textContent = termo;
    const d = document.createElement('p');
    d.className = 'def-texto';
    d.textContent = definicao;
    item.append(t, d);
    if (exemplos) {
      const bloco = document.createElement('div');
      bloco.className = 'def-exemplos';
      for (const ex of exemplos) {
        const linha = document.createElement('div');
        linha.className = 'def-exemplo';
        /* destaca o prefixo do exemplo: "tipo:" (commit) ou "tipo/" (branch) */
        const corte = ex.indexOf(':') > 0 ? ex.indexOf(':') : ex.indexOf('/');
        if (corte > 0) {
          const tipo = document.createElement('b');
          tipo.textContent = ex.slice(0, corte + 1);
          linha.appendChild(tipo);
          linha.appendChild(document.createTextNode(ex.slice(corte + 1)));
        } else {
          linha.textContent = ex;
        }
        bloco.appendChild(linha);
      }
      item.appendChild(bloco);
    }
    sec.appendChild(item);
  }
  cont.appendChild(sec);
  });
})();

/* expandir/recolher todos os conceitos de uma vez */
const btnDefsToggle = el('defs-toggle');

function itensDefs() {
  return [...document.querySelectorAll('#ajuda-defs .def-item')];
}

function atualizarBotaoDefs() {
  const itens = itensDefs().filter((d) => !d.hidden);
  const todosAbertos = itens.length && itens.every((d) => d.open);
  btnDefsToggle.textContent = todosAbertos ? 'recolher tudo' : 'expandir tudo';
}

btnDefsToggle.addEventListener('click', () => {
  const itens = itensDefs().filter((d) => !d.hidden);
  const abrir = itens.some((d) => !d.open);
  for (const d of itens) d.open = abrir;
  atualizarBotaoDefs();
});

/* o evento toggle não borbulha — captura no container para
 * manter o rótulo certo quando um item é aberto individualmente */
el('ajuda-defs').addEventListener('toggle', atualizarBotaoDefs, true);

/* filtro da ajuda: cruza o texto digitado (sem acentos) com a etapa
 * escolhida nos chips — os dois valem ao mesmo tempo */
function semAcentos(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function filtrarAjuda() {
  const busca = semAcentos(el('ajuda-filtro').value.trim());
  const naEtapa = (item) => !nivelAjuda || +item.dataset.nivel <= nivelAjuda;

  let temComando = false;
  document.querySelectorAll('#ajuda-conteudo .ajuda-grupo').forEach((sec) => {
    let visiveis = 0;
    sec.querySelectorAll('tr').forEach((tr) => {
      const mostra = naEtapa(tr) && (!busca || semAcentos(tr.textContent).includes(busca));
      tr.hidden = !mostra;
      if (mostra) visiveis++;
    });
    sec.hidden = !visiveis;
    if (visiveis) temComando = true;
  });
  el('ajuda-vazio-cmd').hidden = temComando;

  let temDef = false;
  document.querySelectorAll('#ajuda-defs .ajuda-grupo').forEach((sec) => {
    let visiveis = 0;
    sec.querySelectorAll('.def-item').forEach((item) => {
      const mostra = naEtapa(item) && (!busca || semAcentos(item.textContent).includes(busca));
      item.hidden = !mostra;
      item.open = !!busca && mostra; // filtrando: já abre a resposta; limpou: recolhe
      if (mostra) visiveis++;
    });
    sec.hidden = !visiveis;
    if (visiveis) temDef = true;
  });
  el('ajuda-vazio-def').hidden = temDef;
  atualizarBotaoDefs();
}

el('ajuda-filtro').addEventListener('input', filtrarAjuda);

/* chips de etapa: o professor ensina aos poucos, então a ajuda pode
 * mostrar só o que já foi visto; a escolha fica salva entre sessões */
const CHAVE_NIVEL = 'ramifica-nivel-ajuda';
try { nivelAjuda = +localStorage.getItem(CHAVE_NIVEL) || 0; } catch (e) {}

(function montarNiveis() {
  const barra = el('ajuda-niveis');
  const botoes = [];

  function escolher(n) {
    nivelAjuda = n;
    try { localStorage.setItem(CHAVE_NIVEL, String(n)); } catch (e) {}
    for (const b of botoes) {
      const ativo = +b.dataset.nivel === n;
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-pressed', ativo);
    }
    filtrarAjuda();
  }

  function chip(nivel, rotulo, titulo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nivel-chip';
    b.dataset.nivel = nivel;
    b.textContent = rotulo;
    b.title = titulo;
    b.addEventListener('click', () => escolher(nivel));
    botoes.push(b);
    barra.appendChild(b);
  }

  chip(0, 'tudo', 'mostrar todos os comandos e conceitos');
  for (const e of NIVEIS_AJUDA) chip(e.n, `${e.n} · ${e.rotulo}`, e.descricao + ' (mostra também as etapas anteriores)');
  escolher(nivelAjuda); // aplica a escolha salva (ou "tudo")
})();

function abrirAjuda() {
  modalAjuda.hidden = false;
  el('ajuda-filtro').focus();
  el('ajuda-filtro').select();
}

function fecharAjuda() {
  modalAjuda.hidden = true;
  entrada.focus();
}

el('ajuda').addEventListener('click', abrirAjuda);
el('ajuda-fechar').addEventListener('click', fecharAjuda);
modalAjuda.addEventListener('click', (ev) => {
  if (ev.target === modalAjuda) fecharAjuda(); // clique no fundo escuro fecha
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && !modalAjuda.hidden) fecharAjuda();
});

/* ---------------- cenários ---------------- */

function carregarCenario(chave, anunciar = true) {
  cenarioAtual = chave;
  estado = CENARIOS[chave].montar();
  pilhaDesfazer.length = 0;
  pilhaRefazer.length = 0;
  idsAnteriores = { local: new Set(), remoto: new Set() };
  formPR.hidden = true;
  if (anunciar) {
    imprimir('▸ cenário: ' + CENARIOS[chave].nome, 'info');
    imprimir(CENARIOS[chave].descricao, 'dica');
  }
  render(false);
  rolarParaFim('scroll-local');
  rolarParaFim('scroll-remoto');
  rolarTerminal();
  atualizarFantasma(); // as branches mudaram — refaz a sugestão do autocompletar
  entrada.focus();
}

const seletorCenario = el('cenario');
for (const [chave, c] of Object.entries(CENARIOS)) {
  const opt = document.createElement('option');
  opt.value = chave;
  opt.textContent = c.nome;
  seletorCenario.appendChild(opt);
}
seletorCenario.addEventListener('change', () => carregarCenario(seletorCenario.value));

el('desfazer').addEventListener('click', desfazer);
el('refazer').addEventListener('click', refazer);
el('reiniciar').addEventListener('click', () => {
  imprimir('⟲ cenário reiniciado.', 'info');
  carregarCenario(cenarioAtual, false);
});

/* ---------------- novo / exportar / importar ---------------- */

el('novo').addEventListener('click', () => {
  imprimir('✚ projeto novo em folha.', 'info');
  seletorCenario.value = 'vazio';
  carregarCenario('vazio', true);
});

el('exportar').addEventListener('click', () => {
  const dados = JSON.stringify({ v: 1, cenario: cenarioAtual, estado }, null, 2);
  const blob = new Blob([dados], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ramifica-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
  imprimir('⇩ grafo exportado como arquivo JSON — guarde para usar na próxima aula.', 'info');
  rolarTerminal();
});

el('importar').addEventListener('click', () => el('arquivo-importar').click());

el('arquivo-importar').addEventListener('change', (ev) => {
  const arquivo = ev.target.files[0];
  ev.target.value = '';
  if (!arquivo) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const dados = JSON.parse(leitor.result);
      if (!dados || !dados.estado || !dados.estado.local || !dados.estado.remoto) throw new Error('formato');
      salvarSnapshot();
      pilhaRefazer.length = 0;
      estado = dados.estado;
      if (dados.cenario in CENARIOS) {
        cenarioAtual = dados.cenario;
        seletorCenario.value = dados.cenario;
      }
      imprimir(`⇧ grafo importado de "${arquivo.name}".`, 'info');
      if (estado.exercicio) {
        for (const l of formatarExercicio(estado.exercicio)) imprimir(l.texto, l.tipo);
        imprimir('digite exercicio a qualquer momento para rever o enunciado.', 'dica');
      }
      render(false);
      rolarParaFim('scroll-local');
      rolarParaFim('scroll-remoto');
    } catch (e) {
      imprimir(`não consegui importar "${arquivo.name}" — o arquivo não parece um grafo do Ramifica.`, 'erro');
    }
    rolarTerminal();
  };
  leitor.readAsText(arquivo);
});

/* ---------------- minimizar / maximizar painéis ---------------- */

const layoutPaineis = { min: { local: false, github: false, terminal: false }, max: null };
/* tamanhos escolhidos arrastando os divisores (null = padrão do CSS) */
const tamanhos = { colunaPct: null, terminalPx: null };

function atualizarLayout() {
  const palco = document.querySelector('.palco');
  const paineis = {
    local: document.querySelector('.painel-local'),
    github: document.querySelector('.painel-github'),
    terminal: document.querySelector('.painel-terminal'),
  };
  for (const [chave, painel] of Object.entries(paineis)) {
    painel.classList.toggle('painel-max', layoutPaineis.max === chave);
    painel.classList.toggle('painel-min', layoutPaineis.max !== chave && layoutPaineis.min[chave]);
  }
  palco.classList.toggle('tem-max', !!layoutPaineis.max);
  if (layoutPaineis.max) {
    palco.style.gridTemplateColumns = '';
    palco.style.gridTemplateRows = '';
    return;
  }
  const m = layoutPaineis.min;
  const G = '14px'; // trilha dos divisores

  if (m.local && m.github) palco.style.gridTemplateColumns = `1fr ${G} 1fr`;
  else if (m.local) palco.style.gridTemplateColumns = `300px ${G} 1fr`;
  else if (m.github) palco.style.gridTemplateColumns = `1fr ${G} 300px`;
  else if (tamanhos.colunaPct !== null) {
    palco.style.gridTemplateColumns =
      `minmax(240px, ${tamanhos.colunaPct}fr) ${G} minmax(240px, ${100 - tamanhos.colunaPct}fr)`;
  } else palco.style.gridTemplateColumns = '';

  if (m.local && m.github) palco.style.gridTemplateRows = m.terminal ? `auto ${G} auto` : `auto ${G} 1fr`;
  else if (m.terminal) palco.style.gridTemplateRows = `minmax(0, 1fr) ${G} auto`;
  else if (tamanhos.terminalPx !== null) {
    palco.style.gridTemplateRows = `minmax(0, 1fr) ${G} ${tamanhos.terminalPx}px`;
  } else palco.style.gridTemplateRows = '';
}

/* ---- arrastar os divisores para redimensionar ---- */

function ligarArraste(gutter, eixo) {
  gutter.addEventListener('pointerdown', (ev) => {
    if (layoutPaineis.max) return;
    if (eixo === 'h' && layoutPaineis.min.terminal) return;
    if (eixo === 'v' && (layoutPaineis.min.local || layoutPaineis.min.github)) return;
    ev.preventDefault();
    gutter.setPointerCapture(ev.pointerId);
    gutter.classList.add('arrastando');
    document.body.classList.add('redimensionando', 'redimensionando-' + eixo);
    const palco = document.querySelector('.palco');

    const aoMover = (mv) => {
      const r = palco.getBoundingClientRect();
      if (eixo === 'v') {
        const pct = ((mv.clientX - r.left) / r.width) * 100;
        tamanhos.colunaPct = Math.min(78, Math.max(22, pct));
      } else {
        const px = r.bottom - 14 - mv.clientY;
        tamanhos.terminalPx = Math.min(r.height - 220, Math.max(110, px));
      }
      atualizarLayout();
    };
    const aoSoltar = () => {
      gutter.classList.remove('arrastando');
      document.body.classList.remove('redimensionando', 'redimensionando-' + eixo);
      gutter.removeEventListener('pointermove', aoMover);
      gutter.removeEventListener('pointerup', aoSoltar);
    };
    gutter.addEventListener('pointermove', aoMover);
    gutter.addEventListener('pointerup', aoSoltar);
  });
}

ligarArraste(el('gutter-v'), 'v');
ligarArraste(el('gutter-h'), 'h');

/* Ctrl/Cmd + J abre e colapsa o terminal. */
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'j') {
    ev.preventDefault();
    if (layoutPaineis.max === 'terminal') layoutPaineis.max = null;
    else layoutPaineis.min.terminal = !layoutPaineis.min.terminal;
    atualizarLayout();
    if (!layoutPaineis.min.terminal) entrada.focus();
  }
});

document.querySelectorAll('.btn-painel').forEach((botao) => {
  botao.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const chave = botao.dataset.painel;
    if (botao.classList.contains('btn-max')) {
      layoutPaineis.max = layoutPaineis.max === chave ? null : chave;
      if (layoutPaineis.max === chave) layoutPaineis.min[chave] = false;
    } else {
      if (layoutPaineis.max === chave) layoutPaineis.max = null;
      layoutPaineis.min[chave] = !layoutPaineis.min[chave];
    }
    atualizarLayout();
  });
});

/* Clicar no título de um painel minimizado o restaura. */
document.querySelectorAll('.painel-titulo').forEach((titulo) => {
  titulo.addEventListener('click', (ev) => {
    if (ev.target.closest('.btn-painel')) return;
    const painel = titulo.closest('.painel');
    if (!painel.classList.contains('painel-min')) return;
    for (const chave of ['local', 'github', 'terminal']) {
      if (painel.classList.contains('painel-' + chave)) layoutPaineis.min[chave] = false;
    }
    atualizarLayout();
  });
});

/* ---------------- início ---------------- */

imprimir('Bem-vindos! Este terminal entende os comandos git básicos.', 'info');
imprimir('digite help para ver a lista, ou escolha um cenário lá em cima.', 'dica');

/* A URL pode preparar a demonstração da aula:
 *   index.html#cenario=feature&cmds=git push;git status
 * carrega o cenário e já executa os comandos, separados por ';'.
 * Sem nada na URL, o último grafo salvo automaticamente é restaurado. */
(function iniciar() {
  const params = new URLSearchParams(location.hash.slice(1));
  const temHash = params.get('cenario') || params.get('cmds');

  if (!temHash) {
    const salvo = lerSalvo();
    if (salvo) {
      cenarioAtual = salvo.cenario in CENARIOS ? salvo.cenario : 'inicio';
      seletorCenario.value = cenarioAtual;
      estado = salvo.estado;
      imprimir('▸ grafo da última vez restaurado automaticamente.', 'info');
      imprimir('use ⟲ Reiniciar para voltar ao começo do cenário, ou ✚ Novo para partir do zero.', 'dica');
      render(false);
      rolarParaFim('scroll-local');
      rolarParaFim('scroll-remoto');
      rolarTerminal();
      entrada.focus();
      return;
    }
  }

  const chave = params.get('cenario') in CENARIOS ? params.get('cenario') : 'inicio';
  carregarCenario(chave, true);
  seletorCenario.value = chave;
  const cmds = params.get('cmds');
  if (cmds) for (const c of cmds.split(';')) if (c.trim()) executar(c.trim());
})();
