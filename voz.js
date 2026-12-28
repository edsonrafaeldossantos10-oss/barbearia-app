"use strict";
/* ============================================================
   voz.js — Lançamento por voz (entradas e saídas)
   ------------------------------------------------------------
   Duas partes independentes:

     VozTexto → interpreta o texto falado e devolve os lançamentos.
                Função pura: recebe o catálogo pronto, não toca na tela.
     Voz      → microfone, tela de conferência e gravação pelo Model.

   A transcrição é feita pelo próprio navegador do celular (Web Speech
   API) e precisa de internet. Onde ela não existe, o barbeiro usa o
   campo de texto com o microfone do teclado: a interpretação é a mesma.
   ============================================================ */

const VozTexto = (() => {
  const UNID = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
  const DEZENOVE = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
  const DEZENAS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
  const CENTENAS = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
  const PALAVRAS = { ...UNID, ...DEZENOVE, ...DEZENAS, ...CENTENAS };

  const ENTRADA = /^(entrou|entraram|entrada|entradas|recebi|recebemos|recebido|ganhei|vendi|vendemos|venda|fiz|fizemos|cortei|atendi|faturei|pagou|pagaram)$/;
  const SAIDA = /^(saiu|sairam|saida|saidas|paguei|pagamos|gastei|gastamos|gasto|gastos|comprei|compramos|compra|despesa|despesas)$/;
  const MOEDA = /^(real|reais|conto|contos|pila|pilas)$/;
  const PAG = { pix: 'Pix', pics: 'Pix', piques: 'Pix', dinheiro: 'Dinheiro', especie: 'Dinheiro', debito: 'Débito', credito: 'Crédito' };
  const LIGA = /^(e|a|o|as|os|de|do|da|dos|das|no|na|nos|nas|em|por|pra|para|com|que|foi|deu|eu|me|ele|ela|cada|mais|um|uma|total|valor|cartao|hoje|ai|entao|tambem|conta|contas|cliente|ne|ta|reais|real|no|so|depois|agora|teve|tive|custou|ficou|lanca|lancar|registra|registrar|anota|anotar|coloca|colocar|cabelo|tudo|todos|todas|bom|boa|dia|tarde|noite|isso)$/;

  /** Outros jeitos de falar a mesma coisa. Só valem se o item existir no catálogo. */
  const APELIDOS = {
    entrada: [
      ['Corte + Barba', ['cabelo e barba', 'barba e cabelo', 'corte de cabelo e barba']],
      ['Corte', ['corte de cabelo', 'cabelo']],
      ['Refrigerante', ['refri', 'coca cola', 'coca', 'guarana']],
      ['Energético', ['monster', 'red bull']]
    ],
    saida: [
      ['Energia', ['luz', 'cemig', 'conta de luz']],
      ['Água', ['copasa']],
      ['Internet', ['wi-fi', 'wifi', 'wi fi']],
      ['Produtos', ['produto', 'mercadoria', 'estoque', 'fornecedor']],
      ['Equipamentos', ['equipamento', 'maquina', 'maquininha', 'tesoura']],
      ['Manutenção', ['conserto', 'reparo']],
      ['Marketing', ['propaganda', 'anuncio', 'instagram']]
    ]
  };

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  function palavras(texto) {
    const out = [];
    const re = /r\$|\d+(?:[.,:]\d+)*|[\p{L}]+(?:-[\p{L}]+)*|\+/giu;
    let m;
    while ((m = re.exec(texto))) out.push({ o: m[0], n: norm(m[0]) });
    return out;
  }

  /** "1.200,50" → 1200.5 · "35.50" → 35.5 · "1.200" → 1200 */
  function numero(s) {
    if (s.includes(':')) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const v = Number(s);
    return isFinite(v) ? v : null;
  }

  function singular(p) { return p.length > 3 ? p.replace(/(?<=[aeiou])s$/, '') : p; }

  /** Lista de padrões [palavras] → item, do nome mais comprido para o mais curto. */
  function padroes(catalogo) {
    const out = [];
    const incluir = (nome, tipo, item) => {
      const ps = palavras(nome).map(p => p.n).filter(p => p !== '+' && p !== 'e');
      if (ps.length) out.push({ ps: ps.map(singular), tipo, item });
      if (ps.length === 2 && nome.includes('+')) out.push({ ps: [ps[1], ps[0]].map(singular), tipo, item });
    };
    ['entrada', 'saida'].forEach(tipo => {
      const itens = catalogo[tipo] || [];
      itens.forEach(i => incluir(i.nome, tipo, i));
      APELIDOS[tipo].forEach(([nome, falas]) => {
        const alvo = itens.find(i => norm(i.nome) === norm(nome));
        if (alvo) falas.forEach(f => incluir(f, tipo, alvo));
      });
    });
    return out.sort((a, b) => b.ps.length - a.ps.length || b.ps.join('').length - a.ps.join('').length);
  }

  /** Tenta casar um item a partir da palavra i, aceitando "e", "e uma", "+" no meio. */
  function casar(ts, i, p) {
    let j = i;
    for (let k = 0; k < p.ps.length; k++) {
      if (k > 0) {
        if (ts[j] && (ts[j].n === 'e' || ts[j].n === '+' || ts[j].n === 'mais')) {
          j++;
          if (ts[j] && (ts[j].n === 'um' || ts[j].n === 'uma')) j++;
        }
      }
      if (!ts[j] || singular(ts[j].n) !== p.ps[k]) return 0;
      j++;
    }
    return j - i;
  }

  /** Passo 1: palavras → símbolos (item, número, pagamento, tipo, data…). */
  function simbolos(texto, catalogo) {
    const ts = palavras(texto), pads = padroes(catalogo), marcados = [];
    for (let i = 0; i < ts.length;) {
      let n = 0; const opcoes = {};
      for (const p of pads) {
        const t = casar(ts, i, p);
        if (t && t >= n) { if (t > n) { delete opcoes.entrada; delete opcoes.saida; } n = t; if (!opcoes[p.tipo]) opcoes[p.tipo] = p.item; }
      }
      if (n) { marcados.push({ k: 'item', opcoes, o: ts.slice(i, i + n).map(t => t.o).join(' ') }); i += n; }
      else { marcados.push({ k: 'w', ...ts[i] }); i++; }
    }

    const out = [];
    const w = i => (marcados[i] && marcados[i].k === 'w' ? marcados[i].n : null);
    for (let i = 0; i < marcados.length;) {
      const s = marcados[i];
      if (s.k === 'item') { out.push(s); i++; continue; }
      if (s.n === 'dia' && /^\d{1,2}$/.test(w(i + 1) || '')) { out.push({ k: 'dia', v: +w(i + 1) }); i += 2; continue; }
      if (s.n === 'ontem' || s.n === 'anteontem' || s.n === 'hoje') { out.push({ k: 'data', v: s.n === 'hoje' ? 0 : s.n === 'ontem' ? -1 : -2 }); i++; continue; }
      if (PAG[s.n]) { out.push({ k: 'pag', v: PAG[s.n] }); i++; continue; }
      if (s.n === 'cartao') {
        const d = w(i + 1) === 'de' || w(i + 1) === 'no' ? w(i + 2) : w(i + 1);
        if (d !== 'debito' && d !== 'credito') out.push({ k: 'pag', v: 'Crédito', duvida: true });
        i++; continue;
      }
      if (ENTRADA.test(s.n)) { out.push({ k: 'tipo', v: 'entrada', n: s.n }); i++; continue; }
      if (SAIDA.test(s.n)) { out.push({ k: 'tipo', v: 'saida', n: s.n }); i++; continue; }

      // números: algarismos ou por extenso, com "mil", "reais" e "centavos"
      let j = i, v = null, moeda = false;
      if (w(j) === 'r$') { moeda = true; j++; }
      const ini = j;
      if (/^\d/.test(w(j) || '')) {
        v = numero(w(j)); j++;
        if (w(j) === 'mil') { v = (v || 1) * 1000; j++; const r = extenso(j, 1000); if (r) { v += r.v; j = r.j; } }
      } else {
        const r = extenso(j, 1e6); if (r) { v = r.v; j = r.j; }
      }
      if (v === null) { if (j === ini && !moeda) out.push(s); i = Math.max(j, i + 1); continue; }
      if (/^(h|hs|hora|horas|minuto|minutos|anos?)$/.test(w(j) || '')) { i = j + 1; continue; }
      if (MOEDA.test(w(j) || '')) {
        moeda = true; j++;
        const base = w(j) === 'e' || w(j) === 'com' ? j + 1 : j;
        const c = /^\d{1,2}$/.test(w(base) || '') ? { v: +w(base), j: base + 1 } : extenso(base, 100);
        if (c && w(c.j) === 'centavos') { v += c.v / 100; j = c.j + 1; }
      } else if (w(j) === 'centavos') { v = v / 100; moeda = true; j++; }
      const seguinte = marcados[j] && marcados[j].k === 'item';
      const sozinhoUm = /^(um|uma)$/.test(w(ini) || '') && j === ini + 1;
      if (seguinte && !moeda && Number.isInteger(v) && v >= 1 && v <= 20) out.push({ k: 'qtd', v });
      else if (!(sozinhoUm && !moeda) && !(/^(os|as)$/.test(w(i - 1) || '') && !moeda) && v > 0) {
        const antes = w(i - 1);
        const cada = w(j) === 'cada';
        out.push({ k: 'valor', v: Math.round(v * 100), unit: cada || antes === 'a' || antes === 'de', o: s.o });
      }
      i = j;
    }
    return out;

    /** Número por extenso. Nunca engole o "uma" de "quarenta e uma barba". */
    function extenso(j, limite) {
      let total = 0, teto = limite, achou = false;
      for (;;) {
        let k = j;
        if (achou) { if (w(k) !== 'e') { if (w(k) !== 'mil') break; } else k++; }
        const p = w(k);
        if (p === 'mil' && teto > 1000) { total = (total || 1) * 1000; teto = 1000; achou = true; j = k + 1; continue; }
        let n = PALAVRAS[p];
        if (n === undefined && achou && total >= 1000 && /^\d{1,3}$/.test(p || '')) n = +p;
        if (n === undefined || n >= teto) break;
        const prox = marcados[k + 1];
        if (achou && prox && prox.k === 'item') break;
        total += n; achou = true; j = k + 1;
        teto = n >= 100 ? 100 : (n >= 20 ? 10 : 0);
        if (!teto && w(j) !== 'mil') break;
        if (!teto) teto = 1;
        if (w(j) === 'mil' && total < 1000) { total *= 1000; teto = 1000; j++; }
      }
      return achou ? { v: total, j } : null;
    }
  }

  function dataDoDia(d, hojeIso) {
    const [a, m, h] = hojeIso.split('-').map(Number);
    for (let k = d > h ? 1 : 0; k < 4; k++) {
      const x = new Date(a, m - 1 - k, d);
      if (x.getDate() === d) return fmt(x);
    }
    return hojeIso;
  }
  function fmt(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  function somarDias(isoStr, n) { const [a, m, d] = isoStr.split('-').map(Number); return fmt(new Date(a, m - 1, d + n)); }

  /**
   * Passo 2: símbolos → lançamentos.
   * catalogo: { entrada: [{nome, grupo, preco}], saida: [{nome}] } (preco em reais ou null)
   * Devolve [{ tipo, nome|null, qtd, cents (unitário), pagamento, data, obs, avisos[] }]
   */
  function interpretar(texto, catalogo, hojeIso) {
    const ss = simbolos(texto, catalogo);
    const lista = [];
    let tipo = null, atual = null, pagSolto = null, qtd = null, data = null;
    const datas = ss.filter(s => s.k === 'data' || s.k === 'dia').length;
    const resolver = s => s.k === 'dia' ? dataDoDia(s.v, hojeIso) : somarDias(hojeIso, s.v);
    // uma data só ("ontem fiz…") vale para tudo; "dia 10" dito depois do valor vale só para aquele lançamento
    const iData = ss.findIndex(s => s.k === 'data' || s.k === 'dia');
    const geral = datas === 1 && (ss[iData].k === 'data' || !ss.slice(0, iData).some(s => s.k === 'item' || s.k === 'valor'));
    if (geral) data = resolver(ss[iData]);

    const novo = () => {
      atual = { tipo, item: null, qtd: 1, valor: null, unit: false, pag: pagSolto, data, sobra: [] };
      pagSolto = null; lista.push(atual);
    };
    // o verbo mudou de sentido ("recebi… paguei…") → o que vier é outro lançamento
    const trocou = () => atual && tipo && atual.tipo && atual.tipo !== tipo;

    ss.forEach(s => {
      if (s.k === 'tipo') {
        tipo = s.v;
        if (atual && !atual.tipo) atual.tipo = tipo;
        if (atual && atual.tipo === tipo && atual.valor && (atual.item || atual.sobra.length)) atual = null;
        return;
      }
      if (s.k === 'data' || s.k === 'dia') {
        if (geral) return;
        if (atual && !atual.data) atual.data = resolver(s); else data = resolver(s);
        return;
      }
      if (s.k === 'qtd') { qtd = s.v; return; }
      if (s.k === 'item') {
        const lado = tipo || (s.opcoes.entrada ? 'entrada' : 'saida');
        const item = s.opcoes[lado];
        if (!item) {                         // ex.: "comprei refrigerante": não é categoria de despesa
          if (!atual || trocou() || atual.item) novo();
          else if (atual.valor && atual.sobra.length) novo();
          atual.tipo = lado; atual.sobra.push((qtd > 1 ? qtd + ' ' : '') + s.o); qtd = null; return;
        }
        if (!atual || trocou() || atual.item) novo();
        atual.tipo = lado; atual.item = item; atual.qtd = qtd || 1; qtd = null;
        return;
      }
      if (s.k === 'valor') {
        if (!atual || trocou() || atual.valor) novo();
        atual.valor = s.v; atual.unit = s.unit;
        return;
      }
      if (s.k === 'pag') {
        if (!atual || trocou() || atual.pag) { pagSolto = s; return; }
        atual.pag = s; return;
      }
      if (s.k === 'w' && !LIGA.test(s.n) && !MOEDA.test(s.n) && s.n !== 'r$' && s.n !== '+' && !/^\d/.test(s.n)) {
        if (!atual || trocou()) novo();
        atual.sobra.push(s.o);
      }
    });

    // "corte 40 e barba 30 no pix": o pagamento dito no fim vale para os anteriores do mesmo tipo
    for (let i = lista.length - 2; i >= 0; i--) {
      if (!lista[i].pag && lista[i + 1].pag && lista[i].tipo === lista[i + 1].tipo) lista[i].pag = lista[i + 1].pag;
    }

    return lista.filter(l => l.item || l.valor).map(l => {
      const avisos = [];
      const t = l.tipo || 'entrada';
      if (!l.tipo) avisos.push('Confira se é entrada ou saída.');
      let nome = l.item ? l.item.nome : null, cents = l.valor;
      if (l.item && l.qtd > 1 && cents) {    // "dois cortes de 40" (cada) × "dois cortes, deu 80" (total)
        const p = l.item.preco ? Math.round(l.item.preco * 100) : null;
        const ehCada = cents === p || (cents !== p * l.qtd && l.unit);
        if (!ehCada) cents = Math.round(cents / l.qtd);
      }
      if (!cents && l.item && l.item.preco) { cents = Math.round(l.item.preco * 100); avisos.push('Usei o preço da sua lista.'); }
      if (!cents) avisos.push('Faltou o valor.');
      if (!nome) {
        const txt = norm(l.sobra.join(' '));
        const itens = catalogo[t] || [];
        const achar = n => itens.find(i => norm(i.nome) === norm(n));
        const alvo = (t === 'saida' && /refriger|cerveja|agua|energetic|pomada|bone|camiset|shampoo|gel\b|cera\b|lamina|gilete/.test(txt) && achar('Produtos')) || achar('Outros');
        nome = alvo ? alvo.nome : null;
        avisos.push(nome ? 'Não achei esse item na sua lista. Confira a categoria.' : 'Escolha a categoria.');
      }
      if (l.pag && l.pag.duvida) avisos.push('Confira: cartão de débito ou de crédito?');
      const obs = l.sobra.join(' ').trim();
      return { tipo: t, nome, qtd: l.item ? l.qtd : 1, cents: cents || 0,
        pagamento: l.pag ? l.pag.v || l.pag : 'Pix', data: l.data || hojeIso,
        obs: obs ? (obs[0].toUpperCase() + obs.slice(1)).slice(0, 140) : '', avisos };
    });
  }

  return { interpretar, norm };
})();

if (typeof module !== 'undefined') module.exports = VozTexto;

/* ============================================================
   Tela: microfone → conferência → gravação
   ============================================================ */
const Voz = (() => {
  const LIMITE = 30;               // lançamentos por mensagem
  let rec = null, ouvindo = false, linhas = [], texto = '', base = '';

  const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>';
  const PARAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg>';

  function catalogo() {
    const mapa = tipo => Catalogo.listar(tipo).map(c => ({ nome: c.nome, grupo: c.grupo, preco: c.valor_padrao ? Number(c.valor_padrao) : null }));
    return { entrada: mapa('entrada'), saida: mapa('saida') };
  }

  function abrir() {
    parar(); linhas = []; texto = ''; base = '';
    el('vozBody').innerHTML = `
      <div class="handle"></div>
      <h2>Lançar por voz</h2>
      <p class="sh-sub">Fale o que entrou e o que saiu, com o valor.</p>
      <button type="button" class="vozmic" id="vzMic" aria-label="Começar a falar">${MIC}</button>
      <p class="vozstatus" id="vzStatus" role="status">Toque para falar</p>
      <p class="vozex" id="vzEx">“Fiz dois cortes de 40 no pix e uma barba de 30 no dinheiro. Paguei 120 de energia.”</p>
      <div class="field"><label for="vzTexto">O que você falou</label>
        <textarea class="inp" id="vzTexto" rows="3" maxlength="1000" placeholder="O texto aparece aqui. Também dá para digitar."></textarea></div>
      <button type="button" class="btn btn-ghost btn-sm" id="vzLer">Montar lançamentos</button>
      <div id="vzLista" aria-live="polite"></div>
      <button type="button" class="btn btn-primary hidden" id="vzSalvar"></button>
      <button type="button" class="btn btn-ghost btn-sm" id="vzFechar">Cancelar</button>`;
    el('vzMic').onclick = () => (ouvindo ? parar(true) : ouvir());
    el('vzTexto').oninput = e => { texto = e.target.value; };
    el('vzLer').onclick = () => { parar(); linhas = []; ler(texto); };
    el('vzFechar').onclick = fecharSheets;
    el('vzSalvar').onclick = salvar;
    el('vzLista').onclick = clique;
    el('vzLista').onchange = mudou;
    abrirSheet('sheetVoz');
    el('sheetVoz').querySelector('.sheet-in').scrollTop = 0;
    if (!Motor()) semMicrofone();
  }

  function Motor() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
  function semMicrofone(msg) {
    el('vzMic').classList.add('hidden');
    status(msg || 'Toque no campo abaixo e use o microfone do teclado para falar.');
  }
  function status(t, erro) { const s = el('vzStatus'); if (s) { s.textContent = t; s.classList.toggle('erro', !!erro); } }
  function pintarMic() {
    const b = el('vzMic'); if (!b) return;
    b.classList.toggle('on', ouvindo);
    b.innerHTML = ouvindo ? PARAR : MIC;
    b.setAttribute('aria-label', ouvindo ? 'Parar de ouvir' : 'Começar a falar');
  }

  function ouvir() {
    const M = Motor(); if (!M) { semMicrofone(); return; }
    if (navigator.onLine === false) { status('Sem internet o microfone não transcreve. Digite abaixo.', true); return; }
    const r = new M();
    let erro = null, ouviu = false, fala = '';
    base = texto.trim();
    r.lang = 'pt-BR'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onresult = ev => {
      if (r !== rec) return;
      let t = '';
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript + ' ';
      fala = t.trim(); ouviu = !!fala;
      // ponto entre uma fala e outra só para leitura; a interpretação não depende dele
      texto = (base ? base.replace(/[.,;]?$/, '. ') : '') + fala;
      el('vzTexto').value = texto;
    };
    r.onerror = ev => { erro = ev.error; };
    r.onend = () => {
      if (r !== rec) return;
      rec = null; ouvindo = false; pintarMic();
      if (erro === 'not-allowed') { status('O microfone está bloqueado. Libere nas permissões do navegador ou digite abaixo.', true); return; }
      if (erro === 'service-not-allowed' || erro === 'language-not-supported') { semMicrofone(); return; }
      if (erro === 'network') { status('A transcrição falhou por falta de internet. Digite abaixo ou tente de novo.', true); return; }
      if (erro === 'audio-capture') { status('Não encontrei o microfone deste aparelho. Digite abaixo.', true); return; }
      if (!ouviu) { status('Não ouvi nada. Toque e fale perto do celular.', true); return; }
      ler(fala);                    // soma ao que já está na lista, sem perder correções
    };
    rec = r; ouvindo = true; pintarMic(); vibrar(12);
    status('Ouvindo… toque para parar');
    try { r.start(); } catch (e) { rec = null; ouvindo = false; pintarMic(); semMicrofone(); }
  }
  /** concluir = true aproveita o que já foi falado; false descarta (tela fechada). */
  function parar(concluir) {
    if (!rec) return;
    const r = rec;
    if (concluir) { try { r.stop(); } catch (e) {} return; }
    rec = null; ouvindo = false; pintarMic();
    try { r.abort(); } catch (e) {}
  }

  function ler(trecho) {
    const novas = VozTexto.interpretar(trecho, catalogo(), hoje());
    novas.forEach(l => { l.aberta = !l.cents || !l.nome; });
    linhas = linhas.concat(novas).slice(0, LIMITE);
    if (!novas.length) {
      status(trecho.trim() ? 'Não achei nenhum valor. Diga o item e o preço, como “corte 40”.' : 'Fale ou digite o que entrou e o que saiu.', true);
      pintar(); return;
    }
    status('Faltou algo? Toque e fale mais.');
    el('vzEx').classList.add('hidden');
    pintar();
    vibrar(14);
    el('vzLista').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const reais = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function pintar() {
    const op = (lista, sel) => lista.map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
    el('vzLista').innerHTML = linhas.map((l, i) => `
      <div class="vozlinha ${l.tipo}" data-i="${i}">
        <button type="button" class="vl-resumo" data-abre="1" aria-expanded="${!!l.aberta}">
          <span class="vl-tx"><b>${l.qtd > 1 ? l.qtd + 'x ' : ''}${esc(l.nome || 'Sem categoria')}</b>
            <span>${l.tipo === 'entrada' ? 'Entrada' : 'Saída'} · ${esc(l.pagamento)}${l.data !== hoje() ? ' · dia ' + dataCurta(l.data) : ''}${l.obs ? ' · ' + esc(l.obs) : ''}</span></span>
          <span class="vl-valor tnum">${l.cents ? (l.tipo === 'entrada' ? '+' : '−') + brl(l.cents * l.qtd / 100) : 'sem valor'}</span>
          <span class="vl-corrigir">${l.aberta ? 'Fechar' : 'Corrigir'}</span>
        </button>
        ${l.avisos.map(a => `<p class="vl-aviso">${esc(a)}</p>`).join('')}
        ${l.aberta ? `<div class="vl-top">
          <div class="segmented vl-tipo"><button type="button" data-t="entrada" class="${l.tipo === 'entrada' ? 'on' : ''}">Entrada</button><button type="button" data-t="saida" class="${l.tipo === 'saida' ? 'on' : ''}">Saída</button></div>
          <button type="button" class="vl-tirar" data-x="1">Tirar da lista</button>
        </div>
        <div class="vl-campos">
          <label><span class="rotulo">${l.tipo === 'entrada' ? 'Item' : 'Categoria'}</span>
            <select class="inp" data-f="nome">${l.nome ? '' : '<option value="" selected>Escolher</option>'}${op(Catalogo.nomes(l.tipo), l.nome)}</select></label>
          <label><span class="rotulo">${l.qtd > 1 ? 'Valor de cada' : 'Valor'}</span>
            <input class="inp tnum" data-f="valor" inputmode="decimal" placeholder="0,00" value="${l.cents ? reais(l.cents) : ''}"></label>
          <label><span class="rotulo">Quantidade</span>
            <input class="inp tnum" data-f="qtd" type="number" inputmode="numeric" min="1" max="20" value="${l.qtd}"></label>
          <label><span class="rotulo">Pagamento</span>
            <select class="inp" data-f="pagamento">${op(Model.PAGAMENTOS, l.pagamento)}</select></label>
        </div>` : ''}
      </div>`).join('');
    pintarSalvar();
  }
  function pintarSalvar() {
    const b = el('vzSalvar');
    b.classList.toggle('hidden', !linhas.length);
    const n = linhas.reduce((t, l) => t + l.qtd, 0);
    const soma = t => linhas.filter(l => l.tipo === t).reduce((s, l) => s + l.cents * l.qtd, 0);
    const e = soma('entrada'), s = soma('saida');
    b.disabled = linhas.some(l => !l.cents || !l.nome);
    b.innerHTML = `<span>Salvar ${n === 1 ? 'lançamento' : n + ' lançamentos'}<small>${[e ? 'Entrou ' + brl(e / 100) : '', s ? 'Saiu ' + brl(s / 100) : ''].filter(Boolean).join(' · ')}</small></span>`;
    el('vzLer').textContent = linhas.length ? 'Montar de novo pelo texto' : 'Montar lançamentos';
  }
  function linhaDe(node) { const d = node.closest('[data-i]'); return d ? +d.dataset.i : -1; }
  function clique(e) {
    const i = linhaDe(e.target); if (i < 0) return;
    if (e.target.closest('[data-x]')) { linhas.splice(i, 1); vibrar(); pintar(); return; }
    if (e.target.closest('[data-abre]')) { linhas[i].aberta = !linhas[i].aberta; vibrar(); pintar(); return; }
    const t = e.target.closest('[data-t]');
    if (t && t.dataset.t !== linhas[i].tipo) {
      const l = linhas[i]; l.tipo = t.dataset.t; l.avisos = [];
      if (!Catalogo.nomes(l.tipo).includes(l.nome)) l.nome = null;
      vibrar(); pintar();
    }
  }
  function mudou(e) {
    const i = linhaDe(e.target), f = e.target.dataset.f; if (i < 0 || !f) return;
    const l = linhas[i];
    if (f === 'valor') {
      const v = Number(e.target.value.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      l.cents = isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
    } else if (f === 'qtd') l.qtd = Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1));
    else l[f] = e.target.value || null;
    l.avisos = l.cents ? [] : ['Faltou o valor.'];
    pintar();
  }

  function salvar() {
    if (!linhas.length || linhas.some(l => !l.cents || !l.nome)) return;
    const todos = [];
    linhas.forEach(l => { for (let k = 0; k < l.qtd; k++) todos.push({ tipo: l.tipo, valor: l.cents / 100, categoria: l.nome,
      forma_pagamento: l.pagamento, data: l.data, observacao: l.obs }); });
    try {
      todos.forEach(d => Model.validar(d));      // confere tudo antes de gravar o primeiro
      Repo.lote(() => todos.forEach(d => Model.criar(d)));
    } catch (e) { toast(e.message, true); return; }
    linhas = [];
    vibrar(14); fecharSheets();
    toast(todos.length === 1 ? 'Lançamento salvo' : todos.length + ' lançamentos salvos');
    const p = UI.periodo(), ds = todos.map(d => d.data).sort();
    if (ds[0] < p.de || ds[ds.length - 1] > p.ate) { UI.estado.per = 'custom'; UI.estado.custom = { de: ds[0], ate: ds[ds.length - 1] }; }
    if (UI.estado.tela !== 'inicio') UI.ir('inicio'); else UI.render();
  }

  function ligar() {
    el('chVoz').onclick = abrir;
    el('btnVozInicio').onclick = () => { vibrar(); abrir(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); });
  }
  return { abrir, parar, ligar };
})();
