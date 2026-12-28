import React, { useEffect, useRef, useState } from 'react';
import { TRANSLATIONS } from '../i18n';
import { Language, ScrapedRecord, ScrapeProgress, TaskProgress } from '../types';
import { IconAlert, IconCopy, IconDownload, IconPlane, IconStop } from './Icons';

interface DashboardPanelProps {
  lang: Language;
  activeKind: 'scrape' | 'message' | 'invite';
  isTaskRunning: boolean;
  scrapeProgress: ScrapeProgress;
  messageProgress: TaskProgress;
  inviteProgress: TaskProgress;
  onStopTask: () => void;
  onSendScrapedToMessage: (usernamesText: string) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function sanitizeColoredLog(raw: string): string {
  const tokens: Array<{ placeholder: string; tag: string }> = [
    { placeholder: '__OPEN_BLUE__', tag: '<span class="blueSpan">' },
    { placeholder: '__OPEN_GREEN__', tag: '<span class="greenSpan">' },
    { placeholder: '__OPEN_RED__', tag: '<span class="redSpan">' },
    { placeholder: '__CLOSE_SPAN__', tag: '</span>' },
  ];
  let s = raw;
  for (const tk of tokens) {
    s = s.split(tk.tag).join(tk.placeholder);
  }
  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  for (const tk of tokens) {
    s = s.split(tk.placeholder).join(tk.tag);
  }
  return s;
}

function extractTargetString(rec: ScrapedRecord): string {
  if ('username' in rec && rec.username) return rec.username;
  if ('link' in rec && rec.link) return rec.link;
  return '';
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  lang,
  activeKind,
  isTaskRunning,
  scrapeProgress,
  messageProgress,
  inviteProgress,
  onStopTask,
  onSendScrapedToMessage,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  const [tab, setTab] = useState<'scrape' | 'message' | 'invite'>(activeKind);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTab(activeKind);
  }, [activeKind]);

  const currentLogs =
    tab === 'scrape'
      ? scrapeProgress.log
      : tab === 'message'
      ? messageProgress.log
      : inviteProgress.log;

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [currentLogs.length, tab]);

  const scrapePct = scrapeProgress.finish
    ? 100
    : scrapeProgress.total > 0
    ? Math.min(100, Math.round((scrapeProgress.completed / scrapeProgress.total) * 100))
    : 0;

  const msgPct = messageProgress.finish
    ? 100
    : messageProgress.total > 0
    ? Math.min(
        100,
        Math.round(((messageProgress.completed + messageProgress.fail) / messageProgress.total) * 100)
      )
    : 0;

  const invPct = inviteProgress.finish
    ? 100
    : inviteProgress.total > 0
    ? Math.min(
        100,
        Math.round(((inviteProgress.completed + inviteProgress.fail) / inviteProgress.total) * 100)
      )
    : 0;

  const currentPct = tab === 'scrape' ? scrapePct : tab === 'message' ? msgPct : invPct;

  const handleExportCsv = () => {
    const rows = scrapeProgress.data;
    if (!rows || rows.length === 0) return;

    const keys = Object.keys(rows[0]);
    const escapeCsv = (val: unknown) => {
      const str = val === undefined || val === null ? '' : String(val);
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [keys.join(',')];
    for (const row of rows) {
      const record = row as unknown as Record<string, unknown>;
      lines.push(keys.map((k) => escapeCsv(record[k])).join(','));
    }

    const csvContent = '\uFEFF' + lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const rawName = scrapeProgress.group_link.split('t.me/').pop() || 'scraped_data';
    const cleanName = rawName.replace(/[^a-zA-Z0-9_+-]/g, '_') || 'scraped_data';

    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanName}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    onToast(t.exportSuccess, 'success');
  };

  const handleCopyScraped = async () => {
    const list = scrapeProgress.data.map(extractTargetString).filter(Boolean);
    if (list.length === 0) return;
    await navigator.clipboard.writeText(list.join('\n'));
    onToast(t.copiedSuccess, 'success');
  };

  const handleToMessage = () => {
    const list = scrapeProgress.data.map(extractTargetString).filter(Boolean);
    if (list.length === 0) return;
    onSendScrapedToMessage(list.join('\n'));
  };

  const isCurrentTabRunning = isTaskRunning && activeKind === tab;

  return (
    <div className="panel">
      <div className="sub-tabs-row">
        <div className="segmented-tabs">
          <button
            className={`seg-tab ${tab === 'scrape' ? 'active' : ''}`}
            onClick={() => setTab('scrape')}
          >
            {t.dashScrapeTitle} ({scrapePct}%)
          </button>
          <button
            className={`seg-tab ${tab === 'message' ? 'active' : ''}`}
            onClick={() => setTab('message')}
          >
            {t.dashMessageTitle} ({msgPct}%)
          </button>
          <button
            className={`seg-tab ${tab === 'invite' ? 'active' : ''}`}
            onClick={() => setTab('invite')}
          >
            {t.dashInviteTitle} ({invPct}%)
          </button>
        </div>
      </div>

      <div className="card dash-body-card">
        <div>
          <div className="progress-header-row" style={{ marginBottom: 6 }}>
            <span>
              {tab === 'scrape'
                ? t.dashScrapeTitle
                : tab === 'message'
                ? t.dashMessageTitle
                : t.dashInviteTitle}
            </span>
            <span>{currentPct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${currentPct}%` }} />
          </div>
        </div>

        {tab === 'scrape' ? (
          <div className="stats-grid two-cols">
            <div className="stat-tile tile-blue">
              <div className="stat-num blue">{scrapeProgress.total}</div>
              <div className="stat-label">{t.statTotal}</div>
            </div>
            <div className="stat-tile tile-green">
              <div className="stat-num green">{scrapeProgress.completed}</div>
              <div className="stat-label">
                <span>{t.statScraped}</span>
                {scrapeProgress.detail && (
                  <span className="detail-hint" title={scrapeProgress.detail}>
                    ⓘ
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="stats-grid four-cols">
            <div className="stat-tile tile-blue">
              <div className="stat-num blue">
                {tab === 'message' ? messageProgress.total : inviteProgress.total}
              </div>
              <div className="stat-label">{t.statTotal}</div>
            </div>
            <div className="stat-tile tile-green">
              <div className="stat-num green">
                {tab === 'message' ? messageProgress.completed : inviteProgress.completed}
              </div>
              <div className="stat-label">{t.statCompleted}</div>
            </div>
            <div className="stat-tile">
              <div className="stat-num muted">
                {tab === 'message' ? messageProgress.await : inviteProgress.await}
              </div>
              <div className="stat-label">{t.statAwaiting}</div>
            </div>
            <div className="stat-tile tile-red">
              <div className="stat-num red">
                {tab === 'message' ? messageProgress.fail : inviteProgress.fail}
              </div>
              <div className="stat-label">{t.statFailed}</div>
            </div>
          </div>
        )}

        <div className="terminal-wrap">
          <div className="terminal-bar">
            <div className="terminal-dots">
              <i />
              <i />
              <i />
            </div>
            <span>
              {tab === 'scrape'
                ? t.scrapeLogLabel
                : tab === 'message'
                ? t.messageLogLabel
                : t.inviteLogLabel}
            </span>
            <span>{currentLogs.length} lines</span>
          </div>
          <div className="log-terminal" ref={logRef}>
            {currentLogs.length === 0 ? (
              <div className="log-empty">
                {lang === 'zh' ? '// 暂无任务执行日志...' : '// Waiting for task output...'}
              </div>
            ) : (
              currentLogs.map((line, i) => (
                <p key={i} dangerouslySetInnerHTML={{ __html: sanitizeColoredLog(line) }} />
              ))
            )}
          </div>
        </div>

        {isCurrentTabRunning && (
          <div className="warn-banner">
            <IconAlert size={14} />
            <span>{t.doNotCloseTip}</span>
          </div>
        )}

        <div className="dash-actions">
          {isCurrentTabRunning ? (
            <button className="btn btn-danger btn-sm" onClick={onStopTask}>
              <IconStop size={13} />
              <span>{t.stopTaskBtn}</span>
            </button>
          ) : (
            tab === 'scrape' && (
              <>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={scrapeProgress.data.length === 0}
                  onClick={handleExportCsv}
                >
                  <IconDownload size={14} />
                  <span>{t.exportCsvBtn}</span>
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={scrapeProgress.data.length === 0}
                  onClick={handleCopyScraped}
                >
                  <IconCopy size={14} />
                  <span>{t.copyBtn}</span>
                </button>
                <button
                  className="btn btn-primary btn-cta btn-sm"
                  disabled={scrapeProgress.data.length === 0}
                  onClick={handleToMessage}
                >
                  <IconPlane size={13} />
                  <span>{t.toMessageBtn}</span>
                </button>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
};
