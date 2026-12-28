import React, { useMemo, useRef, useState } from 'react';
import { COUNTRY_DIAL_CODES } from '../data/countries';
import { TRANSLATIONS, translateTelegramError } from '../i18n';
import {
  checkAccountHealth,
  describeAccountStatus,
  exportAccountStringSession,
  InteractiveLoginManager,
  verifyAndPersistParsedSession,
} from '../services/telegramService';
import { Language, TelegramAccount } from '../types';
import { parseAnySessionFile } from '../utils/sqliteSessionParser';
import { formatUnixDate, pruneAccountLocalStorage } from '../utils/storage';
import {
  IconArrowLeft,
  IconClose,
  IconCopy,
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconTrash,
  IconUploadCloud,
  IconUsers,
} from './Icons';

interface AccountsPanelProps {
  accounts: TelegramAccount[];
  apiId: number;
  apiHash: string;
  lang: Language;
  isTaskRunning: boolean;
  onAccountsChange: (next: TelegramAccount[]) => Promise<void>;
  onRequireApiConfig: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AccountsPanel: React.FC<AccountsPanelProps> = ({
  accounts,
  apiId,
  apiHash,
  lang,
  isTaskRunning,
  onAccountsChange,
  onRequireApiConfig,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  const [viewMode, setViewMode] = useState<'list' | 'add'>('list');
  const [addTab, setAddTab] = useState<'phone' | 'upload'>('phone');

  // Phone login states
  const [dialSearch, setDialSearch] = useState('');
  const [phoneZone, setPhoneZone] = useState('+86');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [showTwoFaModal, setShowTwoFaModal] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [codeRequested, setCodeRequested] = useState(false);

  // Batch upload states
  const [uploading, setUploading] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const stopUploadRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loginMgrRef = useRef<InteractiveLoginManager>(new InteractiveLoginManager());

  // Loading & confirm dialogs
  const [refreshingPhone, setRefreshingPhone] = useState<string | null>(null);
  const [confirmDeletePhone, setConfirmDeletePhone] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filteredCountries = useMemo(() => {
    if (!dialSearch.trim()) return COUNTRY_DIAL_CODES;
    const q = dialSearch.trim().toLowerCase();
    return COUNTRY_DIAL_CODES.filter(
      (c) => c.dial.includes(q) || c.name.toLowerCase().includes(q) || c.code.includes(q)
    );
  }, [dialSearch]);

  const stats = useMemo(() => {
    return {
      ok: accounts.filter((a) => a.status === 1).length,
      warn: accounts.filter((a) => a.status === 2).length,
      err: accounts.filter((a) => a.status === 3).length,
    };
  }, [accounts]);

  const ensureApiConfigured = (): boolean => {
    if (!apiId || !apiHash.trim()) {
      onToast(t.missingApiTip, 'error');
      onRequireApiConfig();
      return false;
    }
    return true;
  };

  const upsertAccount = async (newAcc: TelegramAccount) => {
    const idx = accounts.findIndex((a) => a.phone === newAcc.phone);
    let next: TelegramAccount[];
    if (idx >= 0) {
      next = [...accounts];
      next[idx] = { ...next[idx], ...newAcc };
    } else {
      next = [newAcc, ...accounts];
    }
    await onAccountsChange(next);
  };

  const fullPhone = `${phoneZone}${phoneNumber.replace(/[\s()-]/g, '')}`;

  const handleSendCode = async () => {
    if (!ensureApiConfigured()) return;
    if (!phoneNumber.trim()) {
      onToast(t.phonePlaceholder, 'error');
      return;
    }
    setSendingCode(true);
    try {
      const res = await loginMgrRef.current.sendCode(fullPhone, apiId, apiHash);
      if (res.alreadyAuthorized && res.account) {
        await upsertAccount(res.account);
        onToast(`${fullPhone} OK`, 'success');
        setViewMode('list');
      } else {
        setCodeRequested(true);
        onToast(t.codeSentTip, 'info');
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      onToast(translateTelegramError(raw, lang), 'error');
    } finally {
      setSendingCode(false);
    }
  };

  const handleLoginWithCode = async () => {
    if (!ensureApiConfigured()) return;
    if (!phoneNumber.trim() || !phoneCode.trim()) {
      onToast(t.codePlaceholder, 'error');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await loginMgrRef.current.submitCode(phoneCode);
      if (res.need2FA) {
        setShowTwoFaModal(true);
      } else if (res.account) {
        await upsertAccount(res.account);
        setPhoneCode('');
        setCodeRequested(false);
        onToast(`${res.account.phone} OK`, 'success');
        setViewMode('list');
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      onToast(translateTelegramError(raw, lang), 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleConfirm2FA = async () => {
    if (!twoFaPassword) return;
    setLoggingIn(true);
    try {
      const acc = await loginMgrRef.current.submit2FA(twoFaPassword);
      await upsertAccount(acc);
      setTwoFaPassword('');
      setPhoneCode('');
      setCodeRequested(false);
      setShowTwoFaModal(false);
      onToast(`${acc.phone} OK`, 'success');
      setViewMode('list');
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      onToast(translateTelegramError(raw, lang), 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const processUploadedFiles = async (fileList: FileList | File[]) => {
    if (!ensureApiConfigured()) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    stopUploadRef.current = false;
    setUploading(true);
    setImportedCount(0);

    let currentList = [...accounts];
    let okCount = 0;
    let failCount = 0;
    let lastErr = '';

    for (const file of files) {
      if (stopUploadRef.current) break;
      try {
        const parsedSessions = await parseAnySessionFile(file);
        for (const parsed of parsedSessions) {
          if (stopUploadRef.current) break;
          const verified = await verifyAndPersistParsedSession(parsed, apiId, apiHash);
          const existsIdx = currentList.findIndex((a) => a.phone === verified.phone);
          if (existsIdx >= 0) {
            currentList[existsIdx] = verified;
          } else {
            currentList = [verified, ...currentList];
          }
          okCount++;
          setImportedCount(okCount);
          await onAccountsChange([...currentList]);
        }
      } catch (err: unknown) {
        failCount++;
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (okCount > 0) {
      onToast(
        lang === 'zh'
          ? `成功导入 ${okCount} 个账号${failCount > 0 ? `（失败 ${failCount} 个）` : ''}`
          : `Imported ${okCount} account(s)${failCount > 0 ? ` (${failCount} failed)` : ''}`,
        'success'
      );
      setViewMode('list');
    } else {
      onToast(
        lang === 'zh'
          ? `导入失败：${translateTelegramError(lastErr, lang)}`
          : `Import failed: ${translateTelegramError(lastErr, lang)}`,
        'error'
      );
    }
  };

  const handleRefreshStatus = async (phone: string) => {
    if (!ensureApiConfigured()) return;
    setRefreshingPhone(phone);
    try {
      const result = await checkAccountHealth(phone, apiId, apiHash);
      const next = accounts.map((a) =>
        a.phone === phone
          ? { ...a, status: result.status, msg: result.msg, timestamp: Math.floor(Date.now() / 1000) }
          : a
      );
      await onAccountsChange(next);
      onToast(
        result.status === 1 ? t.statusAvailable : result.status === 2 ? t.statusRestricted : t.statusBanned,
        result.status === 1 ? 'success' : 'error'
      );
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      onToast(translateTelegramError(raw, lang), 'error');
    } finally {
      setRefreshingPhone(null);
    }
  };

  const handleExportSession = async (phone: string) => {
    try {
      const str = await exportAccountStringSession(phone);
      await navigator.clipboard.writeText(str);
      onToast(t.copiedSuccess, 'success');
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      onToast(raw, 'error');
    }
  };

  const handleDeleteSingle = async (phone: string) => {
    const next = accounts.filter((a) => a.phone !== phone);
    pruneAccountLocalStorage(phone, false);
    await onAccountsChange(next);
    setConfirmDeletePhone(null);
  };

  const handleClearRestrictedAndBanned = async () => {
    const removed = accounts.filter((a) => a.status !== 1);
    for (const r of removed) {
      pruneAccountLocalStorage(r.phone, false);
    }
    const kept = accounts.filter((a) => a.status === 1);
    await onAccountsChange(kept);
    setConfirmClearAll(false);
  };

  const openAddMode = (tab: 'phone' | 'upload') => {
    setAddTab(tab);
    setViewMode('add');
  };

  return (
    <div className="panel">
      {viewMode === 'list' ? (
        <>
          <div className="panel-header-row">
            <div className="panel-title-group">
              <span className="section-title">{t.accountsManage}</span>
              {accounts.length > 0 && (
                <div className="acc-summary-strip">
                  <span className="summary-chip">
                    <span className="status-dot dot-ok" /> {stats.ok}
                  </span>
                  {stats.warn > 0 && (
                    <span className="summary-chip">
                      <span className="status-dot dot-warn" /> {stats.warn}
                    </span>
                  )}
                  {stats.err > 0 && (
                    <span className="summary-chip">
                      <span className="status-dot dot-err" /> {stats.err}
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              className="btn btn-primary btn-sm"
              onClick={() => openAddMode('phone')}
              disabled={isTaskRunning}
            >
              <IconPlus size={14} />
              <span>{t.addNewAccounts}</span>
            </button>
          </div>

          <div className="card table-card">
            {accounts.length === 0 ? (
              <div className="empty-state">
                <div className="empty-illustration">
                  <IconUsers size={26} />
                </div>
                <div className="empty-title">
                  {lang === 'zh' ? '尚未添加 Telegram 账号' : 'No Telegram Accounts Yet'}
                </div>
                <div className="empty-desc">
                  {lang === 'zh'
                    ? '支持手机号验证码直登（兼容两步验证 2FA），或纯本地批量拖拽导入 Telethon / Pyrogram .session 与 StringSession 文件。'
                    : 'Log in via phone & verification code (with 2FA support), or batch-import .session / StringSession files 100% locally.'}
                </div>
                <div className="empty-actions">
                  <button
                    className="btn btn-primary btn-cta"
                    onClick={() => openAddMode('phone')}
                  >
                    <IconPlus size={15} />
                    <span>{t.accountsLoginTab}</span>
                  </button>
                  <button
                    className="btn btn-outline"
                    onClick={() => openAddMode('upload')}
                  >
                    <IconUploadCloud size={15} />
                    <span>{t.sessionUploadTab}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="acc-table-head">
                  <div className="col-idx">{t.colIndex}</div>
                  <div className="col-phone">{t.colAccount}</div>
                  <div className="col-status">{t.colStatus}</div>
                  <div className="col-time">{t.colLastUsed}</div>
                  <div className="col-ops">{t.colOperation}</div>
                </div>
                <div className="acc-table-body">
                  {accounts.map((acc, idx) => (
                    <div className="acc-row" key={acc.phone}>
                      <div className="col-idx">{idx + 1}</div>
                      <div className="col-phone">
                        <div className="phone-main">{acc.phone}</div>
                        {acc.username && <div className="phone-sub">@{acc.username}</div>}
                      </div>
                      <div className="col-status">
                        <span
                          className={`status-pill ${
                            acc.status === 1 ? 'ok' : acc.status === 2 ? 'warn' : 'err'
                          }`}
                          title={describeAccountStatus(acc, lang)}
                        >
                          <span
                            className={`status-dot ${
                              acc.status === 1 ? 'dot-ok' : acc.status === 2 ? 'dot-warn' : 'dot-err'
                            }`}
                          />
                          <span>
                            {acc.status === 1
                              ? t.statusAvailable
                              : acc.status === 2
                              ? t.statusRestricted
                              : t.statusBanned}
                          </span>
                        </span>
                      </div>
                      <div className="col-time">{formatUnixDate(acc.timestamp)}</div>
                      <div className="col-ops">
                        <button
                          className="icon-btn"
                          title={t.refreshStatusTip}
                          disabled={refreshingPhone === acc.phone || isTaskRunning}
                          onClick={() => handleRefreshStatus(acc.phone)}
                        >
                          <IconRefresh
                            size={14}
                            className={refreshingPhone === acc.phone ? 'spin' : undefined}
                          />
                        </button>
                        <button
                          className="icon-btn"
                          title={t.exportSessionTip}
                          onClick={() => handleExportSession(acc.phone)}
                        >
                          <IconCopy size={14} />
                        </button>
                        <button
                          className="icon-btn danger"
                          title={t.deleteAccountTip}
                          disabled={isTaskRunning}
                          onClick={() => setConfirmDeletePhone(acc.phone)}
                        >
                          <IconClose size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {accounts.some((a) => a.status !== 1) && (
            <div className="panel-footer-right">
              <button
                className="btn btn-outline btn-sm"
                disabled={isTaskRunning}
                onClick={() => setConfirmClearAll(true)}
              >
                <IconTrash size={13} />
                <span>{t.clearUnable}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="sub-tabs-row">
            <div className="segmented-tabs">
              <button
                className={`seg-tab ${addTab === 'phone' ? 'active' : ''}`}
                onClick={() => setAddTab('phone')}
              >
                {t.accountsLoginTab}
              </button>
              <button
                className={`seg-tab ${addTab === 'upload' ? 'active' : ''}`}
                onClick={() => setAddTab('upload')}
              >
                {t.sessionUploadTab}
              </button>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setViewMode('list')}>
              <IconArrowLeft size={14} />
              <span>{t.backToList}</span>
            </button>
          </div>

          {addTab === 'phone' ? (
            <div className="card form-card">
              <div className="form-group">
                <div className="label-row">
                  <label className="form-label">
                    {lang === 'zh' ? '第一步：选择国际区号并发送验证码' : 'Step 1: Phone Number & Send Code'}
                  </label>
                  <input
                    className="input dial-filter-input"
                    style={{ width: 175 }}
                    type="text"
                    placeholder={lang === 'zh' ? '快速搜索国家/区号...' : 'Filter country/code...'}
                    value={dialSearch}
                    onChange={(e) => setDialSearch(e.target.value)}
                  />
                </div>
                <div className="inline-inputs">
                  <select
                    className="input dial-select"
                    value={phoneZone}
                    onChange={(e) => setPhoneZone(e.target.value)}
                  >
                    {filteredCountries.map((c) => (
                      <option key={`${c.code}_${c.dial}`} value={c.dial}>
                        {c.dial} · {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input flex-1"
                    type="text"
                    placeholder={t.phonePlaceholder}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                  />
                  <button
                    className="btn btn-primary"
                    disabled={sendingCode}
                    onClick={handleSendCode}
                  >
                    {sendingCode ? '...' : t.sendCodeBtn}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">
                  {lang === 'zh' ? '第二步：输入收到的验证码完成登录' : 'Step 2: Enter Verification Code'}
                </label>
                <div className="inline-inputs">
                  <input
                    className="input"
                    style={{ width: 200 }}
                    type="text"
                    placeholder={t.codePlaceholder}
                    value={phoneCode}
                    onChange={(e) => setPhoneCode(e.target.value)}
                  />
                  <button
                    className="btn btn-primary btn-cta"
                    disabled={loggingIn || !codeRequested}
                    onClick={handleLoginWithCode}
                  >
                    {loggingIn ? '...' : t.loginBtn}
                  </button>
                </div>
                <p className="hint-text">
                  {codeRequested
                    ? t.codeSentTip
                    : lang === 'zh'
                    ? '若账号开启了两步验证 (2FA)，点击登录后会自动弹出二级密码输入框。'
                    : 'If Two-Step Verification (2FA) is enabled, you will be prompted for your password after submitting the code.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="card upload-card">
              <div
                className="dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!uploading && e.dataTransfer.files) {
                    processUploadedFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => !uploading && fileInputRef.current?.click()}
              >
                <div className="dropzone-icon-circle">
                  <IconUploadCloud size={26} />
                </div>
                <div className="dropzone-title">{t.uploadBoxTitle}</div>
                <div className="dropzone-sub">{t.uploadBoxSub}</div>
                <div className="format-tags">
                  <span className="format-tag">Telethon .session</span>
                  <span className="format-tag">Pyrogram .session</span>
                  <span className="format-tag">StringSession .txt</span>
                  <span className="format-tag">.json</span>
                </div>
                <div className="local-pill" style={{ marginTop: 4 }}>
                  <IconShieldCheck size={13} />
                  <span>
                    {lang === 'zh'
                      ? '密钥仅在浏览器本地内存读取，零网络外传'
                      : 'Parsed strictly in browser memory · Zero server upload'}
                  </span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".session,.txt,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files) processUploadedFiles(e.target.files);
                  }}
                />
              </div>

              {uploading && (
                <div className="upload-progress-bar">
                  <span>{t.uploadingProgress.replace('{count}', String(importedCount))}</span>
                  <button
                    className="link-btn"
                    onClick={() => {
                      stopUploadRef.current = true;
                    }}
                  >
                    {t.stopUploadBtn}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* 2FA Password Modal */}
      {showTwoFaModal && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-header">
              <span>{t.twoFaTitle}</span>
              <button
                className="icon-btn"
                onClick={() => {
                  setShowTwoFaModal(false);
                  setTwoFaPassword('');
                }}
              >
                <IconClose size={15} />
              </button>
            </div>
            <div className="modal-body">
              <input
                className="input w-full"
                type="password"
                placeholder={t.twoFaPlaceholder}
                value={twoFaPassword}
                onChange={(e) => setTwoFaPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirm2FA()}
                autoFocus
              />
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setShowTwoFaModal(false);
                  setTwoFaPassword('');
                }}
              >
                {t.cancelBtn}
              </button>
              <button className="btn btn-primary" disabled={loggingIn} onClick={handleConfirm2FA}>
                {loggingIn ? '...' : t.confirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Single Confirmation */}
      {confirmDeletePhone && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-header">
              <span>{t.deleteAccountTip}</span>
              <button className="icon-btn" onClick={() => setConfirmDeletePhone(null)}>
                <IconClose size={15} />
              </button>
            </div>
            <div className="modal-body">
              <p>{t.deleteConfirm.replace('{phone}', confirmDeletePhone)}</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setConfirmDeletePhone(null)}>
                {t.cancelBtn}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => handleDeleteSingle(confirmDeletePhone)}
              >
                {t.confirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Restricted/Banned Confirmation */}
      {confirmClearAll && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-header">
              <span>{t.clearUnable}</span>
              <button className="icon-btn" onClick={() => setConfirmClearAll(false)}>
                <IconClose size={15} />
              </button>
            </div>
            <div className="modal-body">
              <p>{t.clearUnableConfirm}</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setConfirmClearAll(false)}>
                {t.cancelBtn}
              </button>
              <button className="btn btn-danger" onClick={handleClearRestrictedAndBanned}>
                {t.confirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
