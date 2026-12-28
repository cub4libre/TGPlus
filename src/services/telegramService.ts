import { Api, TelegramClient } from 'telegram';
import { StoreSession, StringSession, MemorySession } from 'telegram/sessions';
import { AuthKey } from 'telegram/crypto/AuthKey';
import bigInt from 'big-integer';
import { Buffer } from 'buffer';
import {
  GoogleSearchKey,
  Language,
  ScrapedKeywordItem,
  ScrapedMemberItem,
  ScrapedNearbyItem,
  ScrapeProgress,
  TaskProgress,
  TelegramAccount,
} from '../types';
import { translateTelegramError } from '../i18n';
import { ParsedTelegramSession } from '../utils/sqliteSessionParser';
import { formatUnixDate, pruneAccountLocalStorage } from '../utils/storage';

export function createClientForAccount(
  phone: string,
  apiId: number,
  apiHash: string,
  retries = 3
): TelegramClient {
  const session = new StoreSession(`uuid:${phone}`);
  return new TelegramClient(session, Number(apiId), apiHash.trim(), {
    connectionRetries: retries,
    retryDelay: 3000,
    autoReconnect: false,
  });
}

async function seedStoreSession(phone: string, parsed: ParsedTelegramSession): Promise<void> {
  const storeSession = new StoreSession(`uuid:${phone}`);
  storeSession.setDC(parsed.dcId, parsed.serverAddress, parsed.port);
  const authKey = new AuthKey();
  await authKey.setKey(Buffer.from(parsed.authKey));
  storeSession.authKey = authKey;
}

export async function exportAccountStringSession(phone: string): Promise<string> {
  const storeSession = new StoreSession(`uuid:${phone}`);
  await storeSession.load();
  if (!storeSession.authKey || !storeSession.serverAddress || !storeSession.port) {
    throw new Error('Session credentials not found in local storage');
  }
  const strSession = new StringSession('');
  strSession.setDC(storeSession.dcId, storeSession.serverAddress, storeSession.port);
  strSession.authKey = storeSession.authKey;
  return strSession.save();
}

// ==================== Interactive Login (Phone -> Code -> Optional 2FA) ====================

export class InteractiveLoginManager {
  private client: TelegramClient | null = null;
  private phoneCodeHash = '';
  private fullPhone = '';
  private apiId = 0;
  private apiHash = '';

  async sendCode(
    fullPhone: string,
    apiId: number,
    apiHash: string
  ): Promise<{ alreadyAuthorized: boolean; account?: TelegramAccount }> {
    await this.cleanup();
    this.fullPhone = fullPhone;
    this.apiId = Number(apiId);
    this.apiHash = apiHash.trim();
    this.client = createClientForAccount(fullPhone, this.apiId, this.apiHash, 3);
    await this.client.connect();

    if (await this.client.checkAuthorization()) {
      const me = (await this.client.getMe()) as Api.User;
      await this.cleanup();
      return {
        alreadyAuthorized: true,
        account: {
          phone: fullPhone,
          status: 1,
          timestamp: Math.floor(Date.now() / 1000),
          username: me?.username || undefined,
          firstName: me?.firstName || undefined,
        },
      };
    }

    const res = await this.client.sendCode(
      { apiId: this.apiId, apiHash: this.apiHash },
      fullPhone,
      false
    );
    this.phoneCodeHash = res.phoneCodeHash;
    return { alreadyAuthorized: false };
  }

  async submitCode(
    phoneCode: string
  ): Promise<{ need2FA: boolean; account?: TelegramAccount }> {
    if (!this.client || !this.phoneCodeHash) {
      throw new Error('Please request a verification code first');
    }
    try {
      const result = await this.client.invoke(
        new Api.auth.SignIn({
          phoneNumber: this.fullPhone,
          phoneCodeHash: this.phoneCodeHash,
          phoneCode: phoneCode.trim(),
        })
      );
      if (result instanceof Api.auth.AuthorizationSignUpRequired) {
        await this.cleanup();
        throw new Error('This phone number is not registered on Telegram yet');
      }
      const user = result.user instanceof Api.User ? result.user : undefined;
      this.client.session.save();
      await this.cleanup();
      return {
        need2FA: false,
        account: {
          phone: this.fullPhone,
          status: 1,
          timestamp: Math.floor(Date.now() / 1000),
          username: user?.username || undefined,
          firstName: user?.firstName || undefined,
        },
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const errCode = (err as { errorMessage?: string })?.errorMessage || '';
      if (msg.includes('SESSION_PASSWORD_NEEDED') || errCode === 'SESSION_PASSWORD_NEEDED') {
        return { need2FA: true };
      }
      throw err;
    }
  }

  async submit2FA(password: string): Promise<TelegramAccount> {
    if (!this.client) {
      throw new Error('Login session expired, please resend code');
    }
    const user = (await this.client.signInWithPassword(
      { apiId: this.apiId, apiHash: this.apiHash },
      {
        password: async () => password,
        onError: async (err) => {
          throw err;
        },
      }
    )) as Api.User;
    this.client.session.save();
    await this.cleanup();
    return {
      phone: this.fullPhone,
      status: 1,
      timestamp: Math.floor(Date.now() / 1000),
      username: user?.username || undefined,
      firstName: user?.firstName || undefined,
    };
  }

  async cleanup(): Promise<void> {
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch {
        // ignore disconnect error
      }
      this.client = null;
    }
  }
}

// ==================== Local Session Verification & Import ====================

export async function verifyAndPersistParsedSession(
  parsed: ParsedTelegramSession,
  apiId: number,
  apiHash: string
): Promise<TelegramAccount> {
  const memSession = new MemorySession();
  memSession.setDC(parsed.dcId, parsed.serverAddress, parsed.port);
  const authKey = new AuthKey();
  await authKey.setKey(Buffer.from(parsed.authKey));
  memSession.authKey = authKey;

  const tempClient = new TelegramClient(memSession, Number(apiId), apiHash.trim(), {
    connectionRetries: 2,
    retryDelay: 2000,
    autoReconnect: false,
  });

  try {
    await tempClient.connect();
    const authorized = await tempClient.checkAuthorization();
    if (!authorized) {
      throw new Error('AUTH_KEY_UNREGISTERED');
    }
    const me = (await tempClient.getMe()) as Api.User;
    const resolvedPhone = me?.phone
      ? me.phone.startsWith('+')
        ? me.phone
        : `+${me.phone}`
      : parsed.phoneHint || `+id_${me.id.toString()}`;

    await seedStoreSession(resolvedPhone, parsed);
    return {
      phone: resolvedPhone,
      status: 1,
      timestamp: Math.floor(Date.now() / 1000),
      username: me?.username || undefined,
      firstName: me?.firstName || undefined,
    };
  } finally {
    try {
      await tempClient.disconnect();
    } catch {
      // ignore
    }
  }
}

// ==================== @SpamBot Account Status Detection ====================

const SPAMBOT_DATE_RE = /\d{1,2}\s[a-zA-Z]{3}\s\d{4},\s\d{2}:\d{2}/i;

function isRealSpamBotRestriction(text: string): boolean {
  if (!text) return false;
  if (/good news|no limits are currently applied/i.test(text)) {
    return false;
  }
  return (
    SPAMBOT_DATE_RE.test(text) ||
    text.includes('trigger a harsh response') ||
    text.includes('account was limited')
  );
}

export async function querySpamBotMessage(client: TelegramClient): Promise<string> {
  try {
    await client.sendMessage('spambot', { message: '/start' });
    await new Promise((r) => setTimeout(r, 1200));
    const history = await client.invoke(
      new Api.messages.GetHistory({
        peer: 'spambot',
        offsetId: 0,
        offsetDate: 0,
        addOffset: 0,
        limit: 1,
        maxId: 0,
        minId: 0,
        hash: bigInt(0),
      })
    );
    if ('messages' in history && history.messages.length > 0) {
      const top = history.messages[0];
      if ('message' in top && typeof top.message === 'string') {
        return top.message;
      }
    }
  } catch {
    // ignore spambot query failure
  }
  return '';
}

export async function checkAccountHealth(
  phone: string,
  apiId: number,
  apiHash: string
): Promise<{ status: 1 | 2 | 3; msg: string }> {
  const client = createClientForAccount(phone, apiId, apiHash, 2);
  try {
    await client.connect();
    const ok = await client.checkAuthorization();
    if (!ok) {
      return { status: 3, msg: 'AUTH_KEY_UNREGISTERED' };
    }
    const text = await querySpamBotMessage(client);
    if (SPAMBOT_DATE_RE.test(text) || text.includes('trigger a harsh response')) {
      return { status: 2, msg: text };
    }
    return { status: 1, msg: '' };
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('BAN') || raw.includes('DEACTIVATED')) {
      return { status: 3, msg: raw };
    }
    if (raw.includes('FLOOD') || raw.includes('A wait of')) {
      return { status: 2, msg: raw };
    }
    throw err;
  } finally {
    try {
      await client.disconnect();
    } catch {
      // ignore
    }
  }
}

export function describeAccountStatus(acc: TelegramAccount, lang: Language): string {
  const msg = acc.msg || '';
  if (acc.status === 1) {
    return lang === 'zh'
      ? '账号状态正常，可用于采集、群发与邀请。'
      : 'Account active and ready.';
  }
  if (acc.status === 3) {
    return lang === 'zh'
      ? `账号已封禁或失效 (${msg || 'BANNED'})`
      : `Account banned or revoked (${msg || 'BANNED'})`;
  }
  const waitMatch = msg.match(/(\d+)\s*seconds/i) || msg.match(/FLOOD_WAIT_(\d+)/i);
  if (waitMatch) {
    return lang === 'zh'
      ? `频率受限，约 ${waitMatch[1]} 秒后自动恢复`
      : `Rate limited, available after ${waitMatch[1]}s`;
  }
  const dateMatch = msg.match(SPAMBOT_DATE_RE);
  if (dateMatch) {
    return lang === 'zh'
      ? `账号被限制至 ${dateMatch[0]} UTC`
      : `Account restricted until ${dateMatch[0]} UTC`;
  }
  if (msg.includes('trigger a harsh response')) {
    return lang === 'zh'
      ? '触发反垃圾风控受限，可在 Telegram 向 @SpamBot 申诉'
      : 'Restricted by spam detection. Appeal via @SpamBot.';
  }
  return msg || (lang === 'zh' ? '账号受限' : 'Account restricted');
}

// ==================== Helpers: Group / Invite Link Resolution ====================

async function resolvePrivateInviteChannel(
  client: TelegramClient,
  inviteHash: string
): Promise<Api.InputChannel | Api.InputPeerChat> {
  const checked = await client.invoke(new Api.messages.CheckChatInvite({ hash: inviteHash }));
  let chat: Api.TypeChat;
  if (checked instanceof Api.ChatInviteAlready) {
    chat = checked.chat;
  } else {
    const imported = await client.invoke(new Api.messages.ImportChatInvite({ hash: inviteHash }));
    if (!('chats' in imported) || imported.chats.length === 0) {
      throw new Error('CHANNEL_INVALID');
    }
    chat = imported.chats[0];
  }

  if (chat instanceof Api.Channel && chat.accessHash) {
    return new Api.InputChannel({
      channelId: chat.id,
      accessHash: chat.accessHash,
    });
  }
  return new Api.InputPeerChat({ chatId: chat.id });
}

async function resolveGroupTarget(
  client: TelegramClient,
  rawLink: string,
  onJoinPrivateLog?: () => void
): Promise<string | Api.InputChannel | Api.InputPeerChat> {
  const trimmed = rawLink.trim();
  const privateMatch = trimmed.match(/(?:\+|joinchat\/)([\w-]{12,64})/i);
  if (privateMatch && privateMatch[1]) {
    onJoinPrivateLog?.();
    return resolvePrivateInviteChannel(client, privateMatch[1]);
  }
  const msgLinkMatch = trimmed.match(/t\.me\/([\w_]+)\/\d+/i);
  if (msgLinkMatch && msgLinkMatch[1]) {
    return msgLinkMatch[1];
  }
  const publicMatch = trimmed.match(/t\.me\/([\w_]+)/i);
  if (publicMatch && publicMatch[1]) {
    return publicMatch[1];
  }
  return trimmed.replace(/^@/, '');
}

async function joinAndResolveTargetGroup(
  client: TelegramClient,
  rawLink: string
): Promise<Api.InputChannel | Api.InputPeerChat> {
  const trimmed = rawLink.trim();
  const privateMatch = trimmed.match(/(?:\+|joinchat\/)([\w-]{12,64})/i);
  if (privateMatch && privateMatch[1]) {
    return resolvePrivateInviteChannel(client, privateMatch[1]);
  }
  const handle = trimmed
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/\/.*$/, '')
    .replace(/^@/, '');

  const joined = await client.invoke(new Api.channels.JoinChannel({ channel: handle }));
  if ('chats' in joined && joined.chats.length > 0) {
    const chat = joined.chats[0];
    if (chat instanceof Api.Channel && chat.accessHash) {
      return new Api.InputChannel({
        channelId: chat.id,
        accessHash: chat.accessHash,
      });
    }
    return new Api.InputPeerChat({ chatId: chat.id });
  }
  throw new Error('CHANNEL_INVALID');
}

function statusToTimestamp(status?: Api.TypeUserStatus): number {
  const now = Math.floor(Date.now() / 1000);
  if (!status) return 0;
  if (status instanceof Api.UserStatusOffline && status.wasOnline) {
    return Number(status.wasOnline);
  }
  switch (status.className) {
    case 'UserStatusOnline':
      return now;
    case 'UserStatusRecently':
      return now - 86400 * 3;
    case 'UserStatusLastWeek':
      return now - 86400 * 7;
    case 'UserStatusLastMonth':
      return now - 86400 * 30;
    default:
      return 0;
  }
}

function formatOnlineStatus(status?: Api.TypeUserStatus): string {
  if (!status) return 'last seen a long time ago';
  if (status instanceof Api.UserStatusOffline && status.wasOnline) {
    return `last seen at ${formatUnixDate(Number(status.wasOnline), true)}`;
  }
  switch (status.className) {
    case 'UserStatusOnline':
      return 'online';
    case 'UserStatusRecently':
      return 'last seen recently';
    case 'UserStatusLastWeek':
      return 'last seen within a week';
    case 'UserStatusLastMonth':
      return 'last seen within a month';
    default:
      return 'last seen a long time ago';
  }
}

function extractAdminIds(participants?: Api.TypeChannelParticipant[] | Api.TypeChatParticipant[]): Set<string> {
  const ids = new Set<string>();
  if (!participants) return ids;
  for (const p of participants) {
    if (
      p.className === 'ChannelParticipantCreator' ||
      p.className === 'ChannelParticipantAdmin' ||
      p.className === 'ChatParticipantCreator' ||
      p.className === 'ChatParticipantAdmin'
    ) {
      if ('userId' in p && p.userId !== undefined) {
        ids.add(p.userId.toString());
      }
      if ('promotedBy' in p && p.promotedBy !== undefined) {
        ids.add(p.promotedBy.toString());
      }
    }
  }
  return ids;
}

// ==================== 1. Group Member & Hidden Chatter Scraper ====================

export interface ScrapeMemberFilters {
  scrape_phone: boolean;
  remove_admin: boolean;
  scrape_hidden_member: boolean;
  last_seen_days?: number;
}

export async function runGroupMemberScrape(params: {
  account: TelegramAccount;
  apiId: number;
  apiHash: string;
  groupLink: string;
  targetCount: number;
  filters: ScrapeMemberFilters;
  lang: Language;
  isCancelled: () => boolean;
  onProgress: (p: ScrapeProgress) => void;
  onAccountRestricted: (phone: string, status: 2 | 3, msg: string) => Promise<void>;
}): Promise<void> {
  const {
    account,
    apiId,
    apiHash,
    groupLink,
    targetCount,
    filters,
    lang,
    isCancelled,
    onProgress,
    onAccountRestricted,
  } = params;

  const progress: ScrapeProgress = {
    total: targetCount,
    completed: 0,
    fail: 0,
    data: [],
    group_link: groupLink,
    finish: false,
    detail: '',
    log: [],
  };

  const pushLog = (html: string) => {
    progress.log = [...progress.log, html];
    onProgress({ ...progress, data: [...progress.data], log: [...progress.log] });
  };

  const members: ScrapedMemberItem[] = [];
  const seenIds = new Set<string>();

  const collectUsers = (users: Api.TypeUser[], adminIds: Set<string>) => {
    const nowSec = Math.floor(Date.now() / 1000);
    for (const u of users) {
      if (!(u instanceof Api.User)) continue;
      if (u.bot || !u.username) continue;
      const uid = u.id.toString();
      if (seenIds.has(uid)) continue;
      if (filters.remove_admin && adminIds.has(uid)) continue;

      const ts = statusToTimestamp(u.status);
      if (filters.last_seen_days && filters.last_seen_days > 0) {
        if (!ts || nowSec - ts > filters.last_seen_days * 86400) {
          continue;
        }
      }

      seenIds.add(uid);
      const item: ScrapedMemberItem = {
        id: uid,
        username: `@${u.username}`,
        last_seen: formatOnlineStatus(u.status),
        timestamp: ts,
      };
      if (filters.scrape_phone) {
        item.phone = u.phone ? `+${u.phone.replace(/^\+/, '')}` : '';
      }
      members.push(item);
      if (members.length >= targetCount) break;
    }
    members.sort((a, b) => b.timestamp - a.timestamp);
    progress.data = [...members];
    progress.completed = members.length;
    onProgress({ ...progress, data: [...progress.data], log: [...progress.log] });
  };

  const client = createClientForAccount(account.phone, apiId, apiHash, 3);
  let totalGroupParticipants = 0;
  let participantsHidden = false;

  try {
    pushLog(
      lang === 'zh'
        ? '正在连接 Telegram 数据中心...'
        : 'Connecting to Telegram Data Center...'
    );
    await client.connect();
    pushLog(
      lang === 'zh'
        ? `账号 <span class="blueSpan">${account.phone}</span> 连接成功`
        : `Account <span class="blueSpan">${account.phone}</span> connected`
    );

    const target = await resolveGroupTarget(client, groupLink, () => {
      pushLog(
        lang === 'zh'
          ? `检测到私有群邀请链接，正在自动验证并加入 <span class="blueSpan">${groupLink}</span>...`
          : `Detected private invite link, joining <span class="blueSpan">${groupLink}</span>...`
      );
    });

    if (filters.scrape_hidden_member) {
      // Hidden members mode: iterate backwards through chat message history
      let adminIds = new Set<string>();
      if (filters.remove_admin) {
        try {
          if (target instanceof Api.InputPeerChat) {
            const full = await client.invoke(new Api.messages.GetFullChat({ chatId: target.chatId }));
            if ('participants' in full.fullChat && 'participants' in full.fullChat.participants) {
              adminIds = extractAdminIds(full.fullChat.participants.participants);
            }
          } else {
            const adm = await client.invoke(
              new Api.channels.GetParticipants({
                channel: target,
                filter: new Api.ChannelParticipantsAdmins(),
                offset: 0,
                limit: 100,
                hash: bigInt(0),
              })
            );
            if ('participants' in adm) {
              adminIds = extractAdminIds(adm.participants);
            }
          }
        } catch {
          // Non-fatal if admin list isn't accessible
        }
      }

      let offsetId = 0;
      let pageCount = 0;
      while (members.length < targetCount && offsetId >= 0 && !isCancelled()) {
        const history = await client.invoke(
          new Api.messages.GetHistory({
            peer: target,
            offsetId,
            offsetDate: 0,
            addOffset: 0,
            limit: 100,
            maxId: 0,
            minId: 0,
            hash: bigInt(0),
          })
        );
        if (!('messages' in history) || history.messages.length === 0) {
          break;
        }
        if ('users' in history) {
          collectUsers(history.users, adminIds);
        }
        const lastMsg = history.messages[history.messages.length - 1];
        if (!lastMsg || lastMsg.id === offsetId) break;
        offsetId = lastMsg.id;
        pageCount++;
        pushLog(
          lang === 'zh'
            ? `账号 <span class="blueSpan">${account.phone}</span> 已扫描历史消息第 ${pageCount} 页，累计采集 <span class="greenSpan">${members.length}</span> 人`
            : `Account <span class="blueSpan">${account.phone}</span> scanned history page ${pageCount}, collected <span class="greenSpan">${members.length}</span>`
        );
        if (pageCount % 20 === 0) {
          pruneAccountLocalStorage(account.phone, true);
        }
      }
    } else if (target instanceof Api.InputPeerChat) {
      // Basic small chat
      const full = await client.invoke(new Api.messages.GetFullChat({ chatId: target.chatId }));
      let adminIds = new Set<string>();
      if ('participants' in full.fullChat && 'participants' in full.fullChat.participants) {
        adminIds = extractAdminIds(full.fullChat.participants.participants);
        totalGroupParticipants = full.fullChat.participants.participants.length;
      }
      collectUsers(full.users, adminIds);
    } else {
      // Supergroup / Channel
      const full = await client.invoke(new Api.channels.GetFullChannel({ channel: target }));
      if (full.fullChat instanceof Api.ChannelFull) {
        totalGroupParticipants = full.fullChat.participantsCount || 0;
        participantsHidden = Boolean(full.fullChat.participantsHidden);
        if (!full.fullChat.canViewParticipants) {
          throw new Error(
            lang === 'zh'
              ? '无法查看该频道的成员列表（请输入群组链接，或勾选「采集发言用户」）'
              : 'Cannot view participants of a broadcast channel (use a group link or enable "Scrape Chatting Members")'
          );
        }
      }

      const adminIds = new Set<string>();
      // Bypass 10,000 participant cap on large supergroups via 36-char search queries
      if (targetCount > 4000 && totalGroupParticipants > 10000 && !participantsHidden) {
        const queries = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
        for (const q of queries) {
          if (members.length >= targetCount || isCancelled()) break;
          let offset = 0;
          let emptyStreak = 0;
          while (members.length < targetCount && offset < totalGroupParticipants && !isCancelled()) {
            const res = await client.invoke(
              new Api.channels.GetParticipants({
                channel: target,
                filter: new Api.ChannelParticipantsSearch({ q }),
                offset,
                limit: 100,
                hash: bigInt(0),
              })
            );
            if (!('users' in res) || res.users.length === 0) {
              emptyStreak++;
              if (emptyStreak >= 2) break;
            } else {
              emptyStreak = 0;
              for (const id of extractAdminIds(res.participants)) adminIds.add(id);
              collectUsers(res.users, adminIds);
            }
            offset += 100;
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${account.phone}</span> 搜索 [${q}] ${offset - 100}~${offset}，已获 <span class="greenSpan">${members.length}</span> 人`
                : `Account <span class="blueSpan">${account.phone}</span> search [${q}] ${offset - 100}~${offset}, got <span class="greenSpan">${members.length}</span>`
            );
            pruneAccountLocalStorage(account.phone, true);
          }
        }
      } else {
        let offset = 0;
        let emptyStreak = 0;
        const cap = Math.max(totalGroupParticipants, targetCount);
        while (members.length < targetCount && offset < cap && !isCancelled()) {
          const res = await client.invoke(
            new Api.channels.GetParticipants({
              channel: target,
              filter: new Api.ChannelParticipantsRecent(),
              offset,
              limit: 100,
              hash: bigInt(0),
            })
          );
          if (!('users' in res) || res.users.length === 0) {
            emptyStreak++;
            if (emptyStreak >= 2) break;
          } else {
            emptyStreak = 0;
            for (const id of extractAdminIds(res.participants)) adminIds.add(id);
            collectUsers(res.users, adminIds);
          }
          offset += 100;
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${account.phone}</span> 拉取成员 ${offset - 100}~${offset}，已获 <span class="greenSpan">${members.length}</span> 人`
              : `Account <span class="blueSpan">${account.phone}</span> fetched ${offset - 100}~${offset}, got <span class="greenSpan">${members.length}</span>`
          );
        }
      }
    }

    progress.finish = true;
    progress.fail = Math.max(0, targetCount - members.length);
    if (progress.fail > 0 && !isCancelled()) {
      if (!filters.scrape_hidden_member && participantsHidden) {
        progress.detail =
          lang === 'zh'
            ? '该群隐藏了成员列表！请勾选「采集发言用户」后重试。'
            : 'Group members are hidden! Enable "Scrape Chatting Members" and retry.';
      } else if (filters.last_seen_days) {
        progress.detail =
          lang === 'zh'
            ? '满足活跃时间筛选且设置了用户名的成员数量不足。'
            : 'Fewer active members with public @username than requested.';
      } else if (totalGroupParticipants > 0 && targetCount > totalGroupParticipants) {
        progress.detail =
          lang === 'zh' ? '群总人数少于设定的采集数量。' : 'Group has fewer total members than requested.';
      } else {
        progress.detail =
          lang === 'zh'
            ? '部分群成员未设置公开 @username 或为机器人，已自动过滤。'
            : 'Members without a public @username or bots were filtered out.';
      }
    }

    const tailNote = progress.detail ? ` <span class="redSpan">(${progress.detail})</span>` : '';
    pushLog(
      lang === 'zh'
        ? `采集完成！共从 <span class="blueSpan">${groupLink}</span> 获取 <span class="greenSpan">${members.length}</span> 个有效用户名。${tailNote}`
        : `Scraping completed! Got <span class="greenSpan">${members.length}</span> valid usernames from <span class="blueSpan">${groupLink}</span>.${tailNote}`
    );
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err);
    if (
      raw.includes('PEER_FLOOD') ||
      raw.includes('USER_DEACTIVATED_BAN') ||
      raw.includes('FLOOD_WAIT') ||
      raw.includes('A wait of')
    ) {
      let detail = raw;
      if (raw.includes('PEER_FLOOD')) {
        const sb = await querySpamBotMessage(client);
        if (sb) detail = sb;
      }
      await onAccountRestricted(account.phone, raw.includes('BAN') ? 3 : 2, detail);
    }
    const friendly = translateTelegramError(raw, lang);
    progress.finish = true;
    pushLog(
      lang === 'zh'
        ? `<span class="redSpan">采集异常中止：${friendly}</span>`
        : `<span class="redSpan">Scrape aborted: ${friendly}</span>`
    );
    throw new Error(friendly);
  } finally {
    pruneAccountLocalStorage(account.phone, true);
    try {
      await client.disconnect();
    } catch {
      // ignore
    }
  }
}

// ==================== 2. GPS Nearby Scraper ====================

export async function runNearbyScrape(params: {
  account: TelegramAccount;
  apiId: number;
  apiHash: string;
  geoInput: string;
  includeGroups: boolean;
  includeUsers: boolean;
  lang: Language;
  onProgress: (p: ScrapeProgress) => void;
}): Promise<void> {
  const { account, apiId, apiHash, geoInput, includeGroups, includeUsers, lang, onProgress } = params;
  const parts = geoInput.split(',').map((s) => parseFloat(s.trim()));
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    throw new Error(lang === 'zh' ? '经纬度格式错误，示例：42.86, -100.57' : 'Invalid coordinates, e.g. 42.86, -100.57');
  }

  const progress: ScrapeProgress = {
    total: 100,
    completed: 0,
    fail: 0,
    data: [],
    group_link: `gps_${parts[0]}_${parts[1]}`,
    finish: false,
    log: [],
  };

  const pushLog = (html: string) => {
    progress.log = [...progress.log, html];
    onProgress({ ...progress, data: [...progress.data], log: [...progress.log] });
  };

  const client = createClientForAccount(account.phone, apiId, apiHash, 3);
  try {
    pushLog(lang === 'zh' ? '正在连接 Telegram...' : 'Connecting to Telegram...');
    await client.connect();
    pushLog(
      lang === 'zh'
        ? `使用账号 <span class="blueSpan">${account.phone}</span> 搜索坐标 (${parts[0]}, ${parts[1]})...`
        : `Querying GPS (${parts[0]}, ${parts[1]}) via <span class="blueSpan">${account.phone}</span>...`
    );

    const located = await client.invoke(
      new Api.contacts.GetLocated({
        geoPoint: new Api.InputGeoPoint({
          lat: parts[0],
          long: parts[1],
          accuracyRadius: 100,
        }),
      })
    );

    const groups: ScrapedNearbyItem[] = [];
    const users: ScrapedNearbyItem[] = [];

    if (includeGroups && 'chats' in located) {
      for (const c of located.chats) {
        if ('username' in c && c.username) {
          groups.push({
            username: `https://t.me/${c.username}`,
            type: 'group',
            title: 'title' in c ? c.title : '',
          });
        }
      }
    }
    if (includeUsers && 'users' in located) {
      for (const u of located.users) {
        if (u instanceof Api.User && u.username) {
          users.push({
            username: `@${u.username}`,
            type: 'user',
            title: [u.firstName, u.lastName].filter(Boolean).join(' '),
          });
        }
      }
    }

    const combined = [...groups, ...users];
    progress.data = combined;
    progress.total = combined.length || 1;
    progress.completed = combined.length;
    progress.finish = true;
    pushLog(
      lang === 'zh'
        ? `附近搜索完成：共发现 <span class="greenSpan">${groups.length}</span> 个公开群组，<span class="greenSpan">${users.length}</span> 个公开用户。`
        : `Nearby search finished: found <span class="greenSpan">${groups.length}</span> groups and <span class="greenSpan">${users.length}</span> users.`
    );
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err);
    const friendly = translateTelegramError(raw, lang);
    progress.finish = true;
    pushLog(`<span class="redSpan">${friendly}</span>`);
    throw new Error(friendly);
  } finally {
    try {
      await client.disconnect();
    } catch {
      // ignore
    }
  }
}

// ==================== 3. Keyword Group/Channel Link Scraper ====================

export async function runKeywordLinkScrape(params: {
  keywords: string[];
  targetCount: number;
  isGroup: boolean;
  googleKeys: GoogleSearchKey[];
  lang: Language;
  isCancelled: () => boolean;
  onProgress: (p: ScrapeProgress) => void;
}): Promise<void> {
  const { keywords, targetCount, isGroup, googleKeys, lang, isCancelled, onProgress } = params;
  if (googleKeys.length === 0) {
    throw new Error(
      lang === 'zh'
        ? '请先在右上角「API 配置」中填入 Google Custom Search API Key 与 CX ID'
        : 'Please configure a Google Custom Search API Key & CX ID in API Config first'
    );
  }

  const progress: ScrapeProgress = {
    total: Math.min(targetCount, keywords.length * 100),
    completed: 0,
    fail: 0,
    data: [],
    group_link: 'keyword_links',
    finish: false,
    log: [],
  };

  const pushLog = (html: string) => {
    progress.log = [...progress.log, html];
    onProgress({ ...progress, data: [...progress.data], log: [...progress.log] });
  };

  const suffix = isGroup ? ' site:t.me group' : ' site:t.me channel';
  const collected: ScrapedKeywordItem[] = [];
  const seenLinks = new Set<string>();

  pushLog(
    lang === 'zh'
      ? '开始通过关键词检索 Telegram 群组/频道链接...'
      : 'Starting keyword search for Telegram links...'
  );

  for (let ki = 0; ki < keywords.length; ki++) {
    if (isCancelled() || collected.length >= targetCount) break;
    const kw = keywords[ki];
    const keyPair = googleKeys[ki % googleKeys.length];
    pushLog(
      lang === 'zh'
        ? `正在搜索关键词：<span class="blueSpan">${kw}</span>`
        : `Searching keyword: <span class="blueSpan">${kw}</span>`
    );

    const beforeCount = collected.length;
    for (let start = 1; start <= 91; start += 10) {
      if (isCancelled() || collected.length >= targetCount) break;
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
        keyPair.key
      )}&cx=${encodeURIComponent(keyPair.cx)}&q=${encodeURIComponent(kw + suffix)}&start=${start}&num=10`;

      const resp = await fetch(url);
      const json = await resp.json();
      if (json.error) {
        pushLog(`<span class="redSpan">Google API: ${json.error.message || 'Error'}</span>`);
        break;
      }
      if (!Array.isArray(json.items) || json.items.length === 0) break;

      for (const item of json.items) {
        if (typeof item.link !== 'string') continue;
        const m = item.link.match(/https?:\/\/t\.me\/(?:s\/)?([a-zA-Z0-9_]{4,})/i);
        if (!m) continue;
        const normalized = `https://t.me/${m[1]}`;
        if (seenLinks.has(normalized.toLowerCase())) continue;
        seenLinks.add(normalized.toLowerCase());

        const meta = item.pagemap?.metatags?.[0] || {};
        collected.push({
          link: normalized,
          title: (meta['og:title'] || item.title || '').replace(/,/g, ' '),
          desc: (meta['og:description'] || item.snippet || '').replace(/[\r\n,]+/g, ' '),
        });
        if (collected.length >= targetCount) break;
      }

      progress.data = [...collected];
      progress.completed = collected.length;
      onProgress({ ...progress, data: [...progress.data], log: [...progress.log] });
      await new Promise((r) => setTimeout(r, 800));
    }

    pushLog(
      lang === 'zh'
        ? `关键词 <span class="blueSpan">${kw}</span> 搜索完毕，新增去重链接 <span class="greenSpan">${collected.length - beforeCount}</span> 条`
        : `Keyword <span class="blueSpan">${kw}</span> done, added <span class="greenSpan">${collected.length - beforeCount}</span> unique links`
    );
  }

  progress.finish = true;
  pushLog(
    lang === 'zh'
      ? `关键词采集完成，共获取 <span class="greenSpan">${collected.length}</span> 条链接。`
      : `Keyword scraping completed with <span class="greenSpan">${collected.length}</span> links.`
  );
}

// ==================== 4. Multi-Account Round-Robin Bulk Message ====================

function randomClientId() {
  let hex = '';
  for (let i = 0; i < 6; i++) {
    hex += Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0');
  }
  return bigInt(hex, 16);
}

async function sendToPhoneContact(
  client: TelegramClient,
  rawPhone: string,
  message: string
): Promise<boolean> {
  const cleanPhone = rawPhone.replace(/[\s()-]/g, '');
  const imported = await client.invoke(
    new Api.contacts.ImportContacts({
      contacts: [
        new Api.InputPhoneContact({
          clientId: randomClientId(),
          phone: cleanPhone,
          firstName: cleanPhone,
          lastName: '',
        }),
      ],
    })
  );
  if (!imported.imported || imported.imported.length === 0) {
    return false;
  }
  const userId = imported.imported[0].userId;
  await client.sendMessage(userId, { message });
  return true;
}

async function sendToGroupLink(
  client: TelegramClient,
  groupLink: string,
  message: string
): Promise<void> {
  const peer = await joinAndResolveTargetGroup(client, groupLink);
  await client.sendMessage(peer, { message });
}

export async function runMultiAccountBulkMessage(params: {
  targets: string[];
  message: string;
  waitMin: number;
  waitMax: number;
  accounts: TelegramAccount[];
  apiId: number;
  apiHash: string;
  lang: Language;
  isCancelled: () => boolean;
  onProgress: (p: TaskProgress) => void;
  onAccountRestricted: (phone: string, status: 2 | 3, msg: string) => Promise<void>;
}): Promise<void> {
  const {
    targets,
    message,
    waitMin,
    waitMax,
    accounts,
    apiId,
    apiHash,
    lang,
    isCancelled,
    onProgress,
    onAccountRestricted,
  } = params;

  const progress: TaskProgress = {
    total: targets.length,
    completed: 0,
    fail: 0,
    await: targets.length,
    finish: false,
    log: [],
  };

  const pushLog = (html: string) => {
    progress.log = [...progress.log, html];
    onProgress({ ...progress, log: [...progress.log] });
  };

  const activePool = [...accounts];
  const perAccountCap = Math.min(40, Math.ceil(targets.length / Math.max(1, activePool.length)));
  const batches: TelegramAccount[][] = [];
  for (let i = 0; i < activePool.length; i += 10) {
    batches.push(activePool.slice(i, i + 10));
  }

  let cursor = 0;

  for (let bi = 0; bi < batches.length; bi++) {
    if (cursor >= targets.length || isCancelled()) break;
    const batchAccounts = [...batches[bi]];
    const batchClients = batchAccounts.map((acc) => ({
      acc,
      client: createClientForAccount(acc.phone, apiId, apiHash, 2),
      sentCount: 0,
      softFloodStreak: 0,
    }));

    while (cursor < targets.length && !isCancelled()) {
      if (activePool.length === 0) {
        pushLog(
          lang === 'zh'
            ? '<span class="redSpan">所有选定账号均已受限或不可用，群发提前结束。</span>'
            : '<span class="redSpan">All selected accounts became restricted; stopping task.</span>'
        );
        break;
      }
      if (batchClients.length === 0) {
        if (bi === batches.length - 1 && activePool.length > 0 && cursor < targets.length) {
          batches.push([...activePool]);
        }
        break;
      }

      const slotIdx = cursor % batchClients.length;
      const slot = batchClients[slotIdx];
      const rawTarget = targets[cursor].trim();

      const randDelay =
        Math.floor(Math.random() * Math.max(1, waitMax - waitMin + 1)) + waitMin;
      const effectiveWait = Math.max(
        batchClients.length > 10 ? 2 : 4,
        Math.floor(randDelay / batchClients.length)
      );

      pushLog(
        lang === 'zh'
          ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 等待 ${effectiveWait}s 后向 <span class="blueSpan">${rawTarget}</span> 发送...`
          : `Account <span class="blueSpan">${slot.acc.phone}</span> waiting ${effectiveWait}s before messaging <span class="blueSpan">${rawTarget}</span>...`
      );

      await new Promise((r) => setTimeout(r, effectiveWait * 1000));
      if (isCancelled()) break;

      try {
        if (!slot.client.connected) {
          await slot.client.connect();
        }

        if (/^\+\d{7,15}$/.test(rawTarget.replace(/[\s()-]/g, ''))) {
          const ok = await sendToPhoneContact(slot.client, rawTarget, message);
          if (!ok) {
            progress.fail += 1;
            pushLog(
              lang === 'zh'
                ? `<span class="redSpan">手机号 ${rawTarget} 未注册 Telegram 或禁止通过手机号被添加</span>`
                : `<span class="redSpan">Phone ${rawTarget} not registered on Telegram or hidden</span>`
            );
          } else {
            progress.completed += 1;
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> <span class="greenSpan">${rawTarget} 发送成功</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> -> <span class="greenSpan">${rawTarget} sent</span>`
            );
          }
        } else if (/^(?:https?:\/\/)?t\.me\//i.test(rawTarget)) {
          await sendToGroupLink(slot.client, rawTarget, message);
          progress.completed += 1;
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> 群组 <span class="greenSpan">${rawTarget} 发送成功</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> -> Group <span class="greenSpan">${rawTarget} sent</span>`
          );
        } else {
          const handle = rawTarget.startsWith('@') ? rawTarget : `@${rawTarget}`;
          await slot.client.sendMessage(handle, { message });
          progress.completed += 1;
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> <span class="greenSpan">${handle} 发送成功</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> -> <span class="greenSpan">${handle} sent</span>`
          );
        }

        slot.softFloodStreak = 0;
        slot.sentCount += 1;
        if (slot.sentCount >= perAccountCap) {
          batchClients.splice(slotIdx, 1);
        }
      } catch (err: unknown) {
        const raw = err instanceof Error ? err.message : String(err);
        progress.fail += 1;

        if (raw.includes('USER_DEACTIVATED') || raw.includes('AUTH_KEY_UNREGISTERED') || raw.includes('SESSION_REVOKED')) {
          await onAccountRestricted(slot.acc.phone, 3, raw);
          batchClients.splice(slotIdx, 1);
          const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
          if (poolIdx >= 0) activePool.splice(poolIdx, 1);
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">失败：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">failed: ${friendly}</span>`
          );
        } else if (raw.includes('FLOOD_WAIT') || raw.includes('A wait of')) {
          await onAccountRestricted(slot.acc.phone, 2, raw);
          batchClients.splice(slotIdx, 1);
          const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
          if (poolIdx >= 0) activePool.splice(poolIdx, 1);
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">触发频率冷却：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">${friendly}</span>`
          );
        } else if (raw.includes('PEER_FLOOD')) {
          const sb = await querySpamBotMessage(slot.client);
          if (isRealSpamBotRestriction(sb)) {
            await onAccountRestricted(slot.acc.phone, 2, sb);
            batchClients.splice(slotIdx, 1);
            const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
            if (poolIdx >= 0) activePool.splice(poolIdx, 1);
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">已被官方全局限流 (@SpamBot 确认受限)，移出队列</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">confirmed restricted by @SpamBot, removed from pool</span>`
            );
          } else {
            slot.softFloodStreak += 1;
            if (slot.softFloodStreak >= 3) {
              await onAccountRestricted(
                slot.acc.phone,
                2,
                lang === 'zh'
                  ? '连续 3 次触发 PEER_FLOOD（当前时段陌生人私信隐形上限），建议休息几小时后点刷新恢复'
                  : '3 consecutive PEER_FLOODs (temporary DM cap); cool down and refresh status later'
              );
              batchClients.splice(slotIdx, 1);
              const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
              if (poolIdx >= 0) activePool.splice(poolIdx, 1);
              pushLog(
                lang === 'zh'
                  ? `账号 <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">连续 3 次触发软拦截，已达当前时段上限，暂停本轮发送</span>`
                  : `Account <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">hit 3 consecutive soft floods; paused for safety</span>`
              );
            } else {
              pushLog(
                lang === 'zh'
                  ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">单次软拦截 (PEER_FLOOD ${slot.softFloodStreak}/3)</span>，经 @SpamBot 核验账号正常，自动跳过该目标继续...`
                  : `Account <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">transient PEER_FLOOD (${slot.softFloodStreak}/3)</span>, @SpamBot healthy, skipping target...`
              );
            }
          }
        } else {
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">发送失败：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> -> ${rawTarget} <span class="redSpan">failed: ${friendly}</span>`
          );
        }
      } finally {
        try {
          await slot.client.disconnect();
        } catch {
          // ignore
        }
      }

      cursor += 1;
      progress.await = Math.max(0, targets.length - cursor);
      onProgress({ ...progress, log: [...progress.log] });
    }
  }

  progress.finish = true;
  pushLog(
    lang === 'zh'
      ? `群发任务结束！成功：<span class="greenSpan">${progress.completed}</span>，失败：<span class="redSpan">${progress.fail}</span>`
      : `Bulk messaging finished! Completed: <span class="greenSpan">${progress.completed}</span>, Failed: <span class="redSpan">${progress.fail}</span>`
  );
}

// ==================== 5. Multi-Account Round-Robin Bulk Invite ====================

export async function runMultiAccountBulkInvite(params: {
  usernames: string[];
  groupLink: string;
  waitMin: number;
  waitMax: number;
  accounts: TelegramAccount[];
  apiId: number;
  apiHash: string;
  lang: Language;
  isCancelled: () => boolean;
  onProgress: (p: TaskProgress) => void;
  onAccountRestricted: (phone: string, status: 2 | 3, msg: string) => Promise<void>;
}): Promise<void> {
  const {
    usernames,
    groupLink,
    waitMin,
    waitMax,
    accounts,
    apiId,
    apiHash,
    lang,
    isCancelled,
    onProgress,
    onAccountRestricted,
  } = params;

  const progress: TaskProgress = {
    total: usernames.length,
    completed: 0,
    fail: 0,
    await: usernames.length,
    finish: false,
    log: [],
  };

  const pushLog = (html: string) => {
    progress.log = [...progress.log, html];
    onProgress({ ...progress, log: [...progress.log] });
  };

  const activePool = [...accounts];
  const perAccountCap = Math.min(40, Math.ceil(usernames.length / Math.max(1, activePool.length)));
  const batches: TelegramAccount[][] = [];
  for (let i = 0; i < activePool.length; i += 10) {
    batches.push(activePool.slice(i, i + 10));
  }

  let cursor = 0;

  for (let bi = 0; bi < batches.length; bi++) {
    if (cursor >= usernames.length || isCancelled()) break;
    const batchClients = batches[bi].map((acc) => ({
      acc,
      client: createClientForAccount(acc.phone, apiId, apiHash, 2),
      invitedCount: 0,
      softFloodStreak: 0,
      silentDropStreak: 0,
    }));

    while (cursor < usernames.length && !isCancelled()) {
      if (activePool.length === 0) {
        pushLog(
          lang === 'zh'
            ? '<span class="redSpan">所有选定账号均已受限或不可用，邀请提前结束。</span>'
            : '<span class="redSpan">All selected accounts became restricted; stopping task.</span>'
        );
        break;
      }
      if (batchClients.length === 0) {
        if (bi === batches.length - 1 && activePool.length > 0 && cursor < usernames.length) {
          batches.push([...activePool]);
        }
        break;
      }

      const slotIdx = cursor % batchClients.length;
      const slot = batchClients[slotIdx];
      const rawUser = usernames[cursor].trim();
      const handle = rawUser.startsWith('@') ? rawUser : `@${rawUser}`;

      const randDelay =
        Math.floor(Math.random() * Math.max(1, waitMax - waitMin + 1)) + waitMin;
      const effectiveWait = Math.max(
        batchClients.length > 10 ? 2 : 4,
        Math.floor(randDelay / batchClients.length)
      );

      pushLog(
        lang === 'zh'
          ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 等待 ${effectiveWait}s 后邀请 <span class="blueSpan">${handle}</span>...`
          : `Account <span class="blueSpan">${slot.acc.phone}</span> waiting ${effectiveWait}s before inviting <span class="blueSpan">${handle}</span>...`
      );

      await new Promise((r) => setTimeout(r, effectiveWait * 1000));
      if (isCancelled()) break;

      try {
        if (!slot.client.connected) {
          await slot.client.connect();
        }
        const targetGroup = await joinAndResolveTargetGroup(slot.client, groupLink);

        let inviteRes: Api.messages.TypeInvitedUsers;
        if (targetGroup instanceof Api.InputPeerChat) {
          inviteRes = await slot.client.invoke(
            new Api.messages.AddChatUser({
              chatId: targetGroup.chatId,
              userId: handle,
              fwdLimit: 50,
            })
          );
        } else {
          inviteRes = await slot.client.invoke(
            new Api.channels.InviteToChannel({
              channel: targetGroup,
              users: [handle],
            })
          );
        }

        // Layer 181+ True Invite Verification:
        // 1) Check missingInvitees (Telegram no longer throws USER_PRIVACY_RESTRICTED; it returns 200 OK with missingInvitees!)
        const missing =
          inviteRes && 'missingInvitees' in inviteRes ? inviteRes.missingInvitees : [];

        if (missing && missing.length > 0) {
          const mi = missing[0];
          let privacyReason =
            lang === 'zh'
              ? '对方开启了隐私设置，禁止陌生人直接拉入群组'
              : "User's privacy settings block group invites from non-contacts";
          if (mi.premiumRequiredForPm) {
            privacyReason =
              lang === 'zh'
                ? '对方开启严格隐私限制（禁止拉群，且仅限 TG 会员私信）'
                : 'User blocks group invites and requires Telegram Premium for DMs';
          } else if (mi.premiumWouldAllowInvite) {
            privacyReason =
              lang === 'zh'
                ? '对方隐私设置禁止普通陌生人拉群（仅联系人或 TG 会员可拉）'
                : 'User only allows contacts or Telegram Premium users to invite them';
          }
          progress.fail += 1;
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">未进群：${privacyReason}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> invite ${handle} <span class="redSpan">skipped: ${privacyReason}</span>`
          );
        } else {
          // 2) Secondary membership verification via GetParticipant to catch Telegram silent drops & already-in-group users
          let verifyState: 'added' | 'already_in' | 'not_in_group' = 'added';

          if (targetGroup instanceof Api.InputChannel) {
            try {
              const partRes = await slot.client.invoke(
                new Api.channels.GetParticipant({
                  channel: targetGroup,
                  participant: handle,
                })
              );
              const p = partRes.participant;
              const nowSec = Math.floor(Date.now() / 1000);
              if ('date' in p && typeof p.date === 'number' && nowSec - p.date > 180) {
                verifyState = 'already_in';
              }
            } catch (verifyErr: unknown) {
              const vMsg = verifyErr instanceof Error ? verifyErr.message : String(verifyErr);
              if (vMsg.includes('USER_NOT_PARTICIPANT')) {
                verifyState = 'not_in_group';
              }
            }
          } else if ('updates' in inviteRes) {
            const upd = inviteRes.updates;
            if (upd instanceof Api.Updates && upd.updates.length === 0) {
              verifyState = 'not_in_group';
            }
          }

          if (verifyState === 'already_in') {
            progress.fail += 1;
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">未计入：该用户原本就已在目标群组中</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> invite ${handle} <span class="redSpan">skipped: user was already in the group</span>`
            );
          } else if (verifyState === 'not_in_group') {
            progress.fail += 1;
            slot.silentDropStreak += 1;
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">假成功拦截：接口未报错但群内无此人（被官方静默吞包或群内反垃圾秒踢）</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> invite ${handle} <span class="redSpan">silently dropped by Telegram (not found in group)</span>`
            );
            if (slot.silentDropStreak >= 3) {
              pushLog(
                lang === 'zh'
                  ? `<span class="redSpan">提示：账号 ${slot.acc.phone} 连续 3 次出现静默吞包（未实际进群），该号当前拉人权重已触底，自动切号/暂停本轮拉人以保号。</span>`
                  : `<span class="redSpan">Notice: ${slot.acc.phone} had 3 consecutive silent drops; pausing this account for safety.</span>`
              );
              batchClients.splice(slotIdx, 1);
              const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
              if (poolIdx >= 0) activePool.splice(poolIdx, 1);
            }
          } else {
            progress.completed += 1;
            slot.softFloodStreak = 0;
            slot.silentDropStreak = 0;
            slot.invitedCount += 1;
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> <span class="greenSpan">已成功拉入并核验在群：${handle}</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> <span class="greenSpan">invited & verified in group: ${handle}</span>`
            );
            if (slot.invitedCount >= perAccountCap) {
              batchClients.splice(slotIdx, 1);
            }
          }
        }
      } catch (err: unknown) {
        const raw = err instanceof Error ? err.message : String(err);
        progress.fail += 1;

        if (raw.includes('USER_DEACTIVATED') || raw.includes('AUTH_KEY_UNREGISTERED') || raw.includes('SESSION_REVOKED')) {
          await onAccountRestricted(slot.acc.phone, 3, raw);
          batchClients.splice(slotIdx, 1);
          const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
          if (poolIdx >= 0) activePool.splice(poolIdx, 1);
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">失败：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> failed to invite ${handle}: <span class="redSpan">${friendly}</span>`
          );
        } else if (raw.includes('FLOOD_WAIT') || raw.includes('A wait of')) {
          await onAccountRestricted(slot.acc.phone, 2, raw);
          batchClients.splice(slotIdx, 1);
          const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
          if (poolIdx >= 0) activePool.splice(poolIdx, 1);
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">触发频率冷却：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> invite ${handle} <span class="redSpan">${friendly}</span>`
          );
        } else if (raw.includes('PEER_FLOOD')) {
          const sb = await querySpamBotMessage(slot.client);
          if (isRealSpamBotRestriction(sb)) {
            await onAccountRestricted(slot.acc.phone, 2, sb);
            batchClients.splice(slotIdx, 1);
            const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
            if (poolIdx >= 0) activePool.splice(poolIdx, 1);
            pushLog(
              lang === 'zh'
                ? `账号 <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">已被官方全局限流 (@SpamBot 确认受限)，移出队列</span>`
                : `Account <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">confirmed restricted by @SpamBot, removed from pool</span>`
            );
          } else {
            slot.softFloodStreak += 1;
            if (slot.softFloodStreak >= 3) {
              await onAccountRestricted(
                slot.acc.phone,
                2,
                lang === 'zh'
                  ? '连续 3 次触发 PEER_FLOOD（当前时段拉人隐形上限），建议休息几小时后点刷新恢复'
                  : '3 consecutive PEER_FLOODs (temporary invite cap); cool down and refresh status later'
              );
              batchClients.splice(slotIdx, 1);
              const poolIdx = activePool.findIndex((a) => a.phone === slot.acc.phone);
              if (poolIdx >= 0) activePool.splice(poolIdx, 1);
              pushLog(
                lang === 'zh'
                  ? `账号 <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">连续 3 次触发软拦截，已达当前时段上限，暂停本轮邀请</span>`
                  : `Account <span class="blueSpan">${slot.acc.phone}</span> <span class="redSpan">hit 3 consecutive soft floods; paused for safety</span>`
              );
            } else {
              pushLog(
                lang === 'zh'
                  ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">单次软拦截 (PEER_FLOOD ${slot.softFloodStreak}/3)</span>，经 @SpamBot 核验账号正常，自动跳过该目标继续...`
                  : `Account <span class="blueSpan">${slot.acc.phone}</span> invite ${handle} <span class="redSpan">transient PEER_FLOOD (${slot.softFloodStreak}/3)</span>, @SpamBot healthy, skipping target...`
              );
            }
          }
        } else {
          const friendly = translateTelegramError(raw, lang);
          pushLog(
            lang === 'zh'
              ? `账号 <span class="blueSpan">${slot.acc.phone}</span> 邀请 ${handle} <span class="redSpan">失败：${friendly}</span>`
              : `Account <span class="blueSpan">${slot.acc.phone}</span> failed to invite ${handle}: <span class="redSpan">${friendly}</span>`
          );
        }
      } finally {
        try {
          await slot.client.disconnect();
        } catch {
          // ignore
        }
      }

      cursor += 1;
      progress.await = Math.max(0, usernames.length - cursor);
      onProgress({ ...progress, log: [...progress.log] });
    }
  }

  progress.finish = true;
  pushLog(
    lang === 'zh'
      ? `批量邀请任务结束！成功：<span class="greenSpan">${progress.completed}</span>，失败：<span class="redSpan">${progress.fail}</span>`
      : `Bulk invite finished! Completed: <span class="greenSpan">${progress.completed}</span>, Failed: <span class="redSpan">${progress.fail}</span>`
  );
}
