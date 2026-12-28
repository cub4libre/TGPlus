import React from 'react';
import { TRANSLATIONS } from '../i18n';
import { AppSettings, Language } from '../types';
import { IconUserPlus } from './Icons';

interface InviterPanelProps {
  settings: AppSettings;
  lang: Language;
  isTaskRunning: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onGoToScraper: () => void;
  onStartBulkInvite: (usernames: string[], groupLink: string, waitMin: number, waitMax: number) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const InviterPanel: React.FC<InviterPanelProps> = ({
  settings,
  lang,
  isTaskRunning,
  onUpdateSettings,
  onGoToScraper,
  onStartBulkInvite,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];

  const userList = settings.invite_usernames
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);

  const handleLaunch = () => {
    if (isTaskRunning) {
      onToast(t.runningDisableTip, 'error');
      return;
    }
    const groupLink = settings.invite_link.trim();
    if (!groupLink) {
      onToast(t.inviteGroupPlaceholder, 'error');
      return;
    }
    if (userList.length === 0) {
      onToast(
        lang === 'zh' ? '请输入待邀请的用户名列表' : 'Please enter usernames to invite',
        'error'
      );
      return;
    }
    const min = Math.max(5, Number(settings.invite_wait_min) || 30);
    const max = Math.max(min, Number(settings.invite_wait_max) || 35);
    onStartBulkInvite(userList, groupLink, min, max);
  };

  return (
    <div className="panel">
      <div className="card form-card">
        <div className="form-group">
          <label className="form-label">{t.inviteGroupLabel}</label>
          <input
            className="input w-full"
            type="text"
            placeholder={t.inviteGroupPlaceholder}
            value={settings.invite_link}
            onChange={(e) => onUpdateSettings({ invite_link: e.target.value })}
          />
        </div>

        <div className="form-group">
          <div className="label-row">
            <label className="form-label">
              <span>{t.inviteUsersLabel}</span>
              <span className="count-chip">
                {lang === 'zh' ? `${userList.length} 人` : `${userList.length}`}
              </span>
            </label>
            <button className="link-btn" onClick={onGoToScraper}>
              {t.getUsernamesNow} →
            </button>
          </div>
          <textarea
            className="textarea w-full"
            rows={6}
            placeholder={t.inviteUsersPlaceholder}
            value={settings.invite_usernames}
            onChange={(e) => onUpdateSettings({ invite_usernames: e.target.value })}
          />
        </div>

        <div className="form-group">
          <label className="form-label">{t.inviteIntervalLabel}</label>
          <div className="inline-inputs">
            <div className="interval-capsule">
              <input
                className="input"
                type="number"
                min={5}
                value={settings.invite_wait_min}
                onChange={(e) =>
                  onUpdateSettings({ invite_wait_min: Math.max(5, Number(e.target.value) || 5) })
                }
              />
              <span className="unit-label">~</span>
              <input
                className="input"
                type="number"
                min={5}
                value={settings.invite_wait_max}
                onChange={(e) =>
                  onUpdateSettings({ invite_wait_max: Math.max(5, Number(e.target.value) || 10) })
                }
              />
              <span className="unit-label">{lang === 'zh' ? '秒' : 'sec'}</span>
            </div>
            <span className="hint-text">
              {lang === 'zh'
                ? '每个执行账号会自动先加入目标群组'
                : 'Selected accounts join target group automatically'}
            </span>
          </div>
        </div>
      </div>

      <button
        className={`btn btn-primary btn-cta btn-lg w-full ${isTaskRunning ? 'btn-disabled' : ''}`}
        title={isTaskRunning ? t.runningDisableTip : ''}
        onClick={handleLaunch}
      >
        <IconUserPlus size={16} />
        <span>{t.startInviteBtn}</span>
      </button>
    </div>
  );
};
