import { KEY_MAX, MAX_SITES, TITLE_MAX, URL_MAX } from './constants.js';

export interface ShortcutInput {
  title: string;
  url: string;
  key: string;
}

export type ShortcutDraft = {
  title: string;
  url: string;
  key?: string | null;
};

export const SHORTCUT_REQUIRED_FIELDS_MESSAGE = 'Title and URL are required';
export const SHORTCUT_KEY_DUPLICATE_MESSAGE = 'Shortcut key is duplicated';
export const SHORTCUT_LIMIT_MESSAGE = `You can have up to ${MAX_SITES} shortcuts`;
export const TITLE_LENGTH_MESSAGE = `Title must be ${TITLE_MAX} characters or fewer`;
export const URL_LENGTH_MESSAGE = `URL must be ${URL_MAX} characters or fewer`;
export const KEY_LENGTH_MESSAGE = 'Shortcut key must be a single character';

export function trimShortcutInput(input: ShortcutDraft): ShortcutInput {
  return {
    title: input.title.trim(),
    url: input.url.trim(),
    key: (input.key ?? '').trim(),
  };
}

export function validateShortcutLengths({ title, url, key }: ShortcutInput): string | null {
  if (title.length > TITLE_MAX) {
    return TITLE_LENGTH_MESSAGE;
  }
  if (url.length > URL_MAX) {
    return URL_LENGTH_MESSAGE;
  }
  if (key && key.length > KEY_MAX) {
    return KEY_LENGTH_MESSAGE;
  }
  return null;
}

export function isShortcutLimitReached(count: number): boolean {
  return count >= MAX_SITES;
}

export function exceedsShortcutLimit(count: number): boolean {
  return count > MAX_SITES;
}

export function isDuplicateShortcutKey(key: string, sites: Iterable<Site>): boolean {
  if (!key) {
    return false;
  }
  for (const site of sites) {
    if (site.key === key) {
      return true;
    }
  }
  return false;
}

export function registerShortcutKey(key: string, keys: Set<string>): boolean {
  if (!key) {
    return false;
  }
  if (keys.has(key)) {
    return true;
  }
  keys.add(key);
  return false;
}
