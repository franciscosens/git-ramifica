'use strict';
/* ============================================================
 * scenarios.js — situações pré-montadas para começar a aula
 * sem precisar digitar tudo do zero.
 * ============================================================ */

function cenarioBase() {
  const e = novoEstado();
  e.local.head = 'main';
  laneDe(e.local, 'main');
  commitar(e, 'chore: início do projeto');
  commitar(e, 'feat: adiciona a página inicial');
  push(e, 'main'); // "clona" para o origin
  return e;
}

const CENARIOS = {
  vazio: {
    nome: '0 · Projeto em folha — sem nenhum commit',
    descricao: 'Tudo vazio, até o GitHub. Faça o primeiro commit (editar → git add → git commit) e o primeiro push.',
    montar() {
      const e = novoEstado();
      e.local.head = 'main';
      laneDe(e.local, 'main');
      return e;
    },
  },

  inicio: {
    nome: '1 · Começo: projeto recém-clonado',
    descricao: 'main com 2 commits, igual no seu computador e no GitHub. Bom para mostrar commit, branch e push.',
    montar: () => cenarioBase(),
  },

  feature: {
    nome: '2 · Branch de feature com commits locais',
    descricao: 'A branch feature-login existe só no seu computador, com 2 commits. Bom para mostrar push e a criação do PR.',
    montar() {
      const e = cenarioBase();
      criarBranch(e, 'feature-login');
      e.local.head = 'feature-login';
      commitar(e, 'feat: cria a tela de login');
      commitar(e, 'feat: valida usuário e senha');
      return e;
    },
  },

  prontoParaPR: {
    nome: '3 · Feature já enviada — pronta para abrir PR',
    descricao: 'feature-login já está no GitHub. Abra o pull request no painel e mostre o merge.',
    montar() {
      const e = CENARIOS.feature.montar();
      push(e, 'feature-login');
      return e;
    },
  },

  prAberto: {
    nome: '4 · Pull request aberto, esperando o merge',
    descricao: 'O PR #1 (feature-login → main) já está aberto no GitHub. Clique em "Fazer merge" e depois use git pull.',
    montar() {
      const e = CENARIOS.prontoParaPR.montar();
      abrirPR(e, 'feature-login', 'main', 'Adiciona a tela de login');
      return e;
    },
  },

  colega: {
    nome: '5 · Um colega enviou commits para o origin',
    descricao: 'O origin/main tem um commit que você ainda não tem. Bom para mostrar fetch, pull e o push rejeitado.',
    montar() {
      const e = cenarioBase();
      colegaCommita(e, 'main', 'fix: corrige o cabeçalho do site');
      // e você também trabalhou por aqui…
      commitar(e, 'style: ajusta o menu do site');
      return e;
    },
  },

  tresBranches: {
    nome: '6 · Três frentes de trabalho ao mesmo tempo',
    descricao: 'main, feature-carrinho (só local) e fix-header (já no GitHub). Treine trocar de branch, push e abrir mais de um PR.',
    montar() {
      const e = cenarioBase();
      criarBranch(e, 'feature-carrinho');
      e.local.head = 'feature-carrinho';
      commitar(e, 'feat: cria a página do carrinho');
      commitar(e, 'feat: soma o total do carrinho');
      e.local.head = 'main';
      criarBranch(e, 'fix-header');
      e.local.head = 'fix-header';
      commitar(e, 'fix: corrige o logo no cabeçalho');
      push(e, 'fix-header');
      e.local.head = 'main';
      return e;
    },
  },

  prDesatualizado: {
    nome: '7 · Seu PR ficou para trás — a main andou',
    descricao: 'Seu PR #1 espera revisão, mas a Ana mesclou o PR dela na main do GitHub. Discuta PRs desatualizados; ao final, git pull.',
    montar() {
      const e = CENARIOS.prontoParaPR.montar();
      abrirPR(e, 'feature-login', 'main', 'feat: adiciona a tela de login');
      colegaCriaFeatureEMesclaPR(e, 'feature-navbar', 'Nova barra de navegação',
        ['feat: cria a navbar', 'feat: deixa a navbar responsiva'], 'Ana');
      return e;
    },
  },

  limpeza: {
    nome: '8 · Faxina: branches já mescladas',
    descricao: 'feature-menu e fix-rodape já entraram na main (uma com commit de merge, outra por fast-forward), mas as branches ficaram. Treine git log e git branch -d.',
    montar() {
      const e = cenarioBase();
      criarBranch(e, 'feature-menu');
      e.local.head = 'feature-menu';
      commitar(e, 'feat: cria o menu lateral');
      commitar(e, 'feat: menu abre no celular');
      e.local.head = 'main';
      commitar(e, 'docs: atualiza as instruções');
      mesclar(e, e.local, e.local.branches.main, e.local.branches['feature-menu'],
        'main', "Merge da branch 'feature-menu' em 'main'");
      criarBranch(e, 'fix-rodape');
      e.local.head = 'fix-rodape';
      commitar(e, 'fix: conserta o rodapé');
      e.local.head = 'main';
      mesclar(e, e.local, e.local.branches.main, e.local.branches['fix-rodape'],
        'main', "Merge da branch 'fix-rodape' em 'main'");
      push(e, 'main');
      return e;
    },
  },
};
