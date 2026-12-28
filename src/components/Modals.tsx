import React, { useEffect, useState } from 'react';
import { TRANSLATIONS } from '../i18n';
import { AppSettings, GoogleSearchKey, Language, TelegramAccount } from '../types';
import { IconClose } from './Icons';

interface ApiSettingsModalProps {
  visible: boolean;
  settings: AppSettings;
  lang: Language;
  onClose: () => void;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
}

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({
  visible,
  settings,
  lang,
  onClose,
  onSave,
}) => {
  const t = TRANSLATIONS[lang];
  const [apiIdText, setApiIdText] = useState('');
  const [apiHashText, setApiHashText] = useState('');
  const [googleText, setGoogleText] = useState('');

  useEffect(() => {
    if (visible) {
      setApiIdText(settings.apiId ? String(settings.apiId) : '');
      setApiHashText(settings.apiHash || '');
      setGoogleText(
        (settings.googleKeys || []).map((g) => `${g.key},${g.cx}`).join('\n')
      );
    }
  }, [visible, settings]);

  if (!visible) return null;

  const handleSave = async () => {
    const parsedId = parseInt(apiIdText.trim(), 10) || 0;
    const googleKeys: GoogleSearchKey[] = googleText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [key, cx] = line.split(',').map((s) => s.trim());
        return { key: key || '', cx: cx || '' };
      })
      .filter((k) => k.key && k.cx);

    await onSave({
      apiId: parsedId,
      apiHash: apiHashText.trim(),
      googleKeys,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{t.settingsTitle}</span>
          <button className="icon-btn" onClick={onClose}>
            <IconClose size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">{t.apiIdLabel}</label>
            <input
              className="input w-full"
              type="number"
              placeholder="e.g. 12345678"
              value={apiIdText}
              onChange={(e) => setApiIdText(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">{t.apiHashLabel}</label>
            <input
              className="input w-full"
              type="text"
              placeholder="e.g. 0123456789abcdef0123456789abcdef"
              value={apiHashText}
              onChange={(e) => setApiHashText(e.target.value)}
            />
            <p className="hint-text">
              {t.apiGuide}{' '}
              <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer">
                my.telegram.org/apps ↗
              </a>
            </p>
          </div>

          <div className="form-group">
            <label className="form-label">{t.googleKeysLabel}</label>
            <textarea
              className="textarea w-full"
              rows={3}
              placeholder={t.googleKeysPlaceholder}
              value={googleText}
              onChange={(e) => setGoogleText(e.target.value)}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            {t.cancelBtn}
          </button>
          <button className="btn btn-primary btn-cta" onClick={handleSave}>
            {t.saveBtn}
          </button>
        </div>
      </div>
    </div>
  );
};

interface AccountSelectorModalProps {
  visible: boolean;
  availableAccounts: TelegramAccount[];
  lang: Language;
  onClose: () => void;
  onConfirm: (selected: TelegramAccount[]) => void;
}

export const AccountSelectorModal: React.FC<AccountSelectorModalProps> = ({
  visible,
  availableAccounts,
  lang,
  onClose,
  onConfirm,
}) => {
  const t = TRANSLATIONS[lang];
  const [selectedPhones, setSelectedPhones] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (visible) {
      setSelectedPhones(new Set(availableAccounts.map((a) => a.phone)));
    }
  }, [visible, availableAccounts]);

  if (!visible) return null;

  const allSelected =
    availableAccounts.length > 0 && selectedPhones.size === availableAccounts.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedPhones(new Set());
    } else {
      setSelectedPhones(new Set(availableAccounts.map((a) => a.phone)));
    }
  };

  const toggleOne = (phone: string) => {
    const next = new Set(selectedPhones);
    if (next.has(phone)) next.delete(phone);
    else next.add(phone);
    setSelectedPhones(next);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{t.selectAccountsTitle}</span>
          <button className="icon-btn" onClick={onClose}>
            <IconClose size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="hint-text">
            {t.selectedCount.replace('{count}', String(selectedPhones.size))}
          </div>

          <div className="selector-list">
            <label className="selector-row selector-head">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              <span>{t.colAccount}</span>
              <span style={{ marginLeft: 'auto' }}>{t.colStatus}</span>
            </label>
            {availableAccounts.map((acc) => (
              <label className="selector-row" key={acc.phone}>
                <input
                  type="checkbox"
                  checked={selectedPhones.has(acc.phone)}
                  onChange={() => toggleOne(acc.phone)}
                />
                <span style={{ fontWeight: 600 }}>
                  {acc.phone} {acc.username ? `(@${acc.username})` : ''}
                </span>
                <span className="status-pill ok" style={{ marginLeft: 'auto' }}>
                  <span className="status-dot dot-ok" />
                  {t.statusAvailable}
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            {t.cancelBtn}
          </button>
          <button
            className="btn btn-primary btn-cta"
            disabled={selectedPhones.size === 0}
            onClick={() => {
              const chosen = availableAccounts.filter((a) => selectedPhones.has(a.phone));
              onConfirm(chosen);
            }}
          >
            {t.runNowBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
