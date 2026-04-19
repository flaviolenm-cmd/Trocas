const STORAGE_KEY = 'trocas-ultracell-state-v2';
const RESET_PASSWORD = '519824';
const BRANDS = ['Samsung', 'Motorola', 'LG', 'Xiaomi', 'iPhone', 'Realme'];

const initialState = {
  activeView: 'menu',
  bannerCollapsed: true,
  draft: {
    id: null,
    supplier: '',
    date: todayISO(),
    items: []
  },
  saved: [],
  sent: [],
  completed: []
};

let state = loadState();
let modalCloseHandler = null;

const els = {
  banner: document.querySelector('.hero-banner'),
  toggleBannerButton: document.getElementById('toggle-banner-info'),
  heroStats: document.getElementById('hero-stats'),
  menuGrid: document.getElementById('menu-grid'),
  menuPanels: document.getElementById('menu-panels'),
  addContent: document.getElementById('add-content'),
  costContent: document.getElementById('cost-content'),
  savedContent: document.getElementById('saved-content'),
  sentContent: document.getElementById('sent-content'),
  completedContent: document.getElementById('completed-content'),
  backupInput: document.getElementById('backup-input'),
  toastContainer: document.getElementById('toast-container'),
  modalRoot: document.getElementById('modal-root'),
  modalKicker: document.getElementById('modal-kicker'),
  modalTitle: document.getElementById('modal-title'),
  modalBody: document.getElementById('modal-body'),
  modelSuggestions: document.getElementById('model-suggestions')
};

init();

function init() {
  bindGlobalEvents();
  renderAll();
}

function bindGlobalEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);

  if (els.backupInput) {
    els.backupInput.addEventListener('change', importBackup);
  }

  if (els.toggleBannerButton) {
    els.toggleBannerButton.addEventListener('click', toggleBanner);
  }
}

function handleClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;

  switch (action) {
    case 'open-view':
      preserveScroll(() => showView(target.dataset.view));
      break;
    case 'go-menu':
      preserveScroll(() => showView('menu'));
      break;
    case 'resume-draft':
      preserveScroll(() => showView('add'));
      break;
    case 'new-trade':
      createNewDraft();
      break;
    case 'add-item-row':
      addDraftItemFromForm();
      break;
    case 'remove-item':
      removeDraftItem(target.dataset.index);
      break;
    case 'save-draft':
      saveDraftList();
      break;
    case 'export-backup':
      exportBackup();
      break;
    case 'reset-all':
      openResetModal();
      break;
    case 'move-saved-to-sent':
      moveTrade('saved', 'sent', target.dataset.id);
      break;
    case 'move-sent-to-completed':
      moveTrade('sent', 'completed', target.dataset.id);
      break;
    case 'move-sent-to-saved':
      moveTrade('sent', 'saved', target.dataset.id);
      break;
    case 'move-completed-to-sent':
      moveTrade('completed', 'sent', target.dataset.id);
      break;
    case 'delete-trade':
      deleteTrade(target.dataset.bucket, target.dataset.id);
      break;
    case 'download-pdf':
      downloadTradePDF(target.dataset.bucket, target.dataset.id);
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'confirm-reset':
      confirmReset();
      break;
    default:
      break;
  }
}

function handleSubmit(event) {
  if (event.target.matches('#draft-meta-form')) {
    event.preventDefault();
    updateDraftMetaFromForm();
    toast('Dados do fornecedor atualizados.', 'success');
  }

  if (event.target.matches('#draft-item-form')) {
    event.preventDefault();
    addDraftItemFromForm();
  }
}

function handleInput(event) {
  if (event.target.matches('#supplier-input')) {
    state.draft.supplier = event.target.value;
    persist();
  }

  if (event.target.matches('#date-input')) {
    state.draft.date = event.target.value || todayISO();
    persist();
  }
}

function handleChange(event) {
  if (event.target.matches('#backup-input')) return;
}

function toggleBanner() {
  state.bannerCollapsed = !state.bannerCollapsed;
  persist();
  renderBanner();
}

function renderAll() {
  renderBanner();
  renderModelSuggestions();
  renderHeroStats();
  renderMenu();
  renderAddView();
  renderCostView();
  renderBucketView('saved', els.savedContent, 'Nenhuma troca salva ainda.');
  renderBucketView('sent', els.sentContent, 'Nenhuma troca enviada ainda.');
  renderBucketView('completed', els.completedContent, 'Nenhuma troca concluída ainda.');
  showView(state.activeView, false);
}

function renderBanner() {
  els.banner?.classList.toggle('banner-collapsed', state.bannerCollapsed);
  if (els.toggleBannerButton) {
    els.toggleBannerButton.textContent = state.bannerCollapsed ? 'Mostrar informações' : 'Ocultar informações';
    els.toggleBannerButton.setAttribute('aria-pressed', String(state.bannerCollapsed));
  }
}

function renderHeroStats() {
  const allTrades = [...state.saved, ...state.sent, ...state.completed];
  const totalItems = allTrades.reduce((acc, trade) => acc + trade.items.reduce((sum, item) => sum + item.quantity, 0), 0);
  const totalCost = allTrades.reduce((acc, trade) => acc + getTradeTotal(trade), 0);

  els.heroStats.innerHTML = `
    <div class="metric-card">
      <span class="metric-label">Rascunho atual</span>
      <div class="metric-value">${state.draft.items.length}</div>
      <div class="metric-sub">itens no fornecedor atual</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Listas salvas</span>
      <div class="metric-value">${state.saved.length}</div>
      <div class="metric-sub">prontas para envio</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Itens totais</span>
      <div class="metric-value">${totalItems}</div>
      <div class="metric-sub">em todas as etapas</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Custo estimado</span>
      <div class="metric-value money">${formatCurrency(totalCost)}</div>
      <div class="metric-sub">somatório geral</div>
    </div>
  `;
}

function renderMenu() {
  const cards = [
    { view: 'add', title: 'Adicionar trocas', text: 'Monte a lista do fornecedor, some quantidades iguais e salve o rascunho.', chip: `${state.draft.items.length} item(ns)` },
    { view: 'cost', title: 'Tabela de custo', text: 'Veja totais, custo estimado e resumo por etapa.', chip: `${formatCurrency(getGrandTotal())}` },
    { view: 'saved', title: 'Trocas salvas', text: 'Listas prontas para análise ou envio ao fornecedor.', chip: `${state.saved.length} lista(s)` },
    { view: 'sent', title: 'Trocas enviadas', text: 'Controle o que já foi encaminhado.', chip: `${state.sent.length} lista(s)` },
    { view: 'completed', title: 'Trocas concluídas', text: 'Histórico finalizado para consulta rápida.', chip: `${state.completed.length} lista(s)` }
  ];

  els.menuGrid.innerHTML = cards.map(card => `
    <article class="card" data-action="open-view" data-view="${card.view}">
      <p class="section-kicker">Abrir</p>
      <h3>${card.title}</h3>
      <p>${card.text}</p>
      <span class="card-chip">${card.chip}</span>
    </article>
  `).join('');

  els.menuPanels.innerHTML = `
    <section class="summary-card">
      <div class="summary-row">
        <div>
          <p class="section-kicker">Resumo rápido</p>
          <h3>Visão geral do sistema</h3>
        </div>
        <span class="small-chip">Atualizado agora</span>
      </div>
      <div class="summary-grid">
        <div class="info-card">
          <h3>Fornecedor em edição</h3>
          <p>${escapeHtml(state.draft.supplier || 'Nenhum fornecedor definido no rascunho.')}</p>
        </div>
        <div class="info-card">
          <h3>Data do rascunho</h3>
          <p>${formatDate(state.draft.date)}</p>
        </div>
      </div>
    </section>
    <section class="summary-card">
      <div class="summary-row">
        <div>
          <p class="section-kicker">Atalhos</p>
          <h3>Ações principais</h3>
        </div>
      </div>
      <div class="inline-actions">
        <button class="button button-primary" type="button" data-action="open-view" data-view="add">Ir para adicionar</button>
        <button class="button button-secondary" type="button" data-action="open-view" data-view="saved">Ver salvas</button>
        <button class="button button-secondary" type="button" data-action="open-view" data-view="cost">Ver custos</button>
      </div>
      <p>Ao trocar de tela, a página mantém a posição atual e não sobe automaticamente.</p>
    </section>
  `;
}

function renderAddView() {
  const tradeTotal = getTradeTotal(state.draft);

  els.addContent.innerHTML = `
    <div class="dashboard-grid">
      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Fornecedor atual</p>
            <h3>Dados da troca</h3>
          </div>
          <span class="status-chip is-saved">Rascunho</span>
        </div>
        <form id="draft-meta-form" class="form-grid">
          <div class="field span-2">
            <label for="supplier-input">Fornecedor</label>
            <input id="supplier-input" type="text" placeholder="Digite o nome do fornecedor" value="${escapeAttr(state.draft.supplier)}">
          </div>
          <div class="field">
            <label for="date-input">Data de adição</label>
            <input id="date-input" type="date" value="${escapeAttr(state.draft.date || todayISO())}">
          </div>
          <div class="field">
            <label>&nbsp;</label>
            <button type="submit" class="button button-secondary">Atualizar dados</button>
          </div>
        </form>
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Resumo do rascunho</p>
            <h3>Consolidação atual</h3>
          </div>
        </div>
        <div class="stats-grid">
          <div class="metric-card">
            <span class="metric-label">Itens distintos</span>
            <div class="metric-value">${state.draft.items.length}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Quantidade total</span>
            <div class="metric-value">${getDraftQuantity()}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Custo estimado</span>
            <div class="metric-value money">${formatCurrency(tradeTotal)}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Fornecedor</span>
            <div class="metric-value">${state.draft.supplier ? escapeHtml(state.draft.supplier) : '—'}</div>
          </div>
        </div>
      </section>
    </div>

    <section class="summary-card">
      <div class="summary-row">
        <div>
          <p class="section-kicker">Adicionar item</p>
          <h3>Cadastro por marca e modelo</h3>
        </div>
      </div>
      <form id="draft-item-form" class="form-grid">
        <div class="field">
          <label for="brand-input">Marca</label>
          <select id="brand-input">
            ${BRANDS.map(brand => `<option value="${brand}">${brand}</option>`).join('')}
          </select>
        </div>
        <div class="field span-2">
          <label for="model-input">Modelo do aparelho</label>
          <input id="model-input" type="text" list="model-suggestions" placeholder="Ex.: A14, Moto G54, iPhone 11">
        </div>
        <div class="field">
          <label for="quantity-input">Quantidade</label>
          <input id="quantity-input" type="number" min="1" step="1" value="1">
        </div>
        <div class="field">
          <label for="cost-input">Custo unitário</label>
          <input id="cost-input" type="number" min="0" step="0.01" placeholder="0,00">
        </div>
        <div class="field span-2">
          <label for="notes-input">Observação</label>
          <input id="notes-input" type="text" placeholder="Opcional">
        </div>
        <div class="field">
          <label>&nbsp;</label>
          <button type="submit" class="button button-primary">Adicionar item</button>
        </div>
      </form>
    </section>

    <section class="item-table-wrap">
      <div class="list-head">
        <div>
          <p class="section-kicker">Itens adicionados</p>
          <h3>Lista atual</h3>
        </div>
        <div class="inline-actions">
          <button type="button" class="button button-secondary" data-action="new-trade">Nova troca</button>
          <button type="button" class="button button-primary" data-action="save-draft">Concluir lista</button>
        </div>
      </div>
      ${renderDraftItemsTable()}
    </section>
  `;
}

function renderDraftItemsTable() {
  if (!state.draft.items.length) {
    return `<div class="empty-state"><h3>Nenhum item no rascunho</h3><p>Adicione modelo, quantidade e custo para começar.</p></div>`;
  }

  const rows = state.draft.items.map((item, index) => `
    <tr>
      <td>${escapeHtml(item.brand)}</td>
      <td>${escapeHtml(item.model)}</td>
      <td>${item.quantity}</td>
      <td class="money">${formatCurrency(item.unitCost)}</td>
      <td>${escapeHtml(item.notes || '—')}</td>
      <td class="money">${formatCurrency(item.quantity * item.unitCost)}</td>
      <td>
        <button type="button" class="icon-button small" title="Remover item" data-action="remove-item" data-index="${index}">×</button>
      </td>
    </tr>
  `).join('');

  return `
    <table class="table">
      <thead>
        <tr>
          <th>Marca</th>
          <th>Modelo</th>
          <th>Qtd</th>
          <th>Unitário</th>
          <th>Obs.</th>
          <th>Total</th>
          <th>Ação</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">Resumo</td>
          <td>${getDraftQuantity()}</td>
          <td colspan="2"></td>
          <td class="money">${formatCurrency(getTradeTotal(state.draft))}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderCostView() {
  const sections = [
    { title: 'Rascunho atual', bucket: null, trades: state.draft.items.length ? [state.draft] : [] },
    { title: 'Trocas salvas', bucket: 'saved', trades: state.saved },
    { title: 'Trocas enviadas', bucket: 'sent', trades: state.sent },
    { title: 'Trocas concluídas', bucket: 'completed', trades: state.completed }
  ];

  els.costContent.innerHTML = `
    <div class="cost-grid">
      ${sections.map(section => `
        <section class="summary-card">
          <div class="summary-row">
            <div>
              <p class="section-kicker">Custos</p>
              <h3>${section.title}</h3>
            </div>
            <span class="small-chip">${section.trades.length} lista(s)</span>
          </div>
          ${renderCostTable(section.trades)}
        </section>
      `).join('')}
    </div>
  `;
}

function renderCostTable(trades) {
  if (!trades.length) {
    return `<div class="empty-state"><p>Sem registros nesta etapa.</p></div>`;
  }

  const rows = trades.map(trade => {
    const qty = trade.items.reduce((sum, item) => sum + item.quantity, 0);
    return `
      <tr>
        <td>${escapeHtml(trade.supplier || 'Sem fornecedor')}</td>
        <td>${formatDate(trade.date)}</td>
        <td>${trade.items.length}</td>
        <td>${qty}</td>
        <td class="money">${formatCurrency(getTradeTotal(trade))}</td>
      </tr>
    `;
  }).join('');

  const grand = trades.reduce((acc, trade) => acc + getTradeTotal(trade), 0);

  return `
    <table class="table">
      <thead>
        <tr>
          <th>Fornecedor</th>
          <th>Data</th>
          <th>Itens</th>
          <th>Qtd total</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="4">Total</td>
          <td class="money">${formatCurrency(grand)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderBucketView(bucket, mount, emptyText) {
  const trades = state[bucket];
  if (!trades.length) {
    mount.innerHTML = `<div class="empty-state"><h3>Sem registros</h3><p>${emptyText}</p></div>`;
    return;
  }

  mount.innerHTML = trades.map(trade => renderTradeCard(bucket, trade)).join('');
}

function renderTradeCard(bucket, trade) {
  const statusMap = {
    saved: 'Salva',
    sent: 'Enviada',
    completed: 'Concluída'
  };

  const actionButtons = {
    saved: `
      <button type="button" class="button button-primary" data-action="move-saved-to-sent" data-id="${trade.id}">Marcar como enviada</button>
      <button type="button" class="button button-secondary" data-action="download-pdf" data-bucket="saved" data-id="${trade.id}">Gerar PDF</button>
      <button type="button" class="button button-danger" data-action="delete-trade" data-bucket="saved" data-id="${trade.id}">Excluir</button>
    `,
    sent: `
      <button type="button" class="button button-primary" data-action="move-sent-to-completed" data-id="${trade.id}">Concluir</button>
      <button type="button" class="button button-secondary" data-action="move-sent-to-saved" data-id="${trade.id}">Voltar para salvas</button>
      <button type="button" class="button button-secondary" data-action="download-pdf" data-bucket="sent" data-id="${trade.id}">Gerar PDF</button>
      <button type="button" class="button button-danger" data-action="delete-trade" data-bucket="sent" data-id="${trade.id}">Excluir</button>
    `,
    completed: `
      <button type="button" class="button button-secondary" data-action="move-completed-to-sent" data-id="${trade.id}">Reabrir em enviadas</button>
      <button type="button" class="button button-secondary" data-action="download-pdf" data-bucket="completed" data-id="${trade.id}">Gerar PDF</button>
      <button type="button" class="button button-danger" data-action="delete-trade" data-bucket="completed" data-id="${trade.id}">Excluir</button>
    `
  };

  return `
    <article class="trade-card">
      <div class="trade-head">
        <div>
          <p class="section-kicker">Fornecedor</p>
          <h3>${escapeHtml(trade.supplier || 'Sem fornecedor')}</h3>
        </div>
        <span class="status-chip is-${bucket}">${statusMap[bucket]}</span>
      </div>
      <div class="trade-meta">
        <span class="small-chip">Data: <strong>${formatDate(trade.date)}</strong></span>
        <span class="small-chip">Itens: <strong>${trade.items.length}</strong></span>
        <span class="small-chip">Qtd total: <strong>${trade.items.reduce((sum, item) => sum + item.quantity, 0)}</strong></span>
        <span class="small-chip">Total: <strong class="money">${formatCurrency(getTradeTotal(trade))}</strong></span>
      </div>
      <div class="trade-items">
        ${trade.items.map(item => `
          <div class="trade-item">
            <div class="trade-item-main">
              <strong>${escapeHtml(item.brand)} • ${escapeHtml(item.model)}</strong>
              <span class="muted">Qtd ${item.quantity} • Unitário ${formatCurrency(item.unitCost)} • ${escapeHtml(item.notes || 'Sem observação')}</span>
            </div>
            <div class="money"><strong>${formatCurrency(item.quantity * item.unitCost)}</strong></div>
          </div>
        `).join('')}
      </div>
      <div class="card-actions">${actionButtons[bucket]}</div>
    </article>
  `;
}

function renderModelSuggestions() {
  const uniqueModels = Array.from(new Set([
    ...state.draft.items.map(item => item.model),
    ...state.saved.flatMap(trade => trade.items.map(item => item.model)),
    ...state.sent.flatMap(trade => trade.items.map(item => item.model)),
    ...state.completed.flatMap(trade => trade.items.map(item => item.model))
  ].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  els.modelSuggestions.innerHTML = uniqueModels.map(model => `<option value="${escapeAttr(model)}"></option>`).join('');
}

function updateDraftMetaFromForm() {
  const supplier = document.getElementById('supplier-input')?.value.trim() || '';
  const date = document.getElementById('date-input')?.value || todayISO();
  state.draft.supplier = supplier;
  state.draft.date = date;
  persist();
  renderAll();
}

function addDraftItemFromForm() {
  const brand = document.getElementById('brand-input')?.value || BRANDS[0];
  const model = document.getElementById('model-input')?.value.trim() || '';
  const quantity = Number(document.getElementById('quantity-input')?.value || 0);
  const unitCost = Number(document.getElementById('cost-input')?.value || 0);
  const notes = document.getElementById('notes-input')?.value.trim() || '';

  if (!model) {
    toast('Digite o modelo do aparelho.', 'error');
    return;
  }

  if (!quantity || quantity < 1) {
    toast('Informe uma quantidade válida.', 'error');
    return;
  }

  const existing = state.draft.items.find(item => normalize(item.brand) === normalize(brand) && normalize(item.model) === normalize(model));

  if (existing) {
    existing.quantity += quantity;
    existing.unitCost = unitCost || existing.unitCost;
    existing.notes = notes || existing.notes;
    toast('Item repetido encontrado. Quantidades somadas.', 'success');
  } else {
    state.draft.items.push({
      brand,
      model,
      quantity,
      unitCost,
      notes
    });
    toast('Item adicionado ao rascunho.', 'success');
  }

  persist();
  renderAll();
  clearItemForm();
}

function clearItemForm() {
  const quantity = document.getElementById('quantity-input');
  const cost = document.getElementById('cost-input');
  const model = document.getElementById('model-input');
  const notes = document.getElementById('notes-input');

  if (model) model.value = '';
  if (notes) notes.value = '';
  if (cost) cost.value = '';
  if (quantity) quantity.value = '1';
}

function removeDraftItem(index) {
  const idx = Number(index);
  if (Number.isNaN(idx)) return;
  state.draft.items.splice(idx, 1);
  persist();
  renderAll();
  toast('Item removido do rascunho.', 'success');
}

function saveDraftList() {
  if (!state.draft.supplier.trim()) {
    toast('Informe o fornecedor antes de concluir a lista.', 'error');
    preserveScroll(() => showView('add'));
    return;
  }

  if (!state.draft.items.length) {
    toast('Adicione pelo menos um item ao rascunho.', 'error');
    return;
  }

  const trade = structuredClone(state.draft);
  trade.id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  state.saved.unshift(trade);
  state.draft = {
    id: null,
    supplier: '',
    date: todayISO(),
    items: []
  };
  persist();
  renderAll();
  preserveScroll(() => showView('saved'));
  toast('Lista concluída e movida para Trocas salvas.', 'success');
}

function createNewDraft() {
  state.draft = {
    id: null,
    supplier: '',
    date: todayISO(),
    items: []
  };
  persist();
  renderAll();
  preserveScroll(() => showView('add'));
  toast('Novo rascunho iniciado.', 'success');
}

function showView(view, shouldPersist = true) {
  state.activeView = view;
  document.querySelectorAll('.view').forEach(section => {
    section.classList.toggle('active', section.id === `view-${view}`);
  });
  if (shouldPersist) persist();
}

function moveTrade(from, to, id) {
  const source = state[from];
  const index = source.findIndex(trade => trade.id === id);
  if (index === -1) return;
  const [trade] = source.splice(index, 1);
  state[to].unshift(trade);
  persist();
  renderAll();
  preserveScroll(() => showView(to));
  toast(`Lista movida para ${labelForBucket(to)}.`, 'success');
}

function deleteTrade(bucket, id) {
  const trade = state[bucket].find(item => item.id === id);
  if (!trade) return;

  openModal({
    kicker: 'Excluir registro',
    title: 'Confirmar exclusão',
    body: `
      <p>Deseja excluir a lista do fornecedor <strong>${escapeHtml(trade.supplier || 'Sem fornecedor')}</strong>?</p>
      <div class="inline-actions">
        <button type="button" class="button button-secondary" data-action="close-modal">Cancelar</button>
        <button type="button" id="confirm-delete-button" class="button button-danger">Excluir agora</button>
      </div>
    `,
    onOpen() {
      const btn = document.getElementById('confirm-delete-button');
      btn?.addEventListener('click', () => {
        state[bucket] = state[bucket].filter(item => item.id !== id);
        persist();
        renderAll();
        closeModal();
        toast('Lista excluída.', 'success');
      }, { once: true });
    }
  });
}

function exportBackup() {
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `trocas-ultracell-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Backup exportado com sucesso.', 'success');
}

function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      state = sanitizeImportedState(parsed);
      persist();
      renderAll();
      toast('Backup importado com sucesso.', 'success');
    } catch (error) {
      toast('Falha ao importar backup.', 'error');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

function downloadTradePDF(bucket, id) {
  const trade = state[bucket]?.find(item => item.id === id);
  if (!trade) return;

  if (!window.jspdf?.jsPDF) {
    toast('Biblioteca de PDF não carregada.', 'error');
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const body = trade.items.map(item => [
    item.brand,
    item.model,
    String(item.quantity),
    formatCurrency(item.unitCost),
    formatCurrency(item.quantity * item.unitCost),
    item.notes || '—'
  ]);

  doc.setFontSize(18);
  doc.text('Trocas Ultracell', 14, 18);
  doc.setFontSize(11);
  doc.text(`Fornecedor: ${trade.supplier || 'Sem fornecedor'}`, 14, 28);
  doc.text(`Data: ${formatDate(trade.date)}`, 14, 34);
  doc.text(`Status: ${labelForBucket(bucket)}`, 14, 40);

  doc.autoTable({
    startY: 48,
    head: [['Marca', 'Modelo', 'Qtd', 'Unitário', 'Total', 'Obs.']],
    body,
    theme: 'grid',
    styles: { fontSize: 9 },
    headStyles: { fillColor: [20, 20, 20] }
  });

  const finalY = doc.lastAutoTable?.finalY || 60;
  doc.setFontSize(11);
  doc.text(`Total geral: ${formatCurrency(getTradeTotal(trade))}`, 14, finalY + 12);
  doc.save(`troca-${sanitizeFilename(trade.supplier || 'fornecedor')}-${trade.date}.pdf`);
  toast('PDF gerado com sucesso.', 'success');
}

function openResetModal() {
  openModal({
    kicker: 'Ação crítica',
    title: 'Zerar todas as informações',
    body: `
      <p class="badge-danger">Para confirmar, digite a senha de segurança.</p>
      <div class="field">
        <label for="reset-password-input">Senha</label>
        <input id="reset-password-input" type="password" placeholder="Digite a senha para confirmar">
      </div>
      <div class="inline-actions">
        <button type="button" class="button button-secondary" data-action="close-modal">Cancelar</button>
        <button type="button" class="button button-danger" data-action="confirm-reset">Zerar tudo</button>
      </div>
    `,
    onOpen() {
      document.getElementById('reset-password-input')?.focus();
    }
  });
}

function confirmReset() {
  const password = document.getElementById('reset-password-input')?.value || '';
  if (password !== RESET_PASSWORD) {
    toast('Senha incorreta. Nenhuma informação foi apagada.', 'error');
    return;
  }

  state = structuredClone(initialState);
  persist();
  renderAll();
  closeModal();
  toast('Todas as informações foram zeradas.', 'success');
}

function openModal({ kicker = '', title = 'Modal', body = '', onOpen = null }) {
  els.modalKicker.textContent = kicker;
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = body;
  els.modalRoot.classList.remove('hidden');
  els.modalRoot.setAttribute('aria-hidden', 'false');
  modalCloseHandler = onOpen;
  if (typeof onOpen === 'function') onOpen();
}

function closeModal() {
  els.modalRoot.classList.add('hidden');
  els.modalRoot.setAttribute('aria-hidden', 'true');
  els.modalBody.innerHTML = '';
  modalCloseHandler = null;
}

function preserveScroll(callback) {
  const currentScroll = window.scrollY;
  callback();
  requestAnimationFrame(() => {
    window.scrollTo(0, currentScroll);
    requestAnimationFrame(() => window.scrollTo(0, currentScroll));
  });
}

function toast(message, type = 'success') {
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  els.toastContainer.appendChild(node);
  setTimeout(() => node.remove(), 3200);
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(initialState);
    return sanitizeImportedState(JSON.parse(raw));
  } catch {
    return structuredClone(initialState);
  }
}

function sanitizeImportedState(data) {
  const safe = structuredClone(initialState);
  safe.activeView = ['menu', 'add', 'cost', 'saved', 'sent', 'completed'].includes(data?.activeView) ? data.activeView : 'menu';
  safe.bannerCollapsed = typeof data?.bannerCollapsed === 'boolean' ? data.bannerCollapsed : true;
  safe.draft = sanitizeTrade(data?.draft, true);
  safe.saved = Array.isArray(data?.saved) ? data.saved.map(item => sanitizeTrade(item)).filter(Boolean) : [];
  safe.sent = Array.isArray(data?.sent) ? data.sent.map(item => sanitizeTrade(item)).filter(Boolean) : [];
  safe.completed = Array.isArray(data?.completed) ? data.completed.map(item => sanitizeTrade(item)).filter(Boolean) : [];
  return safe;
}

function sanitizeTrade(trade, isDraft = false) {
  if (!trade || typeof trade !== 'object') {
    return isDraft ? structuredClone(initialState.draft) : null;
  }

  const items = Array.isArray(trade.items)
    ? trade.items
      .map(item => ({
        brand: String(item?.brand || '').trim() || BRANDS[0],
        model: String(item?.model || '').trim(),
        quantity: Math.max(1, Number(item?.quantity || 1)),
        unitCost: Math.max(0, Number(item?.unitCost || 0)),
        notes: String(item?.notes || '').trim()
      }))
      .filter(item => item.model)
    : [];

  return {
    id: isDraft ? null : String(trade.id || crypto.randomUUID?.() || Date.now()),
    supplier: String(trade.supplier || '').trim(),
    date: String(trade.date || todayISO()),
    items
  };
}

function getTradeTotal(trade) {
  return (trade?.items || []).reduce((sum, item) => sum + (item.quantity * item.unitCost), 0);
}

function getDraftQuantity() {
  return state.draft.items.reduce((sum, item) => sum + item.quantity, 0);
}

function getGrandTotal() {
  return [...state.saved, ...state.sent, ...state.completed].reduce((acc, trade) => acc + getTradeTotal(trade), 0);
}

function labelForBucket(bucket) {
  return {
    menu: 'menu',
    add: 'adicionar',
    cost: 'custos',
    saved: 'Trocas salvas',
    sent: 'Trocas enviadas',
    completed: 'Trocas concluídas'
  }[bucket] || bucket;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return 'Sem data';
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
}

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function sanitizeFilename(value) {
  return String(value || 'arquivo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}
