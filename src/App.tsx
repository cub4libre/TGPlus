import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccountsPanel } from './components/AccountsPanel';
import { DashboardPanel } from './components/DashboardPanel';
import {
  IconCopy,
  IconDashboard,
  IconExternalWindow,
  IconGlobe,
  IconMessage,
  IconPlane,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconUserPlus,
  IconUsers,
} from './components/Icons';
import { InviterPanel } from './components/InviterPanel';
import { MessengerPanel } from './components/MessengerPanel';
import { AccountSelectorModal, ApiSettingsModal } from './components/Modals';
import { ScraperPanel } from './components/ScraperPanel';
import { TRANSLATIONS } from './i18n';
import {
  runGroupMemberScrape,
  runKeywordLinkScrape,
  runMultiAccountBulkInvite,
  runMultiAccountBulkMessage,
  runNearbyScrape,
  ScrapeMemberFilters,
} from './services/telegramService';
import {
  AppSettings,
  MainTab,
  ScrapeProgress,
  TaskProgress,
  TelegramAccount,
} from './types';
import {
  DEFAULT_SETTINGS,
  loadAccounts,
  loadSavedProgress,
  loadSettings,
  saveAccounts,
  saveSettings,
  storageGet,
  storageSet,
} from './utils/storage';

const EMPTY_SCRAPE_PROGRESS: ScrapeProgress = {
  total: 0,
  completed: 0,
  fail: 0,
  data: [],
  group_link: '',
  finish: false,
  log: [],
};

const EMPTY_TASK_PROGRESS: TaskProgress = {
  total: 0,
  completed: 0,
  fail: 0,
  await: 0,
  finish: false,
  log: [],
};

export const App: React.FC = () => {
  const isStandaloneWindow = new URLSearchParams(window.location.search).get('window') === '1';

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [currentTab, setCurrentTab] = useState<MainTab>('messages-tab');

  // Task progress states
  const [isTaskRunning, setIsTaskRunning] = useState(false);
  const [activeTaskKind, setActiveTaskKind] = useState<'scrape' | 'message' | 'invite'>('scrape');
  const [scrapeProgress, setScrapeProgress] = useState<ScrapeProgress>(EMPTY_SCRAPE_PROGRESS);
  const [messageProgress, setMessageProgress] = useState<TaskProgress>(EMPTY_TASK_PROGRESS);
  const [inviteProgress, setInviteProgress] = useState<TaskProgress>(EMPTY_TASK_PROGRESS);
  const cancelTaskRef = useRef(false);

  // Modals & Toasts
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | null
    | { type: 'message'; targets: string[]; message: string; waitMin: number; waitMax: number }
    | { type: 'invite'; usernames: string[]; groupLink: string; waitMin: number; waitMax: number }
  >(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

  const lang = settings.language;
  const t = TRANSLATIONS[lang];
  const hasApiConfig = Boolean(settings.apiId && settings.apiHash.trim());

  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
      setToast({ msg, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    (async () => {
      const [loadedSettings, loadedAccounts, savedTab, savedProg] = await Promise.all([
        loadSettings(),
        loadAccounts(),
        storageGet<MainTab>('current_tab', 'messages-tab'),
        loadSavedProgress(),
      ]);
      setSettings(loadedSettings);
      setAccounts(loadedAccounts);
      setCurrentTab(savedTab);

      if (savedProg.scrape_result) {
        setScrapeProgress({ ...savedProg.scrape_result, finish: true });
      }
      if (savedProg.message_result) {
        setMessageProgress({ ...savedProg.message_result, finish: true });
      }
      if (savedProg.invite_result) {
        setInviteProgress({ ...savedProg.invite_result, finish: true });
      }
    })();
  }, []);

  const handleSwitchTab = (tab: MainTab) => {
    setCurrentTab(tab);
    storageSet({ current_tab: tab });
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
  };

  const handleAccountsChange = async (next: TelegramAccount[]) => {
    setAccounts(next);
    await saveAccounts(next);
  };

  const markAccountRestricted = async (phone: string, status: 2 | 3, msg: string) => {
    setAccounts((prev) => {
      const next = prev.map((a) =>
        a.phone === phone
          ? { ...a, status, msg, timestamp: Math.floor(Date.now() / 1000) }
          : a
      );
      saveAccounts(next);
      return next;
    });
  };

  const ensureReadyForMtproto = (): TelegramAccount[] | null => {
    if (!hasApiConfig) {
      showToast(t.missingApiTip, 'error');
      setShowSettingsModal(true);
      return null;
    }
    const available = accounts.filter((a) => a.status === 1);
    if (available.length === 0) {
      showToast(
        lang === 'zh'
          ? '没有可用的已登录账号，请先在「账号管理」添加账号'
          : 'No available Telegram accounts. Please log in an account first.',
        'error'
      );
      handleSwitchTab('accounts-tab');
      return null;
    }
    return available;
  };

  // ==================== Task Launchers ====================

  const handleStartMemberScrape = async (
    groupLink: string,
    count: number,
    filters: ScrapeMemberFilters
  ) => {
    const available = ensureReadyForMtproto();
    if (!available) return;

    cancelTaskRef.current = false;
    setIsTaskRunning(true);
    setActiveTaskKind('scrape');
    handleSwitchTab('dashboard-tab');

    try {
      await runGroupMemberScrape({
        account: available[0],
        apiId: settings.apiId,
        apiHash: settings.apiHash,
        groupLink,
        targetCount: count,
        filters,
        lang,
        isCancelled: () => cancelTaskRef.current,
        onProgress: (p) => {
          setScrapeProgress(p);
          storageSet({ scrape_result: p });
        },
        onAccountRestricted: markAccountRestricted,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, 'error');
    } finally {
      setIsTaskRunning(false);
    }
  };

  const handleStartNearbyScrape = async (
    geo: string,
    includeGroups: boolean,
    includeUsers: boolean
  ) => {
    const available = ensureReadyForMtproto();
    if (!available) return;

    cancelTaskRef.current = false;
    setIsTaskRunning(true);
    setActiveTaskKind('scrape');
    handleSwitchTab('dashboard-tab');

    try {
      await runNearbyScrape({
        account: available[0],
        apiId: settings.apiId,
        apiHash: settings.apiHash,
        geoInput: geo,
        includeGroups,
        includeUsers,
        lang,
        onProgress: (p) => {
          setScrapeProgress(p);
          storageSet({ scrape_result: p });
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, 'error');
    } finally {
      setIsTaskRunning(false);
    }
  };

  const handleStartKeywordScrape = async (
    keywords: string[],
    count: number,
    isGroup: boolean
  ) => {
    if (!settings.googleKeys || settings.googleKeys.length === 0) {
      showToast(
        lang === 'zh'
          ? '请先在「API 配置」填写 Google Custom Search API Key 和 CX ID'
          : 'Please add a Google Custom Search API Key & CX ID in API Config first',
        'error'
      );
      setShowSettingsModal(true);
      return;
    }

    cancelTaskRef.current = false;
    setIsTaskRunning(true);
    setActiveTaskKind('scrape');
    handleSwitchTab('dashboard-tab');

    try {
      await runKeywordLinkScrape({
        keywords,
        targetCount: count,
        isGroup,
        googleKeys: settings.googleKeys,
        lang,
        isCancelled: () => cancelTaskRef.current,
        onProgress: (p) => {
          setScrapeProgress(p);
          storageSet({ scrape_result: p });
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, 'error');
    } finally {
      setIsTaskRunning(false);
    }
  };

  const handlePrepareBulkMessage = (
    targets: string[],
    message: string,
    waitMin: number,
    waitMax: number
  ) => {
    const available = ensureReadyForMtproto();
    if (!available) return;
    setPendingAction({ type: 'message', targets, message, waitMin, waitMax });
  };

  const handlePrepareBulkInvite = (
    usernames: string[],
    groupLink: string,
    waitMin: number,
    waitMax: number
  ) => {
    const available = ensureReadyForMtproto();
    if (!available) return;
    setPendingAction({ type: 'invite', usernames, groupLink, waitMin, waitMax });
  };

  const handleConfirmSelectedAccounts = async (chosenAccounts: TelegramAccount[]) => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action || chosenAccounts.length === 0) return;

    cancelTaskRef.current = false;
    setIsTaskRunning(true);

    if (action.type === 'message') {
      setActiveTaskKind('message');
      handleSwitchTab('dashboard-tab');
      try {
        await runMultiAccountBulkMessage({
          targets: action.targets,
          message: action.message,
          waitMin: action.waitMin,
          waitMax: action.waitMax,
          accounts: chosenAccounts,
          apiId: settings.apiId,
          apiHash: settings.apiHash,
          lang,
          isCancelled: () => cancelTaskRef.current,
          onProgress: (p) => {
            setMessageProgress(p);
            storageSet({ message_result: p });
          },
          onAccountRestricted: markAccountRestricted,
        });
      } finally {
        setIsTaskRunning(false);
      }
    } else {
      setActiveTaskKind('invite');
      handleSwitchTab('dashboard-tab');
      try {
        await runMultiAccountBulkInvite({
          usernames: action.usernames,
          groupLink: action.groupLink,
          waitMin: action.waitMin,
          waitMax: action.waitMax,
          accounts: chosenAccounts,
          apiId: settings.apiId,
          apiHash: settings.apiHash,
          lang,
          isCancelled: () => cancelTaskRef.current,
          onProgress: (p) => {
            setInviteProgress(p);
            storageSet({ invite_result: p });
          },
          onAccountRestricted: markAccountRestricted,
        });
      } finally {
        setIsTaskRunning(false);
      }
    }
  };

  const handleDetachWindow = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: 'OPEN_STANDALONE_WINDOW' }, () => {
        window.close();
      });
    } else {
      window.open(`${window.location.pathname}?window=1`, '_blank', 'width=760,height=640');
    }
  };

  const availableAccounts = accounts.filter((a) => a.status === 1);
  const donateAddress = 'TPJSPviHoXFsPfnjzmTbAZxpJNYvkVGksR';

  const handleCopyDonate = async () => {
    try {
      await navigator.clipboard.writeText(donateAddress);
      showToast(
        lang === 'zh'
          ? '已复制 USDT (TRC20) 地址，感谢老板打赏支持！'
          : 'Copied USDT (TRC20) address! Thank you for your support!',
        'success'
      );
    } catch {
      showToast(donateAddress, 'info');
    }
  };

  return (
    <div className={`app-shell ${isStandaloneWindow ? 'standalone-mode' : ''}`}>
      {/* Clean Modern SaaS Header */}
      <header className="topbar">
        <div className="brand-area">
          <div className="brand-mark">
            <IconPlane size={16} />
          </div>
          <div className="brand-title-wrap">
            <span className="brand-title">{t.brand}</span>
            <span className="local-pill">
              <IconShieldCheck size={13} />
              <span>{t.localBadge}</span>
            </span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className="top-btn"
            onClick={() =>
              handleUpdateSettings({ language: settings.language === 'zh' ? 'en' : 'zh' })
            }
          >
            <IconGlobe size={13} />
            <span>{settings.language === 'zh' ? 'EN' : '中文'}</span>
          </button>

          {!isStandaloneWindow && (
            <button className="top-btn" onClick={handleDetachWindow} title={t.openWindow}>
              <IconExternalWindow size={14} />
              <span>{t.openWindow}</span>
            </button>
          )}

          <button
            className={`top-btn ${hasApiConfig ? 'api-ok' : 'api-warn'}`}
            onClick={() => setShowSettingsModal(true)}
          >
            <span className={`status-indicator-dot ${hasApiConfig ? 'ok' : 'warn'}`} />
            <IconSettings size={14} />
            <span>{t.apiSettings}</span>
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="main-body">
        <aside className="left-rail">
          <button
            className={`nav-item ${currentTab === 'scraper-tab' ? 'selected' : ''}`}
            onClick={() => handleSwitchTab('scraper-tab')}
          >
            <span className="nav-icon-wrap">
              <IconSearch size={16} />
            </span>
            <span>{t.tabScraper}</span>
          </button>

          <button
            className={`nav-item ${currentTab === 'messages-tab' ? 'selected' : ''}`}
            onClick={() => handleSwitchTab('messages-tab')}
          >
            <span className="nav-icon-wrap">
              <IconMessage size={16} />
            </span>
            <span>{t.tabMessage}</span>
          </button>

          <button
            className={`nav-item ${currentTab === 'invites-tab' ? 'selected' : ''}`}
            onClick={() => handleSwitchTab('invites-tab')}
          >
            <span className="nav-icon-wrap">
              <IconUserPlus size={16} />
            </span>
            <span>{t.tabInvite}</span>
          </button>

          <button
            className={`nav-item ${currentTab === 'accounts-tab' ? 'selected' : ''}`}
            onClick={() => handleSwitchTab('accounts-tab')}
          >
            <span className="nav-icon-wrap">
              <IconUsers size={16} />
            </span>
            <span>{t.tabAccounts}</span>
            <span className="nav-count">{availableAccounts.length}</span>
          </button>

          <button
            className={`nav-item ${currentTab === 'dashboard-tab' ? 'selected' : ''}`}
            onClick={() => handleSwitchTab('dashboard-tab')}
          >
            <span className="nav-icon-wrap">
              <IconDashboard size={16} />
            </span>
            <span>{t.tabDashboard}</span>
            {isTaskRunning && <span className="running-dot" />}
          </button>

          <div
            className="rail-footer"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowSettingsModal(true)}
          >
            <div className="rail-footer-row">
              <span className={`status-indicator-dot ${hasApiConfig ? 'ok' : 'warn'}`} />
              <span>
                {hasApiConfig
                  ? lang === 'zh'
                    ? 'MTProto API 已就绪'
                    : 'MTProto API Ready'
                  : lang === 'zh'
                  ? '待配置 API ID'
                  : 'API ID Required'}
              </span>
            </div>
            <div>
              {lang === 'zh' ? '会话本地加密 · 零外传' : 'Local-only · Zero telemetry'}
            </div>
          </div>
        </aside>

        <main className="content-pane">
          {currentTab === 'scraper-tab' && (
            <ScraperPanel
              settings={settings}
              lang={lang}
              isTaskRunning={isTaskRunning}
              onUpdateSettings={handleUpdateSettings}
              onStartMemberScrape={handleStartMemberScrape}
              onStartKeywordScrape={handleStartKeywordScrape}
              onStartNearbyScrape={handleStartNearbyScrape}
              onToast={showToast}
            />
          )}

          {currentTab === 'messages-tab' && (
            <MessengerPanel
              settings={settings}
              lang={lang}
              isTaskRunning={isTaskRunning}
              onUpdateSettings={handleUpdateSettings}
              onGoToScraper={() => handleSwitchTab('scraper-tab')}
              onStartBulkMessage={handlePrepareBulkMessage}
              onToast={showToast}
            />
          )}

          {currentTab === 'invites-tab' && (
            <InviterPanel
              settings={settings}
              lang={lang}
              isTaskRunning={isTaskRunning}
              onUpdateSettings={handleUpdateSettings}
              onGoToScraper={() => handleSwitchTab('scraper-tab')}
              onStartBulkInvite={handlePrepareBulkInvite}
              onToast={showToast}
            />
          )}

          {currentTab === 'accounts-tab' && (
            <AccountsPanel
              accounts={accounts}
              apiId={settings.apiId}
              apiHash={settings.apiHash}
              lang={lang}
              isTaskRunning={isTaskRunning}
              onAccountsChange={handleAccountsChange}
              onRequireApiConfig={() => setShowSettingsModal(true)}
              onToast={showToast}
            />
          )}

          {currentTab === 'dashboard-tab' && (
            <DashboardPanel
              lang={lang}
              activeKind={activeTaskKind}
              isTaskRunning={isTaskRunning}
              scrapeProgress={scrapeProgress}
              messageProgress={messageProgress}
              inviteProgress={inviteProgress}
              onStopTask={() => {
                cancelTaskRef.current = true;
              }}
              onSendScrapedToMessage={(text) => {
                handleUpdateSettings({ message_usernames: text });
                handleSwitchTab('messages-tab');
              }}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Bottom Donate Bar */}
      <footer className="donate-bar" onClick={handleCopyDonate} title="点击一键复制 USDT-TRC20 地址">
        <span className="donate-text">
          ⚠️⚠️⚠️活不起了，求老板打赏：USDT · TRC20 =={' '}
          <code className="donate-addr">{donateAddress}</code>
          ⚠️⚠️⚠️
        </span>
        <button
          type="button"
          className="donate-copy-btn"
          onClick={(e) => {
            e.stopPropagation();
            handleCopyDonate();
          }}
        >
          <IconCopy size={12} />
          <span>{lang === 'zh' ? '复制' : 'Copy'}</span>
        </button>
      </footer>

      {/* API Config Modal */}
      <ApiSettingsModal
        visible={showSettingsModal}
        settings={settings}
        lang={lang}
        onClose={() => setShowSettingsModal(false)}
        onSave={async (patch) => {
          await handleUpdateSettings(patch);
          showToast(t.savedSuccess, 'success');
        }}
      />

      {/* Multi-Account Selector Modal */}
      <AccountSelectorModal
        visible={Boolean(pendingAction)}
        availableAccounts={availableAccounts}
        lang={lang}
        onClose={() => setPendingAction(null)}
        onConfirm={handleConfirmSelectedAccounts}
      />

      {/* Toast Notification */}
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}
    </div>
  );
};
