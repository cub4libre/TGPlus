import React from 'react';
import { TRANSLATIONS } from '../i18n';
import { AppSettings, Language } from '../types';
import { IconPlane } from './Icons';

interface MessengerPanelProps {
  settings: AppSettings;
  lang: Language;
  isTaskRunning: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onGoToScraper: () => void;
  onStartBulkMessage: (targets: string[], message: string, waitMin: number, waitMax: number) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const MessengerPanel: React.FC<MessengerPanelProps> = ({
  settings,
  lang,
  isTaskRunning,
  onUpdateSettings,
  onGoToScraper,
  onStartBulkMessage,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];

  const targetList = settings.message_usernames
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const handleLaunch = () => {
    if (isTaskRunning) {
      onToast(t.runningDisableTip, 'error');
      return;
    }
    if (targetList.length === 0) {
      onToast(
        lang === 'zh'
          ? '请先输入至少一个用户名、手机号或群链接'
          : 'Please enter at least one target username, phone number, or group link',
        'error'
      );
      return;
    }
    if (!settings.message_message.trim()) {
      onToast(lang === 'zh' ? '群发消息内容不能为空' : 'Message content cannot be empty', 'error');
      return;
    }
    const min = Math.max(5, Number(settings.message_wait_min) || 20);
    const max = Math.max(min, Number(settings.message_wait_max) || 25);
    onStartBulkMessage(targetList, settings.message_message, min, max);
  };

  return (
    <div className="panel">
      <div className="card form-card">
        <div className="form-group">
          <div className="label-row">
            <label className="form-label">
              <span>{t.msgTargetsLabel}</span>
              <span className="count-chip">
                {lang === 'zh' ? `${targetList.length} 个目标` : `${targetList.length}`}
              </span>
            </label>
            <button className="link-btn" onClick={onGoToScraper}>
              {t.getUsernamesNow} →
            </button>
          </div>
          <textarea
            className="textarea w-full"
            rows={5}
            placeholder={t.msgTargetsPlaceholder}
            value={settings.message_usernames}
            onChange={(e) => onUpdateSettings({ message_usernames: e.target.value })}
          />
        </div>

        <div className="form-group">
          <label className="form-label">{t.msgContentLabel}</label>
          <textarea
            className="textarea w-full"
            rows={4}
            placeholder={t.msgContentPlaceholder}
            value={settings.message_message}
            onChange={(e) => onUpdateSettings({ message_message: e.target.value })}
          />
        </div>

        <div className="form-group">
          <label className="form-label">{t.msgIntervalLabel}</label>
          <div className="inline-inputs">
            <div className="interval-capsule">
              <input
                className="input"
                type="number"
                min={5}
                value={settings.message_wait_min}
                onChange={(e) =>
                  onUpdateSettings({ message_wait_min: Math.max(5, Number(e.target.value) || 5) })
                }
              />
              <span className="unit-label">~</span>
              <input
                className="input"
                type="number"
                min={5}
                value={settings.message_wait_max}
                onChange={(e) =>
                  onUpdateSettings({ message_wait_max: Math.max(5, Number(e.target.value) || 10) })
                }
              />
              <span className="unit-label">{lang === 'zh' ? '秒' : 'sec'}</span>
            </div>
            <span className="hint-text">
              {lang === 'zh'
                ? '多账号并发时自动均摊等待间隔'
                : 'Scaled automatically across concurrent accounts'}
            </span>
          </div>
        </div>
      </div>

      <button
        className={`btn btn-primary btn-cta btn-lg w-full ${isTaskRunning ? 'btn-disabled' : ''}`}
        title={isTaskRunning ? t.runningDisableTip : ''}
        onClick={handleLaunch}
      >
        <IconPlane size={15} />
        <span>{t.startMessageBtn}</span>
      </button>
    </div>
  );
};
