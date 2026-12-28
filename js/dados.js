/* =====================================================================
   dados.js — camada de dados
   Toda leitura e gravação do app passa por IEM3D.db.
   A interface não sabe onde os dados ficam: hoje no navegador
   (localStorage); amanhã num banco, trocando só o adaptador no fim
   deste arquivo.

   Contrato de um adaptador (todos os métodos retornam Promise):
     listar(colecao)          → Array de registros
     obter(colecao, id)       → registro ou null
     salvar(colecao, registro)→ registro salvo (com id, criadoEm, atualizadoEm)
     remover(colecao, id)     → true
     existe(colecao)          → true se a coleção já foi criada
   ===================================================================== */
(function (global) {
  "use strict";
  const NS = global.IEM3D = global.IEM3D || {};

  function novoId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function agora() { return new Date().toISOString(); }
  function copia(v) { return JSON.parse(JSON.stringify(v)); }

  /* ---------- Adaptador 1: navegador (localStorage) ----------------- */
  function criarAdaptadorLocal(prefixo) {
    prefixo = prefixo || "iem3d:v2:";
    const memoria = {}; // reserva caso o navegador bloqueie o localStorage

    function ler(colecao) {
      try {
        const bruto = localStorage.getItem(prefixo + colecao);
        if (bruto !== null) return JSON.parse(bruto);
      } catch (e) { /* segue para a memória */ }
      return memoria[colecao] ? copia(memoria[colecao]) : null;
    }
    function gravar(colecao, lista) {
      memoria[colecao] = copia(lista);
      try { localStorage.setItem(prefixo + colecao, JSON.stringify(lista)); } catch (e) { /* só memória */ }
    }

    return {
      nome: "local",
      async listar(colecao) { return ler(colecao) || []; },
      async obter(colecao, id) { return (ler(colecao) || []).find(r => r.id === id) || null; },
      async salvar(colecao, registro) {
        const lista = ler(colecao) || [];
        const r = copia(registro);
        const t = agora();
        if (!r.id) r.id = novoId();
        const i = lista.findIndex(x => x.id === r.id);
        r.atualizadoEm = t;
        if (i >= 0) { r.criadoEm = lista[i].criadoEm || t; lista[i] = r; }
        else { r.criadoEm = r.criadoEm || t; lista.push(r); }
        gravar(colecao, lista);
        return copia(r);
      },
      async remover(colecao, id) {
        gravar(colecao, (ler(colecao) || []).filter(r => r.id !== id));
        return true;
      },
      async existe(colecao) { return ler(colecao) !== null; }
    };
  }

  /* ---------- Adaptador 2: API REST (para o banco futuro) ------------
     Rotas esperadas no backend:
       GET    {base}/{colecao}        GET    {base}/{colecao}/{id}
       POST   {base}/{colecao}        PUT    {base}/{colecao}/{id}
       DELETE {base}/{colecao}/{id}
     Serve para Node/Express, PHP, Supabase (via REST), etc.          */
  function criarAdaptadorApi(baseUrl, opcoes) {
    opcoes = opcoes || {};
    const cabecalhos = { "Content-Type": "application/json" };
    if (opcoes.token) cabecalhos.Authorization = "Bearer " + opcoes.token;

    async function req(metodo, caminho, corpo) {
      const resp = await fetch(baseUrl + caminho, {
        method: metodo,
        headers: cabecalhos,
        body: corpo ? JSON.stringify(corpo) : undefined
      });
      if (!resp.ok) throw new Error("Erro " + resp.status + " em " + metodo + " " + caminho);
      return resp.status === 204 ? null : resp.json();
    }

    return {
      nome: "api",
      listar: c => req("GET", "/" + c),
      obter: (c, id) => req("GET", "/" + c + "/" + id).catch(() => null),
      salvar: (c, r) => r.id
        ? req("PUT", "/" + c + "/" + r.id, r)   // atualiza
        : req("POST", "/" + c, r),              // cria (o banco gera o id)
      remover: (c, id) => req("DELETE", "/" + c + "/" + id).then(() => true),
      existe: async () => true // no servidor, os dados iniciais vêm do próprio banco
    };
  }

  /* ---------- Repositório: o que o app usa -------------------------- */
  function criarRepositorio(adaptador) {
    function crud(colecao) {
      return {
        listar: () => adaptador.listar(colecao),
        obter: id => adaptador.obter(colecao, id),
        salvar: r => adaptador.salvar(colecao, r),
        remover: id => adaptador.remover(colecao, id)
      };
    }
    return {
      adaptador,
      impressoras: crud("impressoras"),
      materiais: crud("materiais"),
      orcamentos: crud("orcamentos"),
      config: {
        obter: () => adaptador.obter("config", "padrao"),
        salvar: c => adaptador.salvar("config", Object.assign({}, c, { id: "padrao" }))
      },
      /** Cria as coleções vazias com os dados iniciais (só na 1ª vez). */
      async iniciar(sementes) {
        for (const colecao of Object.keys(sementes)) {
          if (!(await adaptador.existe(colecao))) {
            for (const r of sementes[colecao]) await adaptador.salvar(colecao, r);
          }
        }
      },
      /** Tudo num objeto só — backup ou migração para o banco. */
      async exportar() {
        const saida = { exportadoEm: agora(), versao: 2 };
        for (const c of ["config", "impressoras", "materiais", "orcamentos"]) {
          saida[c] = await adaptador.listar(c);
        }
        return saida;
      }
    };
  }

  /* ---------- Dados iniciais (pedido 001 · Flora) ------------------- */
  const SEMENTES = {
    config: [{
      id: "padrao",
      falhaPct: 5, tarifaKwh: 0.9, vidaUtilH: 5000, manutencaoHora: 0.15,
      maoObraMinPlaca: 10, valorHora: 25, acabamentoPeca: 0, embalagemPedido: 0,
      margemPct: 30, taxaPct: 0, metodo: "real", validadeDias: 7
    }],
    impressoras: [
      { id: "a1", nome: "Bambu A1", valorPago: 4000, potenciaW: 100 },
      { id: "a1mini", nome: "Bambu A1 Mini", valorPago: 2400, potenciaW: 80 }
    ],
    materiais: [
      { id: "pla", nome: "PLA", fornecedor: "3DLab", precoKg: 100 },
      { id: "petg", nome: "PETG", fornecedor: "3DLab", precoKg: 100 }
    ],
    orcamentos: [{
      id: "pedido-001", cliente: "Flora", peca: "Peça 01", status: "Rascunho",
      qtd: 1008, pecasPorPlaca: 12, pesoPlacaG: 250.65, tempoPlacaMin: 800,
      materialId: "pla", precoKg: 100, impressoraIds: ["a1"],
      falhaPct: 5, tarifaKwh: 0.9, vidaUtilH: 5000, manutencaoHora: 0.15,
      maoObraMinPlaca: 10, valorHora: 25, acabamentoPeca: 0, embalagemPedido: 0,
      margemPct: 30, taxaPct: 0, metodo: "real"
    }]
  };

  NS.dados = { criarAdaptadorLocal, criarAdaptadorApi, criarRepositorio, SEMENTES, novoId };

  /* ================================================================
     ESCOLHA DO ARMAZENAMENTO — a única linha a trocar no futuro:
       NS.db = criarRepositorio(criarAdaptadorApi("https://seu-servidor.com/api"));
     ================================================================ */
  NS.db = criarRepositorio(criarAdaptadorLocal());
})(typeof window !== "undefined" ? window : globalThis);
