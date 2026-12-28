import React, { useState } from 'react';
import { TRANSLATIONS } from '../i18n';
import { ScrapeMemberFilters } from '../services/telegramService';
import { AppSettings, Language, ScraperSubTab } from '../types';
import { IconSearch } from './Icons';

interface ScraperPanelProps {
  settings: AppSettings;
  lang: Language;
  isTaskRunning: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onStartMemberScrape: (groupLink: string, count: number, filters: ScrapeMemberFilters) => void;
  onStartKeywordScrape: (keywords: string[], count: number, isGroup: boolean) => void;
  onStartNearbyScrape: (geo: string, includeGroups: boolean, includeUsers: boolean) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ScraperPanel: React.FC<ScraperPanelProps> = ({
  settings,
  lang,
  isTaskRunning,
  onUpdateSettings,
  onStartMemberScrape,
  onStartKeywordScrape,
  onStartNearbyScrape,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  const [subTab, setSubTab] = useState<ScraperSubTab>('scrape-member');

  const kwCount = settings.keywords
    .split(/\r?\n/)
    .map((k) => k.trim())
    .filter(Boolean).length;

  const handleStart = () => {
    if (isTaskRunning) {
      onToast(t.runningDisableTip, 'error');
      return;
    }

    if (subTab === 'scrape-member') {
      const link = settings.scrape_link.trim();
      if (!link) {
        onToast(t.groupLinkPlaceholder, 'error');
        return;
      }
      onStartMemberScrape(link, Math.max(1, Number(settings.scrape_numbers) || 500), {
        scrape_phone: settings.scrape_phone,
        remove_admin: settings.scrape_admin,
        scrape_hidden_member: settings.scrape_hidden_member,
        last_seen_days: settings.scrape_active_day ? Number(settings.scrape_active_day) : undefined,
      });
    } else if (subTab === 'scrape-keyword') {
      const kwList = settings.keywords
        .split(/\r?\n/)
        .map((k) => k.trim())
        .filter(Boolean);
      if (kwList.length === 0) {
        onToast(t.keywordsPlaceholder, 'error');
        return;
      }
      if (kwList.length > 5) {
        onToast(lang === 'zh' ? '单次最多输入 5 个关键词' : 'Maximum 5 keywords at a time', 'error');
        return;
      }
      onStartKeywordScrape(
        kwList,
        Math.max(1, Number(settings.keyword_scrape_num) || 20),
        settings.keyword_group === '1'
      );
    } else {
      const geo = settings.geo_data.trim();
      if (!geo) {
        onToast(t.gpsPlaceholder, 'error');
        return;
      }
      if (!settings.nearby_group && !settings.nearby_username) {
        onToast(
          lang === 'zh' ? '请至少勾选采集附近群组或附近用户' : 'Select nearby groups or nearby users',
          'error'
        );
        return;
      }
      onStartNearbyScrape(geo, settings.nearby_group, settings.nearby_username);
    }
  };

  return (
    <div className="panel">
      <div className="sub-tabs-row">
        <div className="segmented-tabs">
          <button
            className={`seg-tab ${subTab === 'scrape-member' ? 'active' : ''}`}
            onClick={() => setSubTab('scrape-member')}
          >
            {t.subTabMember}
          </button>
          <button
            className={`seg-tab ${subTab === 'scrape-keyword' ? 'active' : ''}`}
            onClick={() => setSubTab('scrape-keyword')}
          >
            {t.subTabKeyword}
          </button>
          <button
            className={`seg-tab ${subTab === 'scrape-location' ? 'active' : ''}`}
            onClick={() => setSubTab('scrape-location')}
          >
            {t.subTabLocation}
          </button>
        </div>
      </div>

      <div className="card form-card">
        {subTab === 'scrape-member' && (
          <>
            <div className="form-group">
              <label className="form-label">{t.groupLinkLabel}</label>
              <input
                className="input w-full"
                type="text"
                placeholder={t.groupLinkPlaceholder}
                value={settings.scrape_link}
                onChange={(e) => onUpdateSettings({ scrape_link: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t.optionalFilter}</label>
              <div className="radio-pills">
                <label className={`option-pill ${settings.scrape_active_day === '' ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="active_day"
                    checked={settings.scrape_active_day === ''}
                    onChange={() => onUpdateSettings({ scrape_active_day: '' })}
                  />
                  <span>{t.activeAll}</span>
                </label>
                <label className={`option-pill ${settings.scrape_active_day === '1' ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="active_day"
                    checked={settings.scrape_active_day === '1'}
                    onChange={() => onUpdateSettings({ scrape_active_day: '1' })}
                  />
                  <span>{t.active24h}</span>
                </label>
                <label className={`option-pill ${settings.scrape_active_day === '7' ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="active_day"
                    checked={settings.scrape_active_day === '7'}
                    onChange={() => onUpdateSettings({ scrape_active_day: '7' })}
                  />
                  <span>{t.active7d}</span>
                </label>
              </div>

              <div className="filter-grid">
                <label className={`option-pill ${settings.scrape_admin ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scrape_admin}
                    onChange={(e) => onUpdateSettings({ scrape_admin: e.target.checked })}
                  />
                  <span>{t.removeAdmin}</span>
                </label>
                <label className={`option-pill ${settings.scrape_phone ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scrape_phone}
                    onChange={(e) => onUpdateSettings({ scrape_phone: e.target.checked })}
                  />
                  <span>{t.scrapePhone}</span>
                </label>
                <label className={`option-pill span-2 ${settings.scrape_hidden_member ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scrape_hidden_member}
                    onChange={(e) => onUpdateSettings({ scrape_hidden_member: e.target.checked })}
                  />
                  <span>{t.scrapeHidden}</span>
                </label>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.scrapeCountLabel}</label>
              <div className="inline-inputs">
                <input
                  className="input"
                  style={{ width: 150, fontWeight: 600 }}
                  type="number"
                  min={1}
                  max={100000}
                  value={settings.scrape_numbers}
                  onChange={(e) =>
                    onUpdateSettings({ scrape_numbers: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
                <span className="hint-text">
                  {lang === 'zh'
                    ? '（超过 4,000 人且为万人大群时，自动启用 a-z0-9 穷举突破上限）'
                    : '(Auto-enables a-z0-9 deep search when > 4,000 on 10k+ groups)'}
                </span>
              </div>
            </div>
          </>
        )}

        {subTab === 'scrape-keyword' && (
          <>
            <div className="form-group">
              <div className="label-row">
                <label className="form-label">
                  <span>{t.keywordsLabel}</span>
                  <span className="count-chip">{kwCount} / 5</span>
                </label>
              </div>
              <textarea
                className="textarea w-full"
                rows={4}
                placeholder={t.keywordsPlaceholder}
                value={settings.keywords}
                onChange={(e) => onUpdateSettings({ keywords: e.target.value })}
              />
            </div>

            <div className="form-group">
              <div className="radio-pills">
                <label className={`option-pill ${settings.keyword_group === '1' ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="kw_type"
                    checked={settings.keyword_group === '1'}
                    onChange={() => onUpdateSettings({ keyword_group: '1' })}
                  />
                  <span>{t.radioScrapeGroup}</span>
                </label>
                <label className={`option-pill ${settings.keyword_group === '0' ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="kw_type"
                    checked={settings.keyword_group === '0'}
                    onChange={() => onUpdateSettings({ keyword_group: '0' })}
                  />
                  <span>{t.radioScrapeChannel}</span>
                </label>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.linkCountLabel}</label>
              <input
                className="input"
                style={{ width: 150, fontWeight: 600 }}
                type="number"
                min={1}
                max={500}
                value={settings.keyword_scrape_num}
                onChange={(e) =>
                  onUpdateSettings({ keyword_scrape_num: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </div>
          </>
        )}

        {subTab === 'scrape-location' && (
          <>
            <div className="form-group">
              <label className="form-label">{t.gpsLabel}</label>
              <textarea
                className="textarea w-full"
                rows={3}
                placeholder={t.gpsPlaceholder}
                value={settings.geo_data}
                onChange={(e) => onUpdateSettings({ geo_data: e.target.value })}
              />
            </div>

            <div className="filter-grid">
              <label className={`option-pill ${settings.nearby_group ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={settings.nearby_group}
                  onChange={(e) => onUpdateSettings({ nearby_group: e.target.checked })}
                />
                <span>{t.scrapeNearbyGroup}</span>
              </label>
              <label className={`option-pill ${settings.nearby_username ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={settings.nearby_username}
                  onChange={(e) => onUpdateSettings({ nearby_username: e.target.checked })}
                />
                <span>{t.scrapeNearbyUser}</span>
              </label>
            </div>
          </>
        )}
      </div>

      <button
        className={`btn btn-primary btn-cta btn-lg w-full ${isTaskRunning ? 'btn-disabled' : ''}`}
        title={isTaskRunning ? t.runningDisableTip : ''}
        onClick={handleStart}
      >
        <IconSearch size={16} />
        <span>{t.startScrapeBtn}</span>
      </button>
    </div>
  );
};
