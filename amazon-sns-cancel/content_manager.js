// content_manager.js - UI and link collection for Amazon S&S subscriptions page

function collectEditLinks() {
  console.log('SNS Manager: Collecting edit links...');
  const tiles = [...document.querySelectorAll('[data-testid],[data-asin],.a-section,.a-spacing-base')];
  console.log(`SNS Manager: Found ${tiles.length} potential tiles`);

  const rows = tiles.filter(t => byText(t, 'edit').some(visible));
  console.log(`SNS Manager: Found ${rows.length} rows with edit elements`);

  const urls = [];

  rows.forEach(t => {
    let a = byText(t, 'edit', ['a']).find(visible);
    if (!a) {
      const btn = byText(t, 'edit', ['button','input','span']).find(visible);
      if (btn) {
        let p = btn;
        while (p && p !== t) {
          if (p.tagName === 'A' && p.href) { a = p; break; }
          p = p.parentElement;
        }
      }
    }
    if (!a) {
      a = [...t.querySelectorAll('a[href*="edit"]')].find(visible);
    }
    if (a?.href) {
      const url = new URL(a.href, location.origin).toString();
      urls.push(url);
      console.log(`SNS Manager: Found edit URL: ${url}`);
    }
  });

  const uniqueUrls = uniq(urls);
  console.log(`SNS Manager: Collected ${uniqueUrls.length} unique edit URLs`);
  return uniqueUrls;
}

function injectUI() {
  if (document.getElementById('sns-cancel-ui')) return;

  const ui = document.createElement('div');
  ui.id = 'sns-cancel-ui';
  ui.innerHTML = `
    <div class="sns-card">
      <div class="sns-row">
        <button id="sns-start">Cancel ALL S&S</button>
      </div>
      <div class="sns-row">
        <button id="sns-pick">🧹 Pick items to KEEP</button>
        <button id="sns-stop" class="danger">⏹ Stop</button>
      </div>
      <div class="sns-row">
        <label>Reason:
          <select id="sns-reason">
            <option>I don't want this item anymore</option>
            <option>I don’t want this item anymore</option>
            <option>Price is too high</option>
            <option>Other</option>
          </select>
        </label>
      </div>
    </div>
  `;
  document.body.appendChild(ui);

  document.getElementById('sns-start').onclick = async () => {
    console.log('SNS Manager: Starting cancellation process');
    const urls = collectEditLinks();
    if (!urls.length) {
      alert('No subscriptions found.');
      console.log('SNS Manager: No subscription URLs found');
      return;
    }

    console.log(`SNS Manager: Found ${urls.length} subscription URLs`);
    const reason = document.getElementById('sns-reason').value;
    console.log(`SNS Manager: Setting reason to: ${reason}`);

    await chrome.runtime.sendMessage({ type: 'sns:setReason', reason });

    const skipList = window.__SNS_KEPT__ || [];
    console.log(`SNS Manager: Skip list: ${skipList.length} items`);
    await chrome.runtime.sendMessage({ type: 'sns:setQueue', queue: urls, skip: skipList });

    // Navigate to first one
    const st = await chrome.runtime.sendMessage({ type: 'sns:getState' });
    const q = (st.sns_queue || []).filter(u => !(st.sns_skip || []).includes(u));
    console.log(`SNS Manager: Final queue length: ${q.length}`);

    if (q.length) {
      console.log(`SNS Manager: Navigating to first URL: ${q[0]}`);
      location.href = q[0];
    } else {
      alert('No items to cancel after applying skip list.');
    }
  };

  document.getElementById('sns-pick').onclick = () => showPicker();

  document.getElementById('sns-stop').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'sns:stop' });
    alert('Stopped.');
  };
}

function showPicker() {
  const urls = collectEditLinks();
  if (!urls.length) { alert('No subscriptions found.'); return; }

  const overlay = document.createElement('div');
  overlay.className = 'sns-overlay';
  const panel = document.createElement('div');
  panel.className = 'sns-panel';

  const title = document.createElement('h3');
  title.textContent = 'Check the subscriptions you want to KEEP:';

  const list = document.createElement('div');
  list.className = 'sns-list';

  const checks = urls.map(u => {
    const row = document.createElement('label');
    row.className = 'sns-rowline';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.dataset.url = u;
    const span = document.createElement('span'); span.textContent = u;
    row.append(cb, span);
    list.appendChild(row);
    return cb;
  });

  const actions = document.createElement('div');
  actions.className = 'sns-actions';
  const save = document.createElement('button'); save.textContent = 'Save';
  const close = document.createElement('button'); close.textContent = 'Close';
  actions.append(save, close);

  panel.append(title, list, actions);
  document.body.append(overlay, panel);

  save.onclick = () => {
    window.__SNS_KEPT__ = checks.filter(c => c.checked).map(c => c.dataset.url);
    overlay.remove(); panel.remove();
    alert(`Saved. ${window.__SNS_KEPT__.length} kept.`);
  };
  close.onclick = () => { overlay.remove(); panel.remove(); };
}

injectUI();
