"use strict";

// Para usar outra planilha, altere este endereço de publicação em CSV.
const URL_PLANILHA =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vRiPBBonYD-ohbDQxnHb4MGMW9NqcXE0y2iwe0lDTqDOOZ7JvzBPL0x_0pE9ca6qIJ3-ysV28D5mPRB/pub?gid=0&single=true&output=csv";

const dinheiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

// Os mesmos rótulos aparecem nos filtros e nas linhas da tabela.
const estados = {
  lacrado: "🔒 Lacrado",
  aberto: "📦 Aberto"
};

const idiomas = {
  EN: "🇺🇸",
  PTBR: "🇧🇷"
};

const nomesDosIdiomas = { EN: "Inglês", PTBR: "Português" };

const formulario = document.querySelector("#filtros");
const tabela = document.querySelector("#jogos");
const modelo = document.querySelector("#modelo-jogo");
const aviso = document.querySelector("#aviso");
const atualizar = document.querySelector("#atualizar");

let anuncios = [];

function normalizar(texto) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

// Um campo entre aspas pode conter vírgulas, quebras de linha e aspas duplicadas.
function lerCSV(texto) {
  const linhas = [];
  let linha = [];
  let campo = "";
  let entreAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const letra = texto[i];

    if (letra === '"') {
      if (entreAspas && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else {
        entreAspas = !entreAspas;
      }
    } else if (letra === "," && !entreAspas) {
      linha.push(campo.trim());
      campo = "";
    } else if (letra === "\n" && !entreAspas) {
      linha.push(campo.trim());
      linhas.push(linha);
      linha = [];
      campo = "";
    } else {
      campo += letra;
    }
  }

  linha.push(campo.trim());
  linhas.push(linha);
  return linhas;
}

function lerPreco(texto) {
  if (!texto) return null;

  const numero = texto.replace(/R\$|\s/g, "").replace(/\./g, "").replace(",", ".");
  const valor = Number(numero);
  return Number.isFinite(valor) ? valor : null;
}

function montarAnuncios(linhas) {
  const [cabecalho, ...dados] = linhas;
  const colunas = cabecalho.map(normalizar);
  const campos = ["nome do jogo", "valor (r$)", "estado", "idioma", "observacao", "vendido"];

  for (const campo of campos) {
    if (!colunas.includes(campo)) {
      throw new Error("Coluna ausente na planilha: " + campo);
    }
  }

  const lista = [];
  let comboAtual = null;

  for (const linha of dados) {
    const ler = campo => linha[colunas.indexOf(campo)] || "";
    const jogo = {
      nome: ler("nome do jogo"),
      preco: lerPreco(ler("valor (r$)")),
      estado: normalizar(ler("estado")),
      idioma: ler("idioma").toUpperCase(),
      observacao: ler("observacao"),
      vendido: ler("vendido").toUpperCase() === "X",
      componentes: []
    };

    // Uma linha apenas com título separa seções da planilha.
    const tituloDeSecao = jogo.nome.startsWith("Decks de Magic:") && linha.filter(Boolean).length === 1;
    if (!jogo.nome || tituloDeSecao) {
      comboAtual = null;
      continue;
    }

    // Na aba de vendas, os componentes sem preço seguem a linha de preço do combo.
    if (comboAtual && jogo.preco === null) {
      comboAtual.componentes.push(jogo);
      continue;
    }

    lista.push(jogo);
    const iniciaCombo = /\bcombo\b|as \d+ caixas/i.test(jogo.nome);
    comboAtual = iniciaCombo && jogo.preco !== null ? jogo : null;
  }

  return lista;
}

function preencherFiltro(id, rotulos) {
  const seletor = document.getElementById(id);
  for (const [valor, rotulo] of Object.entries(rotulos)) {
    const opcao = new Option(rotulo, valor);
    if (id === "idioma") opcao.setAttribute("aria-label", nomesDosIdiomas[valor]);
    seletor.add(opcao);
  }
}

function selecionarAnuncios() {
  const busca = normalizar(document.querySelector("#busca").value);
  const estado = document.querySelector("#estado").value;
  const idioma = document.querySelector("#idioma").value;
  const teto = document.querySelector("#teto").valueAsNumber;
  const ordem = document.querySelector("#ordem").value;

  const resultado = anuncios.filter(anuncio => {
    if (Number.isFinite(teto) && (anuncio.preco === null || anuncio.preco > teto)) {
      return false;
    }

    const itens = [anuncio, ...anuncio.componentes];
    return itens.some(item =>
      normalizar(item.nome).includes(busca) &&
      (!estado || item.estado === estado) &&
      (!idioma || item.idioma === idioma)
    );
  });

  if (ordem === "az" || ordem === "za") {
    resultado.sort((a, b) => {
      const comparacao = a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
      return ordem === "az" ? comparacao : -comparacao;
    });
  }

  if (ordem === "menor" || ordem === "maior") {
    resultado.sort((a, b) => {
      if (a.preco === b.preco) return 0;
      if (a.preco === null) return 1;
      if (b.preco === null) return -1;
      return ordem === "menor" ? a.preco - b.preco : b.preco - a.preco;
    });
  }

  return resultado;
}

// A observação ocupa a largura da tabela na linha logo abaixo do jogo.
function adicionarObservacao(linha, jogo) {
  const acoes = linha.querySelector(".acoes");
  if (!jogo.observacao) {
    acoes.classList.add("sem-observacao");
    acoes.textContent = "—";
    return;
  }

  const detalhe = linha.parentElement.insertRow();
  detalhe.classList.add("observacao");
  detalhe.classList.toggle("vendido", jogo.vendido);
  detalhe.hidden = true;
  detalhe.id = "nota-" + detalhe.rowIndex;

  const celula = detalhe.insertCell();
  celula.colSpan = linha.cells.length;

  const texto = document.createElement("p");
  texto.textContent = jogo.observacao;
  celula.append(texto);

  const botao = acoes.querySelector("button");
  botao.setAttribute("aria-controls", detalhe.id);
  botao.setAttribute("aria-label", "Observações de " + jogo.nome);
  botao.addEventListener("click", () => {
    detalhe.hidden = !detalhe.hidden;
    botao.setAttribute("aria-expanded", String(!detalhe.hidden));
    botao.querySelector(".rotulo").textContent = detalhe.hidden ? "Ver" : "Fechar";
  });
}

function adicionarJogo(grupo, jogo, componente = false) {
  const linha = modelo.content.firstElementChild.cloneNode(true);
  linha.classList.toggle("vendido", jogo.vendido);
  linha.classList.toggle("componente", componente);
  linha.querySelector(".selo").hidden = !jogo.vendido;
  linha.querySelector(".nome").textContent = jogo.nome;
  linha.querySelector(".estado").textContent = estados[jogo.estado] || "—";
  const bandeira = document.createElement("span");
  bandeira.textContent = idiomas[jogo.idioma] || jogo.idioma || "—";
  if (nomesDosIdiomas[jogo.idioma]) {
    bandeira.setAttribute("role", "img");
    bandeira.setAttribute("aria-label", nomesDosIdiomas[jogo.idioma]);
  }
  linha.querySelector(".idioma").append(bandeira);

  let valor = componente ? "No combo" : "Sob consulta";
  if (jogo.preco !== null) valor = dinheiro.format(jogo.preco);
  linha.querySelector(".valor").textContent = valor;

  grupo.append(linha);
  adicionarObservacao(linha, jogo);
}

function exibirTabela() {
  const resultado = selecionarAnuncios();
  tabela.querySelectorAll("tbody").forEach(grupo => grupo.remove());

  for (const anuncio of resultado) {
    const grupo = tabela.createTBody();
    grupo.classList.toggle("combo", anuncio.componentes.length > 0);
    adicionarJogo(grupo, anuncio);
    for (const componente of anuncio.componentes) {
      adicionarJogo(grupo, componente, true);
    }
  }

  const contagem = document.querySelector("#contagem");
  contagem.textContent = resultado.length === 1 ? "1 anúncio" : resultado.length + " anúncios";
  if (resultado.length === 0) {
    const celula = tabela.createTBody().insertRow().insertCell();
    celula.colSpan = 5;
    celula.textContent = "Nenhum jogo encontrado.";
  }
}

async function carregarPlanilha() {
  atualizar.disabled = true;
  aviso.textContent = "Carregando a planilha…";

  try {
    const resposta = await fetch(URL_PLANILHA, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (!resposta.ok) throw new Error("Falha ao consultar o Google Sheets.");

    anuncios = montarAnuncios(lerCSV(await resposta.text()));
    exibirTabela();
    aviso.textContent = "";
  } catch (erro) {
    aviso.textContent = "Não foi possível atualizar a planilha. Clique em Atualizar planilha para tentar novamente.";
    console.error(erro);
  } finally {
    atualizar.disabled = false;
  }
}

preencherFiltro("estado", estados);
preencherFiltro("idioma", idiomas);

formulario.addEventListener("input", exibirTabela);
formulario.addEventListener("submit", evento => evento.preventDefault());
// O navegador aplica os valores iniciais depois do evento de reset.
formulario.addEventListener("reset", () => requestAnimationFrame(exibirTabela));
atualizar.addEventListener("click", carregarPlanilha);
carregarPlanilha();
