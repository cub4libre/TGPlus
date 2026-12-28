import {
  AppSettings,
  Language,
  ScrapeProgress,
  TaskProgress,
  TelegramAccount,
} from '../types';

function detectDefaultLanguage(): Language {
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
      return chrome.i18n.getUILanguage().toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }
  } catch {
    // ignore
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiId: 0,
  apiHash: '',
  language: detectDefaultLanguage(),
  googleKeys: [],
  scrape_link: '',
  scrape_numbers: 500,
  scrape_phone: false,
  scrape_admin: false,
  scrape_hidden_member: false,
  scrape_active_day: '',
  geo_data: '',
  nearby_group: true,
  nearby_username: true,
  keywords: '',
  keyword_group: '1',
  keyword_scrape_num: 20,
  message_usernames: '',
  message_message: '',
  message_wait_min: 20,
  message_wait_max: 25,
  invite_usernames: '',
  invite_link: '',
  invite_wait_min: 30,
  invite_wait_max: 35,
};

const hasChromeStorage =
  typeof chrome !== 'undefined' && Boolean(chrome.storage && chrome.storage.local);

export async function storageGet<T>(key: string, fallback: T): Promise<T> {
  if (hasChromeStorage) {
    return new Promise((resolve) => {
      chrome.storage.local.get(key, (res) => {
        resolve(res && res[key] !== undefined ? (res[key] as T) : fallback);
      });
    });
  }
  const raw = localStorage.getItem(`tgplus_store_${key}`);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function storageSet(items: Record<string, unknown>): Promise<void> {
  if (hasChromeStorage) {
    return new Promise((resolve) => {
      chrome.storage.local.set(items, () => resolve());
    });
  }
  for (const [k, v] of Object.entries(items)) {
    localStorage.setItem(`tgplus_store_${k}`, JSON.stringify(v));
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const saved = await storageGet<Partial<AppSettings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadSettings();
  const next = { ...current, ...patch };
  await storageSet({ settings: next });
  return next;
}

export async function loadAccounts(): Promise<TelegramAccount[]> {
  const accounts = await storageGet<TelegramAccount[]>('login_accounts', []);
  const nowSec = Math.floor(Date.now() / 1000);
  let changed = false;

  for (const acc of accounts) {
    if (acc.status === 2 && acc.msg && /(?:FLOOD_WAIT_|A wait of )(\d+)/i.test(acc.msg)) {
      const m = acc.msg.match(/(\d+)/);
      const waitSec = m ? parseInt(m[1], 10) : 0;
      const elapsed = acc.timestamp ? nowSec - acc.timestamp : waitSec;
      const remain = waitSec - elapsed;
      if (remain > 0) {
        acc.msg = `A wait of ${remain} seconds is required`;
        acc.timestamp = nowSec;
      } else {
        acc.status = 1;
        acc.msg = '';
        acc.timestamp = nowSec;
      }
      changed = true;
    }
  }

  if (changed) {
    await saveAccounts(accounts);
  }
  return accounts;
}

export async function saveAccounts(accounts: TelegramAccount[]): Promise<void> {
  await storageSet({ login_accounts: accounts });
}

export async function loadSavedProgress(): Promise<{
  scrape_result: ScrapeProgress | null;
  message_result: TaskProgress | null;
  invite_result: TaskProgress | null;
}> {
  const [scrape_result, message_result, invite_result] = await Promise.all([
    storageGet<ScrapeProgress | null>('scrape_result', null),
    storageGet<TaskProgress | null>('message_result', null),
    storageGet<TaskProgress | null>('invite_result', null),
  ]);
  return { scrape_result, message_result, invite_result };
}

/**
 * Cleans up cached GramJS entity entries in localStorage while preserving auth keys.
 * Prevents localStorage quota exhaustion during large group scrapes.
 */
export function pruneAccountLocalStorage(phone: string, keepAuth = false): void {
  const keepSuffixes = keepAuth ? ['dcId', 'serverAddress', 'port', 'authKey'] : [];
  const prefix = `uuid:${phone}:`;
  const toRemove: string[] = [];

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(prefix)) continue;
    const suffix = key.slice(prefix.length);
    if (!keepSuffixes.includes(suffix)) {
      toRemove.push(key);
    }
  }

  for (const k of toRemove) {
    localStorage.removeItem(k);
  }
}

export function formatUnixDate(unixSec?: number, withTime = false): string {
  if (!unixSec) return '-';
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (!withTime) return datePart;
  return `${datePart} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
