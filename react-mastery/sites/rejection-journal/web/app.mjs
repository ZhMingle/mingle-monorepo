import {
  STORAGE_KEY, MAX_LOGO_BYTES, stages, localDate, upsertRecord, parseBackup,
  mergeRecords, visibleRecords, recordNumbers, dashboardStatistics, validateLogo,
} from './model.mjs';

const $ = selector => document.querySelector(selector);
const dialog = $('#record-dialog'), form = $('#record-form');
const EMPTY_REASON = '未填写复盘。';
let records = [], filter = '', query = '', editingId = null, deleted = null, storageBlocked = false;
let pendingLogo = '', logoReadVersion = 0;
const dateFormat = new Intl.DateTimeFormat('zh-CN', {year: 'numeric', month: '2-digit', day: '2-digit'});

function readRecords() {
  const text = localStorage.getItem(STORAGE_KEY);
  return text ? parseBackup(text) : [];
}
function storageError() {
  storageBlocked = true;
  $('#storage-error').hidden = false;
  $('#storage-error').textContent = '无法读取浏览器记录，已停止写入以保留原始数据。可先导出备份。若浏览器禁用了本地存储，请允许后刷新页面。';
}
try { records = readRecords(); } catch { storageError(); }

function notify(message, undo = false) {
  $('#toast-copy').textContent = message;
  $('#undo-delete').hidden = !undo;
  $('#toast').hidden = false;
}
function mutate(transform) {
  if (storageBlocked) throw Error('暂时无法保存。请先检查页面上的存储提示。');
  let latest;
  try { latest = readRecords(); } catch { storageError(); throw Error('无法读取现有记录，已停止保存。'); }
  const next = transform(latest);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({version: 1, records: next})); }
  catch { throw Error('保存失败，浏览器存储空间不足或不可用。请导出备份后重试。'); }
  records = next;
  render();
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}
function paintLogo(container, company, logo) {
  const initial = Array.from(company.trim())[0] || '+';
  container.replaceChildren();
  if (!logo) { container.textContent = initial; return; }
  const image = element('img');
  image.alt = company ? company + ' Logo' : '公司 Logo';
  image.src = logo;
  image.addEventListener('error', () => { container.textContent = initial; }, {once: true});
  container.append(image);
}
function updateLogoPreview() {
  paintLogo($('#logo-preview'), form.elements.company.value, pendingLogo);
  $('#remove-logo').hidden = !pendingLogo;
}
function render() {
  const today = localDate(), stats = dashboardStatistics(records, today);
  $('#total').textContent = stats.total;
  $('#application-count').textContent = stats.application;
  $('#interview-count').textContent = stats.interview;
  $('#company-count').textContent = stats.companies;
  $('#month-count').textContent = stats.month;
  $('#month-label').textContent = today.slice(0, 4) + ' 年 ' + Number(today.slice(5, 7)) + ' 月 · 按拒绝日期统计';
  $('#record-count').textContent = stats.total;

  const list = $('#record-list'), visible = visibleRecords(records, filter, query);
  const numbers = recordNumbers(records);
  list.replaceChildren();
  $('#empty-state').hidden = visible.length > 0;
  $('#empty-title').textContent = records.length ? '没有找到匹配的记录' : '还没有拒绝记录';
  $('#empty-copy').textContent = records.length ? '换个公司名称，或清除筛选再看看。' : '从一次真实的尝试开始，记下公司、岗位和日期。';
  $('#empty-action span').textContent = records.length ? '清除筛选' : '新增第一条记录';
  $('#result-count').textContent = filter || query.trim()
    ? '找到 ' + visible.length + ' 条，共 ' + records.length + ' 条记录'
    : '共 ' + records.length + ' 条记录';

  for (const record of visible) {
    const row = element('tr');
    row.append(element('td', 'record-number', String(numbers.get(record.id)).padStart(2, '0')));
    const company = element('td', 'company-cell');
    company.append(element('strong', '', record.company), element('span', 'stage-badge ' + record.stage, stages[record.stage]));
    const logoCell = element('td', 'logo-cell'), logo = element('span', 'company-mark');
    paintLogo(logo, record.company, record.logo);
    logoCell.append(logo);
    row.append(company, logoCell, element('td', 'position-cell', record.position));
    const date = element('td'), time = element('time', 'record-date', dateFormat.format(new Date(record.date + 'T12:00:00')));
    time.dateTime = record.date;
    date.append(time);
    row.append(date);

    const actions = element('td'), buttons = element('div', 'row-actions');
    const edit = element('button', 'icon-button');
    edit.append(icon('edit'));
    edit.setAttribute('aria-label', '编辑 ' + record.company + ' 的 ' + record.position + ' 记录');
    edit.title = '编辑记录';
    edit.addEventListener('click', () => openForm(record));
    const remove = element('button', 'icon-button delete-button');
    remove.append(icon('trash'));
    remove.setAttribute('aria-label', '删除 ' + record.company + ' 的 ' + record.position + ' 记录');
    remove.title = '删除记录';
    remove.addEventListener('click', () => {
      try {
        mutate(latest => latest.filter(item => item.id !== record.id));
        deleted = record;
        notify('已删除这条记录。', true);
      } catch (error) { notify(error.message); }
    });
    buttons.append(edit, remove);
    actions.append(buttons);
    row.append(actions);
    list.append(row);
  }
}
function updateFilters() {
  for (const button of document.querySelectorAll('[data-filter]')) {
    const active = button.dataset.filter === filter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}
function resetFilters() {
  filter = ''; query = ''; $('#search').value = '';
  updateFilters(); render();
}
function openForm(record) {
  editingId = record?.id ?? null;
  form.reset();
  logoReadVersion++;
  pendingLogo = record?.logo ?? '';
  $('#logo-error').hidden = true;
  $('#form-title').textContent = record ? '编辑拒绝记录' : '新增拒绝记录';
  $('#save-record').textContent = record ? '保存修改' : '保存记录';
  $('#save-record').disabled = false;
  for (const field of ['company', 'position', 'reason']) form.elements[field].value = record?.[field] ?? '';
  if (form.elements.reason.value === EMPTY_REASON) form.elements.reason.value = '';
  form.elements.stage.value = record?.stage ?? 'application';
  form.elements.date.value = record?.date ?? localDate();
  $('#form-error').hidden = true;
  updateLogoPreview();
  dialog.showModal();
  form.elements.company.focus();
}
function closeForm() { dialog.close(); }
dialog.addEventListener('close', () => { logoReadVersion++; });
$('#new-record').addEventListener('click', () => openForm());
$('#close-dialog').addEventListener('click', closeForm);
$('#cancel-dialog').addEventListener('click', closeForm);
$('#empty-action').addEventListener('click', () => records.length ? resetFilters() : openForm());
form.elements.company.addEventListener('input', updateLogoPreview);
$('#remove-logo').addEventListener('click', () => {
  logoReadVersion++; pendingLogo = ''; $('#logo-file').value = '';
  $('#save-record').disabled = false; $('#logo-error').hidden = true;
  updateLogoPreview();
});
$('#logo-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const version = ++logoReadVersion;
  $('#logo-error').hidden = true;
  $('#save-record').disabled = true;
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error('请选择 PNG、JPEG 或 WebP 格式的公司 Logo。');
    if (file.size > MAX_LOGO_BYTES) throw Error('Logo 图片需小于或等于 256 KB。');
    const value = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('图片读取失败，请重新选择。'));
      reader.readAsDataURL(file);
    });
    validateLogo(value);
    const image = new Image();
    image.src = value;
    try { await image.decode(); } catch { throw Error('图片无法打开，请选择有效的 Logo 图片。'); }
    if (version !== logoReadVersion) return;
    pendingLogo = value;
    updateLogoPreview();
  } catch (error) {
    if (version !== logoReadVersion) return;
    $('#logo-error').textContent = error.message;
    $('#logo-error').hidden = false;
  } finally {
    if (version === logoReadVersion) $('#save-record').disabled = false;
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if ($('#save-record').disabled) return;
  const existing = records.find(record => record.id === editingId), now = new Date().toISOString();
  const record = {id: editingId ?? crypto.randomUUID(), createdAt: existing?.createdAt ?? now, updatedAt: now, logo: pendingLogo};
  for (const field of ['company', 'position', 'reason', 'stage', 'date']) record[field] = form.elements[field].value;
  record.reason = record.reason.trim() || EMPTY_REASON;
  try {
    mutate(latest => upsertRecord(latest, record));
    resetFilters(); closeForm();
    notify(editingId ? '记录已更新。' : '已保存一条拒绝记录。');
  } catch (error) { $('#form-error').textContent = error.message; $('#form-error').hidden = false; }
});
for (const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click', () => { filter = button.dataset.filter; updateFilters(); render(); });
$('#search').addEventListener('input', event => { query = event.target.value; render(); });
$('#dismiss-toast').addEventListener('click', () => { $('#toast').hidden = true; });
$('#undo-delete').addEventListener('click', () => {
  if (!deleted) return;
  try {
    mutate(latest => latest.some(item => item.id === deleted.id) ? latest : upsertRecord(latest, deleted));
    deleted = null; notify('记录已恢复。');
  } catch (error) { notify(error.message); }
});
$('#export-button').addEventListener('click', () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const blob = new Blob([raw ?? JSON.stringify({version: 1, records: []}, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = '再试一次-求职记录-' + localDate() + '.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('备份已导出，包含上传的 Logo。');
  } catch { notify('无法读取本地记录，备份未导出。'); }
});
$('#import-button').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw Error('备份文件需小于 10 MB。');
    const incoming = parseBackup(await file.text());
    let added = 0;
    mutate(latest => { const merged = mergeRecords(latest, incoming); added = merged.added; return merged.records; });
    resetFilters();
    notify('导入 ' + added + ' 条记录，跳过 ' + (incoming.length - added) + ' 条重复记录。');
  } catch (error) { notify(error.message); }
});
window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  try { records = readRecords(); storageBlocked = false; $('#storage-error').hidden = true; render(); }
  catch { storageError(); }
});
render();
