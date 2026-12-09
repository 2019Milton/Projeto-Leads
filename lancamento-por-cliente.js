// Admin → Financeiro dos Usuários → Gerenciar (usuário gestor de tráfego): lançar a cobrança
// com valor por cliente. Lista os clientes atuais do gestor, cada um com o próprio valor
// (o mesmo para todos ou diferente por cliente); o total vai para "Valor (R$)" e cada cliente
// vira uma linha do detalhe que o gestor vê no Financeiro dele. Quem grava é o index.html
// (lancarCobrancaFinanceiroUsuario), lendo lancamentoPorClienteAtual().
(function instalarLancamentoPorCliente() {
  "use strict";

  const esc = (valor) => String(valor ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

  const moeda = (valor) => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // Valor de um <input type="number"> (sempre com ponto), em centavos redondos.
  function numeroDigitado(texto) {
    const t = String(texto ?? "").trim();
    const n = t ? Number(t) : NaN;
    return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : NaN;
  }

  const centavosTexto = (n) => (Number(n) > 0 ? Number(n).toFixed(2) : "");

  let dados = null; // { usuarioId, clientes, valor_por_cliente_brl }

  const caixa = () => document.getElementById("financeiro_por_cliente");
  const campoValorTotal = () => document.getElementById("financeiro_novo_valor");

  function modoAtivo() {
    return Boolean(dados?.clientes?.length) && document.getElementById("fin_pc_ativo")?.checked === true;
  }

  function linhas() {
    return [...(caixa()?.querySelectorAll(".fin-pc-linha") || [])];
  }

  // Estado atual do formulário: null quando o lançamento é de valor único.
  function lancamentoPorClienteAtual() {
    if (!modoAtivo()) return null;
    const clientes = [];
    let semValor = 0;
    for (const linha of linhas()) {
      if (!linha.querySelector(".fin-pc-marcar")?.checked) continue;
      const valor = numeroDigitado(linha.querySelector(".fin-pc-valor")?.value);
      if (!(valor > 0)) { semValor += 1; continue; }
      clientes.push({ cliente_id: Number(linha.dataset.clienteId), valor });
    }
    const total = Math.round(clientes.reduce((soma, c) => soma + c.valor, 0) * 100) / 100;
    let erro = "";
    if (semValor) erro = semValor === 1 ? "Falta o valor de 1 cliente marcado." : `Falta o valor de ${semValor} clientes marcados.`;
    else if (!clientes.length) erro = "Marque ao menos um cliente.";
    return { clientes, total, erro };
  }

  function atualizarTotalPorCliente() {
    const box = caixa();
    if (!box) return;
    const ativo = modoAtivo();
    box.querySelectorAll(".fin-pc-corpo").forEach((el) => { el.hidden = !ativo; });
    linhas().forEach((linha) => {
      const marcado = linha.querySelector(".fin-pc-marcar")?.checked;
      linha.classList.toggle("fin-pc-desmarcado", !marcado);
      const input = linha.querySelector(".fin-pc-valor");
      if (input) input.disabled = !marcado;
    });

    const campo = campoValorTotal();
    if (!ativo) {
      if (campo?.dataset.porCliente === "1") {
        campo.readOnly = false;
        campo.value = "";
        delete campo.dataset.porCliente;
        campo.title = "";
      }
      return;
    }

    const atual = lancamentoPorClienteAtual();
    const resumo = document.getElementById("fin_pc_total");
    if (resumo) {
      const qtd = atual.clientes.length;
      resumo.innerHTML = `Total: <b>${esc(moeda(atual.total))}</b> · ${qtd} ${qtd === 1 ? "cliente" : "clientes"}${atual.erro ? ` <span class="fin-pc-erro">${esc(atual.erro)}</span>` : ""}`;
    }
    if (campo) {
      campo.readOnly = true;
      campo.dataset.porCliente = "1";
      campo.title = "Soma dos clientes marcados abaixo";
      campo.value = atual.total > 0 ? atual.total.toFixed(2) : "";
    }
  }

  function aplicarValorTodosPorCliente() {
    const valor = numeroDigitado(document.getElementById("fin_pc_todos")?.value);
    if (!(valor > 0)) { alert("Digite um valor maior que zero para aplicar a todos."); return; }
    linhas().forEach((linha) => {
      if (!linha.querySelector(".fin-pc-marcar")?.checked) return;
      const input = linha.querySelector(".fin-pc-valor");
      if (input) input.value = valor.toFixed(2);
    });
    atualizarTotalPorCliente();
  }

  function marcarTodosPorCliente(marcar) {
    linhas().forEach((linha) => {
      const caixaMarcar = linha.querySelector(".fin-pc-marcar");
      if (caixaMarcar) caixaMarcar.checked = marcar;
    });
    atualizarTotalPorCliente();
  }

  function render() {
    const box = caixa();
    if (!box) return;
    if (!dados) { box.innerHTML = ""; atualizarTotalPorCliente(); return; }

    const clientes = dados.clientes || [];
    if (!clientes.length) {
      box.innerHTML = `<div class="fin-contrato fin-pc"><strong>👥 Valor por cliente</strong>
        <p class="fin-contrato-nota">Este gestor ainda não tem clientes na plataforma: lance um valor único abaixo.</p></div>`;
      atualizarTotalPorCliente();
      return;
    }

    const sugerido = centavosTexto(dados.valor_por_cliente_brl);
    box.innerHTML = `<div class="fin-contrato fin-pc">
      <div class="fin-contrato-topo">
        <div>
          <strong>👥 Valor por cliente</strong>
          <span class="fin-pc-sub">${clientes.length} ${clientes.length === 1 ? "cliente" : "clientes"} na plataforma agora</span>
        </div>
        <label class="fin-pc-chave"><input type="checkbox" id="fin_pc_ativo" checked onchange="atualizarTotalPorCliente()" /> Lançar por cliente</label>
      </div>
      <div class="fin-pc-corpo">
        <p class="fin-contrato-nota fin-pc-nota">Marque quem entra nesta cobrança e o valor de cada um. O total vai para "Valor (R$)" e o gestor vê cada cliente com o valor no Financeiro dele.</p>
        <div class="fin-pc-todos">
          <label class="fin-contrato-campo"><span>Mesmo valor para todos (R$)</span>
            <input type="number" min="0.01" step="0.01" id="fin_pc_todos" value="${esc(sugerido)}" placeholder="0,00" onkeydown="if (event.key === 'Enter') { event.preventDefault(); aplicarValorTodosPorCliente(); }" /></label>
          <button type="button" class="btn-video-anuncio" onclick="aplicarValorTodosPorCliente()">Aplicar aos marcados</button>
          <button type="button" class="btn-video-anuncio" onclick="marcarTodosPorCliente(true)">Marcar todos</button>
          <button type="button" class="btn-video-anuncio" onclick="marcarTodosPorCliente(false)">Desmarcar todos</button>
        </div>
        <div class="fin-pc-lista" role="group" aria-label="Clientes do gestor">
          ${clientes.map((cliente) => `
            <div class="fin-pc-linha" data-cliente-id="${Number(cliente.id)}">
              <label class="fin-pc-cliente">
                <input type="checkbox" class="fin-pc-marcar" checked onchange="atualizarTotalPorCliente()" />
                <span><b>${esc(cliente.nome)}</b>${cliente.ativo ? "" : ' <em class="fin-pc-inativo">desativado</em>'}${cliente.email && cliente.email !== cliente.nome ? `<small>${esc(cliente.email)}</small>` : ""}</span>
              </label>
              <label class="fin-pc-valor-rotulo"><span class="fin-pc-rs">R$</span>
                <input type="number" min="0.01" step="0.01" class="fin-pc-valor" value="${esc(sugerido)}" placeholder="0,00" aria-label="Valor de ${esc(cliente.nome)}" oninput="atualizarTotalPorCliente()" /></label>
            </div>`).join("")}
        </div>
        <p id="fin_pc_total" class="fin-pc-total" role="status" aria-live="polite"></p>
      </div>
    </div>`;
    atualizarTotalPorCliente();
  }

  async function carregarLancamentoPorCliente(usuarioId) {
    dados = null;
    render();
    const id = Number(usuarioId);
    if (!id) return;
    try {
      const res = await fetch(`${API}/admin/financeiro/usuarios/${id}/clientes-gestor`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
      });
      const data = await res.json().catch(() => ({}));
      if (Number(id) !== Number(_financeiroUsuarioSelecionadoId)) return;
      if (!res.ok) {
        const box = caixa();
        if (box) box.innerHTML = `<div class="fin-contrato fin-pc"><p class="fin-contrato-nota">${esc(data.error || "Não foi possível carregar os clientes do gestor.")}</p></div>`;
        return;
      }
      if (!data.gestor) return;
      dados = { usuarioId: id, clientes: Array.isArray(data.clientes) ? data.clientes : [], valor_por_cliente_brl: Number(data.valor_por_cliente_brl || 0) };
      render();
    } catch (err) {
      console.error("ERRO carregarLancamentoPorCliente:", err);
    }
  }

  window.carregarLancamentoPorCliente = carregarLancamentoPorCliente;
  window.lancamentoPorClienteAtual = lancamentoPorClienteAtual;
  window.atualizarTotalPorCliente = atualizarTotalPorCliente;
  window.aplicarValorTodosPorCliente = aplicarValorTodosPorCliente;
  window.marcarTodosPorCliente = marcarTodosPorCliente;
})();
