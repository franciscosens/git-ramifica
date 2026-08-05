'use strict';
/* ============================================================
 * graph.js — desenha um repositório como grafo SVG.
 * Colunas = branches (lanes), linhas = commits em ordem.
 * ============================================================ */

const G = {
  LARGURA_LANE: 46,
  ALTURA_LINHA: 54,
  MARGEM_X: 30,
  MARGEM_Y: 34,
  RAIO: 14,
};

function escaparXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function larguraEtiqueta(texto) {
  return Math.round(texto.length * 7.2) + 16;
}

/* opcoes: { ehLocal: boolean, novos: Set<idCommit> } */
function desenharGrafo(repo, svg, opcoes = {}) {
  const commits = Object.values(repo.commits).sort((a, b) => a.ordem - b.ordem);

  if (!commits.length) {
    svg.setAttribute('width', 300);
    svg.setAttribute('height', 120);
    svg.innerHTML = `<text x="20" y="60" class="grafo-vazio">repositório vazio…</text>`;
    return;
  }

  const linhaDe = {};
  commits.forEach((c, i) => { linhaDe[c.id] = i; });

  const X = (c) => G.MARGEM_X + laneDe(repo, c.branch) * G.LARGURA_LANE;
  const Y = (c) => G.MARGEM_Y + linhaDe[c.id] * G.ALTURA_LINHA;

  /* ---- etiquetas (pills) por commit ---- */
  const etiquetas = {}; // idCommit -> [{texto, cor, classe, comHead}]
  const anotar = (id, etq) => (etiquetas[id] = etiquetas[id] || []).push(etq);

  for (const [nome, ponta] of Object.entries(repo.branches)) {
    anotar(ponta, {
      texto: nome,
      cor: corDaLane(laneDe(repo, nome)),
      classe: 'etiqueta-branch',
      comHead: opcoes.ehLocal && repo.head === nome,
    });
  }
  if (opcoes.ehLocal) {
    for (const [ref, ponta] of Object.entries(repo.refsRemotas)) {
      if (repo.commits[ponta]) anotar(ponta, { texto: ref, classe: 'etiqueta-remota' });
    }
  }
  /* HEAD primeiro, depois branches, depois origin/* */
  for (const lista of Object.values(etiquetas)) {
    lista.sort((a, b) => (b.comHead ? 1 : 0) - (a.comHead ? 1 : 0) ||
      (a.classe === 'etiqueta-remota' ? 1 : 0) - (b.classe === 'etiqueta-remota' ? 1 : 0));
  }

  const numLanes = Math.max(1, ...Object.values(repo.lanes).map((l) => l + 1));
  const inicioEtiquetas = G.MARGEM_X + (numLanes - 1) * G.LARGURA_LANE + G.RAIO + 18;

  let maiorFaixaEtiquetas = 0;
  for (const lista of Object.values(etiquetas)) {
    let w = 0;
    for (const e of lista) w += larguraEtiqueta(e.texto) + 6 + (e.comHead ? 52 : 0);
    maiorFaixaEtiquetas = Math.max(maiorFaixaEtiquetas, w);
  }

  const largura = inicioEtiquetas + maiorFaixaEtiquetas + G.MARGEM_X;
  const altura = G.MARGEM_Y * 2 + (commits.length - 1) * G.ALTURA_LINHA;

  /* ---- monta o SVG ---- */
  let arestas = '';
  let nos = '';
  let textos = '';

  for (const c of commits) {
    const x = X(c), y = Y(c);

    for (const paiId of c.pais) {
      const pai = repo.commits[paiId];
      if (!pai) continue;
      const px = X(pai), py = Y(pai);
      const cor = corDaLane(Math.max(laneDe(repo, c.branch), laneDe(repo, pai.branch)));
      if (px === x) {
        /* Há outro commit nesta coluna entre o pai e o filho? Então a linha
         * contorna por fora — é assim que uma divergência na mesma branch
         * (ex.: seu commit × commit do colega) aparece como bifurcação. */
        const bloqueado = commits.some((o) =>
          o !== c && o !== pai && X(o) === x &&
          linhaDe[o.id] > linhaDe[pai.id] && linhaDe[o.id] < linhaDe[c.id]);
        if (!bloqueado) {
          arestas += `<line x1="${x}" y1="${py}" x2="${x}" y2="${y}" stroke="${cor}"/>`;
        } else {
          const desvio = x + G.LARGURA_LANE * 0.7;
          const dy = (y - py) * 0.3;
          arestas += `<path d="M ${x} ${py} C ${desvio} ${py + dy}, ${desvio} ${y - dy}, ${x} ${y}" stroke="${cor}" fill="none"/>`;
        }
      } else {
        const ym = (py + y) / 2;
        arestas += `<path d="M ${px} ${py} C ${px} ${ym}, ${x} ${ym}, ${x} ${y}" stroke="${cor}" fill="none"/>`;
      }
    }

    const cor = corDaLane(laneDe(repo, c.branch));
    const ehMerge = c.pais.length > 1;
    const novo = opcoes.novos && opcoes.novos.has(c.id) ? ' no-novo' : '';
    const meu = !c.autor || c.autor === 'você' ? ' no-meu' : '';
    const arqs = (c.arquivos || []).join(', ');
    nos += `<g class="no${novo}${meu}" data-id="${c.id}" data-msg="${escaparXml(c.msg)}"` +
      ` data-arqs="${escaparXml(arqs)}"${c.autor ? ` data-autor="${escaparXml(c.autor)}"` : ''}` +
      `${ehMerge ? ' data-merge="1"' : ''}>` +
      `<circle cx="${x}" cy="${y}" r="${G.RAIO}" fill="${ehMerge ? cor : 'var(--superficie-grafo)'}" stroke="${cor}"/>` +
      `<text x="${x}" y="${y}" class="no-id${ehMerge ? ' no-id-merge' : ''}">${c.id}</text>` +
      `</g>`;

    /* etiquetas na calha da direita */
    const lista = etiquetas[c.id];
    if (lista) {
      let ex = inicioEtiquetas;
      for (const e of lista) {
        if (e.comHead) {
          textos += `<g class="marcador-head-g"><text x="${ex}" y="${y}" class="marcador-head">HEAD →</text>` +
            `<title>HEAD é o "você está aqui" do git: aponta para a branch em que você está trabalhando.\n` +
            `Trocar de branch (checkout/switch) move o HEAD; o próximo commit nasce onde ele estiver.</title></g>`;
          ex += 52;
        }
        const w = larguraEtiqueta(e.texto);
        if (e.classe === 'etiqueta-branch') {
          textos += `<g class="etiqueta"><rect x="${ex}" y="${y - 11}" width="${w}" height="22" rx="11" fill="${e.cor}"/>` +
            `<text x="${ex + w / 2}" y="${y}" class="etiqueta-texto-branch">${escaparXml(e.texto)}</text></g>`;
        } else {
          textos += `<g class="etiqueta"><rect x="${ex}" y="${y - 11}" width="${w}" height="22" rx="11" class="etiqueta-remota-caixa"/>` +
            `<text x="${ex + w / 2}" y="${y}" class="etiqueta-texto-remota">${escaparXml(e.texto)}</text></g>`;
        }
        ex += w + 6;
      }
    }
  }

  svg.setAttribute('width', largura);
  svg.setAttribute('height', altura);
  svg.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
  svg.innerHTML = `<g class="arestas">${arestas}</g><g>${nos}</g><g>${textos}</g>`;
}
