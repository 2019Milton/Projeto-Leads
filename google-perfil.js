(() => {
  const el = id => document.getElementById(`google-perfil-${id}`);
  const numero = new Intl.NumberFormat("pt-BR");
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
  let pedidoAtual;
  let proximaConta;
  let proximoPerfil;
  let proximaAvaliacao;
  let retornoGoogle;

  async function consultar(caminho, { signal, ...opcoes } = {}) {
    const res = await fetch(`${API}${caminho}`, {
      ...opcoes,
      signal,
      cache: "no-store",
      headers: { ...opcoes.headers, Authorization: `Bearer ${obterTokenSessaoAtual()}` }
    });
    const dados = await res.json().catch(() => ({}));
    if (signal?.aborted) throw signal.reason;
    if (!res.ok) throw new Error(dados.error || "Não foi possível concluir a consulta.");
    return dados;
  }

  function erro(mensagem = "") {
    el("erro").textContent = mensagem;
    el("erro").hidden = !mensagem;
  }

  async function executar(acao) {
    pedidoAtual?.abort();
    const pedido = pedidoAtual = new AbortController();
    erro();
    const controles = Array.from(document.querySelectorAll("#card-google-perfil button, #card-google-perfil select"));
    controles.forEach(controle => { controle.disabled = true; });
    try {
      await acao(pedido.signal);
    } catch (e) {
      if (!pedido.signal.aborted) erro(e.message || "Não foi possível concluir a consulta.");
    } finally {
      if (pedidoAtual === pedido) {
        controles.forEach(controle => { controle.disabled = false; });
        pedidoAtual = null;
      }
    }
  }

  function preencherOpcoes(select, itens, textoVazio, acrescentar) {
    const escolha = select.value;
    if (!acrescentar) select.replaceChildren();
    for (const item of itens) {
      if (![...select.options].some(opcao => opcao.value === String(item.id))) {
        select.add(new Option(item.nome || String(item.id), String(item.id)));
      }
    }
    if (select.length > 1 && select.options[0].value === "") select.remove(0);
    if (!select.length) select.add(new Option(textoVazio, ""));
    if (escolha && [...select.options].some(opcao => opcao.value === escolha)) select.value = escolha;
  }

  function pagina(token) {
    return token ? `?pagina=${encodeURIComponent(token)}` : "";
  }

  function formatarData(valor) {
    const momento = new Date(valor);
    return Number.isFinite(momento.getTime()) ? data.format(momento) : null;
  }

  function limparAvaliacoes() {
    proximaAvaliacao = undefined;
    el("avaliacoes").hidden = !el("perfis").value;
    el("avaliacoes-lista").replaceChildren();
    el("avaliacoes-status").textContent = "";
    el("avaliacoes-erro").hidden = true;
    el("mais-avaliacoes").hidden = true;
  }

  function renderizarAvaliacao(avaliacao) {
    const item = document.createElement("li");
    item.className = "google-perfil-avaliacao";
    const cabecalho = document.createElement("div");
    cabecalho.className = "google-perfil-cabecalho";
    const autor = document.createElement("strong");
    autor.textContent = avaliacao.autor || "Autor não informado";
    const detalhes = document.createElement("span");
    detalhes.textContent = [
      Number.isFinite(avaliacao.nota) ? `${numero.format(avaliacao.nota)} de 5` : null,
      avaliacao.publicada_em ? formatarData(avaliacao.publicada_em) : null
    ].filter(Boolean).join(" · ");
    cabecalho.append(autor, detalhes);
    item.append(cabecalho);

    const texto = document.createElement("p");
    texto.textContent = avaliacao.texto || "Avaliação sem comentário.";
    item.append(texto);
    if (avaliacao.resposta) {
      const resposta = document.createElement("p");
      resposta.className = "google-perfil-resposta";
      resposta.textContent = `Resposta da empresa\n${avaliacao.resposta}`;
      item.append(resposta);
    }
    return item;
  }

  async function carregarAvaliacoes(signal, token = null) {
    const conta = el("contas").value;
    const perfil = el("perfis").value;
    if (!conta || !perfil) return;
    if (!token) limparAvaliacoes();

    const status = el("avaliacoes-status");
    const aviso = el("avaliacoes-erro");
    aviso.hidden = true;
    status.textContent = "Consultando avaliações…";
    try {
      const dados = await consultar(
        `/google-perfil/contas/${encodeURIComponent(conta)}/perfis/${encodeURIComponent(perfil)}/avaliacoes${pagina(token)}`,
        { signal }
      );
      const avaliacoes = dados.avaliacoes || [];
      proximaAvaliacao = dados.proxima_pagina;
      el("mais-avaliacoes").hidden = !proximaAvaliacao;
      el("avaliacoes-lista").append(...avaliacoes.map(renderizarAvaliacao));
      const resumo = [
        Number.isFinite(dados.media) ? `Nota média ${numero.format(dados.media)} de 5` : null,
        Number.isFinite(dados.total) ? `${numero.format(dados.total)} no total` : null
      ].filter(Boolean).join(" · ");
      status.textContent = resumo || (el("avaliacoes-lista").children.length ? "Avaliações carregadas." : "Nenhuma avaliação disponível.");
    } catch (e) {
      if (signal.aborted) return;
      status.textContent = "";
      aviso.textContent = e.message || "Não foi possível consultar as avaliações.";
      aviso.hidden = false;
    }
  }

  async function carregarDesempenho(signal) {
    el("desempenho").hidden = true;
    limparAvaliacoes();
    const id = el("perfis").value;
    if (!id) return;

    const dados = await consultar(`/google-perfil/perfis/${encodeURIComponent(id)}/desempenho`, { signal });
    const inicio = formatarData(dados.inicio);
    const fim = formatarData(dados.fim);
    el("periodo").textContent = inicio && fim ? `${inicio} a ${fim}` : "Últimos 30 dias";
    for (const indicador of el("desempenho").querySelectorAll("[data-google-perfil-metrica]")) {
      const valor = dados.metricas?.[indicador.dataset.googlePerfilMetrica];
      indicador.textContent = Number.isFinite(valor) ? numero.format(valor) : "Sem dados";
    }
    el("desempenho").hidden = false;
  }

  async function carregarPerfis(signal, token = null) {
    if (!token) {
      el("mais-perfis").hidden = true;
      el("desempenho").hidden = true;
      preencherOpcoes(el("perfis"), [], "Selecione uma conta", false);
      limparAvaliacoes();
    }
    const conta = el("contas").value;
    if (!conta) return;

    const dados = await consultar(`/google-perfil/contas/${encodeURIComponent(conta)}/perfis${pagina(token)}`, { signal });
    proximoPerfil = dados.proxima_pagina;
    const escolhido = el("perfis").value;
    preencherOpcoes(el("perfis"), dados.perfis || [], "Nenhum perfil disponível", !!token);
    el("mais-perfis").hidden = !proximoPerfil;
    if (!token || el("perfis").value !== escolhido) await carregarDesempenho(signal);
  }

  async function carregarContas(signal, token = null) {
    if (!token) el("mais-contas").hidden = true;
    const dados = await consultar(`/google-perfil/contas${pagina(token)}`, { signal });
    proximaConta = dados.proxima_pagina;
    const escolhida = el("contas").value;
    preencherOpcoes(el("contas"), dados.contas || [], "Nenhuma conta disponível", !!token);
    el("mais-contas").hidden = !proximaConta;
    if (!token || el("contas").value !== escolhida) await carregarPerfis(signal);
  }

  async function carregar(signal) {
    el("status").textContent = "Consultando a conexão com o Google…";
    el("conteudo").hidden = true;
    el("desempenho").hidden = true;
    el("atualizar").hidden = false;
    el("conectar").hidden = true;
    el("desconectar").hidden = true;

    let estado;
    try {
      estado = await consultar("/google-perfil/status", { signal });
    } catch (e) {
      if (!signal.aborted) el("status").textContent = "Não foi possível consultar a conexão.";
      throw e;
    }
    if (!estado.habilitado) {
      el("status").textContent = "O módulo está desabilitado para esta conta.";
      return;
    }
    el("desconectar").hidden = !estado.conectado;
    if (!estado.configurado) {
      el("status").textContent = "A integração ainda está sendo configurada pela Plataforma de Leads.";
      return;
    }

    if (!estado.conectado) {
      el("conectar").hidden = false;
      el("status").textContent = retornoGoogle || "Conecte a conta Google com acesso aos perfis que você administra.";
      retornoGoogle = undefined;
      return;
    }

    el("status").textContent = retornoGoogle || "Conta Google conectada.";
    retornoGoogle = undefined;
    el("revogacao").hidden = true;
    el("conteudo").hidden = false;
    await carregarContas(signal);
  }

  async function conectar(signal) {
    const { url } = await consultar("/google-perfil/conectar", { signal });
    const destino = new URL(url);
    const origemPermitida = destino.origin === new URL(API).origin ||
      destino.origin === "https://api.plataformadeleads.com.br";
    if (!origemPermitida || destino.pathname !== "/google-perfil/oauth/iniciar" || !destino.searchParams.has("ticket")) {
      throw new Error("O endereço de conexão com o Google é inválido.");
    }
    window.location.assign(destino.href);
  }

  async function desconectar(signal) {
    const dados = await consultar("/google-perfil/conexao", { method: "DELETE", signal });
    limparVisao();
    retornoGoogle = "Conexão removida da Plataforma de Leads.";
    el("revogacao").hidden = dados.revogado !== false;
    await carregar(signal);
  }

  function limparVisao() {
    el("contas").replaceChildren();
    el("perfis").replaceChildren();
    el("desempenho").hidden = true;
    limparAvaliacoes();
    proximaConta = undefined;
    proximoPerfil = undefined;
  }

  function fechar() {
    pedidoAtual?.abort();
    limparVisao();
  }

  function receberRetornoGoogle() {
    const url = new URL(window.location.href);
    const resultado = url.searchParams.get("google_perfil");
    if (!resultado) return false;
    const mensagens = {
      conectado: "Conta Google conectada.",
      erro: "Não foi possível conectar ao Google. Tente novamente.",
      cancelado: "Conexão com o Google cancelada."
    };
    retornoGoogle = Object.hasOwn(mensagens, resultado) ? mensagens[resultado] : undefined;
    url.searchParams.delete("google_perfil");
    history.replaceState(history.state, "", url);
    return !!retornoGoogle;
  }

  async function alternarUsuario(id, botao) {
    const habilitado = botao.getAttribute("aria-pressed") !== "true";
    botao.disabled = true;
    try {
      await consultar(`/admin/usuarios/${id}/google-perfil`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habilitado })
      });
      botao.setAttribute("aria-pressed", String(habilitado));
      botao.textContent = `Perfil da Empresa no Google: ${habilitado ? "Ativo" : "Desligado"}`;
      if (String(usuarioLogado?.id) === String(id)) {
        usuarioLogado.google_perfil_habilitado = habilitado;
        const menu = document.getElementById("sidebar-item-google-perfil");
        if (menu) menu.style.display = habilitado ? "" : "none";
      }
    } catch (e) {
      alert(e.message);
    } finally {
      botao.disabled = false;
    }
  }

  el("conectar").addEventListener("click", () => executar(conectar));
  el("atualizar").addEventListener("click", () => executar(carregar));
  el("desconectar").addEventListener("click", () => {
    if (confirm("Desconectar a conta Google do painel?")) executar(desconectar);
  });
  el("contas").addEventListener("change", () => executar(carregarPerfis));
  el("perfis").addEventListener("change", () => executar(carregarDesempenho));
  el("mais-contas").addEventListener("click", () => executar(signal => carregarContas(signal, proximaConta)));
  el("mais-perfis").addEventListener("click", () => executar(signal => carregarPerfis(signal, proximoPerfil)));
  el("ver-avaliacoes").addEventListener("click", () => executar(carregarAvaliacoes));
  el("mais-avaliacoes").addEventListener("click", () => executar(signal => carregarAvaliacoes(signal, proximaAvaliacao)));

  window.perfilEmpresaGoogle = { abrir: () => executar(carregar), fechar, receberRetornoGoogle, alternarUsuario };
})();
