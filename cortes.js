"use strict";
/* ============================================================
   cortes.js — Meus cortes: fotos dos trabalhos do barbeiro
   ------------------------------------------------------------
   As fotos ficam no aparelho (IndexedDB), separadas por barbearia.
   Não vão para o localStorage, que é pequeno e guarda o financeiro.
   Cada foto é reduzida antes de guardar: cerca de 200 a 400 KB.
   ============================================================ */

const CortesRepo = (() => {
  const BANCO = 'gtm-cortes', TAB = 'fotos';
  let abrindo = null;

  function banco() {
    if (abrindo) return abrindo;
    abrindo = new Promise((ok, falha) => {
      if (!window.indexedDB) { falha(new Error('Este navegador não guarda fotos.')); return; }
      const r = indexedDB.open(BANCO, 1);
      r.onupgradeneeded = () => {
        const t = r.result.createObjectStore(TAB, { keyPath: 'id' });
        t.createIndex('barbearia', 'barbearia_id');
      };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); abrindo = null; }; ok(r.result); };
      r.onerror = () => falha(r.error);
    });
    abrindo.catch(() => { abrindo = null; });
    return abrindo;
  }
  /** Executa fn na tabela e só resolve depois da gravação confirmada. */
  async function tx(modo, fn) {
    const b = await banco();
    return new Promise((ok, falha) => {
      const t = b.transaction(TAB, modo), req = fn(t.objectStore(TAB));
      t.oncomplete = () => ok(req && req.result);
      t.onerror = t.onabort = () => falha(t.error || new Error('Falha ao guardar a foto.'));
    });
  }
  async function listar() {
    const meu = Session.barbeariaId();
    const l = await tx('readonly', s => s.index('barbearia').getAll(meu));
    return l.sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  }
  function inserir(d) {
    const reg = { ...d, id: uid(), criado_em: new Date().toISOString(), barbearia_id: Session.barbeariaId() };
    return tx('readwrite', s => s.add(reg)).then(() => reg);
  }
  async function meu(id) {
    const r = await tx('readonly', s => s.get(id));
    return r && r.barbearia_id === Session.barbeariaId() ? r : null;
  }
  async function atualizar(id, campos) {
    const r = await meu(id); if (!r) return null;
    const novo = { ...r, servico: campos.servico, legenda: campos.legenda };
    await tx('readwrite', s => s.put(novo));
    return novo;
  }
  async function remover(id) { if (await meu(id)) await tx('readwrite', s => s.delete(id)); }
  return { listar, inserir, atualizar, remover };
})();

const Cortes = (() => {
  const MAX_LOTE = 10;
  let lista = [], filtro = '', urls = [], vez = 0;

  /* ---------- imagem ---------- */
  /** Reduz mantendo a proporção; lado = maior lado em pixels. */
  function reduzir(img, lado, q) {
    const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    return new Promise((ok, falha) => cv.toBlob(b => b ? ok(b) : falha(new Error('Não consegui preparar a foto.')), 'image/jpeg', q));
  }
  async function preparar(file) {
    const u = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, falha) => {
        const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Esse arquivo não é uma foto que o app consiga abrir.')); i.src = u;
      });
      return { foto: await reduzir(img, 1440, 0.85), mini: await reduzir(img, 480, 0.8) };
    } finally { URL.revokeObjectURL(u); }
  }
  function url(blob) { const u = URL.createObjectURL(blob); urls.push(u); return u; }
  function soltarUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; }

  /* ---------- adicionar ---------- */
  async function adicionar(files) {
    const fs = [...files].slice(0, MAX_LOTE); if (!fs.length) return;
    if (files.length > MAX_LOTE) toast('Guardando as ' + MAX_LOTE + ' primeiras fotos.', true);
    else toast(fs.length === 1 ? 'Guardando a foto…' : 'Guardando ' + fs.length + ' fotos…');
    // pede ao celular para não apagar as fotos quando faltar espaço
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
    const novos = []; let erro = null;
    for (const f of fs) {
      try { novos.push(await CortesRepo.inserir({ ...(await preparar(f)), servico: filtro || '', legenda: '' })); }
      catch (e) { erro = e && e.name === 'QuotaExceededError' ? new Error('O celular está sem espaço para a foto.') : e; }
    }
    if (novos.length) {
      vibrar(14);
      if (UI.estado.tela !== 'cortes') UI.ir('cortes'); else await render();
      if (novos.length === 1) await abrir(novos[0].id, true);
    }
    if (erro) toast(erro.message || 'Não consegui guardar a foto.', true);
    else if (novos.length === 1) el('toast').classList.remove('on');   // a foto já abriu na tela
    else toast(novos.length + ' fotos guardadas');
  }

  /* ---------- telas ---------- */
  function cartao(r) {
    return `<button type="button" class="corte" data-corte="${esc(r.id)}" aria-label="Abrir foto${r.servico ? ' de ' + esc(r.servico) : ''}">
      <img src="${url(r.mini)}" alt="" decoding="async">${r.servico ? `<span>${esc(r.servico)}</span>` : ''}</button>`;
  }
  async function carregar() {
    const n = ++vez;
    const l = await CortesRepo.listar();
    if (n !== vez) return false;               // outra leitura mais nova já começou
    lista = l; soltarUrls(); return true;
  }
  async function render() {
    try { if (!(await carregar())) return; }
    catch (e) { el('ctGrade').innerHTML = '<p class="hint">Não consegui abrir as fotos neste aparelho.</p>'; return; }
    const servs = [...new Set(lista.map(r => r.servico).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (filtro && !servs.includes(filtro)) filtro = '';
    el('ctFiltro').classList.toggle('hidden', !servs.length);
    el('ctFiltro').innerHTML = ['', ...servs].map(s => `<button type="button" data-s="${esc(s)}" class="${s === filtro ? 'on' : ''}">${s ? esc(s) : 'Todos'}</button>`).join('');
    const vis = filtro ? lista.filter(r => r.servico === filtro) : lista;
    el('ctGrade').innerHTML = vis.map(cartao).join('');
    el('ctVazio').classList.toggle('hidden', !!lista.length);
  }
  /** Faixa da tela Início: as últimas fotos. */
  async function renderInicio() {
    const box = el('ctInicio');
    try { if (!(await carregar())) return; } catch (e) { box.innerHTML = ''; return; }
    box.innerHTML = lista.slice(0, 3).map(cartao).join('');
    box.classList.toggle('hidden', !lista.length);
    el('ctInicioTx').classList.toggle('hidden', !!lista.length);
    el('btnVerCortes').classList.toggle('hidden', !lista.length);
  }

  async function abrir(id, nova) {
    const r = lista.find(x => x.id === id); if (!r) return;
    const servicos = Catalogo.nomes('entrada', 'servico');
    if (r.servico && !servicos.includes(r.servico)) servicos.unshift(r.servico);
    el('corteBody').innerHTML = `
      <div class="handle"></div>
      <img class="cortefoto" src="${url(r.foto)}" alt="${esc(r.legenda || r.servico || 'Foto do corte')}">
      <p class="hint">${dataLonga(iso(new Date(r.criado_em)))}</p>
      <div class="field"><label for="ctServ">Serviço</label>
        <select class="inp" id="ctServ"><option value="">Sem serviço</option>${servicos.map(s => `<option${s === r.servico ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="field"><label for="ctLeg">Legenda (opcional)</label>
        <input class="inp" id="ctLeg" maxlength="80" placeholder="ex.: degradê baixo com risco" value="${esc(r.legenda)}"></div>
      <button type="button" class="btn btn-primary" id="ctSalvar">Salvar</button>
      <button type="button" class="btn btn-ghost btn-sm" id="ctEnviar">Compartilhar foto</button>
      <p class="hint">Antes de publicar, peça a autorização do cliente que aparece na foto.</p>
      <div id="ctDelArea"><button type="button" class="btn btn-danger btn-sm" id="ctExcluir">Apagar foto</button></div>
      <button type="button" class="btn btn-ghost btn-sm" id="ctFechar">${nova ? 'Pular' : 'Fechar'}</button>`;
    el('ctSalvar').onclick = async () => {
      try { await CortesRepo.atualizar(id, { servico: el('ctServ').value, legenda: el('ctLeg').value.trim() }); }
      catch (e) { toast('Não consegui salvar.', true); return; }
      fecharSheets(); toast('Salvo'); UI.render();
    };
    el('ctEnviar').onclick = () => compartilhar(r);
    el('ctFechar').onclick = fecharSheets;
    el('ctExcluir').onclick = () => {
      el('ctDelArea').innerHTML = `<p class="hint" style="text-align:center">Apagar esta foto? Não dá para desfazer.</p>
        <button type="button" class="btn btn-danger btn-sm" id="ctConfirma">Sim, apagar</button>
        <button type="button" class="btn btn-ghost btn-sm" id="ctManter">Manter</button>`;
      el('ctConfirma').onclick = async () => {
        try { await CortesRepo.remover(id); } catch (e) { toast('Não consegui apagar.', true); return; }
        fecharSheets(); toast('Foto apagada', true); UI.render();
      };
      el('ctManter').onclick = () => abrir(id);
    };
    abrirSheet('sheetCorte');
    el('sheetCorte').querySelector('.sheet-in').scrollTop = 0;
  }
  /** Compartilha pelo celular (WhatsApp, Instagram…); sem suporte, baixa o arquivo. */
  async function compartilhar(r) {
    const nome = 'corte-' + r.criado_em.slice(0, 10) + '.jpg';
    const f = new File([r.foto], nome, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') toast('Não consegui compartilhar.', true); }
      return;
    }
    const a = document.createElement('a');
    a.href = url(r.foto); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    toast('Foto baixada');
  }

  function ligar() {
    document.querySelectorAll('[data-fotocorte]').forEach(i => i.onchange = async e => {
      const fs = [...e.target.files]; e.target.value = ''; await adicionar(fs);
    });
    const tocar = e => { const b = e.target.closest('[data-corte]'); if (b) { vibrar(); abrir(b.dataset.corte); } };
    el('ctGrade').onclick = tocar; el('ctInicio').onclick = tocar;
    el('ctFiltro').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; vibrar(); filtro = b.dataset.s; render(); };
    el('btnVerCortes').onclick = () => UI.ir('cortes');
  }
  return { render, renderInicio, ligar };
})();
