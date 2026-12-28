/* =====================================================================
   app.js — interface
   Lê o formulário, chama IEM3D.calculo e grava via IEM3D.db.
   Nunca acessa localStorage/fetch direto: isso é papel de dados.js.
   ===================================================================== */
(function () {
  "use strict";
  const { calculo, db, dados } = window.IEM3D;
  const $ = id => document.getElementById(id);

  const STATUS = ["Rascunho", "Enviado", "Aprovado", "Em produção", "Entregue", "Recusado"];
  const CAMPOS_TEXTO = ["cliente", "peca"];
  const CAMPOS_NUM = ["qtd", "pecasPorPlaca", "pesoPlacaG", "precoKg", "falhaPct", "tarifaKwh", "vidaUtilH",
    "manutencaoHora", "maoObraMinPlaca", "valorHora", "acabamentoPeca", "embalagemPedido", "margemPct", "taxaPct"];
  const PARAMS_PADRAO = ["falhaPct", "tarifaKwh", "vidaUtilH", "manutencaoHora", "maoObraMinPlaca", "valorHora",
    "acabamentoPeca", "embalagemPedido", "margemPct", "taxaPct", "metodo"];
  const CORES = { filamento: "--c-fil", energia: "--c-ene", depreciacao: "--c-dep", falhas: "--c-fal", maoObra: "--c-mo", acabamento: "--c-acab" };
  const CHAVE_RASCUNHO = "iem3d:rascunho"; // conveniência da tela, não é dado do negócio

  const estado = { config: {}, impressoras: [], materiais: [], orcamentos: [], atual: null, ultimo: null };

  /* ---------- Formatação ---------- */
  const brl = v => isFinite(v) ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";
  const num = (v, d) => isFinite(v) ? v.toLocaleString("pt-BR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) : "—";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dataCurta = iso => iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

  function toast(texto) {
    const el = $("toast");
    el.textContent = texto; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2000);
  }
  function falha(erro) { console.error(erro); toast("Não foi possível gravar: " + (erro.message || erro)); }

  /* ---------- Orçamento ⇄ formulário ---------- */
  function novoOrcamento() {
    const c = estado.config || {};
    const m = estado.materiais[0] || {};
    const o = {
      id: null, cliente: "", peca: "", status: "Rascunho",
      qtd: 100, pecasPorPlaca: 1, pesoPlacaG: 0, tempoPlacaMin: 0,
      materialId: m.id || "", precoKg: m.precoKg || 0,
      impressoraIds: estado.impressoras.slice(0, 1).map(i => i.id)
    };
    PARAMS_PADRAO.forEach(k => { o[k] = c[k]; });
    o.metodo = o.metodo || "real";
    return o;
  }

  function preencherForm(o) {
    CAMPOS_TEXTO.forEach(k => { $(k).value = o[k] || ""; });
    CAMPOS_NUM.forEach(k => { $(k).value = o[k] != null ? o[k] : 0; });
    const min = Math.round(o.tempoPlacaMin || 0);
    $("tempoH").value = Math.floor(min / 60);
    $("tempoM").value = min % 60;
    renderMateriaisSelect(o.materialId);
    renderChips(o.impressoraIds || []);
    marcarMetodo(o.metodo || "real");
  }

  function lerForm() {
    const o = Object.assign({}, estado.atual);
    CAMPOS_TEXTO.forEach(k => { o[k] = $(k).value.trim(); });
    CAMPOS_NUM.forEach(k => { o[k] = parseFloat($(k).value) || 0; });
    o.tempoPlacaMin = (parseFloat($("tempoH").value) || 0) * 60 + (parseFloat($("tempoM").value) || 0);
    o.materialId = $("materialId").value;
    o.impressoraIds = Array.from(document.querySelectorAll("#chips input:checked")).map(i => i.value);
    return o;
  }

  function marcarMetodo(m) {
    document.querySelectorAll(".seg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.metodo === m)));
  }

  /* ---------- Desenho do resultado ---------- */
  function atualizar() {
    estado.atual = lerForm();
    try { localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(estado.atual)); } catch (e) { /* ok */ }
    const o = estado.atual;
    const r = calculo.calcular(o, estado.impressoras);
    estado.ultimo = r;
    const v = r.venda;
    const material = estado.materiais.find(m => m.id === o.materialId);
    const nomeMat = material ? material.nome : "filamento";

    $("kPreco").textContent = brl(v.precoUnit);
    $("kPrecoS").textContent = r.valido
      ? `custo ${brl(r.custoUnit)} · ${o.metodo === "markup" ? "markup" : "margem real"} ${num(o.margemPct)}%`
      : "margem + taxas passam de 100%";
    $("kTotal").textContent = brl(v.total);
    $("kTotalS").textContent = `${num(r.qtd)} peças`;
    $("kLucro").textContent = brl(v.lucro);
    $("kLucroS").textContent = r.valido ? `margem real de ${num(v.margemReal, 1)}%` : "—";
    $("kPrazo").textContent = `${r.prazo.dias}d ${r.prazo.horasRestantes}h`;
    $("kPrazoS").textContent = `${num(r.placas)} placas em ${r.nImpressoras} impressora${r.nImpressoras > 1 ? "s" : ""}`;

    $("custoHint").textContent = `Custo total de ${brl(r.custoTotal)} para ${num(r.qtd)} peças (${num(r.gramas / 1000, 2)} kg de ${nomeMat}).`;
    $("stack").innerHTML = r.custoTotal > 0
      ? r.itens.filter(i => i.valor > 0).map(i => `<i style="width:${i.valor / r.custoTotal * 100}%;background:var(${CORES[i.chave]})" title="${i.nome}"></i>`).join("")
      : "";
    $("tbCusto").innerHTML = r.itens.map(i => {
      const nome = i.chave === "falhas" ? `${i.nome} (${num(o.falhaPct, 1)}%)` : i.nome;
      return `<tr><td><span class="dot" style="background:var(${CORES[i.chave]})"></span>${nome}</td><td>${brl(i.valor / r.qtd)}</td><td>${brl(i.valor)}</td></tr>`;
    }).join("") + `<tr class="tot"><td>Custo total</td><td>${brl(r.custoUnit)}</td><td>${brl(r.custoTotal)}</td></tr>`;

    const dl = s => isFinite(s.precoUnit)
      ? `<dt>Venda de ${num(r.qtd)}</dt><dd>${brl(s.total)}</dd><dt>Lucro</dt><dd>${brl(s.lucro)}</dd><dt>Margem real</dt><dd>${num(s.margemReal, 1)}%</dd>`
      : `<dt>Margem + taxas acima de 100%</dt><dd></dd>`;
    $("pMarkup").textContent = brl(r.comparativo.markup.precoUnit); $("dMarkup").innerHTML = dl(r.comparativo.markup);
    $("pReal").textContent = brl(r.comparativo.real.precoUnit); $("dReal").innerHTML = dl(r.comparativo.real);
    $("oMarkup").classList.toggle("sel", o.metodo === "markup");
    $("oReal").classList.toggle("sel", o.metodo !== "markup");

    const tH = Math.floor(o.tempoPlacaMin / 60), tM = Math.round(o.tempoPlacaMin % 60);
    $("prodHint").textContent = `${num(r.placas)} placas × ${tH}h${String(tM).padStart(2, "0")}min = ${num(r.horasMaquina, 1)} h de máquina. Produz ${num(r.produzidas)} peças${r.excedente ? `, ${r.excedente} de excedente` : ""}.`;
    const p = r.prazo;
    $("timeline").innerHTML =
      `<div><b>${num(p.horas)} h</b><small>horas</small></div>` +
      `<div><b>${num(p.minutos)}</b><small>minutos</small></div>` +
      `<div><b>${p.dias}d ${p.horasRestantes}h</b><small>dias</small></div>` +
      `<div><b>${p.meses}m ${p.diasDoMes}d ${p.horasDoMes}h</b><small>meses</small></div>`;

    $("quote").textContent = r.valido ? [
      "Orçamento Ideias em 3D",
      `Cliente: ${o.cliente || "—"}`,
      `Peça: ${o.peca || "—"} — impressão 3D em ${nomeMat}`,
      "",
      `Quantidade: ${num(r.qtd)} peças`,
      `Valor unitário: ${brl(v.precoUnit)}`,
      `Valor total: ${brl(v.total)}`,
      "",
      `Prazo de produção: cerca de ${Math.ceil(r.horasPrazo / 24)} dias`,
      `Orçamento válido por ${(estado.config && estado.config.validadeDias) || 7} dias.`
    ].join("\n") : "Ajuste margem e taxas: juntas precisam ficar abaixo de 100%.";

    renderModo();
  }

  function renderModo() {
    const o = estado.atual;
    const salvo = o && o.id && estado.orcamentos.find(x => x.id === o.id);
    $("modo").textContent = salvo
      ? `Editando o orçamento de ${salvo.cliente || "cliente sem nome"} · salvo em ${dataCurta(salvo.atualizadoEm)}. Alterações só ficam gravadas ao salvar.`
      : "Novo orçamento, ainda não salvo. Preencha com os dados do fatiador e do briefing.";
    $("bSalvar").textContent = salvo ? "Salvar alterações" : "Salvar orçamento";
  }

  /* ---------- Listas e cadastros ---------- */
  function renderMateriaisSelect(selecionado) {
    $("materialId").innerHTML = estado.materiais.map(m =>
      `<option value="${esc(m.id)}"${m.id === selecionado ? " selected" : ""}>${esc(m.nome)}${m.fornecedor ? " · " + esc(m.fornecedor) : ""}</option>`
    ).join("") || `<option value="">Cadastre um material</option>`;
  }

  function renderChips(ids) {
    $("chips").innerHTML = estado.impressoras.map(i =>
      `<label class="chip"><input type="checkbox" value="${esc(i.id)}"${ids.indexOf(i.id) >= 0 ? " checked" : ""}>${esc(i.nome)} <small>${num(i.potenciaW)} W</small></label>`
    ).join("") || `<span class="hint">Cadastre uma impressora abaixo.</span>`;
  }

  function renderOrcamentos() {
    const lista = estado.orcamentos.slice().sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
    $("tbOrc").innerHTML = lista.length ? lista.map(o => {
      // Orçamento ainda não salvo (ex.: o exemplo inicial) não tem resultado gravado: calcula na hora.
      const r = o.resultado || (() => { const c = calculo.calcular(o, estado.impressoras); return { precoUnit: c.venda.precoUnit, total: c.venda.total }; })();
      return `<tr data-id="${esc(o.id)}"${estado.atual && estado.atual.id === o.id ? ' class="atual"' : ""}>
        <td><span class="cli">${esc(o.cliente || "Sem nome")}</span><small>${esc(o.peca || "")} · ${dataCurta(o.atualizadoEm)}</small></td>
        <td>${num(o.qtd)}</td><td>${brl(r.precoUnit)}</td><td>${brl(r.total)}</td>
        <td><select class="status" data-acao="status" data-s="${esc(o.status)}" aria-label="Status">${STATUS.map(s => `<option${s === o.status ? " selected" : ""}>${s}</option>`).join("")}</select></td>
        <td><div class="acoes"><button class="btn small" type="button" data-acao="abrir">Abrir</button><button class="btn small danger" type="button" data-acao="excluir">Excluir</button></div></td>
      </tr>`;
    }).join("") : `<tr><td colspan="6" class="vazio">Nenhum orçamento salvo. Preencha o formulário e toque em “Salvar orçamento”.</td></tr>`;
    $("dbInfo").innerHTML = `Armazenamento: <code>${db.adaptador.nome === "local" ? "navegador" : "banco de dados (API)"}</code>`;
  }

  function renderCadastros() {
    $("tbMat").innerHTML = estado.materiais.map(m => `<tr data-id="${esc(m.id)}">
      <td><input class="cell-in" data-campo="nome" value="${esc(m.nome)}" aria-label="Nome do material"></td>
      <td><input class="cell-in" data-campo="fornecedor" value="${esc(m.fornecedor)}" aria-label="Fornecedor"></td>
      <td><input class="cell-in num" data-campo="precoKg" type="number" min="0" step="0.01" value="${m.precoKg}" aria-label="Preço por kg"></td>
      <td><div class="acoes"><button class="btn small danger" type="button" data-acao="excluir">Excluir</button></div></td></tr>`).join("")
      || `<tr><td colspan="4" class="vazio">Nenhum material.</td></tr>`;
    $("tbImp").innerHTML = estado.impressoras.map(i => `<tr data-id="${esc(i.id)}">
      <td><input class="cell-in" data-campo="nome" value="${esc(i.nome)}" aria-label="Nome da impressora"></td>
      <td><input class="cell-in num" data-campo="valorPago" type="number" min="0" step="10" value="${i.valorPago}" aria-label="Valor pago"></td>
      <td><input class="cell-in num" data-campo="potenciaW" type="number" min="0" step="1" value="${i.potenciaW}" aria-label="Consumo em watts"></td>
      <td><div class="acoes"><button class="btn small danger" type="button" data-acao="excluir">Excluir</button></div></td></tr>`).join("")
      || `<tr><td colspan="4" class="vazio">Nenhuma impressora.</td></tr>`;
  }

  /** Exclusão em dois toques (o visualizador não mostra confirm()). */
  function confirmarExclusao(botao) {
    if (botao.classList.contains("armed")) return true;
    botao.classList.add("armed"); botao.textContent = "Confirmar";
    setTimeout(() => { botao.classList.remove("armed"); botao.textContent = "Excluir"; }, 3000);
    return false;
  }

  async function recarregar() {
    const [config, impressoras, materiais, orcamentos] = await Promise.all([
      db.config.obter(), db.impressoras.listar(), db.materiais.listar(), db.orcamentos.listar()
    ]);
    Object.assign(estado, { config: config || {}, impressoras, materiais, orcamentos });
  }

  /* ---------- Ações ---------- */
  async function salvar() {
    const o = lerForm();
    const r = calculo.calcular(o, estado.impressoras);
    o.resultado = { // retrato do cálculo no momento em que foi salvo
      precoUnit: r.venda.precoUnit, total: r.venda.total, lucro: r.venda.lucro,
      custoTotal: r.custoTotal, custoUnit: r.custoUnit, horasPrazo: r.horasPrazo, placas: r.placas
    };
    try {
      const salvo = await db.orcamentos.salvar(o);
      estado.atual = salvo;
      await recarregar();
      renderOrcamentos(); atualizar();
      toast("Orçamento salvo");
    } catch (e) { falha(e); }
  }

  function abrir(o) {
    estado.atual = JSON.parse(JSON.stringify(o));
    preencherForm(estado.atual); atualizar(); renderOrcamentos();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function ligarEventos() {
    const form = $("form");
    form.addEventListener("submit", e => e.preventDefault());
    form.addEventListener("input", e => {
      if (e.target.id === "materialId") return;
      atualizar();
    });
    $("materialId").addEventListener("change", () => {
      const m = estado.materiais.find(x => x.id === $("materialId").value);
      if (m) $("precoKg").value = m.precoKg;
      atualizar();
    });
    document.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
      marcarMetodo(b.dataset.metodo);
      estado.atual.metodo = b.dataset.metodo;
      atualizar();
    }));

    $("bSalvar").addEventListener("click", salvar);
    $("bNovo").addEventListener("click", () => { estado.atual = novoOrcamento(); preencherForm(estado.atual); atualizar(); renderOrcamentos(); toast("Novo orçamento"); });
    $("bPadrao").addEventListener("click", async () => {
      const o = lerForm(); const c = Object.assign({}, estado.config);
      PARAMS_PADRAO.forEach(k => { c[k] = o[k]; });
      try { estado.config = await db.config.salvar(c); toast("Padrão atualizado para novos orçamentos"); } catch (e) { falha(e); }
    });
    $("bCopiar").addEventListener("click", () => copiar($("quote").textContent, $("quote"), "Orçamento copiado"));
    $("bBackup").addEventListener("click", async () => {
      const json = JSON.stringify(await db.exportar(), null, 2);
      copiar(json, null, "Backup copiado");
    });

    $("tbOrc").addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      const id = b.closest("tr").dataset.id;
      const o = estado.orcamentos.find(x => x.id === id); if (!o) return;
      if (b.dataset.acao === "abrir") abrir(o);
      if (b.dataset.acao === "excluir" && confirmarExclusao(b)) {
        try {
          await db.orcamentos.remover(id);
          if (estado.atual && estado.atual.id === id) estado.atual.id = null;
          await recarregar(); renderOrcamentos(); renderModo(); toast("Orçamento excluído");
        } catch (err) { falha(err); }
      }
    });
    $("tbOrc").addEventListener("change", async e => {
      if (e.target.dataset.acao !== "status") return;
      const id = e.target.closest("tr").dataset.id;
      const o = estado.orcamentos.find(x => x.id === id);
      try {
        await db.orcamentos.salvar(Object.assign({}, o, { status: e.target.value }));
        if (estado.atual && estado.atual.id === id) estado.atual.status = e.target.value;
        await recarregar(); renderOrcamentos(); toast(`Status: ${e.target.value}`);
      } catch (err) { falha(err); }
    });

    ligarCadastro("tbMat", db.materiais, "materiais", ["precoKg"]);
    ligarCadastro("tbImp", db.impressoras, "impressoras", ["valorPago", "potenciaW"]);
    $("bAddMat").addEventListener("click", async () => {
      await db.materiais.salvar({ nome: "Novo material", fornecedor: "", precoKg: 0 });
      await recarregar(); renderCadastros(); renderMateriaisSelect(estado.atual.materialId);
    });
    $("bAddImp").addEventListener("click", async () => {
      await db.impressoras.salvar({ nome: "Nova impressora", valorPago: 0, potenciaW: 0 });
      await recarregar(); renderCadastros(); renderChips(estado.atual.impressoraIds);
    });
  }

  function ligarCadastro(tbodyId, repo, colecao, numericos) {
    const tb = $(tbodyId);
    tb.addEventListener("change", async e => {
      const campo = e.target.dataset.campo; if (!campo) return;
      const id = e.target.closest("tr").dataset.id;
      const reg = estado[colecao].find(x => x.id === id); if (!reg) return;
      const valor = numericos.indexOf(campo) >= 0 ? (parseFloat(e.target.value) || 0) : e.target.value.trim();
      try {
        await repo.salvar(Object.assign({}, reg, { [campo]: valor }));
        await recarregar();
        renderMateriaisSelect(estado.atual.materialId); renderChips(estado.atual.impressoraIds); atualizar();
        toast("Cadastro atualizado");
      } catch (err) { falha(err); }
    });
    tb.addEventListener("click", async e => {
      const b = e.target.closest("button[data-acao='excluir']"); if (!b || !confirmarExclusao(b)) return;
      try {
        await repo.remover(b.closest("tr").dataset.id);
        await recarregar(); renderCadastros();
        renderMateriaisSelect(estado.atual.materialId); renderChips(estado.atual.impressoraIds); atualizar();
      } catch (err) { falha(err); }
    });
  }

  function copiar(texto, elemento, aviso) {
    const selecionar = () => {
      if (!elemento) { toast("Não deu para copiar neste navegador"); return; }
      const r = document.createRange(); r.selectNodeContents(elemento);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      toast("Texto selecionado: copie manualmente");
    };
    try { navigator.clipboard.writeText(texto).then(() => toast(aviso), selecionar); } catch (e) { selecionar(); }
  }

  /* ---------- Início ---------- */
  async function iniciar() {
    try {
      await db.iniciar(dados.SEMENTES);
      await recarregar();
    } catch (e) { falha(e); }
    let rascunho = null;
    try { rascunho = JSON.parse(localStorage.getItem(CHAVE_RASCUNHO) || "null"); } catch (e) { /* ok */ }
    estado.atual = rascunho || estado.orcamentos[0] || novoOrcamento();
    preencherForm(estado.atual);
    renderCadastros();
    ligarEventos();
    atualizar();
    renderOrcamentos();
  }
  iniciar();
})();
