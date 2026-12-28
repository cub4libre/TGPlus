export type Language = 'zh' | 'en';

export type AccountStatus = 1 | 2 | 3; // 1: Available, 2: Restricted, 3: Banned

export interface TelegramAccount {
  phone: string;
  status: AccountStatus;
  msg?: string;
  timestamp?: number;
  username?: string;
  firstName?: string;
}

export interface GoogleSearchKey {
  key: string;
  cx: string;
}

export interface AppSettings {
  apiId: number;
  apiHash: string;
  language: Language;
  googleKeys: GoogleSearchKey[];
  // Persisted form inputs
  scrape_link: string;
  scrape_numbers: number;
  scrape_phone: boolean;
  scrape_admin: boolean;
  scrape_hidden_member: boolean;
  scrape_active_day: '' | '1' | '7';
  geo_data: string;
  nearby_group: boolean;
  nearby_username: boolean;
  keywords: string;
  keyword_group: '1' | '0';
  keyword_scrape_num: number;
  message_usernames: string;
  message_message: string;
  message_wait_min: number;
  message_wait_max: number;
  invite_usernames: string;
  invite_link: string;
  invite_wait_min: number;
  invite_wait_max: number;
}

export interface ScrapedMemberItem {
  id: string;
  username: string;
  last_seen: string;
  timestamp: number;
  phone?: string;
}

export interface ScrapedNearbyItem {
  username: string;
  type: 'user' | 'group';
  title?: string;
}

export interface ScrapedKeywordItem {
  link: string;
  title: string;
  desc: string;
}

export type ScrapedRecord = ScrapedMemberItem | ScrapedNearbyItem | ScrapedKeywordItem;

export interface ScrapeProgress {
  total: number;
  completed: number;
  fail: number;
  data: ScrapedRecord[];
  group_link: string;
  finish: boolean;
  detail?: string;
  log: string[];
}

export interface TaskProgress {
  total: number;
  completed: number;
  fail: number;
  await: number;
  finish: boolean;
  log: string[];
}

export type MainTab =
  | 'scraper-tab'
  | 'messages-tab'
  | 'invites-tab'
  | 'accounts-tab'
  | 'dashboard-tab';

export type ScraperSubTab = 'scrape-member' | 'scrape-keyword' | 'scrape-location';
