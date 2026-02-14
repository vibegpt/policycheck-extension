/**
 * PolicyCheck Popup Script
 * Displays current tab status and any cached risk assessment results.
 */

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  const tabId = tab.id;
  const dot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const empty = document.getElementById('empty');
  const resultEl = document.getElementById('result');

  // Get status and result from storage
  const data = await chrome.storage.session.get([`tab_${tabId}`, `result_${tabId}`]);
  const status = data[`tab_${tabId}`];
  const result = data[`result_${tabId}`];

  if (status?.registered) {
    dot.className = 'dot on';
    statusText.textContent = 'Tool registered — agents can discover check_seller_policy';
  } else if (status?.isEcommerce) {
    dot.className = 'dot warn';
    statusText.textContent = 'E-commerce detected — WebMCP not available';
  } else {
    dot.className = 'dot off';
    statusText.textContent = 'Not an e-commerce page';
  }

  if (result && result.risk_score !== undefined) {
    empty.style.display = 'none';
    resultEl.style.display = 'block';
    renderResult(resultEl, result);
  }
}

function renderResult(el, r) {
  const level = r.risk_level || 'medium';
  const factors = r.risk_factors || [];
  const rating = r.buyer_protection_rating || '—';

  el.innerHTML = `
    <div class="risk-hdr">
      <div class="risk-score">${r.risk_score}<span>/10</span></div>
      <span class="risk-badge ${level}">${level} risk</span>
    </div>
    <div class="rating">Buyer Protection: <strong>${rating}</strong></div>
    <div class="factors">
      ${factors.map(f => `
        <div class="factor">
          <span class="sev ${f.severity}">${f.severity}</span>
          <span>${esc(f.detail || f.factor)}</span>
        </div>
      `).join('')}
    </div>
    ${r.summary ? `<div class="summary">${esc(r.summary)}</div>` : ''}
  `;
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

init();
