# Precificação IEM3D

Módulo de precificação do 3D Print Manager da IdeiaEm3D.
Feito em HTML, CSS e JavaScript puros: sem framework, sem build, sem dependências.
Para usar, abra `index.html` no navegador.

## Estrutura

```
index.html        tela (só marcação)
css/estilo.css    visual (paleta e fontes do manual da marca), tema claro e escuro
js/tema.js        botão de tema claro/escuro; guarda a escolha no navegador
js/calculo.js     regras de preço: funções puras, sem tela e sem banco
js/dados.js       camada de dados: adaptadores e repositório (IEM3D.db)
js/app.js         interface: lê o formulário, calcula, grava via IEM3D.db
```

O `tema.js` carrega no `<head>` (evita piscar de cor). No fim da página, a ordem é `calculo.js`, depois `dados.js`, depois `app.js`.

## Como ligar um banco de dados

O `app.js` não acessa o armazenamento direto. Tudo passa por `IEM3D.db`, então a troca acontece numa linha no fim de `js/dados.js`:

```js
// hoje: grava no navegador
NS.db = criarRepositorio(criarAdaptadorLocal());

// com banco: aponte para a sua API
NS.db = criarRepositorio(
	criarAdaptadorApi("https://seu-servidor.com/api", { token: "..." }),
);
```

O adaptador de API espera estas rotas REST, uma por coleção (`orcamentos`, `materiais`, `impressoras`, `config`):

| Método | Rota            | Faz                      |
| ------ | --------------- | ------------------------ |
| GET    | /{colecao}      | lista os registros       |
| GET    | /{colecao}/{id} | traz um registro         |
| POST   | /{colecao}      | cria (o banco gera o id) |
| PUT    | /{colecao}/{id} | atualiza                 |
| DELETE | /{colecao}/{id} | exclui                   |

Para usar Supabase, Firebase ou outro serviço, escreva um adaptador com os mesmos 5 métodos (`listar`, `obter`, `salvar`, `remover`, `existe`). O resto do app continua igual.

Para migrar o que já está no navegador, use o botão **Copiar backup (JSON)** e importe o resultado no banco.

<html lang="pt-br">
	<head>
		<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
	</head>
	<style>
		.btn-pricing {
			display: inline-flex;
			align-items: center;
			background: #3108B8;
			color: #00E5FF;
			padding: 14px 24px;
			border: 1px solid #00E5FF;
			border-radius: 8px;
			font-family: 'Orbitron', sans-serif;
			font-weight: 700;
			text-decoration: none;
		  	transition: all 0.3s ease;
			}
		.btn-pricing:hover {
  			background: #FF6B2B;
  			color: #FFFFFF;
  			border-color: #FF6B2B;
  			transform: translateY(-2px);
		}
	</style>
	<body>
		<a
  			class="btn-pricing"
  			href="https://otleda.github.io/IE3D-PRICING-TOOL/"
  			target="_blank"
  			rel="noopener noreferrer"
		>
  			Sistema de Precificação ↗
		</a>		
	</body>
</html>


