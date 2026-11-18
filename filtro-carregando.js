/*
 * Animação padrão de carregamento nos filtros da plataforma.
 *
 * Quando o usuário mexe num filtro (botão, seletor, data, busca), as buscas ao
 * servidor que esse filtro dispara ficam associadas a ele. Enquanto houver
 * resposta pendente, o filtro mostra um spinner (botões) ou um spinner no canto
 * e um brilho na borda (seletores e campos). Filtros que só reorganizam o que já
 * está na tela não fazem busca e não mostram nada.
 *
 * Reconhece como filtro: id, classe, name ou on* com "filtr", "filter" ou
 * "periodo"; ações conhecidas de filtro; qualquer controle dentro de uma área de
 * filtros. Marcação manual: data-filtro-carregando (força) e
 * data-sem-carregando (desliga).
 */
(function () {
  "use strict";

  if (window.__filtroCarregandoInstalado || typeof window.fetch !== "function") return;
  window.__filtroCarregandoInstalado = true;

  // Tempo para o filtro disparar a primeira busca depois do clique/troca.
  var JANELA_INICIO_MS = 700;
  // Campos de busca costumam esperar a pessoa parar de digitar.
  var JANELA_DIGITACAO_MS = 1200;
  // Espera depois da última resposta: cobre a montagem da tela e buscas em sequência.
  var FOLGA_FIM_MS = 250;
  // Nunca deixa um filtro girando para sempre.
  var LIMITE_MS = 60000;

  // Buscas automáticas (de tempos em tempos) que não são resultado do filtro.
  var URL_IGNORADA = /\/(notificacoes|chat\/nao-lidas|meta\/ultimo-sync|admin\/ia\/saldos)(\/|\?|$)/;
  var PADRAO_FILTRO = /filtr|filter|periodo/i;
  var PADRAO_ACAO = /carregar(Campanhas|PerformanceMeta|CobrancaGestoresAdmin|ClientesGerenciados)\b|aplicarFiltros|selecionarPeriodo|trocarNichoRanking/;
  var AREA_FILTROS = '[class*="filtro"], [class*="filter"], [id*="filtro"], [id*="filter"]';
  var CLICAVEL = 'button, a, [role="button"], [onclick]';
  var CAMPO = /^(SELECT|INPUT|TEXTAREA)$/;

  var sessoes = new Map(); // elemento -> sessão
  var armada = null;       // sessão que recebe as próximas buscas

  function agora() {
    return Date.now();
  }

  function textoDoElemento(el) {
    return [
      el.id,
      el.getAttribute("class"),
      el.getAttribute("name"),
      el.getAttribute("onclick"),
      el.getAttribute("onchange"),
      el.getAttribute("oninput")
    ].join(" ");
  }

  function ehFiltro(el) {
    if (!el || !el.closest || el.closest("[data-sem-carregando]")) return false;
    if (el.disabled) return false;
    if (el.closest("[data-filtro-carregando]")) return true;
    var texto = textoDoElemento(el);
    if (PADRAO_FILTRO.test(texto) || PADRAO_ACAO.test(texto)) return true;
    return Boolean(el.closest(AREA_FILTROS));
  }

  function urlDaBusca(entrada) {
    try {
      if (typeof entrada === "string") return entrada;
      if (entrada && typeof entrada.url === "string") return entrada.url;
      return String(entrada || "");
    } catch (e) {
      return "";
    }
  }

  function mostrar(sessao) {
    if (sessao.visivel) return;
    sessao.visivel = true;
    var el = sessao.el;
    el.setAttribute("aria-busy", "true");
    if (sessao.campo) {
      el.classList.add("filtro-carregando-campo");
      return;
    }
    el.classList.add("filtro-carregando");
    // Spinner só dentro de botão/link; em outros clicáveis (linha, card) fica só o brilho.
    if (!/^(BUTTON|A)$/.test(el.tagName) && el.getAttribute("role") !== "button") return;
    var spinner = document.createElement("span");
    spinner.className = "filtro-spinner";
    spinner.setAttribute("aria-hidden", "true");
    el.insertBefore(spinner, el.firstChild);
    sessao.spinner = spinner;
  }

  function encerrar(sessao) {
    clearTimeout(sessao.timerFim);
    clearTimeout(sessao.timerLimite);
    if (sessoes.get(sessao.el) === sessao) sessoes.delete(sessao.el);
    if (armada === sessao) armada = null;
    if (!sessao.visivel) return;
    var el = sessao.el;
    el.classList.remove("filtro-carregando", "filtro-carregando-campo");
    el.removeAttribute("aria-busy");
    if (sessao.spinner && sessao.spinner.parentNode) sessao.spinner.parentNode.removeChild(sessao.spinner);
  }

  function verificarFim(sessao) {
    clearTimeout(sessao.timerFim);
    sessao.timerFim = setTimeout(function () {
      if (sessao.pendentes > 0) return;
      if (!sessao.teveBusca && agora() < sessao.armadaAte) {
        verificarFim(sessao);
        return;
      }
      encerrar(sessao);
    }, sessao.teveBusca ? FOLGA_FIM_MS : Math.max(0, sessao.armadaAte - agora()) + 20);
  }

  function armar(el, janela) {
    var sessao = sessoes.get(el);
    if (!sessao) {
      sessao = {
        el: el,
        campo: CAMPO.test(el.tagName),
        pendentes: 0,
        teveBusca: false,
        visivel: false,
        spinner: null,
        armadaAte: 0,
        timerFim: null,
        timerLimite: null
      };
      sessoes.set(el, sessao);
      sessao.timerLimite = setTimeout(function () { encerrar(sessao); }, LIMITE_MS);
    }
    sessao.armadaAte = agora() + janela;
    armada = sessao;
    verificarFim(sessao);
  }

  // Sessão que deve receber uma busca que está começando agora.
  function sessaoParaBusca(url) {
    if (URL_IGNORADA.test(url)) return null;
    if (armada && sessoes.get(armada.el) === armada && agora() <= armada.armadaAte) return armada;
    // Busca encadeada: começa enquanto o filtro ainda está carregando.
    var escolhida = null;
    sessoes.forEach(function (sessao) {
      if (sessao.teveBusca) escolhida = sessao;
    });
    return escolhida;
  }

  function finalizarUma(sessao) {
    sessao.pendentes = Math.max(0, sessao.pendentes - 1);
    if (sessao.pendentes === 0) verificarFim(sessao);
  }

  // A resposta chega antes do corpo: a leitura (json/text...) também conta como carregando.
  function acompanharCorpo(sessao, resposta) {
    if (!resposta || typeof resposta !== "object") return;
    ["json", "text", "blob", "arrayBuffer", "formData"].forEach(function (metodo) {
      var original = resposta[metodo];
      if (typeof original !== "function") return;
      try {
        resposta[metodo] = function () {
          sessao.pendentes++;
          clearTimeout(sessao.timerFim);
          var leitura = original.apply(resposta, arguments);
          Promise.resolve(leitura).then(
            function () { finalizarUma(sessao); },
            function () { finalizarUma(sessao); }
          );
          return leitura;
        };
      } catch (e) { /* objeto sem escrita: segue sem acompanhar o corpo */ }
    });
  }

  var fetchOriginal = window.fetch;
  window.fetch = function (entrada, opcoes) {
    var promessa = fetchOriginal.apply(window, arguments);
    try {
      var sessao = sessaoParaBusca(urlDaBusca(entrada));
      if (sessao) {
        sessao.teveBusca = true;
        sessao.pendentes++;
        clearTimeout(sessao.timerFim);
        mostrar(sessao);
        Promise.resolve(promessa).then(
          function (resposta) {
            acompanharCorpo(sessao, resposta);
            finalizarUma(sessao);
          },
          function () { finalizarUma(sessao); }
        );
      }
    } catch (e) { /* a animação nunca pode quebrar a busca */ }
    return promessa;
  };

  document.addEventListener("click", function (evento) {
    try {
      var alvo = evento.target && evento.target.closest ? evento.target.closest(CLICAVEL) : null;
      if (!alvo || CAMPO.test(alvo.tagName)) return;
      if (ehFiltro(alvo)) armar(alvo, JANELA_INICIO_MS);
    } catch (e) { /* ignora */ }
  }, true);

  document.addEventListener("change", function (evento) {
    try {
      var alvo = evento.target;
      if (alvo && CAMPO.test(alvo.tagName) && ehFiltro(alvo)) armar(alvo, JANELA_INICIO_MS);
    } catch (e) { /* ignora */ }
  }, true);

  document.addEventListener("input", function (evento) {
    try {
      var alvo = evento.target;
      if (!alvo || !/^(INPUT|TEXTAREA)$/.test(alvo.tagName)) return;
      var tipo = String(alvo.type || "text").toLowerCase();
      if (!/^(text|search|textarea)$/.test(tipo)) return;
      if (ehFiltro(alvo)) armar(alvo, JANELA_DIGITACAO_MS);
    } catch (e) { /* ignora */ }
  }, true);

  window.filtroCarregando = {
    // Para testes e casos especiais: mostra o carregamento num elemento até a promessa terminar.
    acompanhar: function (el, promessa) {
      if (!el) return promessa;
      armar(el, 0);
      var sessao = sessoes.get(el);
      sessao.teveBusca = true;
      sessao.pendentes++;
      mostrar(sessao);
      Promise.resolve(promessa).then(
        function () { finalizarUma(sessao); },
        function () { finalizarUma(sessao); }
      );
      return promessa;
    }
  };
})();
