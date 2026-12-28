/* =====================================================================
   tema.js — alternância entre tema claro e escuro
   Carrega no <head>, antes da tela, para a cor certa já aparecer no
   primeiro quadro. Sem escolha salva, segue o tema do aparelho.
   A escolha é gravada só neste navegador (preferência de tela, não é
   dado do negócio, por isso não passa por IEM3D.db).
   ===================================================================== */
(function (global) {
	"use strict";
	const CHAVE = "iem3d:tema";
	const raiz = document.documentElement;
	const NS = (global.IEM3D = global.IEM3D || {});

	function lerSalvo() {
		try {
			const t = localStorage.getItem(CHAVE);
			return t === "dark" || t === "light" ? t : null;
		} catch (e) {
			return null;
		}
	}
	function gravar(t) {
		try {
			localStorage.setItem(CHAVE, t);
		} catch (e) {
			/* segue sem salvar */
		}
	}
	function sistemaEscuro() {
		return !!(
			global.matchMedia &&
			global.matchMedia("(prefers-color-scheme: dark)").matches
		);
	}
	/** Tema em uso agora: o atributo da raiz manda; sem ele, o do aparelho. */
	function atual() {
		return (
			raiz.getAttribute("data-theme") || (sistemaEscuro() ? "dark" : "light")
		);
	}
	function alternar() {
		const novo = atual() === "dark" ? "light" : "dark";
		raiz.setAttribute("data-theme", novo);
		gravar(novo);
		return novo;
	}

	const salvo = lerSalvo();
	if (salvo) raiz.setAttribute("data-theme", salvo);

	/* Botão: mostra o tema para o qual vai trocar (sol no escuro, lua no claro). */
	function ligarBotao() {
		const botao = document.getElementById("bTema");
		if (!botao) return;
		const sol = botao.querySelector(".ico-sol");
		const lua = botao.querySelector(".ico-lua");
		const texto = botao.querySelector(".tema-txt");

		function desenhar() {
			const escuro = atual() === "dark";
			sol.toggleAttribute("hidden", !escuro); // <svg> não tem a propriedade .hidden
			lua.toggleAttribute("hidden", escuro);
			texto.textContent = escuro ? "Tema claro" : "Tema escuro";
			botao.setAttribute(
				"aria-label",
				escuro ? "Mudar para o tema claro" : "Mudar para o tema escuro",
			);
		}
		botao.addEventListener("click", () => {
			alternar();
			desenhar();
		});
		// Mantém o botão certo se o tema mudar por fora (aparelho ou página que hospeda o app).
		new MutationObserver(desenhar).observe(raiz, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});
		if (global.matchMedia) {
			const mq = global.matchMedia("(prefers-color-scheme: dark)");
			(mq.addEventListener
				? mq.addEventListener.bind(mq, "change")
				: mq.addListener.bind(mq))(desenhar);
		}
		desenhar();
	}

	NS.tema = { atual, alternar };
	if (document.readyState === "loading")
		document.addEventListener("DOMContentLoaded", ligarBotao);
	else ligarBotao();
})(window);
