import { MAX_SITES, TITLE_MAX, URL_MAX } from './constants.js';
import { restrictToSingleAscii } from './utils.js';
import {
  isDuplicateShortcutKey,
  isShortcutLimitReached,
  SHORTCUT_KEY_DUPLICATE_MESSAGE,
  SHORTCUT_LIMIT_MESSAGE,
  SHORTCUT_REQUIRED_FIELDS_MESSAGE,
  trimShortcutInput,
  validateShortcutLengths,
} from './shortcuts.js';

let adding = false;

const messageContainer = document.getElementById('message') as HTMLDivElement;

let messageTimer: number | null = null;

type PopupMessageType = 'info' | 'error';

interface PopupMessageOptions {
  type?: PopupMessageType;
  duration?: number;
}

function clearPopupMessage(): void {
  if (messageTimer !== null) {
    window.clearTimeout(messageTimer);
    messageTimer = null;
  }
  messageContainer.hidden = true;
  messageContainer.textContent = '';
  messageContainer.classList.remove('message--error');
}

function showPopupMessage(
  text: string,
  { type = 'info', duration = 4000 }: PopupMessageOptions = {},
): void {
  if (messageTimer !== null) {
    window.clearTimeout(messageTimer);
    messageTimer = null;
  }
  messageContainer.hidden = false;
  messageContainer.textContent = text;
  messageContainer.classList.toggle('message--error', type === 'error');
  if (duration > 0) {
    messageTimer = window.setTimeout(() => {
      clearPopupMessage();
    }, duration);
  }
}

const showPopupError = (text: string): void => showPopupMessage(text, { type: 'error' });

function openSite(url: string, openInNewTab: boolean): void {
  if (openInNewTab) {
    chrome.tabs.create({ url });
  } else {
    chrome.tabs.update({ url });
  }
}

async function load(): Promise<void> {
  const {
    sites: storedSites = [],
    openInNewTab = true,
    columns = 2,
  } = await chrome.storage.sync.get(['sites', 'openInNewTab', 'columns']);
  const sites = (storedSites as Site[]).slice(0, MAX_SITES);
  const list = document.getElementById('list') as HTMLElement;
  const itemWidth = 139;
  const gap = 2;
  list.style.gridTemplateColumns = `repeat(${columns}, ${itemWidth}px)`;
  const launcherWidth = columns * itemWidth + gap * (columns - 1);
  document.body.style.width = `${launcherWidth}px`;

  const render = (): void => {
    list.innerHTML = '';
    sites.forEach(s => {
      const li = document.createElement('li');

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '4px';

      const icon = document.createElement('img');
      icon.width = 16;
      icon.height = 16;
      icon.alt = '';

      try {
        // Use Google's favicon service to reliably fetch site icons
        const faviconUrl = `https://www.google.com/s2/favicons?sz=16&domain_url=${encodeURIComponent(s.url)}`;
        icon.referrerPolicy = 'no-referrer';
        icon.src = faviconUrl;
      } catch {
        // Fallback to the extension icon if URL parsing fails
        icon.src = chrome.runtime.getURL('icons/icon16.png');
      }

      // Show default icon when favicon could not be loaded
      icon.onerror = () => {
        icon.onerror = null;
        icon.src = chrome.runtime.getURL('icons/icon16.png');
      };

      const title = document.createElement('strong');
      const fullTitle = s.title;
      const hasDoubleByte = /[^\x00-\xFF]/.test(fullTitle);
      const maxLen = hasDoubleByte ? 5 : 10;
      const displayTitle =
        fullTitle.length > maxLen
          ? `${fullTitle.slice(0, maxLen)}...`
          : fullTitle;
      title.textContent = displayTitle;
      if (fullTitle.length > maxLen) {
        title.title = fullTitle;
      }

      left.appendChild(icon);
      left.appendChild(title);
      li.appendChild(left);

      if (s.key) {
        const key = document.createElement('small');
        key.textContent = s.key;
        li.appendChild(key);
      }

      li.addEventListener('click', () => openSite(s.url, openInNewTab));
      list.appendChild(li);
    });
  };

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (adding) return;
    const site = sites.find(s => s.key === e.key);
    if (site) {
      openSite(site.url, openInNewTab);
      window.close();
    }
  });

  chrome.runtime.onMessage.addListener(
    (msg: { type?: string; message?: string }) => {
      if (msg?.type === 'refresh') {
        location.reload();
      } else if (msg?.type === 'options-error' && typeof msg.message === 'string') {
        showPopupError(msg.message);
      }
    },
  );

  render();
}

document.getElementById('edit')!.addEventListener('click', () => {
  chrome.runtime.openOptionsPage()
    .then(() => window.close())
    .catch(() => chrome.tabs.create({ url: chrome.runtime.getURL('options.html') }));
});
const addForm = document.getElementById('add-form') as HTMLDivElement;
const titleInput = document.getElementById('add-title') as HTMLInputElement;
const urlInput = document.getElementById('add-url') as HTMLInputElement;
const keyInput = document.getElementById('add-key') as HTMLInputElement;
const saveBtn = document.getElementById('add-save') as HTMLButtonElement;
const cancelBtn = document.getElementById('add-cancel') as HTMLButtonElement;
const titleCharCount = document.getElementById('add-title-count') as HTMLSpanElement;
const urlCharCount = document.getElementById('add-url-count') as HTMLSpanElement;

const CHAR_COUNT_OVER_CLASS = 'char-count--over';

function updateCharCount(
  input: HTMLInputElement,
  counter: HTMLSpanElement,
  max: number,
): void {
  const length = input.value.length;
  counter.textContent = `${length}/${max}`;
  counter.classList.toggle(CHAR_COUNT_OVER_CLASS, length > max);
}

const updateTitleCharCount = (): void => updateCharCount(titleInput, titleCharCount, TITLE_MAX);
const updateUrlCharCount = (): void => updateCharCount(urlInput, urlCharCount, URL_MAX);

restrictToSingleAscii(keyInput);

function showAddForm(): void {
  document.body.classList.add('adding');
  addForm.style.display = 'flex';
  adding = true;
}

function hideAddForm(): void {
  addForm.style.display = 'none';
  document.body.classList.remove('adding');
  adding = false;
}

document.getElementById('add')!.addEventListener('click', async () => {
  try {
    adding = true;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    titleInput.value = tab?.title || '';
    urlInput.value = tab?.url || '';
    keyInput.value = '';
    updateTitleCharCount();
    updateUrlCharCount();
    showAddForm();
    titleInput.focus();
  } catch {
    hideAddForm();
    /* ignore */
  }
});

cancelBtn.addEventListener('click', () => {
  hideAddForm();
});

titleInput.addEventListener('input', updateTitleCharCount);
urlInput.addEventListener('input', updateUrlCharCount);

updateTitleCharCount();
updateUrlCharCount();

saveBtn.addEventListener('click', async () => {
  const { title, url, key } = trimShortcutInput({
    title: titleInput.value,
    url: urlInput.value,
    key: keyInput.value,
  });
  if (!title || !url) {
    showPopupError(SHORTCUT_REQUIRED_FIELDS_MESSAGE);
    return;
  }
  const lengthError = validateShortcutLengths({ title, url, key });
  if (lengthError) {
    showPopupError(lengthError);
    return;
  }
  const { sites: storedSites = [] } = await chrome.storage.sync.get('sites');
  const sites = storedSites as Site[];
  if (isShortcutLimitReached(sites.length)) {
    showPopupError(SHORTCUT_LIMIT_MESSAGE);
    return;
  }
  if (isDuplicateShortcutKey(key, sites)) {
    showPopupError(SHORTCUT_KEY_DUPLICATE_MESSAGE);
    return;
  }
  sites.push({ title, url, key });
  await chrome.storage.sync.set({ sites });
  chrome.runtime
    .sendMessage({ type: 'refresh' })
    .catch(() => {
      /* Ignore when no receiving end (options page not open) */
    });
  hideAddForm();
  location.reload();
});

load();
