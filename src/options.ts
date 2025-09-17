import { KEY_MAX, MAX_SITES, TITLE_MAX, URL_MAX } from './constants.js';
import { restrictToSingleAscii } from './utils.js';
import {
  exceedsShortcutLimit,
  isShortcutLimitReached,
  registerShortcutKey,
  SHORTCUT_REQUIRED_FIELDS_MESSAGE,
  SHORTCUT_KEY_DUPLICATE_MESSAGE,
  SHORTCUT_LIMIT_MESSAGE,
  trimShortcutInput,
  validateShortcutLengths,
} from './shortcuts.js';
const tbody = document.querySelector<HTMLTableSectionElement>('#table tbody')!;
const msg = document.getElementById('msg') as HTMLElement;
let messageTimeoutId: number | undefined;
const columnsInput = document.getElementById('columns') as HTMLSelectElement;
const tabNew = document.getElementById('tab-new') as HTMLInputElement;
const tabCurrent = document.getElementById('tab-current') as HTMLInputElement;
const addButton = document.getElementById('add') as HTMLButtonElement;
const editButton = document.getElementById('edit') as HTMLButtonElement;
const delButton = document.getElementById('del') as HTMLButtonElement;
const saveButton = document.getElementById('save') as HTMLButtonElement;
const tableContainer = document.getElementById('table-container')!;
saveButton.disabled = true;
editButton.disabled = true;
delButton.disabled = true;

type InputLengthIndicator = {
  track(input: HTMLInputElement): void;
  clear(): void;
  refresh(): void;
  isTracking(target: EventTarget | null): target is HTMLInputElement;
};

function createInputLengthIndicator(anchor: HTMLElement): InputLengthIndicator {
  const indicator = document.createElement('span');
  indicator.id = 'input-length-indicator';
  indicator.hidden = true;
  indicator.style.marginLeft = '8px';
  anchor.insertAdjacentElement('afterend', indicator);

  let trackedInput: HTMLInputElement | null = null;

  function clear(): void {
    trackedInput = null;
    indicator.textContent = '';
    indicator.style.color = '';
    indicator.hidden = true;
  }

  function refresh(): void {
    if (!trackedInput) {
      return;
    }
    const { maxLength, value } = trackedInput;
    if (maxLength <= 0) {
      clear();
      return;
    }
    const currentLength = value.length;
    indicator.hidden = false;
    indicator.textContent = `${currentLength}/${maxLength}`;
    indicator.style.color = currentLength > maxLength ? '#c00' : '';
  }

  function track(input: HTMLInputElement): void {
    if (input.maxLength <= 0) {
      clear();
      return;
    }
    trackedInput = input;
    refresh();
  }

  function isTracking(target: EventTarget | null): target is HTMLInputElement {
    return target instanceof HTMLInputElement && target === trackedInput;
  }

  return {
    track,
    clear,
    refresh,
    isTracking,
  };
}

const inputLengthIndicator = createInputLengthIndicator(delButton);

interface RowReorderController {
  registerRow(row: HTMLTableRowElement): void;
  refresh(): void;
}

function createRowReorderController(
  tableBody: HTMLTableSectionElement,
  canReorder: () => boolean,
  onReordered: () => Promise<unknown> | unknown,
): RowReorderController {
  let dragging: HTMLTableRowElement | null = null;
  let reordered = false;

  function updateRowState(row: HTMLTableRowElement): void {
    row.draggable = canReorder();
  }

  function resetDragState(): void {
    dragging = null;
    reordered = false;
  }

  function handleDragStart(row: HTMLTableRowElement, event: DragEvent): void {
    if (!canReorder()) {
      event.preventDefault();
      return;
    }
    dragging = row;
    reordered = false;
  }

  function handleDragOver(row: HTMLTableRowElement, event: DragEvent): void {
    if (!dragging || dragging === row || !canReorder()) {
      return;
    }
    event.preventDefault();
    const rect = row.getBoundingClientRect();
    const offset = event.clientY - rect.top - rect.height / 2;
    const reference = offset > 0 ? row.nextSibling : row;
    if (reference === dragging) {
      return;
    }
    const previousSibling = dragging.previousSibling;
    tableBody.insertBefore(dragging, reference);
    if (dragging.previousSibling !== previousSibling) {
      reordered = true;
    }
  }

  function handleDragEnd(): void {
    if (dragging && reordered && canReorder()) {
      Promise.resolve(onReordered()).catch(() => {
        /* ignore */
      });
    }
    resetDragState();
  }

  function registerRow(row: HTMLTableRowElement): void {
    updateRowState(row);
    row.addEventListener('dragstart', event => handleDragStart(row, event));
    row.addEventListener('dragover', event => handleDragOver(row, event));
    row.addEventListener('dragend', handleDragEnd);
  }

  function refresh(): void {
    tableBody.querySelectorAll<HTMLTableRowElement>('tr').forEach(updateRowState);
  }

  return {
    registerRow,
    refresh,
  };
}

const reorderController = createRowReorderController(
  tbody,
  () => saveButton.disabled,
  () => save(),
);
let editingRow: HTMLTableRowElement | null = null;

function getShortcutRowCount(): number {
  return tbody.querySelectorAll('tr').length;
}

function updateAddButtonState(): void {
  const editing = editingRow !== null;
  addButton.disabled = editing || isShortcutLimitReached(getShortcutRowCount());
}

function getSelectedRadio(): HTMLInputElement | null {
  return tbody.querySelector<HTMLInputElement>('input[type="radio"]:checked');
}

function hasActiveSelection(): boolean {
  if (editingRow) {
    return editingRow.isConnected;
  }
  return getSelectedRadio() !== null;
}

function updateActionButtons(): void {
  const editing = editingRow !== null;
  const hasSelection = hasActiveSelection();
  editButton.disabled = editing || !hasSelection;
  delButton.disabled = !hasSelection;
  updateAddButtonState();
}

function clearSelection(): boolean {
  const radio = getSelectedRadio();
  if (radio) {
    radio.checked = false;
    return true;
  }
  return false;
}

function showMessage(
  text: string,
  duration = 3000,
  type: 'default' | 'error' = 'default',
): void {
  if (messageTimeoutId !== undefined) {
    clearTimeout(messageTimeoutId);
  }
  msg.textContent = text;
  msg.classList.toggle('msg--error', type === 'error');
  messageTimeoutId = window.setTimeout(() => {
    msg.textContent = '';
    msg.classList.remove('msg--error');
    messageTimeoutId = undefined;
  }, duration);
}

function showErrorMessage(text: string, duration?: number): void {
  showMessage(text, duration, 'error');
  chrome.runtime
    .sendMessage({ type: 'options-error', message: text })
    .catch(() => {
      /* Ignore when no receiving end (popup not open) */
    });
}

function updateScrollHighlight(): void {
  const scrollable = Math.ceil(tableContainer.scrollHeight - tableContainer.clientHeight) > 0;
  tableContainer.classList.toggle('is-scrollable', scrollable);
}

window.addEventListener('resize', updateScrollHighlight);

const SHORTCUT_FIELD_CONFIGS = [
  { field: 'title', maxLength: TITLE_MAX },
  { field: 'url', maxLength: URL_MAX },
  { field: 'key', maxLength: KEY_MAX },
] as const;

type ShortcutField = (typeof SHORTCUT_FIELD_CONFIGS)[number]['field'];

const LENGTH_TRACKED_FIELDS = new Set<ShortcutField>(['title', 'url']);

function isShortcutField(value: string | undefined): value is ShortcutField {
  return SHORTCUT_FIELD_CONFIGS.some(({ field }) => field === value);
}

type ShortcutInputMap = Partial<Record<ShortcutField, HTMLInputElement>>;

function collectShortcutInputs(tr: HTMLTableRowElement): ShortcutInputMap {
  const inputs: ShortcutInputMap = {};
  tr.querySelectorAll<HTMLInputElement>('input[type="text"]').forEach(input => {
    const field = input.dataset.field;
    if (isShortcutField(field)) {
      inputs[field] = input;
    }
  });
  return inputs;
}

function appendShortcutCells(tr: HTMLTableRowElement, site: Site): void {
  SHORTCUT_FIELD_CONFIGS.forEach(({ field, maxLength }) => {
    const siteValue = site[field];
    const value = typeof siteValue === 'string' ? siteValue : '';
    tr.appendChild(createInputCell('text', value, maxLength, field));
  });
}

interface ShortcutTableRenderOptions {
  preserveScroll?: boolean;
}

function createInputCell(
  type: string,
  value: string,
  maxLength?: number,
  field?: ShortcutField,
): HTMLTableCellElement {
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  if (maxLength) {
    input.maxLength = maxLength;
    if (maxLength === KEY_MAX) {
      restrictToSingleAscii(input);
    }
  }
  if (field) {
    input.dataset.field = field;
  }
  input.disabled = true;
  const td = document.createElement('td');
  td.appendChild(input);
  return td;
}

function isLengthTrackedInput(target: EventTarget | null): target is HTMLInputElement {
  if (!(target instanceof HTMLInputElement)) {
    return false;
  }
  const field = target.dataset.field;
  return isShortcutField(field) && LENGTH_TRACKED_FIELDS.has(field);
}

tbody.addEventListener('focusin', event => {
  const target = event.target;
  if (!isLengthTrackedInput(target) || target.disabled) {
    return;
  }
  inputLengthIndicator.track(target);
});

tbody.addEventListener('focusout', event => {
  const target = event.target;
  if (inputLengthIndicator.isTracking(target)) {
    inputLengthIndicator.clear();
  }
});

tbody.addEventListener('input', event => {
  if (inputLengthIndicator.isTracking(event.target)) {
    inputLengthIndicator.refresh();
  }
});

tbody.addEventListener('change', event => {
  const target = event.target;
  if (
    target instanceof HTMLInputElement &&
    target.type === 'radio' &&
    target.name === 'selected'
  ) {
    updateActionButtons();
  }
});

document.addEventListener('click', event => {
  if (editingRow) {
    return;
  }
  const target = event.target;
  if (!(target instanceof Node)) {
    return;
  }
  if (!tableContainer.contains(target) && clearSelection()) {
    updateActionButtons();
  }
});

function addRow(
  site: Site = { title: '', url: '', key: '' },
  selected = false,
): HTMLTableRowElement {
  const tr = document.createElement('tr');
  const selectTd = document.createElement('td');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'selected';
  if (selected) radio.checked = true;
  selectTd.appendChild(radio);
  tr.appendChild(selectTd);
  appendShortcutCells(tr, site);
  tbody.appendChild(tr);
  updateScrollHighlight();
  return tr;
}

function renderShortcutRows(
  sites: Site[],
  options: ShortcutTableRenderOptions = {},
): void {
  const { preserveScroll = false } = options;
  const previousScrollTop = preserveScroll ? tableContainer.scrollTop : 0;

  tbody.innerHTML = '';
  updateScrollHighlight();

  sites
    .slice(0, MAX_SITES)
    .forEach(site => {
      const row = addRow(site);
      reorderController.registerRow(row);
    });

  if (preserveScroll) {
    const maxScrollTop = Math.max(0, tableContainer.scrollHeight - tableContainer.clientHeight);
    tableContainer.scrollTop = Math.min(previousScrollTop, maxScrollTop);
  }

  updateActionButtons();
}

function setEditable(tr: HTMLTableRowElement, editable: boolean): void {
  tr.querySelectorAll<HTMLInputElement>('input[type="text"]').forEach(input => (input.disabled = !editable));
}

function focusRowInputs(tr: HTMLTableRowElement): void {
  if (!tr.isConnected) {
    return;
  }
  const focusTarget = tr.querySelector<HTMLInputElement>('input[type="text"]');
  const scrollTarget = focusTarget ?? tr;
  requestAnimationFrame(() => {
    scrollTarget.scrollIntoView({ block: 'nearest' });
    if (focusTarget) {
      focusTarget.focus({ preventScroll: true });
      focusTarget.select();
    }
  });
}

function setEditing(editing: boolean, tr?: HTMLTableRowElement): void {
  inputLengthIndicator.clear();
  editingRow = editing ? tr ?? null : null;
  tbody
    .querySelectorAll('tr')
    .forEach(row => setEditable(row, editing && row === tr));
  saveButton.disabled = !editing;
  reorderController.refresh();
  tbody
    .querySelectorAll<HTMLInputElement>('input[type="radio"]')
    .forEach(radio => (radio.disabled = editing));
  if (editing && tr) {
    focusRowInputs(tr);
  }
  updateActionButtons();
}

async function persistAndNotify(data: Record<string, unknown>): Promise<void> {
  await chrome.storage.sync.set(data);
  showMessage('Saved', 1500);
  chrome.runtime
    .sendMessage({ type: 'refresh' })
    .catch(() => {
      /* Ignore when no receiving end (popup not open) */
    });
}

async function load(options: ShortcutTableRenderOptions = {}): Promise<void> {
  setEditing(false);
  const { openInNewTab = true, columns = 2, sites = [] } = await chrome.storage.sync.get([
    'openInNewTab',
    'columns',
    'sites',
  ]);
  const cols = Math.min(Math.max(columns, 1), 5);
  columnsInput.value = String(cols);
  tabNew.checked = openInNewTab;
  tabCurrent.checked = !openInNewTab;
  const siteList: Site[] = Array.isArray(sites) ? (sites as Site[]) : [];
  renderShortcutRows(siteList, options);
}

async function save(): Promise<boolean> {
  const sites: Site[] = [];
  const keys = new Set<string>();
  let duplicate = false;

  const rows = tbody.querySelectorAll('tr');
  for (const tr of rows) {
    const inputs = collectShortcutInputs(tr);
    const { title: titleInput, url: urlInput, key: keyInput } = inputs;
    const { title, url, key } = trimShortcutInput({
      title: titleInput?.value ?? '',
      url: urlInput?.value ?? '',
      key: keyInput?.value ?? '',
    });
    if (editingRow === tr && (!title || !url)) {
      showErrorMessage(SHORTCUT_REQUIRED_FIELDS_MESSAGE);
      return false;
    }
    const error = validateShortcutLengths({ title, url, key });
    if (error) {
      showErrorMessage(error);
      return false;
    }
    if (registerShortcutKey(key, keys)) {
      duplicate = true;
    }
    if (title && url) {
      sites.push({ title, url, key });
    }
  }

  if (duplicate) {
    showErrorMessage(SHORTCUT_KEY_DUPLICATE_MESSAGE);
    return false;
  }

  if (exceedsShortcutLimit(sites.length)) {
    showErrorMessage(SHORTCUT_LIMIT_MESSAGE);
    return false;
  }

  await persistAndNotify({ sites });
  renderShortcutRows(sites, { preserveScroll: true });
  return true;
}

document.getElementById('add')!.onclick = () => {
  if (isShortcutLimitReached(tbody.querySelectorAll('tr').length)) {
    showErrorMessage(SHORTCUT_LIMIT_MESSAGE);
    return;
  }
  const tr = addRow({ title: '', url: '', key: '' }, true);
  reorderController.registerRow(tr);
  setEditing(true, tr);
};

document.getElementById('edit')!.onclick = () => {
  const selected = tbody.querySelector<HTMLInputElement>('input[type="radio"]:checked');
  if (selected) {
    const tr = selected.closest('tr') as HTMLTableRowElement;
    setEditing(true, tr);
  }
};

function getSelectedRow(): HTMLTableRowElement | null {
  const radio = getSelectedRadio();
  return radio ? (radio.closest('tr') as HTMLTableRowElement | null) : null;
}

delButton.onclick = async () => {
  const selected = editingRow?.isConnected ? editingRow : getSelectedRow();
  if (selected) {
    const wasEditing = editingRow === selected;
    selected.remove();
    updateScrollHighlight();
    const ok = await save();
    if (wasEditing) {
      setEditing(false);
      if (!ok) {
        await load();
      }
    }
  }
  updateActionButtons();
};

document.getElementById('save')!.onclick = async () => {
  const ok = await save();
  if (ok) setEditing(false);
  return ok;
};

columnsInput.addEventListener('change', async () => {
  const value = parseInt(columnsInput.value, 10) || 1;
  await persistAndNotify({ columns: value });
});

async function handleTabChange(): Promise<void> {
  await persistAndNotify({ openInNewTab: tabNew.checked });
}
tabNew.addEventListener('change', handleTabChange);
tabCurrent.addEventListener('change', handleTabChange);

async function applyAutoAddData(autoAdd: { title?: string; url?: string }): Promise<boolean> {
  if (addButton.disabled) {
    showErrorMessage(SHORTCUT_LIMIT_MESSAGE);
    return false;
  }
  addButton.click();
  const tr = tbody.querySelector('tr:last-child') as HTMLTableRowElement | null;
  if (!tr) throw new Error('no row');
  const inputs = collectShortcutInputs(tr);
  const titleInput = inputs.title;
  const urlInput = inputs.url;
  if (!titleInput || !urlInput) throw new Error('missing inputs');
  titleInput.value = autoAdd.title ?? '';
  urlInput.value = autoAdd.url ?? '';
  const saveButton = document.getElementById('save') as HTMLButtonElement | null;
  if (!saveButton || typeof saveButton.onclick !== 'function') {
    throw new Error('no save handler');
  }
  return (await saveButton.onclick(new PointerEvent('click'))) === true;
}

async function autoAddShortcut(): Promise<void> {
  const { autoAdd } = await chrome.storage.local.get('autoAdd');
  if (!autoAdd) return;
  await chrome.storage.local.remove('autoAdd');
  const success = await applyAutoAddData(autoAdd).catch(() => {
    setEditing(false);
    return false;
  });
  alert(success ? 'Succeeded' : 'Failed');
}

load().then(autoAddShortcut);

chrome.storage.onChanged.addListener(
  (
    changes: Record<string, any>,
    areaName: string,
  ) => {
    if (areaName === 'local' && changes.autoAdd?.newValue) {
      autoAddShortcut().catch(() => {
        /* ignore */
      });
    }
  },
);

chrome.runtime.onMessage.addListener((msg: { type?: string }) => {
  if (msg?.type === 'refresh') {
    load().catch(() => {
      /* ignore */
    });
  }
});
