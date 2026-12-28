/* =====================================================================
   calculo.js — regras de precificação (funções puras)
   Não acessa tela nem banco: recebe dados, devolve números.
   Pode ser reaproveitado no servidor quando houver backend.
   ===================================================================== */
(function (global) {
  "use strict";

  /** Arredonda para cima no centavo (R$ 2,9839 → R$ 2,99). */
  function arredondaCima(valor) {
    if (!isFinite(valor)) return NaN;
    return Math.ceil(Math.round(valor * 1e6) / 1e4) / 100;
  }

  /**
   * Preço de venda a partir do custo unitário.
   * metodo "real":   preço = custo ÷ (1 − margem − taxas)  → margem é fatia do preço
   * metodo "markup": preço = custo × (1 + margem) ÷ (1 − taxas)
   */
  function precoPor(custo, margemPct, taxaPct, metodo) {
    const mg = (margemPct || 0) / 100;
    const tx = (taxaPct || 0) / 100;
    if (metodo === "markup") {
      const den = 1 - tx;
      return den > 0 ? custo * (1 + mg) / den : NaN;
    }
    const den = 1 - mg - tx;
    return den > 0 ? custo / den : NaN;
  }

  /** Quebra horas em dias/horas e em meses de 30 dias. */
  function quebraTempo(horas) {
    const totalH = Math.round(horas);
    const dias = Math.floor(totalH / 24);
    const meses = Math.floor(totalH / 720);
    const restoMes = totalH - meses * 720;
    return {
      horas: horas,
      minutos: horas * 60,
      dias: dias,
      horasRestantes: totalH - dias * 24,
      meses: meses,
      diasDoMes: Math.floor(restoMes / 24),
      horasDoMes: restoMes % 24
    };
  }

  function media(lista, campo) {
    if (!lista.length) return 0;
    return lista.reduce((soma, item) => soma + (Number(item[campo]) || 0), 0) / lista.length;
  }

  /**
   * Calcula um orçamento completo.
   * @param {object} o           orçamento (ver modelo em LEIAME.md)
   * @param {Array}  impressoras cadastro de impressoras
   */
  function calcular(o, impressoras) {
    const qtd = Math.max(1, Math.round(o.qtd || 0));
    const pecasPorPlaca = Math.max(1, Math.round(o.pecasPorPlaca || 0));
    const placas = Math.ceil(qtd / pecasPorPlaca);
    const produzidas = placas * pecasPorPlaca;
    const horasMaquina = placas * (o.tempoPlacaMin || 0) / 60;

    const ids = o.impressoraIds || [];
    const usadas = (impressoras || []).filter(i => ids.indexOf(i.id) >= 0);
    const nImpressoras = Math.max(1, usadas.length);

    const gramas = placas * (o.pesoPlacaG || 0);
    const filamento = gramas / 1000 * (o.precoKg || 0);
    const energia = horasMaquina * media(usadas, "potenciaW") / 1000 * (o.tarifaKwh || 0);
    const depreciacao = horasMaquina * (
      media(usadas, "valorPago") / Math.max(1, o.vidaUtilH || 1) + (o.manutencaoHora || 0)
    );
    const falhas = (filamento + energia + depreciacao) * (o.falhaPct || 0) / 100;
    const maoObra = placas * (o.maoObraMinPlaca || 0) / 60 * (o.valorHora || 0);
    const acabamento = qtd * (o.acabamentoPeca || 0) + (o.embalagemPedido || 0);

    const itens = [
      { chave: "filamento",   nome: "Filamento",                valor: filamento },
      { chave: "energia",     nome: "Energia",                  valor: energia },
      { chave: "depreciacao", nome: "Depreciação e manutenção", valor: depreciacao },
      { chave: "falhas",      nome: "Reserva para falhas",      valor: falhas },
      { chave: "maoObra",     nome: "Mão de obra",              valor: maoObra },
      { chave: "acabamento",  nome: "Acabamento e embalagem",   valor: acabamento }
    ];
    const custoTotal = itens.reduce((s, i) => s + i.valor, 0);
    const custoUnit = custoTotal / qtd;

    function resumoVenda(precoUnit) {
      if (!isFinite(precoUnit)) return { precoUnit: NaN, total: NaN, taxas: NaN, lucro: NaN, margemReal: NaN };
      const total = precoUnit * qtd;
      const taxas = total * (o.taxaPct || 0) / 100;
      const lucro = total - taxas - custoTotal;
      return { precoUnit, total, taxas, lucro, margemReal: total ? lucro / total * 100 : 0 };
    }

    const real = resumoVenda(arredondaCima(precoPor(custoUnit, o.margemPct, o.taxaPct, "real")));
    const markup = resumoVenda(arredondaCima(precoPor(custoUnit, o.margemPct, o.taxaPct, "markup")));
    const venda = o.metodo === "markup" ? markup : real;
    const horasPrazo = horasMaquina / nImpressoras;

    return {
      qtd, pecasPorPlaca, placas, produzidas, excedente: produzidas - qtd,
      gramas, horasMaquina, horasPrazo, nImpressoras,
      prazo: quebraTempo(horasPrazo),
      itens, custoTotal, custoUnit,
      venda, comparativo: { real, markup },
      valido: isFinite(venda.precoUnit)
    };
  }

  const api = { calcular, precoPor, quebraTempo, arredondaCima };
  global.IEM3D = global.IEM3D || {};
  global.IEM3D.calculo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
