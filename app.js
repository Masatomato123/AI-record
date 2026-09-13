/* ==========================================================================
   人工授精記録ノート — app.js
   ========================================================================== */

/* ---------------------------------------------------------------------- */
/* 定数                                                                    */
/* ---------------------------------------------------------------------- */
const STORAGE_KEYS = {
  records: 'aireport_records_v1',
  bulls: 'aireport_bulls_v1',
  lineageColors: 'aireport_lineage_colors_v1',
};

const DEFAULT_LINEAGE_COLORS = {
  "気高": "#5C8A78",
  "茂金": "#C9A227",
  "田尻": "#B0613F",
  "藤良": "#4A6690",
};

const EXTRA_PALETTE = ["#7E6B8C","#5B7553","#B5825A","#4F8C8C","#9C5B6E","#6B7AA1","#8C6B4F","#5E8C5B","#A06A6A","#6A8CA0"];

/* ---------------------------------------------------------------------- */
/* 状態                                                                    */
/* ---------------------------------------------------------------------- */
let records = [];
let bulls = [];
let lineageColors = {};
const selectedStatYears = new Set();

/* ---------------------------------------------------------------------- */
/* ストレージ                                                              */
/* ---------------------------------------------------------------------- */
function loadData(){
  const r = JSON.parse(localStorage.getItem(STORAGE_KEYS.records) || 'null');
  const b = JSON.parse(localStorage.getItem(STORAGE_KEYS.bulls) || 'null');
  const c = JSON.parse(localStorage.getItem(STORAGE_KEYS.lineageColors) || 'null');
  records = r || SEED_RECORDS.map(x => ({ ...x }));
  bulls = b || SEED_BULLS.map(x => ({ ...x }));
  lineageColors = c || { ...DEFAULT_LINEAGE_COLORS };
  if(!r) saveRecords();
  if(!b) saveBulls();
  if(!c) saveLineageColors();
}
function saveRecords(){ localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(records)); }
function saveBulls(){ localStorage.setItem(STORAGE_KEYS.bulls, JSON.stringify(bulls)); }
function saveLineageColors(){ localStorage.setItem(STORAGE_KEYS.lineageColors, JSON.stringify(lineageColors)); }

/* ---------------------------------------------------------------------- */
/* ユーティリティ                                                          */
/* ---------------------------------------------------------------------- */
function escapeHtml(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function todayStr(){
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

// 和暦の年度（4月始まり）を R6 のような形式で返す
function fiscalYear(dateStr){
  const d = new Date(dateStr + 'T00:00:00');
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const fy = (m >= 4) ? y : (y - 1);
  return 'R' + (fy - 2018);
}

function addDays(dateStr, days){
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function fmtDate(dateStr){
  if(!dateStr || dateStr === '－') return '－';
  const [y, m, d] = dateStr.split('-');
  return `${y}/${Number(m)}/${Number(d)}`;
}

function nextSerial(){
  return records.length ? Math.max(...records.map(r => r.serial)) + 1 : 1;
}

/* ---------------------------------------------------------------------- */
/* 血統カラー・種雄牛                                                      */
/* ---------------------------------------------------------------------- */
function colorForLineage(name){
  if(!name) return '#9C9588';
  if(!lineageColors[name]){
    const used = Object.keys(lineageColors).length;
    lineageColors[name] = EXTRA_PALETTE[used % EXTRA_PALETTE.length];
    saveLineageColors();
  }
  return lineageColors[name];
}

function bullByName(name){
  return bulls.find(b => b.name === name);
}
function lineageOf(bullName){
  const b = bullByName(bullName);
  return b ? (b.lineage || '') : '';
}

function lineageOrder(presentLineages){
  const order = Object.keys(lineageColors).filter(l => presentLineages.includes(l));
  presentLineages.forEach(l => { if(!order.includes(l)) order.push(l); });
  return order;
}

function bullOptionsHTML(selected, onlyHandled){
  const source = onlyHandled ? bulls.filter(b => b.handling === '〇' || b.name === selected) : bulls;
  const groups = {};
  source.forEach(b => {
    const lg = b.lineage || 'その他';
    colorForLineage(lg);
    (groups[lg] = groups[lg] || []).push(b);
  });
  const order = lineageOrder(Object.keys(groups));
  let html = '';
  order.forEach(lg => {
    html += `<optgroup label="${escapeHtml(lg)}">`;
    groups[lg].slice().sort((a, b) => a.name.localeCompare(b.name, 'ja')).forEach(b => {
      const sel = (b.name === selected) ? 'selected' : '';
      const mark = (b.handling === '×') ? '（取扱なし）' : '';
      html += `<option value="${escapeHtml(b.name)}" ${sel}>${escapeHtml(b.name)}${mark}</option>`;
    });
    html += '</optgroup>';
  });
  return html;
}

/* ---------------------------------------------------------------------- */
/* トースト                                                                */
/* ---------------------------------------------------------------------- */
let toastTimer;
function toast(msg){
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-show'), 1800);
}

/* ---------------------------------------------------------------------- */
/* 選択式コンポーネント（受胎判定・取り扱い）                              */
/* ---------------------------------------------------------------------- */
function bindChoiceGroup(container, onChange){
  container.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('change', () => {
      container.querySelectorAll('.choice').forEach(c => c.classList.remove('is-checked'));
      inp.closest('.choice').classList.add('is-checked');
      if(onChange) onChange();
    });
  });
  const checked = container.querySelector('input:checked');
  if(checked) checked.closest('.choice').classList.add('is-checked');
}
function setChoice(container, val){
  container.querySelectorAll('input').forEach(inp => { inp.checked = (inp.value === val); });
  container.querySelectorAll('.choice').forEach(c => c.classList.toggle('is-checked', c.dataset.val === val));
}

/* チェックピルの初期化（動的に生成された要素も含め、クリックで is-checked を toggle） */
function bindCheckPills(container){
  container.querySelectorAll('input[type="checkbox"]').forEach(inp => {
    inp.addEventListener('change', () => {
      inp.closest('.check-pill').classList.toggle('is-checked', inp.checked);
    });
    // 初期状態を反映
    inp.closest('.check-pill').classList.toggle('is-checked', inp.checked);
  });
}

/* 動的に生成されたcheck-pillsへのイベント委譲（記録カードの編集欄） */
function bindCheckPillsDelegate(root){
  root.addEventListener('change', e => {
    if(e.target.type === 'checkbox' && e.target.closest('.check-pill')){
      e.target.closest('.check-pill').classList.toggle('is-checked', e.target.checked);
    }
  });
}

/* ---------------------------------------------------------------------- */
/* 1. 記録入力                                                             */
/* ---------------------------------------------------------------------- */
/* 種雄牛入力モード管理 */
let bullInputMode = 'select'; // 'select' | 'free'

function populateBullSelect(){
  const sel = document.getElementById('f-bull');
  const current = sel.value;
  sel.innerHTML = '<option value="">選択してください</option>' + bullOptionsHTML(current, true);
  if(bulls.find(b => b.name === current)) sel.value = current;
  updateBullHint();
}

function getBullValue(){
  if(bullInputMode === 'free'){
    return document.getElementById('f-bull-free').value.trim();
  }
  return document.getElementById('f-bull').value;
}

function clearBullInput(){
  document.getElementById('f-bull').value = '';
  document.getElementById('f-bull-free').value = '';
}

function updateBullHint(){
  const name = bullInputMode === 'select'
    ? document.getElementById('f-bull').value
    : document.getElementById('f-bull-free').value.trim();
  const hint = document.getElementById('f-bull-hint');
  if(!name){ hint.innerHTML = ''; return; }
  const b = bullByName(name);
  if(!b){ hint.innerHTML = ''; return; }
  hint.innerHTML = `<span class="lineage-chip"><span class="dot" style="background:${colorForLineage(b.lineage)}"></span>血統：${escapeHtml(b.lineage || '-')}</span>`;
}

function populateLineageDatalist(){
  const lineages = [...new Set(bulls.map(b => b.lineage).filter(Boolean))];
  document.getElementById('lineage-list').innerHTML = lineages.map(l => `<option value="${escapeHtml(l)}">`).join('');
}

function updateEntryPreview(){
  const date = document.getElementById('f-date').value;
  const result = document.querySelector('#f-result-group input:checked').value;
  const pvSerial = document.getElementById('pv-serial');
  const pvYearNo = document.getElementById('pv-yearno');
  const pvCheck = document.getElementById('pv-check');
  const pvDue = document.getElementById('pv-due');
  if(!date){
    pvSerial.textContent = '-';
    pvYearNo.textContent = '-';
    pvCheck.textContent = '-';
    pvDue.textContent = '-';
    return;
  }
  const fy = fiscalYear(date);
  const yearNo = records.filter(r => r.fiscalYear === fy).length + 1;
  pvSerial.textContent = '#' + nextSerial();
  pvYearNo.textContent = `${fy} ／ No.${yearNo}`;
  pvCheck.textContent = fmtDate(addDays(date, 42));
  pvDue.textContent = (result === '不受胎') ? '－' : fmtDate(addDays(date, 285));
}

function setupEntryForm(){
  document.getElementById('f-date').value = todayStr();
  bindChoiceGroup(document.getElementById('f-result-group'), updateEntryPreview);
  bindCheckPills(document.getElementById('f-insem-group'));
  bindCheckPills(document.getElementById('f-assist-group'));

  document.getElementById('f-date').addEventListener('change', updateEntryPreview);
  document.getElementById('f-bull').addEventListener('change', updateBullHint);
  document.getElementById('f-bull-free').addEventListener('input', updateBullHint);
  document.getElementById('f-eartag').addEventListener('input', e => {
    e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
  });

  // 種雄牛入力タブ切り替え
  document.getElementById('btab-select').addEventListener('click', () => {
    bullInputMode = 'select';
    document.getElementById('bull-input-select').style.display = '';
    document.getElementById('bull-input-free').style.display = 'none';
    document.getElementById('btab-select').classList.add('is-active');
    document.getElementById('btab-free').classList.remove('is-active');
    document.getElementById('f-bull').required = true;
    document.getElementById('f-bull-free').required = false;
    updateBullHint();
  });
  document.getElementById('btab-free').addEventListener('click', () => {
    bullInputMode = 'free';
    document.getElementById('bull-input-select').style.display = 'none';
    document.getElementById('bull-input-free').style.display = '';
    document.getElementById('btab-free').classList.add('is-active');
    document.getElementById('btab-select').classList.remove('is-active');
    document.getElementById('f-bull').required = false;
    document.getElementById('f-bull-free').required = true;
    updateBullHint();
  });

  document.getElementById('record-form').addEventListener('submit', e => {
    e.preventDefault();
    const date = document.getElementById('f-date').value;
    const farmer = document.getElementById('f-farmer').value.trim();
    const cow = document.getElementById('f-cow').value.trim();
    const eartag = document.getElementById('f-eartag').value.trim();
    const bull = getBullValue();
    const result = document.querySelector('#f-result-group input:checked').value;
    const insemStatus = [...document.querySelectorAll('#f-insem-group input:checked')].map(i => i.value);
    const assistStatus = [...document.querySelectorAll('#f-assist-group input:checked')].map(i => i.value);
    const note = document.getElementById('f-note').value.trim();

    if(!date || !farmer || !cow || !eartag || !bull){
      toast('必須項目（＊）を入力してください');
      return;
    }

    const fy = fiscalYear(date);
    const yearNo = records.filter(r => r.fiscalYear === fy).length + 1;
    const serial = nextSerial();

    records.push({
      id: 'r' + Date.now(),
      serial, fiscalYear: fy, yearNo,
      date, farmer, cowName: cow, earTag: eartag, bull, result,
      insemStatus: insemStatus.length ? insemStatus : null,
      assistStatus: assistStatus.length ? assistStatus : null,
      checkDate: addDays(date, 42),
      dueDate: (result === '不受胎') ? '－' : addDays(date, 285),
      note: note || null,
    });
    saveRecords();

    document.getElementById('f-farmer').value = '';
    document.getElementById('f-cow').value = '';
    document.getElementById('f-eartag').value = '';
    document.getElementById('f-note').value = '';
    document.querySelectorAll('#f-insem-group input, #f-assist-group input').forEach(i => i.checked = false);
    document.querySelectorAll('#f-insem-group .check-pill, #f-assist-group .check-pill').forEach(l => l.classList.remove('is-checked'));
    clearBullInput();
    setChoice(document.getElementById('f-result-group'), '鑑定待ち');

    renderAll();
    toast(`#${serial} を登録しました`);
  });
}

/* ---------------------------------------------------------------------- */
/* 2. 記録一覧                                                             */
/* ---------------------------------------------------------------------- */
function uniqueFiscalYears(){
  return [...new Set(records.map(r => r.fiscalYear))].sort();
}

function populateListYearFilter(){
  const sel = document.getElementById('lf-year');
  const current = sel.value;
  const years = uniqueFiscalYears();
  sel.innerHTML = '<option value="">年度：すべて</option>' + years.map(y => `<option value="${y}">${y}</option>`).join('');
  if(years.includes(current)) sel.value = current;
}

const INSEM_OPTIONS = ['CIDR-Synch','PRIDプログラム','PGAI','自然発情','追い付け'];
const ASSIST_OPTIONS = ['排卵剤GnRH併用','ルテウムデポー予定','ファストバック予定'];

function checkPillsEditHTML(name, options, currentArr){
  return options.map(opt => {
    const checked = (currentArr || []).includes(opt) ? 'checked' : '';
    const cls = checked ? 'check-pill is-checked' : 'check-pill';
    return `<label class="${cls}"><input type="checkbox" name="${name}" value="${escapeHtml(opt)}" ${checked}>${escapeHtml(opt)}</label>`;
  }).join('');
}

function recordCardHTML(r){
  const color = colorForLineage(lineageOf(r.bull));
  const stampClass = (r.result === '受胎') ? 'stamp--ok' : (r.result === '不受胎') ? 'stamp--no' : 'stamp--wait';
  const insemChips = (r.insemStatus || []).map(s => `<span class="lineage-chip">${escapeHtml(s)}</span>`).join('');
  const assistChips = (r.assistStatus || []).map(s => `<span class="lineage-chip">💉${escapeHtml(s)}</span>`).join('');
  return `
  <div class="card record-card" data-id="${r.id}">
    <div class="card__head" data-action="toggle">
      <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;">
        <span class="eartag">#${r.serial}</span>
        <div style="min-width:0;">
          <div class="card__title">${escapeHtml(r.farmer)} ／ ${escapeHtml(r.cowName)}</div>
          <div class="card__sub">${fmtDate(r.date)}　${r.fiscalYear} No.${r.yearNo}　耳標 ${escapeHtml(r.earTag || '')}</div>
        </div>
      </div>
      <span class="stamp ${stampClass}">${r.result}</span>
    </div>
    <div class="record-card__meta">
      <span class="lineage-chip"><span class="dot" style="background:${color}"></span>${escapeHtml(r.bull)}</span>
      ${insemChips}${assistChips}
    </div>
    ${r.note ? `<div class="card__sub">📝 ${escapeHtml(r.note)}</div>` : ''}
    <div class="record-card__detail">
      <div class="field-row">
        <div class="field"><label>実施年月日</label><input type="date" class="e-date" value="${r.date}"></div>
        <div class="field"><label>耳標番号</label><input type="text" inputmode="numeric" class="e-eartag" value="${escapeHtml(r.earTag || '')}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>農家名</label><input type="text" class="e-farmer" value="${escapeHtml(r.farmer)}"></div>
        <div class="field"><label>名号</label><input type="text" class="e-cow" value="${escapeHtml(r.cowName)}"></div>
      </div>
      <div class="field"><label>種雄牛</label><select class="e-bull">${bullOptionsHTML(r.bull, false)}</select></div>
      <div class="field"><label>受胎判定</label><select class="e-result">
        <option value="鑑定待ち" ${r.result === '鑑定待ち' ? 'selected' : ''}>鑑定待ち</option>
        <option value="受胎" ${r.result === '受胎' ? 'selected' : ''}>受胎</option>
        <option value="不受胎" ${r.result === '不受胎' ? 'selected' : ''}>不受胎</option>
      </select></div>
      <div class="field"><label>授精状況</label><div class="check-pills e-insem-group">${checkPillsEditHTML('e-insem', INSEM_OPTIONS, r.insemStatus)}</div></div>
      <div class="field"><label>補助</label><div class="check-pills e-assist-group">${checkPillsEditHTML('e-assist', ASSIST_OPTIONS, r.assistStatus)}</div></div>
      <div class="field"><label>備考</label><textarea class="e-note">${escapeHtml(r.note || '')}</textarea></div>
      <div class="record-card__row"><dt>鑑定目安日（+42日）</dt><dd>${fmtDate(r.checkDate)}</dd></div>
      <div class="record-card__row"><dt>分娩予定日（+285日）</dt><dd>${fmtDate(r.dueDate)}</dd></div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn--ghost btn--sm" data-action="delete">削除</button>
        <button type="button" class="btn btn--accent btn--sm" data-action="save">保存</button>
      </div>
    </div>
  </div>`;
}

function renderRecordList(){
  populateListYearFilter();
  const year = document.getElementById('lf-year').value;
  const result = document.getElementById('lf-result').value;
  const search = document.getElementById('lf-search').value.trim();

  let list = records.slice();
  if(year) list = list.filter(r => r.fiscalYear === year);
  if(result) list = list.filter(r => r.result === result);
  if(search){
    list = list.filter(r => [r.farmer, r.cowName, r.bull, r.earTag].some(v => (v || '').includes(search)));
  }
  list.sort((a, b) => b.date.localeCompare(a.date) || b.serial - a.serial);

  const container = document.getElementById('record-list');
  if(!list.length){
    container.innerHTML = `<div class="empty"><div class="empty__mark">記録なし</div><p>条件に一致する記録がありません。</p></div>`;
    return;
  }
  container.innerHTML = list.map(recordCardHTML).join('');
}

function nextYearNoExcluding(fy, excludeId){
  return records.filter(r => r.fiscalYear === fy && r.id !== excludeId).length + 1;
}

function setupRecordList(){
  document.getElementById('lf-year').addEventListener('change', renderRecordList);
  document.getElementById('lf-result').addEventListener('change', renderRecordList);
  document.getElementById('lf-search').addEventListener('input', renderRecordList);
  bindCheckPillsDelegate(document.getElementById('record-list'));

  document.getElementById('record-list').addEventListener('click', e => {
    const card = e.target.closest('.record-card');
    if(!card) return;
    const id = card.dataset.id;

    if(e.target.closest('[data-action="toggle"]')){
      card.classList.toggle('is-open');
      return;
    }
    if(e.target.closest('[data-action="delete"]')){
      if(confirm('この記録を削除しますか？')){
        records = records.filter(r => r.id !== id);
        saveRecords();
        renderAll();
        toast('削除しました');
      }
      return;
    }
    if(e.target.closest('[data-action="save"]')){
      const rec = records.find(r => r.id === id);
      if(!rec) return;
      const date = card.querySelector('.e-date').value;
      const eartag = card.querySelector('.e-eartag').value.replace(/[^0-9]/g, '').slice(0, 4);
      const farmer = card.querySelector('.e-farmer').value.trim();
      const cow = card.querySelector('.e-cow').value.trim();
      const bull = card.querySelector('.e-bull').value;
      const result = card.querySelector('.e-result').value;
      const insemStatus = [...card.querySelectorAll('.e-insem-group input:checked')].map(i => i.value);
      const assistStatus = [...card.querySelectorAll('.e-assist-group input:checked')].map(i => i.value);
      const note = card.querySelector('.e-note').value.trim();

      if(!date || !farmer || !cow || !eartag || !bull){
        toast('必須項目を入力してください');
        return;
      }

      const newFy = fiscalYear(date);
      if(newFy !== rec.fiscalYear){
        rec.fiscalYear = newFy;
        rec.yearNo = nextYearNoExcluding(newFy, rec.id);
      }
      rec.date = date;
      rec.earTag = eartag;
      rec.farmer = farmer;
      rec.cowName = cow;
      rec.bull = bull;
      rec.result = result;
      rec.insemStatus = insemStatus.length ? insemStatus : null;
      rec.assistStatus = assistStatus.length ? assistStatus : null;
      rec.note = note || null;
      rec.checkDate = addDays(date, 42);
      rec.dueDate = (result === '不受胎') ? '－' : addDays(date, 285);

      saveRecords();
      renderAll();
      toast('更新しました');
    }
  });
}

/* ---------------------------------------------------------------------- */
/* 3. 鑑定待ち                                                             */
/* ---------------------------------------------------------------------- */
function pendingCardHTML(r){
  const color = colorForLineage(lineageOf(r.bull));
  const today = todayStr();
  const diffDays = Math.round((new Date(r.checkDate + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
  let cdClass, cdText;
  if(diffDays < 0){ cdClass = 'over'; cdText = `判定目安より${-diffDays}日経過`; }
  else if(diffDays === 0){ cdClass = 'soon'; cdText = '判定目安は本日'; }
  else if(diffDays <= 7){ cdClass = 'soon'; cdText = `判定目安まであと${diffDays}日`; }
  else { cdClass = 'later'; cdText = `判定目安まであと${diffDays}日`; }

  return `
  <div class="card pending-card" data-id="${r.id}">
    <div class="card__head">
      <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;">
        <span class="eartag">#${r.serial}</span>
        <div style="min-width:0;">
          <div class="card__title">${escapeHtml(r.farmer)} ／ ${escapeHtml(r.cowName)}</div>
          <div class="card__sub">AI実施日 ${fmtDate(r.date)}　耳標 ${escapeHtml(r.earTag || '')}</div>
        </div>
      </div>
    </div>
    <div class="record-card__meta">
      <span class="lineage-chip"><span class="dot" style="background:${color}"></span>${escapeHtml(r.bull)}</span>
      <span class="pending-card__countdown pending-card__countdown--${cdClass}">${cdText}（${fmtDate(r.checkDate)}）</span>
    </div>
    <div class="field-row" style="margin-top:10px;">
      <div class="field" style="margin-bottom:0;">
        <label>判定結果</label>
        <select class="p-result">
          <option value="鑑定待ち">鑑定待ち</option>
          <option value="受胎">受胎</option>
          <option value="不受胎">不受胎</option>
        </select>
      </div>
    </div>
    <button type="button" class="btn btn--accent btn--sm" data-action="confirm" style="width:100%;margin-top:10px;">この内容で確定する</button>
  </div>`;
}

function renderPendingList(){
  const list = records.filter(r => r.result === '鑑定待ち').slice().sort((a, b) => a.checkDate.localeCompare(b.checkDate));
  const container = document.getElementById('pending-list');
  if(!list.length){
    container.innerHTML = `<div class="empty"><div class="empty__mark">鑑定待ちなし</div><p>現在、鑑定待ちの記録はありません。</p></div>`;
    return;
  }
  container.innerHTML = list.map(pendingCardHTML).join('');
}

function setupPendingList(){
  document.getElementById('pending-list').addEventListener('click', e => {
    if(!e.target.closest('[data-action="confirm"]')) return;
    const card = e.target.closest('.pending-card');
    const id = card.dataset.id;
    const result = card.querySelector('.p-result').value;

    if(result === '鑑定待ち'){
      toast('受胎または不受胎を選択してください');
      return;
    }
    const rec = records.find(r => r.id === id);
    if(!rec) return;
    rec.result = result;
    rec.dueDate = (result === '不受胎') ? '－' : addDays(rec.date, 285);
    saveRecords();
    renderAll();
    toast(`#${rec.serial} を「${result}」で確定しました`);
  });
}

/* ---------------------------------------------------------------------- */
/* 4. 種雄牛リスト                                                         */
/* ---------------------------------------------------------------------- */
function bullRowHTML(b){
  return `
  <div class="bull-row" data-id="${b.id}">
    <div class="bull-row__main">
      <div class="bull-row__name">${escapeHtml(b.name)}</div>
      <div class="bull-row__reading">${escapeHtml(b.reading || '')}${b.price ? '　単価 ' + escapeHtml(String(b.price)) : ''}${b.owner ? '　所有：' + escapeHtml(b.owner) : ''}</div>
    </div>
    <div class="bull-row__handling" data-h="${escapeHtml(b.handling || '')}">${escapeHtml(b.handling || '-')}</div>
  </div>
  <div class="bull-detail" id="bull-detail-${b.id}">
    ${(b.sire1 || b.sire2 || b.sire3) ? `<p><b>系統：</b>${escapeHtml(b.sire1 || '-')} － ${escapeHtml(b.sire2 || '-')} － ${escapeHtml(b.sire3 || '-')}</p>` : ''}
    ${b.comment ? `<p><b>ひとこと：</b>${escapeHtml(b.comment)}</p>` : ''}
    ${b.caution ? `<p><b>注意点：</b>${escapeHtml(b.caution)}</p>` : ''}
    <div class="btn-row" style="margin-top:8px;">
      <button type="button" class="btn btn--ghost btn--sm" data-action="edit-bull" data-id="${b.id}">編集</button>
      <button type="button" class="btn btn--danger btn--sm" data-action="delete-bull" data-id="${b.id}">削除</button>
    </div>
  </div>`;
}

function renderBullList(){
  const container = document.getElementById('bull-list');
  if(!bulls.length){
    container.innerHTML = `<div class="empty"><div class="empty__mark">未登録</div><p>種雄牛が登録されていません。「＋ 種雄牛を追加」から登録してください。</p></div>`;
    return;
  }

  const search = document.getElementById('blf-search').value.trim().toLowerCase();
  const handlingFilter = document.getElementById('blf-handling').value;

  let filtered = bulls.slice();
  if(handlingFilter) filtered = filtered.filter(b => (b.handling || '') === handlingFilter);
  if(search){
    filtered = filtered.filter(b => (b.name || '').toLowerCase().includes(search) || (b.reading || '').toLowerCase().includes(search));
  }

  if(!filtered.length){
    container.innerHTML = `<div class="empty"><div class="empty__mark">該当なし</div><p>条件に一致する種雄牛がありません。</p></div>`;
    return;
  }

  const groups = {};
  filtered.forEach(b => {
    const lg = b.lineage || 'その他';
    colorForLineage(lg);
    (groups[lg] = groups[lg] || []).push(b);
  });
  const order = lineageOrder(Object.keys(groups));
  container.innerHTML = order.map(lg => {
    const list = groups[lg].slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    return `
    <div class="lineage-group">
      <div class="lineage-group__head"><span class="dot" style="background:${colorForLineage(lg)}"></span>${escapeHtml(lg)}<span class="lineage-group__count">${list.length}頭</span></div>
      <div class="card" style="padding:4px 12px;">
        ${list.map(bullRowHTML).join('')}
      </div>
    </div>`;
  }).join('');
}

function setHandlingChoice(val){
  const group = document.querySelector('#bull-form .choice-group');
  setChoice(group, val);
}

function resetBullForm(){
  const form = document.getElementById('bull-form');
  form.reset();
  document.getElementById('bf-id').value = '';
  setHandlingChoice('〇');
  form.style.display = 'none';
}

function openBullForEdit(id){
  const b = bulls.find(x => x.id === id);
  if(!b) return;
  document.getElementById('bf-id').value = b.id;
  document.getElementById('bf-name').value = b.name || '';
  document.getElementById('bf-reading').value = b.reading || '';
  document.getElementById('bf-owner').value = b.owner || '';
  document.getElementById('bf-sire1').value = b.sire1 || '';
  document.getElementById('bf-sire2').value = b.sire2 || '';
  document.getElementById('bf-sire3').value = b.sire3 || '';
  document.getElementById('bf-lineage').value = b.lineage || '';
  document.getElementById('bf-price').value = b.price || '';
  document.getElementById('bf-comment').value = b.comment || '';
  document.getElementById('bf-caution').value = b.caution || '';
  setHandlingChoice(b.handling === '×' ? '×' : '〇');
  const form = document.getElementById('bull-form');
  form.style.display = 'block';
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function deleteBull(id){
  const b = bulls.find(x => x.id === id);
  if(!b) return;
  const usedCount = records.filter(r => r.bull === b.name).length;
  let msg = `「${b.name}」を削除しますか？`;
  if(usedCount) msg += `\n※この種雄牛を使用した記録が${usedCount}件ありますが、記録自体は保持されます。`;
  if(!confirm(msg)) return;
  bulls = bulls.filter(x => x.id !== id);
  saveBulls();
  renderAll();
  toast('削除しました');
}

function setupBullList(){
  bindChoiceGroup(document.querySelector('#bull-form .choice-group'), null);

  document.getElementById('blf-search').addEventListener('input', renderBullList);
  document.getElementById('blf-handling').addEventListener('change', renderBullList);

  document.getElementById('btn-add-bull').addEventListener('click', () => {
    const form = document.getElementById('bull-form');
    if(form.style.display === 'none' || !form.style.display){
      resetBullForm();
      form.style.display = 'block';
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      resetBullForm();
    }
  });
  document.getElementById('btn-cancel-bull').addEventListener('click', resetBullForm);

  document.getElementById('bull-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('bf-id').value;
    const data = {
      name: document.getElementById('bf-name').value.trim(),
      reading: document.getElementById('bf-reading').value.trim(),
      owner: document.getElementById('bf-owner').value.trim(),
      sire1: document.getElementById('bf-sire1').value.trim(),
      sire2: document.getElementById('bf-sire2').value.trim(),
      sire3: document.getElementById('bf-sire3').value.trim(),
      lineage: document.getElementById('bf-lineage').value.trim(),
      price: document.getElementById('bf-price').value.trim(),
      handling: document.querySelector('#bull-form input[name="handling"]:checked').value,
      comment: document.getElementById('bf-comment').value.trim(),
      caution: document.getElementById('bf-caution').value.trim(),
    };
    if(!data.name || !data.lineage){
      toast('種雄牛名と血統は必須です');
      return;
    }
    colorForLineage(data.lineage);
    if(id){
      const b = bulls.find(x => x.id === id);
      Object.assign(b, data);
    } else {
      data.id = 'b' + Date.now();
      bulls.push(data);
    }
    saveBulls();
    resetBullForm();
    renderAll();
    toast('保存しました');
  });

  document.getElementById('bull-list').addEventListener('click', e => {
    const editBtn = e.target.closest('[data-action="edit-bull"]');
    const delBtn = e.target.closest('[data-action="delete-bull"]');
    if(editBtn){ openBullForEdit(editBtn.dataset.id); return; }
    if(delBtn){ deleteBull(delBtn.dataset.id); return; }
    const row = e.target.closest('.bull-row');
    if(row){
      const detail = document.getElementById('bull-detail-' + row.dataset.id);
      if(detail) detail.classList.toggle('is-open');
    }
  });
}

/* ---------------------------------------------------------------------- */
/* 5. 集計                                                                 */
/* ---------------------------------------------------------------------- */
function populateYearPills(){
  const years = uniqueFiscalYears();
  const container = document.getElementById('sf-year-pills');
  container.innerHTML = years.map(y => `
    <label class="checkbox-pill ${selectedStatYears.has(y) ? 'is-checked' : ''}">
      <input type="checkbox" value="${y}" ${selectedStatYears.has(y) ? 'checked' : ''}>${y}
    </label>`).join('');
}

function populateLineageSelect(){
  const sel = document.getElementById('sf-lineage');
  const current = sel.value;
  const lineages = [...new Set(bulls.map(b => b.lineage).filter(Boolean))];
  lineages.forEach(colorForLineage);
  const order = lineageOrder(lineages);
  sel.innerHTML = '<option value="">血統：すべて</option>' + order.map(l => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
  if(order.includes(current)) sel.value = current;
}

function populateStatsBullSelect(){
  const sel = document.getElementById('sf-bull');
  const current = sel.value;
  const lineageFilter = document.getElementById('sf-lineage').value;
  const list = bulls.filter(b => !lineageFilter || b.lineage === lineageFilter)
    .slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  sel.innerHTML = '<option value="">種雄牛：すべて</option>' + list.map(b => `<option value="${escapeHtml(b.name)}">${escapeHtml(b.name)}</option>`).join('');
  if(list.find(b => b.name === current)) sel.value = current;
}

function getStatsFilters(){
  return {
    from: document.getElementById('sf-from').value,
    to: document.getElementById('sf-to').value,
    years: Array.from(document.querySelectorAll('#sf-year-pills input:checked')).map(i => i.value),
    lineage: document.getElementById('sf-lineage').value,
    bull: document.getElementById('sf-bull').value,
  };
}

function filteredRecordsForStats(){
  const f = getStatsFilters();
  return records.filter(r => {
    if(f.from && r.date < f.from) return false;
    if(f.to && r.date > f.to) return false;
    if(f.years.length && !f.years.includes(r.fiscalYear)) return false;
    if(f.lineage && lineageOf(r.bull) !== f.lineage) return false;
    if(f.bull && r.bull !== f.bull) return false;
    return true;
  });
}

function renderBreakdown(tableId, judged, keyFn){
  const map = {};
  judged.forEach(r => {
    const k = keyFn(r) || '（血統未設定）';
    map[k] = map[k] || { count: 0, ok: 0 };
    map[k].count++;
    if(r.result === '受胎') map[k].ok++;
  });
  const rows = Object.entries(map).sort((a, b) => b[1].count - a[1].count);
  const tbody = document.querySelector('#' + tableId + ' tbody');
  if(!rows.length){
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--ink-soft);">データがありません</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(([k, v]) => {
    const rate = v.count ? (v.ok / v.count * 100).toFixed(1) : '0.0';
    return `<tr><td>${escapeHtml(k)}</td><td>${v.count}</td><td>${v.ok}</td><td>${rate}%</td></tr>`;
  }).join('');
}

function drawChart(canvas, points){
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(canvas.parentElement.clientWidth - 20, 100);
  const h = 160;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if(points.length < 2){
    ctx.fillStyle = '#9A9484';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('表示できる十分なデータがありません', w / 2, h / 2);
    return;
  }

  const pad = { l: 38, r: 8, t: 14, b: 6 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const maxX = points.length - 1;
  const X = i => pad.l + (maxX === 0 ? 0 : (i / maxX)) * innerW;
  const Y = v => pad.t + (1 - v) * innerH;

  ctx.strokeStyle = '#E7DFC9';
  ctx.lineWidth = 1;
  ctx.font = '10px sans-serif';
  ctx.fillStyle = '#9A9484';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  [0, 0.5, 1].forEach(v => {
    const y = Y(v);
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillText(Math.round(v * 100) + '%', pad.l - 4, y);
  });

  ctx.beginPath();
  points.forEach((p, i) => {
    const x = X(i), y = Y(p.rate);
    if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#C1623D';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  const last = points[points.length - 1];
  ctx.beginPath();
  ctx.arc(X(maxX), Y(last.rate), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#C1623D';
  ctx.fill();
}

function renderStats(){
  populateYearPills();
  populateLineageSelect();
  populateStatsBullSelect();

  const list = filteredRecordsForStats();
  const judged = list.filter(r => r.result === '受胎' || r.result === '不受胎');
  const ok = judged.filter(r => r.result === '受胎').length;
  const no = judged.length - ok;
  const rate = judged.length ? (ok / judged.length * 100) : 0;

  document.getElementById('st-rate').textContent = judged.length ? rate.toFixed(1) + '%' : '-%';
  document.getElementById('st-total').textContent = list.length;
  document.getElementById('st-ok').textContent = ok;
  document.getElementById('st-no').textContent = no;

  const sorted = judged.slice().sort((a, b) => a.date.localeCompare(b.date) || a.serial - b.serial);
  let cum = 0, cumOk = 0;
  const points = sorted.map(r => {
    cum++;
    if(r.result === '受胎') cumOk++;
    return { rate: cumOk / cum };
  });
  drawChart(document.getElementById('stat-chart'), points);

  renderBreakdown('bd-table-bull', judged, r => r.bull);
  renderBreakdown('bd-table-lineage', judged, r => lineageOf(r.bull));
}

function setupStats(){
  document.getElementById('sf-from').addEventListener('change', renderStats);
  document.getElementById('sf-to').addEventListener('change', renderStats);
  document.getElementById('sf-lineage').addEventListener('change', renderStats);
  document.getElementById('sf-bull').addEventListener('change', renderStats);
  document.getElementById('sf-year-pills').addEventListener('change', e => {
    const val = e.target.value;
    if(e.target.checked) selectedStatYears.add(val); else selectedStatYears.delete(val);
    renderStats();
  });
}

/* ---------------------------------------------------------------------- */
/* 設定モーダル（血統カラー・データ管理）                                  */
/* ---------------------------------------------------------------------- */
function renderLineageColorList(){
  const lineages = [...new Set(bulls.map(b => b.lineage).filter(Boolean))];
  lineages.forEach(colorForLineage);
  const order = lineageOrder(lineages);
  const container = document.getElementById('lineage-color-list');
  if(!order.length){
    container.innerHTML = `<p style="font-size:12px;color:var(--ink-soft);">種雄牛が登録されると、血統ごとの色がここに表示されます。</p>`;
    return;
  }
  container.innerHTML = order.map(l => `
    <div class="lineage-color-row">
      <span><span class="dot" style="background:${colorForLineage(l)}"></span>${escapeHtml(l)}</span>
      <input type="color" data-lineage="${escapeHtml(l)}" value="${colorForLineage(l)}">
    </div>`).join('');
  container.querySelectorAll('input[type="color"]').forEach(inp => {
    inp.addEventListener('input', () => {
      lineageColors[inp.dataset.lineage] = inp.value;
      saveLineageColors();
      renderAll();
      renderLineageColorList();
    });
  });
}

function setupSettings(){
  document.getElementById('btn-settings').addEventListener('click', () => {
    renderLineageColorList();
    bindCheckPills(document.getElementById('export-col-group'));
    document.getElementById('settings-overlay').classList.add('is-open');
  });
  document.getElementById('btn-close-settings').addEventListener('click', () => {
    document.getElementById('settings-overlay').classList.remove('is-open');
  });
  document.getElementById('settings-overlay').addEventListener('click', e => {
    if(e.target.id === 'settings-overlay') e.currentTarget.classList.remove('is-open');
  });

  // CSV / JSON 書き出し
  const COL_DEFS = {
    serial:      { label: '通し番号',     fn: r => r.serial },
    fiscalYear:  { label: '年度',         fn: r => r.fiscalYear },
    yearNo:      { label: '年度内番号',   fn: r => r.yearNo },
    date:        { label: '実施年月日',   fn: r => r.date },
    farmer:      { label: '農家名',       fn: r => r.farmer },
    cowName:     { label: '名号',         fn: r => r.cowName },
    earTag:      { label: '耳標番号',     fn: r => r.earTag },
    bull:        { label: '種雄牛',       fn: r => r.bull },
    lineage:     { label: '血統',         fn: r => lineageOf(r.bull) },
    result:      { label: '受胎判定',     fn: r => r.result },
    insemStatus: { label: '授精状況',     fn: r => (r.insemStatus || []).join('／') },
    assistStatus:{ label: '補助',         fn: r => (r.assistStatus || []).join('／') },
    checkDate:   { label: '鑑定目安日',   fn: r => r.checkDate },
    dueDate:     { label: '分娩予定日',   fn: r => r.dueDate },
    note:        { label: '備考',         fn: r => r.note || '' },
  };

  function selectedCols(){
    return [...document.querySelectorAll('#export-col-group input:checked')].map(i => i.value);
  }

  function downloadBlob(content, filename, mime){
    const bom = mime.includes('csv') ? '\uFEFF' : '';
    const blob = new Blob([bom + content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  function csvEscape(v){
    const s = String(v ?? '');
    return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g,'""')}"` : s;
  }

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    const cols = selectedCols();
    if(!cols.length){ toast('出力する列を1つ以上選んでください'); return; }
    const header = cols.map(k => csvEscape(COL_DEFS[k].label)).join(',');
    const rows = records.slice().sort((a,b) => a.serial - b.serial).map(r =>
      cols.map(k => csvEscape(COL_DEFS[k].fn(r))).join(',')
    );
    downloadBlob([header, ...rows].join('\r\n'), `人工授精記録_${todayStr()}.csv`, 'text/csv;charset=utf-8');
    toast('CSVを書き出しました');
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    const data = { records, bulls, lineageColors, exportedAt: new Date().toISOString() };
    downloadBlob(JSON.stringify(data, null, 1), `人工授精記録_${todayStr()}.json`, 'application/json');
    toast('JSONを書き出しました');
  });

  // 雛形CSVダウンロード
  document.getElementById('btn-dl-template').addEventListener('click', () => {
    const header = '実施年月日,農家名,名号,耳標番号,種雄牛,受胎判定,授精状況,補助,備考,通し番号,年度,年度内番号';
    const sample = '2025-10-15,吉田勝俊,ゆきしげ,0972,絵里波,鑑定待ち,自然発情,,特になし,,,';
    const note = [
      '# 【記入ルール】',
      '# 実施年月日: YYYY-MM-DD形式（例: 2025-10-15）',
      '# 受胎判定: 「受胎」「不受胎」「鑑定待ち」のいずれか（省略時は鑑定待ち）',
      '# 授精状況: 複数ある場合は「自然発情／追い付け」のように／で区切る',
      '#   選択肢: CIDR-Synch / PRIDプログラム / PGAI / 自然発情 / 追い付け',
      '# 補助: 複数ある場合は／で区切る',
      '#   選択肢: 排卵剤GnRH併用 / ルテウムデポー予定 / ファストバック予定',
      '# 通し番号・年度・年度内番号: 省略可（自動採番されます）',
      '# この#で始まる行はコメントとして読み飛ばされます',
    ].join('\r\n');
    downloadBlob([note, header, sample].join('\r\n'), '人工授精記録_雛形.csv', 'text/csv;charset=utf-8');
    toast('雛形CSVをダウンロードしました');
  });

  // CSVインポート
  function parseCSV(text){
    // BOM除去
    const clean = text.replace(/^\uFEFF/, '');
    const lines = clean.split(/\r?\n/);
    const dataLines = lines.filter(l => l.trim() && !l.trim().startsWith('#'));
    if(dataLines.length < 2) throw new Error('データ行がありません');

    // ヘッダー行をパース
    function splitCSVLine(line){
      const result = [];
      let cur = '', inQ = false;
      for(let i = 0; i < line.length; i++){
        const c = line[i];
        if(c === '"'){
          if(inQ && line[i+1] === '"'){ cur += '"'; i++; }
          else inQ = !inQ;
        } else if(c === ',' && !inQ){
          result.push(cur); cur = '';
        } else { cur += c; }
      }
      result.push(cur);
      return result.map(s => s.trim());
    }

    const headers = splitCSVLine(dataLines[0]);

    // 列名マッピング（日本語表記ゆれに対応）
    const COL_MAP = {
      '実施年月日': 'date', '授精日': 'date', 'date': 'date',
      '農家名': 'farmer', '畜主名': 'farmer', 'farmer': 'farmer',
      '名号': 'cowName', '牛名': 'cowName', '個体名': 'cowName', 'cowName': 'cowName',
      '耳標番号': 'earTag', '耳標': 'earTag', 'earTag': 'earTag',
      '種雄牛': 'bull', '精液': 'bull', 'bull': 'bull',
      '受胎判定': 'result', '判定': 'result', 'result': 'result',
      '授精状況': 'insemStatus', 'insemStatus': 'insemStatus',
      '補助': 'assistStatus', 'assistStatus': 'assistStatus',
      '備考': 'note', 'note': 'note',
      '通し番号': 'serial', 'serial': 'serial',
      '年度': 'fiscalYear', 'fiscalYear': 'fiscalYear',
      '年度内番号': 'yearNo', 'yearNo': 'yearNo',
    };

    const colIdx = {};
    headers.forEach((h, i) => {
      const key = COL_MAP[h.replace(/\s/g, '')];
      if(key) colIdx[key] = i;
    });

    // 必須列チェック
    const required = ['date','farmer','cowName','earTag','bull'];
    const missing = required.filter(k => colIdx[k] === undefined);
    if(missing.length){
      const labelMap = { date:'実施年月日', farmer:'農家名', cowName:'名号', earTag:'耳標番号', bull:'種雄牛' };
      throw new Error(`必須列が見つかりません: ${missing.map(k => labelMap[k]).join('、')}`);
    }

    const get = (row, key) => (colIdx[key] !== undefined ? (row[colIdx[key]] || '').trim() : '');

    const newRecords = [];
    const errors = [];

    dataLines.slice(1).forEach((line, rowIdx) => {
      if(!line.trim()) return;
      const row = splitCSVLine(line);
      const lineNum = rowIdx + 2; // ヘッダーが1行目なので

      const date = get(row, 'date');
      const farmer = get(row, 'farmer');
      const cowName = get(row, 'cowName');
      const earTag = get(row, 'earTag').replace(/[^0-9]/g, '').slice(0, 4);
      const bull = get(row, 'bull');

      // 必須値チェック
      if(!date || !farmer || !cowName || !earTag || !bull){
        errors.push(`${lineNum}行目: 必須項目が空です（スキップ）`);
        return;
      }

      // 日付形式チェック
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){
        errors.push(`${lineNum}行目: 日付の形式が正しくありません「${date}」→ YYYY-MM-DD形式で入力してください（スキップ）`);
        return;
      }

      // 受胎判定
      const rawResult = get(row, 'result');
      const VALID_RESULTS = ['受胎', '不受胎', '鑑定待ち'];
      const result = VALID_RESULTS.includes(rawResult) ? rawResult : '鑑定待ち';

      // 授精状況・補助（／区切り）
      const insemRaw = get(row, 'insemStatus');
      const insemStatus = insemRaw ? insemRaw.split(/[／/]/).map(s => s.trim()).filter(Boolean) : null;
      const assistRaw = get(row, 'assistStatus');
      const assistStatus = assistRaw ? assistRaw.split(/[／/]/).map(s => s.trim()).filter(Boolean) : null;

      // 年度・通し番号・年度内番号（省略時は後で採番）
      const fy = get(row, 'fiscalYear') || null;
      const serial = get(row, 'serial') ? parseInt(get(row, 'serial')) : null;
      const yearNo = get(row, 'yearNo') ? parseInt(get(row, 'yearNo')) : null;
      const note = get(row, 'note') || null;

      newRecords.push({ _fy: fy, _serial: serial, _yearNo: yearNo,
        date, farmer, cowName, earTag, bull, result,
        insemStatus, assistStatus,
        checkDate: addDays(date, 42),
        dueDate: (result === '不受胎') ? '－' : addDays(date, 285),
        note,
      });
    });

    return { newRecords, errors };
  }

  function applyCSVImport(newRecords){
    // 通し番号・年度・年度内番号を自動補完
    let nextSer = records.length ? Math.max(...records.map(r => r.serial)) + 1 : 1;
    const fyCount = {};
    records.forEach(r => { fyCount[r.fiscalYear] = (fyCount[r.fiscalYear] || 0) + 1; });

    newRecords.sort((a, b) => a.date.localeCompare(b.date));

    newRecords.forEach(r => {
      const fy = r._fy || fiscalYear(r.date);
      fyCount[fy] = (fyCount[fy] || 0) + 1;
      const serial = r._serial || nextSer++;
      const yNo = r._yearNo || fyCount[fy];

      records.push({
        id: 'r' + Date.now() + Math.random().toString(36).slice(2,6),
        serial, fiscalYear: fy, yearNo: yNo,
        date: r.date, farmer: r.farmer, cowName: r.cowName,
        earTag: r.earTag, bull: r.bull, result: r.result,
        insemStatus: r.insemStatus, assistStatus: r.assistStatus,
        checkDate: r.checkDate, dueDate: r.dueDate, note: r.note,
      });
    });
    saveRecords();
  }

  document.getElementById('btn-import-csv').addEventListener('change', e => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { newRecords, errors } = parseCSV(reader.result);
        const resultEl = document.getElementById('csv-import-result');

        if(!newRecords.length && errors.length){
          resultEl.innerHTML = `<span style="color:var(--stamp-ok);">⚠ 読み込める行がありませんでした。</span><br>${errors.map(escapeHtml).join('<br>')}`;
          e.target.value = '';
          return;
        }

        let msg = `${newRecords.length}件を読み込みます。`;
        if(errors.length) msg += `\n\n以下の行はスキップされます:\n${errors.join('\n')}`;
        if(!confirm(msg + '\n\n既存の記録には影響しません。続けますか？')){ e.target.value = ''; return; }

        applyCSVImport(newRecords);
        renderAll();

        let html = `<span style="color:var(--lineage-kedaka);font-weight:700;">✓ ${newRecords.length}件を追加しました</span>`;
        if(errors.length) html += `<br><span style="color:var(--stamp-ok);">スキップ: ${errors.length}件</span><br>${errors.map(escapeHtml).join('<br>')}`;
        resultEl.innerHTML = html;
        toast(`${newRecords.length}件を追加しました`);
      } catch(err){
        document.getElementById('csv-import-result').innerHTML =
          `<span style="color:var(--stamp-ok);">エラー: ${escapeHtml(err.message)}</span>`;
        toast('CSVを読み込めませんでした');
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  });

  document.getElementById('btn-import').addEventListener('change', e => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if(!Array.isArray(data.records) || !Array.isArray(data.bulls)) throw new Error('invalid');
        if(!confirm('現在のデータを上書きして読み込みます。よろしいですか？')) return;
        records = data.records;
        bulls = data.bulls;
        lineageColors = data.lineageColors || { ...DEFAULT_LINEAGE_COLORS };
        saveRecords();
        saveBulls();
        saveLineageColors();
        renderAll();
        toast('読み込みました');
      } catch(err){
        toast('ファイルを読み込めませんでした');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    if(!confirm('全データを初期状態に戻します。元に戻せません。よろしいですか？')) return;
    records = SEED_RECORDS.map(x => ({ ...x }));
    bulls = SEED_BULLS.map(x => ({ ...x }));
    lineageColors = { ...DEFAULT_LINEAGE_COLORS };
    saveRecords();
    saveBulls();
    saveLineageColors();
    renderAll();
    document.getElementById('settings-overlay').classList.remove('is-open');
    toast('初期化しました');
  });
}

/* ---------------------------------------------------------------------- */
/* 6. カレンダー                                                           */
/* ---------------------------------------------------------------------- */
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-indexed

function calEvents(){
  // 受胎済み（result === '受胎'）かつ分娩予定日が有効な記録
  return records.filter(r => r.result === '受胎' && r.dueDate && r.dueDate !== '－');
}

function renderCalendar(){
  const today = todayStr();
  const [ty, tm, td] = today.split('-').map(Number);
  const label = `${calYear}年${calMonth + 1}月`;
  document.getElementById('cal-month-label').textContent = label;

  const events = calEvents();
  // 今月の予定日を持つ記録をmap: date -> [records]
  const byDate = {};
  events.forEach(r => {
    const [ey, em] = r.dueDate.split('-').map(Number);
    if(ey === calYear && em === calMonth + 1){
      (byDate[r.dueDate] = byDate[r.dueDate] || []).push(r);
    }
  });

  // 月の最初の日の曜日（0=日）
  const firstDow = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const daysInPrev = new Date(calYear, calMonth, 0).getDate();

  const DOW_LABELS = ['日','月','火','水','木','金','土'];
  let html = `<div class="cal-dow">${DOW_LABELS.map(d => `<span>${d}</span>`).join('')}</div><div class="cal-weeks">`;

  // 前月の日付（グレー）
  for(let i = 0; i < firstDow; i++){
    const d = daysInPrev - firstDow + 1 + i;
    html += `<div class="cal-cell cal-cell--other"><div class="cal-cell__day">${d}</div></div>`;
  }

  // 当月の日付
  for(let d = 1; d <= daysInMonth; d++){
    const dateStr = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dow = new Date(calYear, calMonth, d).getDay();
    const isToday = (calYear === ty && calMonth + 1 === tm && d === td);
    const cls = ['cal-cell'];
    if(isToday) cls.push('cal-cell--today');
    if(dow === 0) cls.push('cal-cell--sun');
    if(dow === 6) cls.push('cal-cell--sat');

    const dayEvents = byDate[dateStr] || [];
    let dotsHTML = '';
    if(dayEvents.length === 1){
      const r = dayEvents[0];
      dotsHTML = `<span class="cal-dot" data-date="${dateStr}" title="${escapeHtml(r.farmer)} ${escapeHtml(r.cowName)}">${escapeHtml(r.cowName)}</span>`;
    } else if(dayEvents.length > 1){
      dotsHTML = `<span class="cal-dot cal-dot--multi" data-date="${dateStr}">${dayEvents.length}頭</span>`;
    }

    html += `<div class="${cls.join(' ')}"><div class="cal-cell__day">${d}</div>${dotsHTML}</div>`;
  }

  // 次月の日付（グレー）
  const totalCells = firstDow + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for(let d = 1; d <= remaining; d++){
    html += `<div class="cal-cell cal-cell--other"><div class="cal-cell__day">${d}</div></div>`;
  }

  html += '</div>';
  document.getElementById('cal-grid').innerHTML = html;

  // 今月の予定日リストを日付順に表示
  renderCalEventList(byDate, today);

  // セルクリックでその日のイベントにスクロール
  document.getElementById('cal-grid').querySelectorAll('.cal-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      const date = dot.dataset.date;
      const el = document.querySelector(`.cal-event-item[data-date="${date}"]`);
      if(el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
}

function renderCalEventList(byDate, today){
  const container = document.getElementById('cal-event-list');
  const dates = Object.keys(byDate).sort();

  if(!dates.length){
    container.innerHTML = `<div class="cal-event-empty">この月の分娩予定はありません。</div>`;
    return;
  }

  const color = colorForLineage;
  let html = '';
  dates.forEach(date => {
    byDate[date].forEach(r => {
      const lg = lineageOf(r.bull);
      const diffDays = Math.round((new Date(date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
      let diffText = '';
      if(diffDays === 0) diffText = '　本日';
      else if(diffDays > 0) diffText = `　あと${diffDays}日`;
      else diffText = `　${-diffDays}日経過`;
      html += `
      <div class="cal-event-item" data-date="${date}">
        <div class="cal-event-item__date">${fmtDate(date)}${diffText}</div>
        <div class="cal-event-item__name">${escapeHtml(r.farmer)} ／ ${escapeHtml(r.cowName)}　耳標 ${escapeHtml(r.earTag || '')}</div>
        <div class="cal-event-item__sub">
          <span class="lineage-chip"><span class="dot" style="background:${colorForLineage(lg)}"></span>${escapeHtml(r.bull)}</span>
          　AI実施日 ${fmtDate(r.date)}
        </div>
      </div>`;
    });
  });
  container.innerHTML = html;
}

function setupCalendar(){
  document.getElementById('cal-prev').addEventListener('click', () => {
    calMonth--;
    if(calMonth < 0){ calMonth = 11; calYear--; }
    renderCalendar();
  });
  document.getElementById('cal-next').addEventListener('click', () => {
    calMonth++;
    if(calMonth > 11){ calMonth = 0; calYear++; }
    renderCalendar();
  });
  document.getElementById('cal-today').addEventListener('click', () => {
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    renderCalendar();
  });
}

/* ---------------------------------------------------------------------- */
/* タブ切り替え・全体描画                                                  */
/* ---------------------------------------------------------------------- */
function setupTabs(){
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('is-active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('is-active'));
      tab.classList.add('is-active');
      document.getElementById(tab.dataset.view).classList.add('is-active');
      if(tab.dataset.view === 'view-stats') renderStats();
      if(tab.dataset.view === 'view-calendar') renderCalendar();
    });
  });
}

function updateHeaderSub(){
  const pending = records.filter(r => r.result === '鑑定待ち').length;
  document.getElementById('header-sub').textContent = `記録 ${records.length}件・鑑定待ち ${pending}件`;
}

function renderAll(){
  populateBullSelect();
  populateLineageDatalist();
  updateEntryPreview();
  renderRecordList();
  renderPendingList();
  renderBullList();
  updateHeaderSub();
  if(document.getElementById('view-stats').classList.contains('is-active')) renderStats();
  if(document.getElementById('view-calendar').classList.contains('is-active')) renderCalendar();
}

/* ---------------------------------------------------------------------- */
/* 初期化                                                                  */
/* ---------------------------------------------------------------------- */
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupEntryForm();
  setupRecordList();
  setupPendingList();
  setupBullList();
  setupStats();
  setupSettings();
  setupCalendar();
  setupTabs();
  renderAll();
});
