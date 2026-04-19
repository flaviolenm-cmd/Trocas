const CACHE_KEY = 'trocas-ultracell-cloudflare-cache-v1';
const API_BASE = '/api';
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

const cachedEnvelope = loadCachedEnvelope();
let state = cachedEnvelope.state;
let revision = cachedEnvelope.revision;
let isAdminUnlocked = false;
let syncTimer = null;
let syncInFlight = false;
let needsResync = false;
let hasBootstrapped = false;
let lastSyncErrorAt = 0;

const els = {
  banner: document.querySelector('.hero-banner'),
  toggleBannerButton: document.getElementById('toggle-banner-info'),
  syncStatus: document.getElementById('sync-status'),
  heroStats: document.getElementById('hero-stats'),
  menuGrid: document.getElementById('menu-grid'),
  menuPanels: document.getElementById('menu-panels'),
  addContent: document.getElementById('add-content'),
  costContent: document.getElementById('cost-content'),
  savedContent: document.getElementById('saved-content'),
  sentContent: document.getElementById('sent-content'),
  completedContent: document.getElementById('completed-content'),
  adminContent: document.getElementById('admin-content'),
  backupInput: document.getElementById('backup-input'),
  toastContainer: document.getElementById('toast-container'),
  modalRoot: document.getElementById('modal-root'),
  modalKicker: document.getElementById('modal-kicker'),
  modalTitle: document.getElementById('modal-title'),
  modalBody: document.getElementById('modal-body'),
  modelSuggestions: document.getElementById('model-suggestions')
};

init();

async function init() {
  if (state.activeView === 'admin') state.activeView = 'menu';
  bindGlobalEvents();
  renderAll();
  updateSyncStatus('Carregando nuvem...', 'pending');
  await loadRemoteState();
  hasBootstrapped = true;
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

  window.addEventListener('online', async () => {
    updateSyncStatus('Conexão restaurada', 'pending');
    await loadRemoteState();
    scheduleSync(150);
  });

  window.addEventListener('offline', () => {
    updateSyncStatus('Sem internet', 'warning');
  });
}

function handleClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  switch (target.dataset.action) {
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
    case 'remove-item':
      removeDraftItem(target.dataset.index);
      break;
    case 'save-draft':
      saveDraftList();
      break;
    case 'open-cost-view':
      preserveScroll(() => showView('cost'));
      break;
    case 'export-backup':
      exportBackup();
      break;
    case 'reset-all':
      openResetModal();
      break;
    case 'confirm-reset':
      confirmReset();
      break;
    case 'open-admin':
      openAdminGate();
      break;
    case 'confirm-admin-login':
      confirmAdminLogin();
      break;
    case 'lock-admin':
      lockAdmin();
      break;
    case 'download-admin-report':
      downloadAdminReport();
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

  if (event.target.matches('.cost-input')) {
    updateTradeItemCost(
      event.target.dataset.bucket,
      event.target.dataset.tradeId,
      Number(event.target.dataset.itemIndex),
      event.target.value
    );
  }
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
  renderAdminView();
  showView(state.activeView, false);
}

function renderBanner() {
  els.banner?.classList.toggle('banner-collapsed', state.bannerCollapsed);
  if (els.toggleBannerButton) {
    els.toggleBannerButton.textContent = state.bannerCollapsed ? 'Mostrar informações' : 'Ocultar informações';
    els.toggleBannerButton.setAttribute('aria-pressed', String(!state.bannerCollapsed));
  }
}

function toggleBanner() {
  state.bannerCollapsed = !state.bannerCollapsed;
  persist();
  renderBanner();
}

function renderHeroStats() {
  const allTrades = getAllTrades();
  const totalItems = allTrades.reduce((acc, trade) => acc + trade.items.reduce((sum, item) => sum + item.quantity, 0), 0);
  const pendingCostLists = state.saved.filter(trade => !canSendTrade(trade)).length;
  const totalCost = allTrades.reduce((acc, trade) => acc + getTradeTotal(trade), 0);

  els.heroStats.innerHTML = `
    <div class="metric-card">
      <span class="metric-label">Rascunho atual</span>
      <div class="metric-value">${state.draft.items.length}</div>
      <div class="metric-sub">itens no fornecedor atual</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Aguardando custo</span>
      <div class="metric-value">${pendingCostLists}</div>
      <div class="metric-sub">listas salvas com custo pendente</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Itens totais</span>
      <div class="metric-value">${totalItems}</div>
      <div class="metric-sub">em todas as etapas</div>
    </div>
    <div class="metric-card">
      <span class="metric-label">Custo informado</span>
      <div class="metric-value money">${formatCurrency(totalCost)}</div>
      <div class="metric-sub">somatório dos custos preenchidos</div>
    </div>
  `;
}

function renderMenu() {
  const pendingCosts = state.saved.filter(trade => !canSendTrade(trade)).length;
  const readyToSend = state.saved.filter(trade => canSendTrade(trade)).length;

  const cards = [
    { view: 'add', title: 'Adicionar trocas', text: 'Monte a lista do fornecedor. O preço de custo só aparece depois de concluir a lista.', chip: `${state.draft.items.length} item(ns)` },
    { view: 'cost', title: 'Tabela de custo', text: 'Preencha os custos das listas já concluídas antes do envio.', chip: `${pendingCosts} pendente(s)` },
    { view: 'saved', title: 'Trocas salvas', text: 'Listas concluídas aguardando custo completo ou prontas para envio.', chip: `${state.saved.length} lista(s)` },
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
          <h3>Prontas para enviar</h3>
          <p>${readyToSend} lista(s) com todos os custos preenchidos.</p>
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
        <button class="button button-secondary" type="button" data-action="open-view" data-view="cost">Preencher custos</button>
        <button class="button button-secondary" type="button" data-action="open-view" data-view="saved">Ver salvas</button>
        <button class="button button-ghost" type="button" data-action="open-admin">Abrir ADM</button>
      </div>
      <p>Fluxo atual: adicionar peças → concluir lista → preencher custos → enviar ao fornecedor.</p>
    </section>
  `;
}

function renderAddView() {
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
            <span class="metric-label">Custos</span>
            <div class="metric-value">Depois</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Regra</span>
            <div class="metric-value">2 etapas</div>
          </div>
        </div>
        <p>O preço de custo só aparece na página de custo, depois que você concluir a lista de peças.</p>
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
    return `<div class="empty-state"><h3>Nenhum item no rascunho</h3><p>Adicione marca, modelo e quantidade para começar. O custo será preenchido na próxima etapa.</p></div>`;
  }

  const rows = state.draft.items.map((item, index) => `
    <tr>
      <td>${escapeHtml(item.brand)}</td>
      <td>${escapeHtml(item.model)}</td>
      <td>${item.quantity}</td>
      <td>${escapeHtml(item.notes || '—')}</td>
      <td><span class="pending-pill">Custo depois</span></td>
      <td><button type="button" class="icon-button small" title="Remover item" data-action="remove-item" data-index="${index}">×</button></td>
    </tr>
  `).join('');

  return `
    <table class="table">
      <thead>
        <tr>
          <th>Marca</th>
          <th>Modelo</th>
          <th>Qtd</th>
          <th>Obs.</th>
          <th>Custo</th>
          <th>Ação</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">Resumo</td>
          <td>${getDraftQuantity()}</td>
          <td colspan="3">Custos serão preenchidos após concluir a lista</td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderCostView() {
  const savedTrades = state.saved;
  const sentTrades = state.sent;
  const completedTrades = state.completed;

  if (!savedTrades.length && !sentTrades.length && !completedTrades.length) {
    els.costContent.innerHTML = `
      <div class="empty-state">
        <h3>Nenhuma lista disponível</h3>
        <p>Conclua uma lista de peças em “Adicionar trocas” para liberar a página de custos.</p>
      </div>
    `;
    return;
  }

  els.costContent.innerHTML = `
    <div class="cost-grid cost-grid-single">
      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Fluxo 2</p>
            <h3>Preencher preço de custo</h3>
          </div>
          <span class="small-chip">Só após concluir a lista</span>
        </div>
        <p>As listas só podem ser enviadas quando todos os itens tiverem preço de custo preenchido.</p>
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Trocas salvas</p>
            <h3>Custos editáveis</h3>
          </div>
          <span class="small-chip">${savedTrades.length} lista(s)</span>
        </div>
        ${savedTrades.length ? savedTrades.map(trade => renderCostEditorCard('saved', trade)).join('') : '<div class="empty-state"><p>Nenhuma lista salva aguardando custo.</p></div>'}
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Trocas enviadas</p>
            <h3>Custos informados</h3>
          </div>
          <span class="small-chip">${sentTrades.length} lista(s)</span>
        </div>
        ${sentTrades.length ? sentTrades.map(trade => renderCostReadOnlyCard('sent', trade)).join('') : '<div class="empty-state"><p>Nenhuma troca enviada ainda.</p></div>'}
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Trocas concluídas</p>
            <h3>Histórico de custos</h3>
          </div>
          <span class="small-chip">${completedTrades.length} lista(s)</span>
        </div>
        ${completedTrades.length ? completedTrades.map(trade => renderCostReadOnlyCard('completed', trade)).join('') : '<div class="empty-state"><p>Nenhuma troca concluída ainda.</p></div>'}
      </section>
    </div>
  `;
}

function renderCostEditorCard(bucket, trade) {
  const progress = getTradeCostProgress(trade);
  const ready = canSendTrade(trade);

  const rows = trade.items.map((item, index) => `
    <tr>
      <td>${escapeHtml(item.brand)}</td>
      <td>${escapeHtml(item.model)}</td>
      <td>${item.quantity}</td>
      <td>
        <input
          class="cost-input"
          type="number"
          min="0"
          step="0.01"
          placeholder="0,00"
          value="${item.unitCost ?? ''}"
          data-bucket="${bucket}"
          data-trade-id="${trade.id}"
          data-item-index="${index}"
        >
      </td>
      <td class="money">${isCostFilled(item) ? formatCurrency(item.quantity * Number(item.unitCost)) : 'Pendente'}</td>
    </tr>
  `).join('');

  return `
    <article class="trade-card nested-trade-card">
      <div class="trade-head">
        <div>
          <p class="section-kicker">Fornecedor</p>
          <h3>${escapeHtml(trade.supplier || 'Sem fornecedor')}</h3>
        </div>
        <span class="status-chip ${ready ? 'is-completed' : 'is-saved'}">${progress.filled}/${progress.total} custos</span>
      </div>
      <div class="trade-meta">
        <span class="small-chip">Data: <strong>${formatDate(trade.date)}</strong></span>
        <span class="small-chip">Total atual: <strong class="money">${formatCurrency(getTradeTotal(trade))}</strong></span>
        <span class="small-chip">Envio: <strong>${ready ? 'Liberado' : 'Bloqueado'}</strong></span>
      </div>
      ${ready ? '<p class="success-inline">Todos os custos foram preenchidos. Esta lista já pode ser enviada.</p>' : '<p class="warning-inline">Preencha todos os preços de custo para liberar o envio desta lista.</p>'}
      <div class="item-table-wrap compact-table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Marca</th>
              <th>Modelo</th>
              <th>Qtd</th>
              <th>Custo unitário</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="4">Total da lista</td>
              <td class="money">${formatCurrency(getTradeTotal(trade))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div class="card-actions">
        <button type="button" class="button button-primary" data-action="move-saved-to-sent" data-id="${trade.id}" ${ready ? '' : 'disabled'}>Enviar lista</button>
        <button type="button" class="button button-secondary" data-action="download-pdf" data-bucket="saved" data-id="${trade.id}">Gerar PDF</button>
      </div>
    </article>
  `;
}

function renderCostReadOnlyCard(bucket, trade) {
  return `
    <article class="trade-card nested-trade-card">
      <div class="trade-head">
        <div>
          <p class="section-kicker">Fornecedor</p>
          <h3>${escapeHtml(trade.supplier || 'Sem fornecedor')}</h3>
        </div>
        <span class="status-chip is-${bucket}">${labelForBucket(bucket)}</span>
      </div>
      <div class="trade-meta">
        <span class="small-chip">Data: <strong>${formatDate(trade.date)}</strong></span>
        <span class="small-chip">Total: <strong class="money">${formatCurrency(getTradeTotal(trade))}</strong></span>
      </div>
      <div class="trade-items">
        ${trade.items.map(item => `
          <div class="trade-item">
            <div class="trade-item-main">
              <strong>${escapeHtml(item.brand)} • ${escapeHtml(item.model)}</strong>
              <span class="muted">Qtd ${item.quantity} • ${formatUnitCostLabel(item)} • ${escapeHtml(item.notes || 'Sem observação')}</span>
            </div>
            <div class="money"><strong>${isCostFilled(item) ? formatCurrency(item.quantity * Number(item.unitCost)) : 'Pendente'}</strong></div>
          </div>
        `).join('')}
      </div>
    </article>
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

  const readyToSend = canSendTrade(trade);
  const progress = getTradeCostProgress(trade);

  const actionButtons = {
    saved: `
      <button type="button" class="button button-secondary" data-action="open-cost-view">Preencher custos</button>
      <button type="button" class="button button-primary" data-action="move-saved-to-sent" data-id="${trade.id}" ${readyToSend ? '' : 'disabled'}>Marcar como enviada</button>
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
        <span class="small-chip">Custos: <strong>${progress.filled}/${progress.total}</strong></span>
        <span class="small-chip">Total: <strong class="money">${formatCurrency(getTradeTotal(trade))}</strong></span>
      </div>
      ${bucket === 'saved' && !readyToSend ? '<p class="warning-inline">Preencha todos os preços de custo na página de custos antes de enviar esta lista.</p>' : ''}
      <div class="trade-items">
        ${trade.items.map(item => `
          <div class="trade-item">
            <div class="trade-item-main">
              <strong>${escapeHtml(item.brand)} • ${escapeHtml(item.model)}</strong>
              <span class="muted">Qtd ${item.quantity} • ${formatUnitCostLabel(item)} • ${escapeHtml(item.notes || 'Sem observação')}</span>
            </div>
            <div class="money"><strong>${isCostFilled(item) ? formatCurrency(item.quantity * Number(item.unitCost)) : 'Pendente'}</strong></div>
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

function renderAdminView() {
  if (!els.adminContent) return;

  if (!isAdminUnlocked) {
    els.adminContent.innerHTML = `
      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Acesso restrito</p>
            <h3>Área ADM bloqueada</h3>
          </div>
          <span class="small-chip">Protegida</span>
        </div>
        <p>Esta área reúne métricas, relatórios, backup rápido e ações internas do sistema.</p>
        <div class="inline-actions">
          <button type="button" class="button button-primary" data-action="open-admin">Desbloquear ADM</button>
          <button type="button" class="button button-secondary" data-action="go-menu">Voltar ao menu</button>
        </div>
      </section>
    `;
    return;
  }

  const allTrades = getAllTrades();
  const uniqueSuppliers = getUniqueSuppliers();
  const allItems = getAllItems();
  const totalsByBucket = {
    saved: state.saved.length,
    sent: state.sent.length,
    completed: state.completed.length
  };

  els.adminContent.innerHTML = `
    <div class="dashboard-grid">
      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Métricas</p>
            <h3>Visão administrativa</h3>
          </div>
          <span class="small-chip">ADM</span>
        </div>
        <div class="stats-grid">
          <div class="metric-card">
            <span class="metric-label">Fornecedores únicos</span>
            <div class="metric-value">${uniqueSuppliers.length}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Listas totais</span>
            <div class="metric-value">${allTrades.length}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Itens totais</span>
            <div class="metric-value">${allItems.reduce((sum, item) => sum + item.quantity, 0)}</div>
          </div>
          <div class="metric-card">
            <span class="metric-label">Valor acumulado</span>
            <div class="metric-value money">${formatCurrency(getGrandTotal())}</div>
          </div>
        </div>
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Etapas</p>
            <h3>Status do fluxo</h3>
          </div>
        </div>
        <div class="admin-mini-list">
          <div class="admin-mini-item"><div><strong>Trocas salvas</strong><span>Aguardando custo ou envio</span></div><strong>${totalsByBucket.saved}</strong></div>
          <div class="admin-mini-item"><div><strong>Trocas enviadas</strong><span>Encaminhadas ao fornecedor</span></div><strong>${totalsByBucket.sent}</strong></div>
          <div class="admin-mini-item"><div><strong>Trocas concluídas</strong><span>Histórico final</span></div><strong>${totalsByBucket.completed}</strong></div>
        </div>
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Ações rápidas</p>
            <h3>Rotina administrativa</h3>
          </div>
        </div>
        <div class="admin-actions-grid">
          <button type="button" class="button button-primary" data-action="download-admin-report">Baixar relatório ADM</button>
          <button type="button" class="button button-secondary" data-action="export-backup">Exportar backup</button>
          <button type="button" class="button button-secondary" onclick="document.getElementById('backup-input')?.click()">Importar backup</button>
          <button type="button" class="button button-ghost" data-action="lock-admin">Bloquear painel</button>
        </div>
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Segurança</p>
            <h3>Controle crítico</h3>
          </div>
          <span class="small-chip">Exige senha</span>
        </div>
        <p>O botão vermelho no final da página continua protegido por senha para zerar todas as informações.</p>
      </section>
    </div>

    <div class="admin-grid-2">
      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Ranking</p>
            <h3>Top fornecedores</h3>
          </div>
        </div>
        ${renderAdminMiniRanking(getTopSuppliers())}
      </section>

      <section class="summary-card">
        <div class="summary-row">
          <div>
            <p class="section-kicker">Modelos</p>
            <h3>Mais recorrentes</h3>
          </div>
        </div>
        ${renderAdminMiniRanking(getTopModels(), 'modelo')}
      </section>
    </div>
  `;
}

function renderAdminMiniRanking(entries, type = 'fornecedor') {
  if (!entries.length) {
    return `<div class="empty-state"><p>Nenhum ${type} disponível para ranking ainda.</p></div>`;
  }

  return `
    <div class="admin-mini-list">
      ${entries.map((entry, index) => `
        <div class="admin-mini-item">
          <div>
            <strong>${index + 1}. ${escapeHtml(entry.name)}</strong>
            <span>${entry.meta}</span>
          </div>
          <strong>${entry.value}</strong>
        </div>
      `).join('')}
    </div>
  `;
}

function updateDraftMetaFromForm() {
  state.draft.supplier = document.getElementById('supplier-input')?.value.trim() || '';
  state.draft.date = document.getElementById('date-input')?.value || todayISO();
  persist();
  renderAll();
}

function addDraftItemFromForm() {
  const brand = document.getElementById('brand-input')?.value || BRANDS[0];
  const model = document.getElementById('model-input')?.value.trim() || '';
  const quantity = Number(document.getElementById('quantity-input')?.value || 0);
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
    existing.notes = notes || existing.notes;
    toast('Item repetido encontrado. Quantidades somadas.', 'success');
  } else {
    state.draft.items.push({ brand, model, quantity, unitCost: null, notes });
    toast('Item adicionado ao rascunho.', 'success');
  }

  persist();
  renderAll();
  clearItemForm();
}

function clearItemForm() {
  const quantity = document.getElementById('quantity-input');
  const model = document.getElementById('model-input');
  const notes = document.getElementById('notes-input');
  if (model) model.value = '';
  if (notes) notes.value = '';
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
  trade.items = trade.items.map(item => ({ ...item, unitCost: null }));
  state.saved.unshift(trade);
  state.draft = { id: null, supplier: '', date: todayISO(), items: [] };
  persist();
  renderAll();
  preserveScroll(() => showView('cost'));
  toast('Lista concluída. Agora preencha os preços de custo na próxima página.', 'success');
}

function createNewDraft() {
  state.draft = { id: null, supplier: '', date: todayISO(), items: [] };
  persist();
  renderAll();
  preserveScroll(() => showView('add'));
  toast('Novo rascunho iniciado.', 'success');
}

function updateTradeItemCost(bucket, tradeId, itemIndex, rawValue) {
  const trade = state[bucket]?.find(item => item.id === tradeId);
  if (!trade || !trade.items?.[itemIndex]) return;

  const trimmed = String(rawValue ?? '').trim();
  trade.items[itemIndex].unitCost = trimmed === '' ? null : Math.max(0, Number(trimmed));
  persist();
  preserveScroll(() => renderAll());
}

function showView(view, shouldPersist = true) {
  if (view === 'admin' && !isAdminUnlocked) {
    openAdminGate();
    return;
  }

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

  const trade = source[index];
  if (from === 'saved' && to === 'sent' && !canSendTrade(trade)) {
    toast('Preencha todos os preços de custo antes de enviar a lista.', 'error');
    preserveScroll(() => showView('cost'));
    return;
  }

  const [movedTrade] = source.splice(index, 1);
  state[to].unshift(movedTrade);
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
      document.getElementById('confirm-delete-button')?.addEventListener('click', () => {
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
  const payload = JSON.stringify({ revision, state }, null, 2);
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
      state = sanitizeImportedState(parsed?.state ?? parsed);
      if (typeof parsed?.revision === 'number') revision = parsed.revision;
      persist();
      renderAll();
      toast('Backup importado com sucesso.', 'success');
    } catch {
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
    isCostFilled(item) ? formatCurrency(item.unitCost) : 'Pendente',
    isCostFilled(item) ? formatCurrency(item.quantity * Number(item.unitCost)) : 'Pendente',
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

async function confirmReset() {
  const password = document.getElementById('reset-password-input')?.value || '';
  try {
    const data = await apiPost('/reset', { password });
    state = sanitizeImportedState(data.state);
    revision = Number(data.revision || 0);
    isAdminUnlocked = false;
    cacheEnvelope();
    renderAll();
    closeModal();
    updateSyncStatus('Sincronizado', 'success');
    toast('Todas as informações foram zeradas.', 'success');
  } catch (error) {
    toast(error.message || 'Falha ao zerar as informações.', 'error');
  }
}

function openAdminGate() {
  openModal({
    kicker: 'Área protegida',
    title: 'Acesso ao painel ADM',
    body: `
      <p>Digite a senha administrativa para abrir a área interna do sistema.</p>
      <div class="field">
        <label for="admin-password-input">Senha ADM</label>
        <input id="admin-password-input" type="password" placeholder="Digite a senha do ADM">
      </div>
      <div class="inline-actions">
        <button type="button" class="button button-secondary" data-action="close-modal">Cancelar</button>
        <button type="button" class="button button-primary" data-action="confirm-admin-login">Entrar no ADM</button>
      </div>
    `,
    onOpen() {
      document.getElementById('admin-password-input')?.focus();
    }
  });
}

async function confirmAdminLogin() {
  const password = document.getElementById('admin-password-input')?.value || '';
  try {
    await apiPost('/auth/verify', { password, scope: 'admin' });
    isAdminUnlocked = true;
    closeModal();
    renderAdminView();
    preserveScroll(() => showView('admin'));
    toast('Painel ADM liberado.', 'success');
  } catch (error) {
    toast(error.message || 'Senha ADM incorreta.', 'error');
  }
}

function lockAdmin() {
  isAdminUnlocked = false;
  if (state.activeView === 'admin') {
    preserveScroll(() => showView('menu'));
  }
  toast('Área ADM bloqueada.', 'success');
}

function downloadAdminReport() {
  const report = {
    generatedAt: new Date().toISOString(),
    revision,
    totals: {
      suppliers: getUniqueSuppliers().length,
      lists: getAllTrades().length,
      totalItems: getAllItems().reduce((sum, item) => sum + item.quantity, 0),
      totalValue: getGrandTotal()
    },
    stages: {
      saved: state.saved.length,
      sent: state.sent.length,
      completed: state.completed.length
    },
    topSuppliers: getTopSuppliers(10),
    topModels: getTopModels(10)
  };

  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `trocas-ultracell-relatorio-adm-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Relatório ADM exportado com sucesso.', 'success');
}

function openModal({ kicker = '', title = 'Modal', body = '', onOpen = null }) {
  els.modalKicker.textContent = kicker;
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = body;
  els.modalRoot.classList.remove('hidden');
  els.modalRoot.setAttribute('aria-hidden', 'false');
  if (typeof onOpen === 'function') onOpen();
}

function closeModal() {
  els.modalRoot.classList.add('hidden');
  els.modalRoot.setAttribute('aria-hidden', 'true');
  els.modalBody.innerHTML = '';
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
  cacheEnvelope();
  if (!hasBootstrapped) return;
  scheduleSync();
}

function scheduleSync(delay = 450) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncState();
  }, delay);
}

async function loadRemoteState(showFailureToast = false) {
  try {
    const data = await apiGet('/state');
    state = sanitizeImportedState(data.state);
    revision = Number(data.revision || 0);
    cacheEnvelope();
    updateSyncStatus('Sincronizado', 'success');
    return true;
  } catch (error) {
    cacheEnvelope();
    updateSyncStatus(navigator.onLine ? 'Sem sincronizar' : 'Sem internet', 'warning');
    if (showFailureToast) {
      toast(error.message || 'Não consegui carregar a versão online.', 'error');
    }
    return false;
  }
}

async function syncState() {
  if (syncInFlight) {
    needsResync = true;
    return;
  }

  syncInFlight = true;
  updateSyncStatus('Sincronizando...', 'pending');
  const payload = structuredClone(state);
  const expectedRevision = revision;

  try {
    const data = await apiPost('/state', { state: payload, revision: expectedRevision });
    revision = Number(data.revision || expectedRevision + 1);
    cacheEnvelope();
    updateSyncStatus('Sincronizado', 'success');
  } catch (error) {
    if (error.status === 409) {
      await loadRemoteState(false);
      toast('A versão online foi alterada em outro acesso. Recarreguei os dados mais recentes.', 'error');
    } else {
      updateSyncStatus(navigator.onLine ? 'Sem sincronizar' : 'Sem internet', 'warning');
      if (Date.now() - lastSyncErrorAt > 15000) {
        toast('Não consegui sincronizar agora. Seus dados ficaram salvos no navegador e serão reenviados depois.', 'error');
        lastSyncErrorAt = Date.now();
      }
    }
  } finally {
    syncInFlight = false;
    if (needsResync) {
      needsResync = false;
      scheduleSync(120);
    }
  }
}

function cacheEnvelope() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ state, revision }));
  } catch {
    // ignora falhas de cache local
  }
}

function loadCachedEnvelope() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) {
      return { state: structuredClone(initialState), revision: 0 };
    }
    const parsed = JSON.parse(raw);
    return {
      state: sanitizeImportedState(parsed?.state ?? parsed),
      revision: Number(parsed?.revision || 0)
    };
  } catch {
    return { state: structuredClone(initialState), revision: 0 };
  }
}

function updateSyncStatus(text, tone = 'pending') {
  if (!els.syncStatus) return;
  els.syncStatus.textContent = text;
  els.syncStatus.classList.remove('sync-pending', 'sync-success', 'sync-warning');
  els.syncStatus.classList.add(`sync-${tone}`);
}

async function apiGet(path) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store'
  });

  const data = await readJsonSafely(response);
  if (!response.ok) {
    const error = new Error(data?.error || 'Falha ao consultar a API.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function apiPost(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await readJsonSafely(response);
  if (!response.ok) {
    const error = new Error(data?.error || 'Falha ao enviar dados para a API.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function readJsonSafely(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function sanitizeImportedState(data) {
  const safe = structuredClone(initialState);
  safe.activeView = ['menu', 'add', 'cost', 'saved', 'sent', 'completed', 'admin'].includes(data?.activeView) ? data.activeView : 'menu';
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
    ? trade.items.map(item => {
        const rawCost = item?.unitCost;
        const hasCost = rawCost !== '' && rawCost !== null && rawCost !== undefined && !Number.isNaN(Number(rawCost));
        return {
          brand: String(item?.brand || '').trim() || BRANDS[0],
          model: String(item?.model || '').trim(),
          quantity: Math.max(1, Number(item?.quantity || 1)),
          unitCost: hasCost ? Math.max(0, Number(rawCost)) : null,
          notes: String(item?.notes || '').trim()
        };
      }).filter(item => item.model)
    : [];

  return {
    id: isDraft ? null : String(trade.id || crypto.randomUUID?.() || Date.now()),
    supplier: String(trade.supplier || '').trim(),
    date: String(trade.date || todayISO()),
    items
  };
}

function isCostFilled(item) {
  return Number(item?.unitCost) > 0;
}

function getTradeCostProgress(trade) {
  const total = (trade?.items || []).length;
  const filled = (trade?.items || []).filter(isCostFilled).length;
  return { total, filled };
}

function canSendTrade(trade) {
  const progress = getTradeCostProgress(trade);
  return progress.total > 0 && progress.filled === progress.total;
}

function formatUnitCostLabel(item) {
  return isCostFilled(item) ? `Unitário ${formatCurrency(item.unitCost)}` : 'Custo pendente';
}

function getTradeTotal(trade) {
  return (trade?.items || []).reduce((sum, item) => sum + (item.quantity * Number(item.unitCost || 0)), 0);
}

function getDraftQuantity() {
  return state.draft.items.reduce((sum, item) => sum + item.quantity, 0);
}

function getGrandTotal() {
  return getAllTrades().reduce((acc, trade) => acc + getTradeTotal(trade), 0);
}

function getAllTrades() {
  return [...state.saved, ...state.sent, ...state.completed];
}

function getAllItems() {
  return getAllTrades().flatMap(trade => trade.items || []);
}

function getUniqueSuppliers() {
  return Array.from(new Set(getAllTrades().map(trade => trade.supplier?.trim()).filter(Boolean)));
}

function getTopSuppliers(limit = 5) {
  const map = new Map();
  getAllTrades().forEach(trade => {
    const key = trade.supplier?.trim() || 'Sem fornecedor';
    const existing = map.get(key) || { lists: 0, total: 0 };
    existing.lists += 1;
    existing.total += getTradeTotal(trade);
    map.set(key, existing);
  });

  return Array.from(map.entries())
    .map(([name, data]) => ({
      name,
      value: `${data.lists} lista(s)`,
      meta: `Valor acumulado ${formatCurrency(data.total)}`
    }))
    .sort((a, b) => parseInt(b.value, 10) - parseInt(a.value, 10))
    .slice(0, limit);
}

function getTopModels(limit = 5) {
  const map = new Map();
  getAllItems().forEach(item => {
    const key = `${item.brand} • ${item.model}`;
    const existing = map.get(key) || { qty: 0, total: 0 };
    existing.qty += Number(item.quantity || 0);
    existing.total += Number(item.quantity || 0) * Number(item.unitCost || 0);
    map.set(key, existing);
  });

  return Array.from(map.entries())
    .map(([name, data]) => ({
      name,
      value: `${data.qty} un.`,
      meta: `Valor acumulado ${formatCurrency(data.total)}`
    }))
    .sort((a, b) => parseFloat(b.value) - parseFloat(a.value))
    .slice(0, limit);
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
  const [year, month, day] = String(value).split('-');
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
