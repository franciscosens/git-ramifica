'use strict';
/* ============================================================
 * repo.js — o "motor git" do simulador.
 * Só lógica pura: nada aqui mexe na tela.
 * ============================================================ */

/* Cores das colunas (lanes) das branches — paleta categórica
 * validada para fundo escuro e daltonismo. A ordem importa. */
const CORES_LANE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9'];

function corDaLane(indice) {
  return CORES_LANE[indice % CORES_LANE.length];
}

function novoEstado() {
  return {
    contador: 0,     // gera os ids C1, C2, C3… (compartilhado entre os repositórios)
    prContador: 0,
    local: novoRepo(),
    remoto: novoRepo(),
    prs: [],
    arquivos: { modificados: [], stage: [] }, // área de trabalho do aluno
    stash: [], // pilha do git stash: { modificados, stage }
    worktrees: [], // pastas extras do git worktree: { caminho, branch }
  };
}

function novoRepo() {
  return {
    commits: {},      // id -> { id, ordem, pais: [], msg, branch }
    branches: {},     // nome -> id do commit da ponta
    lanes: {},        // nome da branch -> índice da coluna no grafo
    head: null,       // branch atual (usado só no repositório local)
    branchAnterior: null, // para onde o "git switch -" volta (usado só no local)
    refsRemotas: {},  // 'origin/main' -> id (usado só no repositório local)
  };
}

/* Garante que a branch tem uma coluna no grafo e devolve o índice. */
function laneDe(repo, branch) {
  if (!(branch in repo.lanes)) {
    const usadas = Object.values(repo.lanes);
    repo.lanes[branch] = usadas.length ? Math.max(...usadas) + 1 : 0;
  }
  return repo.lanes[branch];
}

/* ---------- consultas ---------- */

/* Todos os ancestrais de `id` (incluindo ele mesmo) que existem no repo. */
function ancestrais(repo, id) {
  const visto = new Set();
  const fila = [id];
  while (fila.length) {
    const atual = fila.pop();
    if (!atual || visto.has(atual) || !repo.commits[atual]) continue;
    visto.add(atual);
    fila.push(...repo.commits[atual].pais);
  }
  return visto;
}

/* `a` é ancestral de `b` (ou o próprio `b`)? */
function ehAncestral(repo, a, b) {
  if (!repo.commits[a] || !repo.commits[b]) return false;
  return ancestrais(repo, b).has(a);
}

/* Quantos commits `deId` tem que `emRelacaoA` não tem, e vice-versa. */
function frenteAtras(repo, deId, emRelacaoA) {
  const meus = ancestrais(repo, deId);
  const deles = ancestrais(repo, emRelacaoA);
  let frente = 0, atras = 0;
  for (const id of meus) if (!deles.has(id)) frente++;
  for (const id of deles) if (!meus.has(id)) atras++;
  return { frente, atras };
}

/* ---------- operações básicas ---------- */

function criarCommit(estado, repo, pais, msg, branch, arquivos = []) {
  estado.contador++;
  const id = 'C' + estado.contador;
  repo.commits[id] = { id, ordem: estado.contador, pais, msg, branch, arquivos };
  return id;
}

/* Commit na branch atual do repositório local — sempre seu. */
function commitar(estado, msg, arquivos = []) {
  const repo = estado.local;
  const ponta = repo.branches[repo.head];
  const id = criarCommit(estado, repo, ponta ? [ponta] : [], msg, repo.head, arquivos);
  repo.commits[id].autor = 'você';
  repo.branches[repo.head] = id;
  return id;
}

function criarBranch(estado, nome) {
  const repo = estado.local;
  repo.branches[nome] = repo.branches[repo.head];
  laneDe(repo, nome);
}

/* Copia para `destino` os commits que faltam para ele ter `pontaId` completo. */
function copiarCommits(origem, destino, pontaId) {
  const faltam = [...ancestrais(origem, pontaId)].filter((id) => !destino.commits[id]);
  faltam.sort((a, b) => origem.commits[a].ordem - origem.commits[b].ordem);
  for (const id of faltam) {
    const c = origem.commits[id];
    destino.commits[id] = { ...c, pais: [...c.pais] };
    laneDe(destino, c.branch);
  }
  return faltam; // ids que acabaram de chegar
}

/* Mescla `pontaOutra` na branch `branchAlvo` de `repo` (cuja ponta é `pontaAtual`).
 * Com `semFastForward`, sempre cria commit de merge (como git merge --no-ff). */
function mesclar(estado, repo, pontaAtual, pontaOutra, branchAlvo, msg, semFastForward = false) {
  if (ehAncestral(repo, pontaOutra, pontaAtual)) return { tipo: 'ja-atualizado' };
  const eraFastForward = ehAncestral(repo, pontaAtual, pontaOutra);
  if (eraFastForward && !semFastForward) {
    repo.branches[branchAlvo] = pontaOutra;
    return { tipo: 'fast-forward', id: pontaOutra };
  }
  const id = criarCommit(estado, repo, [pontaAtual, pontaOutra], msg, branchAlvo);
  repo.commits[id].autor = 'você'; // quem mescla é quem está no comando (a colega sobrescreve)
  repo.branches[branchAlvo] = id;
  return { tipo: 'merge', id, eraFastForward };
}

/* ---------- comunicação com o origin ---------- */

function push(estado, nomeBranch) {
  const { local, remoto } = estado;
  const pontaLocal = local.branches[nomeBranch];
  const pontaRemota = remoto.branches[nomeBranch];

  if (pontaRemota === pontaLocal) return { ok: true, novos: [], jaAtualizado: true };
  if (pontaRemota && !ehAncestral(local, pontaRemota, pontaLocal)) {
    return { ok: false, rejeitado: true };
  }
  const novos = copiarCommits(local, remoto, pontaLocal);
  const criouBranch = !pontaRemota;
  remoto.branches[nomeBranch] = pontaLocal;
  laneDe(remoto, nomeBranch);
  local.refsRemotas['origin/' + nomeBranch] = pontaLocal;
  return { ok: true, novos, criouBranch };
}

/* git fetch: baixa commits e atualiza as refs origin/*. */
function buscarDoRemoto(estado) {
  const { local, remoto } = estado;
  const novidades = [];
  let commitsNovos = [];
  for (const [nome, ponta] of Object.entries(remoto.branches)) {
    const ref = 'origin/' + nome;
    if (local.refsRemotas[ref] !== ponta) {
      commitsNovos = commitsNovos.concat(copiarCommits(remoto, local, ponta));
      novidades.push({ ref, ponta });
      local.refsRemotas[ref] = ponta;
    }
  }
  return { novidades, commitsNovos };
}

/* ---------- ações da "colega" (acontecem direto no GitHub) ---------- */

function colegaCommita(estado, branch, msg, autor = 'Ana') {
  const r = estado.remoto;
  const ponta = r.branches[branch];
  laneDe(r, branch);
  const id = criarCommit(estado, r, ponta ? [ponta] : [], msg, branch);
  r.commits[id].autor = autor;
  r.branches[branch] = id;
  return id;
}

/* A colega cria uma branch no GitHub a partir de outra (sem commits novos). */
function colegaCriaBranch(estado, nome, base = 'main') {
  const r = estado.remoto;
  r.branches[nome] = r.branches[base];
  laneDe(r, nome);
}

/* A colega cria uma branch a partir da main remota, commita,
 * abre o PR e já faz o merge — tudo no GitHub. */
function colegaCriaFeatureEMesclaPR(estado, nomeBranch, titulo, msgs, autor = 'Ana') {
  const r = estado.remoto;
  r.branches[nomeBranch] = r.branches.main;
  laneDe(r, nomeBranch);
  for (const m of msgs) colegaCommita(estado, nomeBranch, m, autor);
  const pr = abrirPR(estado, nomeBranch, 'main', titulo, autor);
  const idMerge = mesclarPR(estado, pr);
  r.commits[idMerge].autor = autor;
  return { pr, idMerge };
}

/* ---------- pull requests (vivem no "GitHub") ---------- */

/* Commits que entrariam no PR: alcançáveis a partir de `origem`, mas não de `alvo`. */
function commitsDoPR(estado, origem, alvo) {
  const r = estado.remoto;
  const deOrigem = ancestrais(r, r.branches[origem]);
  const deAlvo = ancestrais(r, r.branches[alvo]);
  return [...deOrigem].filter((id) => !deAlvo.has(id));
}

function abrirPR(estado, origem, alvo, titulo, autor = 'você') {
  estado.prContador++;
  const pr = {
    numero: estado.prContador,
    origem,
    alvo,
    titulo: titulo || `Mesclar ${origem} em ${alvo}`,
    autor,
    estado: 'aberto',
    commitMerge: null,
  };
  estado.prs.unshift(pr);
  return pr;
}

/* Como no GitHub: o botão "Merge" sempre cria um commit de merge. */
function mesclarPR(estado, pr) {
  const r = estado.remoto;
  const pontaAlvo = r.branches[pr.alvo];
  const pontaOrigem = r.branches[pr.origem];
  const id = criarCommit(
    estado, r, [pontaAlvo, pontaOrigem],
    `Merge pull request #${pr.numero} (${pr.origem} → ${pr.alvo})`,
    pr.alvo
  );
  r.commits[id].autor = 'você';
  r.branches[pr.alvo] = id;
  pr.estado = 'merged';
  pr.commitMerge = id;
  return id;
}
