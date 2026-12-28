import type { Language } from './types.ts';

export const TRANSLATIONS = {
  zh: {
    brand: 'TGPlus 本地专业版',
    localBadge: '纯本地 · 无限制',
    openWindow: '独立窗口运行',
    apiSettings: 'API 配置',
    tabScraper: '采集',
    tabMessage: '群发消息',
    tabInvite: '批量邀请',
    tabAccounts: '账号管理',
    tabDashboard: '看板',
    // Settings Modal
    settingsTitle: 'Telegram API 与搜索配置（纯本地保存）',
    apiIdLabel: 'Telegram API ID',
    apiHashLabel: 'Telegram API Hash',
    apiGuide: '前往 my.telegram.org -> API development tools 免费申请自己的 api_id 与 api_hash。所有凭证仅保存在您的浏览器本地，绝不外传。',
    googleKeysLabel: 'Google Custom Search 密钥（可选，用于关键词搜群链接）',
    googleKeysPlaceholder: '每行一组，格式：API_KEY,CX_ID',
    saveBtn: '保存配置',
    cancelBtn: '取消',
    confirmBtn: '确定',
    savedSuccess: '配置已保存！',
    missingApiTip: '请先点击右上角「API 配置」填写您的 Telegram API ID 和 API Hash！',
    // Accounts Tab
    accountsManage: '账号管理',
    addNewAccounts: '添加新账号',
    backToList: '返回列表',
    colIndex: '#',
    colAccount: '账号 / 手机号',
    colStatus: '状态',
    colLastUsed: '最后更新',
    colOperation: '操作',
    statusAvailable: '账号可用',
    statusRestricted: '账号受限',
    statusBanned: '账号被封',
    statusAvailableTip: '账号状态正常，可用于采集、群发与邀请。',
    statusBannedTip: '该账号已被 Telegram 封禁，建议移除。',
    statusWaitTip: '触发频率限制，需等待 {seconds} 秒后自动恢复。',
    statusRestrictedUntil: '账号受限至 ',
    statusSpamTip: '账号触发官方反垃圾风控受限，可通过 @SpamBot 申诉。',
    noAccounts: '暂无已登录账号，请点击',
    noAccountsSuffix: '开始使用全部功能！',
    clearUnable: '清理所有受限 & 被封账号',
    clearUnableConfirm: '确定要清理所有受限和已封禁的账号吗？该操作不可撤销。',
    deleteConfirm: '确定要删除账号 {phone} 吗？本地会话密钥将被一并清除。',
    accountsLoginTab: '手机号验证码登录',
    sessionUploadTab: '协议号文件本地导入',
    phonePlaceholder: '请输入手机号（不含区号）',
    sendCodeBtn: '发送验证码',
    codePlaceholder: '输入验证码',
    loginBtn: '登录',
    twoFaTitle: '两步验证密码 (2FA)',
    twoFaPlaceholder: '请输入该账号的二级密码',
    codeSentTip: '验证码已通过 Telegram 官方发送至您已登录的其他设备或短信，请查收后输入。',
    uploadBoxTitle: '拖拽协议号文件到此处，或点击选择文件（100% 浏览器本地解析，不上传任何服务器）',
    uploadBoxSub: '支持 Telethon / Pyrogram (.session) 二进制文件、StringSession (.txt) 及 (.json)，可一次多选批量导入',
    uploadingProgress: '正在本地解析并验证登录... 已成功导入 {count} 个账号',
    stopUploadBtn: '停止导入',
    exportSessionTip: '复制 StringSession',
    copiedSuccess: '已复制到剪贴板！',
    exportSuccess: 'CSV 导出成功！',
    refreshStatusTip: '通过 @SpamBot 检测状态',
    deleteAccountTip: '删除账号',
    // Scraper Tab
    subTabMember: '采集群成员',
    subTabKeyword: '关键词搜群链接',
    subTabLocation: 'GPS 附近采集',
    groupLinkLabel: '群组链接',
    groupLinkPlaceholder: '例如：https://t.me/telegram 或私有群邀请链接 https://t.me/+xxxxxx',
    optionalFilter: '筛选条件',
    activeAll: '不限活跃时间',
    active24h: '24小时内活跃',
    active7d: '7天内活跃',
    scrapePhone: '采集电话号码（仅公开可见时返回）',
    removeAdmin: '过滤管理员',
    scrapeHidden: '采集发言用户（突破隐藏群成员限制）',
    scrapeCountLabel: '设置采集的用户数量',
    startScrapeBtn: '开始采集',
    gpsLabel: 'GPS 经纬度坐标（纬度, 经度）',
    gpsPlaceholder: '请输入纬度和经度，英文逗号分隔，例如：42.86, -100.57',
    scrapeNearbyGroup: '采集附近群组',
    scrapeNearbyUser: '采集附近用户',
    keywordsLabel: '输入搜索关键词（每行一个，单次最多 5 个）',
    keywordsPlaceholder: '每行输入一个关键词，最多 5 个',
    radioScrapeGroup: '搜索群组链接',
    radioScrapeChannel: '搜索频道链接',
    linkCountLabel: '期望采集链接数量',
    // Bulk Message Tab
    msgTargetsLabel: '用户名 / 手机号 / 群组链接（每行一个）',
    getUsernamesNow: '去采集用户名',
    msgTargetsPlaceholder: '每行输入一个目标，支持混合输入：\n@username（用户名）\n+8613800138000（带国际区号手机号）\nhttps://t.me/groupname（公开或私有群链接）',
    msgContentLabel: '群发消息内容',
    msgContentPlaceholder: '请输入要发送的消息正文...',
    msgIntervalLabel: '单账号发送随机间隔（秒）',
    startMessageBtn: '开始群发',
    // Bulk Invite Tab
    inviteGroupLabel: '目标群组 / 频道链接',
    inviteGroupPlaceholder: '例如：https://t.me/your_group 或 https://t.me/+xxxxxx',
    inviteUsersLabel: '待邀请用户名列表（每行一个）',
    inviteUsersPlaceholder: '每行一个用户名，例如：\n@user1\n@user2',
    inviteIntervalLabel: '单账号邀请随机间隔（秒）',
    startInviteBtn: '开始批量邀请',
    // Account Selector Modal
    selectAccountsTitle: '选择参与执行的可用账号',
    selectedCount: '已选择 {count} 个账号（多账号将自动分组轮询并平摊等待间隔）',
    runNowBtn: '立即运行',
    // Dashboard Tab
    dashScrapeTitle: '采集任务',
    dashMessageTitle: '群发消息任务',
    dashInviteTitle: '批量邀请任务',
    statTotal: '总数',
    statScraped: '已采集',
    statCompleted: '已完成',
    statAwaiting: '等待中',
    statFailed: '失败',
    scrapeLogLabel: '采集日志：',
    messageLogLabel: '群发日志：',
    inviteLogLabel: '邀请日志：',
    doNotCloseTip: '运行期间请勿关闭当前窗口（建议点击右上角「独立窗口运行」防误关）',
    stopTaskBtn: '停止任务',
    exportCsvBtn: '导出 CSV',
    copyBtn: '复制结果',
    toMessageBtn: '一键去群发',
    runningDisableTip: '当前已有任务正在运行，请先前往「看板」停止后再启动新任务。',
  },
  en: {
    brand: 'TGPlus Local Pro',
    localBadge: '100% Local · Unlimited',
    openWindow: 'Detach Window',
    apiSettings: 'API Config',
    tabScraper: 'Scraper',
    tabMessage: 'Bulk Message',
    tabInvite: 'Bulk Invite',
    tabAccounts: 'Accounts',
    tabDashboard: 'Dashboard',
    settingsTitle: 'Telegram API & Search Settings (Stored Locally)',
    apiIdLabel: 'Telegram API ID',
    apiHashLabel: 'Telegram API Hash',
    apiGuide: 'Get your free api_id & api_hash from my.telegram.org -> API development tools. Credentials never leave your browser.',
    googleKeysLabel: 'Google Custom Search Keys (Optional, for Keyword Link Scraper)',
    googleKeysPlaceholder: 'One pair per line: API_KEY,CX_ID',
    saveBtn: 'Save Settings',
    cancelBtn: 'Cancel',
    confirmBtn: 'OK',
    savedSuccess: 'Settings saved!',
    missingApiTip: 'Please click "API Config" in the top-right to set your Telegram API ID and API Hash first!',
    accountsManage: 'Accounts Management',
    addNewAccounts: 'Add New Accounts',
    backToList: 'Back to List',
    colIndex: '#',
    colAccount: 'Account / Phone',
    colStatus: 'Status',
    colLastUsed: 'Updated',
    colOperation: 'Actions',
    statusAvailable: 'Available',
    statusRestricted: 'Restricted',
    statusBanned: 'Banned',
    statusAvailableTip: 'Account is active and ready for scraping, messaging, and inviting.',
    statusBannedTip: 'This account has been banned by Telegram.',
    statusWaitTip: 'Flood wait active: available after {seconds}s.',
    statusRestrictedUntil: 'Restricted until ',
    statusSpamTip: 'Account restricted by spam detection. Check @SpamBot for details.',
    noAccounts: 'No accounts logged in yet. Click ',
    noAccountsSuffix: ' to get started!',
    clearUnable: 'Clear All Restricted & Banned Accounts',
    clearUnableConfirm: 'Remove all restricted and banned accounts? This cannot be undone.',
    deleteConfirm: 'Delete account {phone}? Local session keys will also be removed.',
    accountsLoginTab: 'Phone & Code Login',
    sessionUploadTab: 'Local Session Import',
    phonePlaceholder: 'Phone number (without country code)',
    sendCodeBtn: 'Send Code',
    codePlaceholder: 'Verification code',
    loginBtn: 'Login',
    twoFaTitle: 'Two-Step Verification (2FA)',
    twoFaPlaceholder: 'Enter 2FA password',
    codeSentTip: 'Telegram has sent a verification code to your logged-in app or via SMS.',
    uploadBoxTitle: 'Drag & drop session files here, or click to browse (100% parsed locally in browser)',
    uploadBoxSub: 'Supports Telethon / Pyrogram (.session) SQLite files, StringSession (.txt), and (.json)',
    uploadingProgress: 'Parsing & verifying locally... Imported {count} account(s)',
    stopUploadBtn: 'Stop Import',
    exportSessionTip: 'Copy StringSession',
    copiedSuccess: 'Copied to clipboard!',
    exportSuccess: 'CSV exported!',
    refreshStatusTip: 'Check status via @SpamBot',
    deleteAccountTip: 'Delete account',
    subTabMember: 'Scrape Group Members',
    subTabKeyword: 'Scrape Group Links',
    subTabLocation: 'Scrape Nearby (GPS)',
    groupLinkLabel: 'Group Link',
    groupLinkPlaceholder: 'e.g. https://t.me/telegram or private invite https://t.me/+xxxxxx',
    optionalFilter: 'Optional Filters',
    activeAll: 'Any Activity',
    active24h: 'Active in 24h',
    active7d: 'Active in 7 days',
    scrapePhone: 'Scrape Phone Numbers (if public)',
    removeAdmin: 'Exclude Admins',
    scrapeHidden: 'Scrape Chatting Members (Hidden Member List)',
    scrapeCountLabel: 'Number of Users to Scrape',
    startScrapeBtn: 'Start Scraping',
    gpsLabel: 'GPS Coordinates (Latitude, Longitude)',
    gpsPlaceholder: 'e.g. 42.86, -100.57',
    scrapeNearbyGroup: 'Scrape Nearby Groups',
    scrapeNearbyUser: 'Scrape Nearby Users',
    keywordsLabel: 'Keywords (One per line, up to 5)',
    keywordsPlaceholder: 'One keyword per line, max 5',
    radioScrapeGroup: 'Scrape Groups',
    radioScrapeChannel: 'Scrape Channels',
    linkCountLabel: 'Number of Links',
    msgTargetsLabel: 'Usernames / Phone Numbers / Group Links (One per line)',
    getUsernamesNow: 'Get Usernames Now',
    msgTargetsPlaceholder: 'One target per line:\n@username\n+12025550123 (with country code)\nhttps://t.me/groupname',
    msgContentLabel: 'Message Content',
    msgContentPlaceholder: 'Enter message text...',
    msgIntervalLabel: 'Random Interval per Account (seconds)',
    startMessageBtn: 'Start Messaging',
    inviteGroupLabel: 'Target Group / Channel Link',
    inviteGroupPlaceholder: 'e.g. https://t.me/your_group or https://t.me/+xxxxxx',
    inviteUsersLabel: 'Usernames to Invite (One per line)',
    inviteUsersPlaceholder: 'One username per line:\n@user1\n@user2',
    inviteIntervalLabel: 'Random Interval per Account (seconds)',
    startInviteBtn: 'Start Inviting',
    selectAccountsTitle: 'Select Active Accounts',
    selectedCount: '{count} account(s) selected (automatic round-robin rotation)',
    runNowBtn: 'Run Now',
    dashScrapeTitle: 'Scrape Task',
    dashMessageTitle: 'Bulk Message Task',
    dashInviteTitle: 'Bulk Invite Task',
    statTotal: 'Total',
    statScraped: 'Scraped',
    statCompleted: 'Completed',
    statAwaiting: 'Awaiting',
    statFailed: 'Failed',
    scrapeLogLabel: 'Scrape Log:',
    messageLogLabel: 'Message Log:',
    inviteLogLabel: 'Invite Log:',
    doNotCloseTip: 'Do not close this window while running (use "Detach Window" in top-right to keep running safely)',
    stopTaskBtn: 'Stop',
    exportCsvBtn: 'CSV Export',
    copyBtn: 'Copy',
    toMessageBtn: 'Send Message',
    runningDisableTip: 'A task is currently running. Stop it in Dashboard first.',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.zh;

const RPC_ERROR_MAP: Record<string, { zh: string; en: string }> = {
  PEER_FLOOD: {
    zh: '账号触发风控限制 (PEER_FLOOD)',
    en: 'Operation restricted by Telegram (PEER_FLOOD)',
  },
  USER_DEACTIVATED_BAN: {
    zh: '账号已被官方封禁',
    en: 'Account has been banned',
  },
  USER_DEACTIVATED: {
    zh: '账号已注销或被封禁',
    en: 'Account deactivated or banned',
  },
  AUTH_KEY_UNREGISTERED: {
    zh: '登录态已失效，请重新登录',
    en: 'Session expired, please log in again',
  },
  SESSION_REVOKED: {
    zh: '会话已被用户在其他设备踢出',
    en: 'Session was revoked',
  },
  CHANNEL_INVALID: {
    zh: '提供的群组/频道无效',
    en: 'The provided channel/group is invalid',
  },
  CHANNEL_PRIVATE: {
    zh: '您尚未加入该私有群组/频道，或已被踢出',
    en: 'You have not joined this private group/channel',
  },
  CHAT_ADMIN_REQUIRED: {
    zh: '需要群管理员权限才能执行该操作',
    en: 'Admin privileges required in this chat',
  },
  CHAT_ID_INVALID: {
    zh: '群组/频道 ID 无效',
    en: 'Invalid chat ID',
  },
  CHAT_RESTRICTED: {
    zh: '该群组受限，无法发言',
    en: 'Chat is restricted',
  },
  CHAT_WRITE_FORBIDDEN: {
    zh: '没有在该群组/频道发言的权限',
    en: 'You cannot send messages in this chat',
  },
  CHAT_SEND_PLAIN_FORBIDDEN: {
    zh: '该群禁止发送纯文本消息',
    en: 'Plain text messages are forbidden in this chat',
  },
  CHAT_GUEST_SEND_FORBIDDEN: {
    zh: '发言前需要先加入群组',
    en: 'You must join the group before sending messages',
  },
  USER_BANNED_IN_CHANNEL: {
    zh: '当前账号已被禁言或禁止在群组发消息',
    en: 'Account is banned from sending messages in supergroups',
  },
  USERS_TOO_MUCH: {
    zh: '频道人数已超 200 人，无法直接拉人',
    en: 'Channel exceeds 200 members; cannot invite directly',
  },
  USER_ALREADY_PARTICIPANT: {
    zh: '该用户已经在目标群组中',
    en: 'User is already a participant in this group',
  },
  USER_PRIVACY_RESTRICTED: {
    zh: '对方隐私设置禁止被拉入群组或接收消息',
    en: "User's privacy settings forbid this action",
  },
  USER_NOT_MUTUAL_CONTACT: {
    zh: '对方不是双向联系人，无法拉入',
    en: 'User is not a mutual contact',
  },
  USER_CHANNELS_TOO_MUCH: {
    zh: '对方加入的群组/频道数量已达上限',
    en: 'Target user is already in too many channels/groups',
  },
  USER_KICKED: {
    zh: '该用户曾被踢出该群，无法邀请',
    en: 'User was kicked from this group',
  },
  USER_BLOCKED: {
    zh: '您已被对方拉黑屏蔽',
    en: 'User blocked this account',
  },
  USER_BOT: {
    zh: '机器人只能作为管理员被添加进频道',
    en: 'Bots can only be added as admins in channels',
  },
  USER_ID_INVALID: {
    zh: '目标用户 ID 无效',
    en: 'Invalid target user ID',
  },
  USERNAME_INVALID: {
    zh: '用户名格式无效',
    en: 'Invalid username',
  },
  USERNAME_NOT_OCCUPIED: {
    zh: '该用户名不存在',
    en: 'Username does not exist',
  },
  INVITE_HASH_EXPIRED: {
    zh: '私有群邀请链接已过期',
    en: 'Invite link has expired',
  },
  INVITE_HASH_INVALID: {
    zh: '私有群邀请链接无效',
    en: 'Invite link is invalid',
  },
  INVITE_REQUEST_SENT: {
    zh: '已发送加群申请，需等待群管理员审批通过后才能操作',
    en: 'Join request sent; wait for admin approval first',
  },
  CHANNELS_TOO_MUCH: {
    zh: '当前账号加入的群组/频道数量已达上限',
    en: 'This account has joined too many channels/groups',
  },
  GEO_POINT_INVALID: {
    zh: '无效的经纬度坐标',
    en: 'Invalid GPS coordinates',
  },
  USERPIC_PRIVACY_REQUIRED: {
    zh: '需要先在隐私设置中公开个人头像才能使用附近功能',
    en: 'Profile photo privacy must be public to use Nearby',
  },
  USERPIC_UPLOAD_REQUIRED: {
    zh: '账号需要先上传个人头像才能使用附近功能',
    en: 'Account must upload a profile picture to use Nearby',
  },
};

export function translateTelegramError(rawMsg: string, lang: Language): string {
  if (!rawMsg) return lang === 'zh' ? '未知错误' : 'Unknown error';

  const waitMatch = rawMsg.match(/(?:FLOOD_WAIT_|A wait of )(\d+)/i);
  if (waitMatch) {
    return lang === 'zh'
      ? `操作频繁受限，需等待 ${waitMatch[1]} 秒`
      : `Rate limited by Telegram, wait ${waitMatch[1]} seconds`;
  }

  for (const code of Object.keys(RPC_ERROR_MAP)) {
    if (rawMsg.includes(code)) {
      return RPC_ERROR_MAP[code][lang];
    }
  }

  if (
    rawMsg.includes('Cannot find any entity') ||
    rawMsg.includes('No user has') ||
    rawMsg.includes('InputPeerUser') ||
    rawMsg.includes('input entity')
  ) {
    return lang === 'zh' ? '该用户 / 群组 / 频道不存在' : 'Target user/group/channel does not exist';
  }

  if (rawMsg.includes('Connection to telegram') || rawMsg.includes('WebSocket')) {
    return lang === 'zh'
      ? '连接 Telegram 服务器失败，请检查代理或网络环境'
      : 'Failed to connect to Telegram servers. Please check your network.';
  }

  return rawMsg;
}
