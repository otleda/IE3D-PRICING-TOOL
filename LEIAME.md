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

## Esquema sugerido (SQL, PostgreSQL ou MySQL)

```sql
CREATE TABLE materiais (
  id           VARCHAR(40) PRIMARY KEY,
  nome         VARCHAR(80)  NOT NULL,
  fornecedor   VARCHAR(80),
  preco_kg     DECIMAL(10,2) NOT NULL DEFAULT 0,
  criado_em    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE impressoras (
  id           VARCHAR(40) PRIMARY KEY,
  nome         VARCHAR(80) NOT NULL,
  valor_pago   DECIMAL(10,2) NOT NULL DEFAULT 0,
  potencia_w   INTEGER NOT NULL DEFAULT 0,
  criado_em    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config (               -- uma linha só, id = 'padrao'
  id                VARCHAR(40) PRIMARY KEY,
  falha_pct         DECIMAL(5,2),  tarifa_kwh      DECIMAL(6,3),
  vida_util_h       INTEGER,       manutencao_hora DECIMAL(8,2),
  mao_obra_min_placa INTEGER,      valor_hora      DECIMAL(8,2),
  acabamento_peca   DECIMAL(8,2),  embalagem_pedido DECIMAL(8,2),
  margem_pct        DECIMAL(5,2),  taxa_pct        DECIMAL(5,2),
  metodo            VARCHAR(10),   validade_dias   INTEGER
);

CREATE TABLE orcamentos (
  id                 VARCHAR(40) PRIMARY KEY,
  cliente            VARCHAR(120),
  peca               VARCHAR(120),
  status             VARCHAR(20) DEFAULT 'Rascunho',
  qtd                INTEGER NOT NULL,
  pecas_por_placa    INTEGER NOT NULL,
  peso_placa_g       DECIMAL(10,2),
  tempo_placa_min    INTEGER,
  material_id        VARCHAR(40) REFERENCES materiais(id),
  preco_kg           DECIMAL(10,2),    -- retrato do preço na data do orçamento
  falha_pct          DECIMAL(5,2),  tarifa_kwh      DECIMAL(6,3),
  vida_util_h        INTEGER,       manutencao_hora DECIMAL(8,2),
  mao_obra_min_placa INTEGER,       valor_hora      DECIMAL(8,2),
  acabamento_peca    DECIMAL(8,2),  embalagem_pedido DECIMAL(8,2),
  margem_pct         DECIMAL(5,2),  taxa_pct        DECIMAL(5,2),
  metodo             VARCHAR(10),
  preco_unit         DECIMAL(10,2),    -- resultado gravado ao salvar
  total              DECIMAL(12,2),
  custo_total        DECIMAL(12,2),
  lucro              DECIMAL(12,2),
  criado_em          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE orcamento_impressoras (  -- quais impressoras rodam cada pedido
  orcamento_id  VARCHAR(40) REFERENCES orcamentos(id) ON DELETE CASCADE,
  impressora_id VARCHAR(40) REFERENCES impressoras(id),
  PRIMARY KEY (orcamento_id, impressora_id)
);
```

No JavaScript, os campos usam camelCase (`pecasPorPlaca`). No banco, snake_case (`pecas_por_placa`). A API faz a conversão entre os dois.

## Regras de cálculo (js/calculo.js)

- Placas = arredonda para cima (quantidade ÷ peças por placa)
- Filamento = placas × peso por placa ÷ 1000 × preço do kg
- Energia = horas de máquina × watts médios ÷ 1000 × tarifa
- Depreciação = horas de máquina × (valor pago ÷ vida útil + manutenção por hora)
- Falhas = % sobre (filamento + energia + depreciação)
- Mão de obra = placas × minutos por placa ÷ 60 × valor da hora
- Margem real: preço = custo ÷ (1 − margem − taxas)
- Markup: preço = custo × (1 + margem) ÷ (1 − taxas)
- O preço é arredondado para cima no centavo
- Prazo = horas de máquina ÷ número de impressoras (meses de 30 dias)
