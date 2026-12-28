import React, { useState, useEffect } from 'react';
import { Building2, Plus, Trash2, Edit3, Check, X, FileSpreadsheet, ExternalLink, AlertCircle } from 'lucide-react';
import type { EnterpriseConfig, SharedFarmProfile } from '../types';
import { extractGoogleSheetId, DEFAULT_SHEET_NAME } from '../services/enterpriseService';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedEnterpriseName } from '../utils/i18nHelpers';

interface EnterpriseModalProps {
  isOpen: boolean;
  onClose: () => void;
  enterprises: EnterpriseConfig[];
  activeEnterpriseId: string;
  onSelectEnterprise: (id: string) => void;
  onSaveEnterprise: (enterprise: EnterpriseConfig) => void | Promise<void>;
  onDeleteEnterprise: (id: string) => void | Promise<void>;
  initialMode?: 'list' | 'form';
  sharedFarms?: SharedFarmProfile[];
}

const EnterpriseModal: React.FC<EnterpriseModalProps> = ({
  isOpen,
  onClose,
  enterprises,
  activeEnterpriseId,
  onSelectEnterprise,
  onSaveEnterprise,
  onDeleteEnterprise,
  initialMode = 'list',
  sharedFarms = [],
}) => {
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<'list' | 'form'>(initialMode);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [sheetName, setSheetName] = useState(DEFAULT_SHEET_NAME);
  const [sharedFarmId, setSharedFarmId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      setMode(initialMode);
      if (initialMode === 'form') {
        setEditingId(null);
        setName('');
        setSheetInput('');
        setSheetName(DEFAULT_SHEET_NAME);
        setSharedFarmId(sharedFarms[0]?.id || '');
      }
      setFormError(null);
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, initialMode, sharedFarms]);

  if (!isOpen) return null;

  const openAddForm = () => {
    setEditingId(null);
    setName('');
    setSheetInput('');
    setSheetName(DEFAULT_SHEET_NAME);
    setSharedFarmId(sharedFarms[0]?.id || '');
    setFormError(null);
    setMode('form');
  };

  const openEditForm = (ent: EnterpriseConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(ent.id);
    setName(ent.name);
    setSheetInput(ent.sheetId);
    setSheetName(ent.sheetName || DEFAULT_SHEET_NAME);
    setSharedFarmId(ent.sharedFarmId || '');
    setFormError(null);
    setMode('form');
  };

  const handleDelete = async (ent: EnterpriseConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    await onDeleteEnterprise(ent.id);
  };

  const extractedId = extractGoogleSheetId(sheetInput);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, 100);
    const parsedId = extractGoogleSheetId(sheetInput).slice(0, 128);
    const trimmedSheetName = (sheetName.trim() || DEFAULT_SHEET_NAME).slice(0, 100);

    if (!trimmedName) {
      setFormError(t('Вкажіть назву підприємства.', 'Please enter a farm/enterprise name.'));
      return;
    }
    if (!parsedId || parsedId.length < 15) {
      setFormError(
        t(
          'Вкажіть коректне посилання на Google Таблицю або її ID.',
          'Please enter a valid Google Sheet URL or Sheet ID.'
        )
      );
      return;
    }

    const existing = editingId ? enterprises.find((ent) => ent.id === editingId) : null;
    const saved: EnterpriseConfig = {
      id: editingId || `ent-${Date.now()}`,
      name: trimmedName,
      sheetId: parsedId,
      sheetName: trimmedSheetName,
      ...(existing?.isDefault !== undefined ? { isDefault: existing.isDefault } : {}),
      ...(sharedFarmId.trim() ? { sharedFarmId: sharedFarmId.trim() } : {}),
    };

    setIsSaving(true);
    setFormError(null);
    try {
      await onSaveEnterprise(saved);
      if (initialMode === 'form' && enterprises.length === 0) {
        onClose();
      } else {
        setMode('list');
      }
    } catch {
      setFormError(
        t(
          'Не вдалося зберегти господарство. Спробуйте ще раз.',
          'Failed to save farm. Please try again.'
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-gray-900 rounded-[2rem] shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-500/25">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-gray-900 dark:text-white tracking-tight">
                {mode === 'list'
                  ? t('Підприємства (Google Таблиці)', 'Enterprises (Google Sheets)')
                  : editingId
                  ? t('Редагувати підприємство', 'Edit enterprise')
                  : t('Додати підприємство', 'Add enterprise')}
              </h2>
              <p className="text-[11px] font-bold text-gray-400">
                {mode === 'list'
                  ? t(
                      'Оберіть господарство для завантаження даних датчиків',
                      'Select a farm to load sensor data'
                    )
                  : t(
                      'Підключіть Google Таблицю з даними датчиків',
                      'Connect a Google Sheet containing sensor data'
                    )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
            aria-label={t('Закрити', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-grow overflow-y-auto custom-scrollbar p-5 sm:p-6">
          {mode === 'list' ? (
            <div className="space-y-3">
              {enterprises.map((ent) => {
                const isActive = ent.id === activeEnterpriseId;
                return (
                  <div
                    key={ent.id}
                    onClick={() => {
                      onSelectEnterprise(ent.id);
                      onClose();
                    }}
                    className={`group flex items-center justify-between gap-3 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-900/20 shadow-md shadow-blue-500/10'
                        : 'border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40 hover:border-blue-300 dark:hover:border-blue-800'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-white dark:bg-gray-800 text-gray-400 border border-gray-200 dark:border-gray-700'
                        }`}
                      >
                        {isActive ? <Check className="w-4 h-4 stroke-[3]" /> : <FileSpreadsheet className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-gray-900 dark:text-white truncate">
                            {getLocalizedEnterpriseName(ent.name, lang)}
                          </span>
                          {isActive && (
                            <span className="px-2 py-0.5 text-[9px] font-black uppercase rounded-md bg-blue-600 text-white tracking-wider">
                              {t('Активне', 'Active')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-gray-400 font-medium">
                          <span className="truncate max-w-[180px] sm:max-w-[260px]" title={ent.sheetId}>
                            ID: {ent.sheetId}
                          </span>
                          <span>•</span>
                          <span>
                            {t('Аркуш:', 'Sheet:')}{' '}
                            <strong className="text-gray-600 dark:text-gray-300">
                              {ent.sheetName || DEFAULT_SHEET_NAME}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${ent.sheetId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-xl transition-all"
                        title={t('Відкрити Google Таблицю', 'Open Google Sheet')}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        onClick={(e) => openEditForm(ent, e)}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl transition-all"
                        title={t('Редагувати', 'Edit')}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => handleDelete(ent, e)}
                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
                        title={t('Видалити', 'Delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <button
                onClick={openAddForm}
                className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 dark:hover:border-blue-500 text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                {t('Додати нове підприємство (Google Таблицю)', 'Add new enterprise (Google Sheet)')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {formError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400 text-xs font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                  {t('Назва підприємства *', 'Enterprise / Farm name *')}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('Наприклад: ФГ Світанок або Теплиця №2', 'e.g., Sunrise Farm or Greenhouse #2')}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                  {t('Посилання на Google Таблицю або Sheet ID *', 'Google Sheet URL or Sheet ID *')}
                </label>
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {sheetInput.trim() && (
                  <p className="mt-1.5 text-[11px] font-bold text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">
                      {t('Розпізнаний ID:', 'Detected ID:')}{' '}
                      <strong className="text-gray-800 dark:text-gray-200 font-mono">{extractedId || '—'}</strong>
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                  {t('Назва аркуша (Sheet)', 'Sheet tab name')}
                </label>
                <input
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  placeholder="data"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1.5 text-[11px] text-gray-400 font-medium leading-relaxed">
                  {t(
                    'Для коректного завантаження у Google Таблиці має бути відкритий доступ: ',
                    'For data loading, the Google Sheet must be shared as: '
                  )}
                  <strong className="text-gray-600 dark:text-gray-300">
                    {t('«Усі, хто має посилання — Переглядач»', '"Anyone with the link — Viewer"')}
                  </strong>
                  .
                </p>
              </div>

              {sharedFarms.length > 0 && (
                <div>
                  <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                    {t('Господарство в екосистемі Harvest Consulting', 'Harvest Consulting Ecosystem Farm')}
                  </label>
                  <select
                    value={sharedFarmId}
                    onChange={(e) => setSharedFarmId(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">{t('Не прив’язано (окреме)', 'Not linked (standalone)')}</option>
                    {sharedFarms.map((farm) => (
                      <option key={farm.id} value={farm.id}>
                        {farm.farmName}
                        {farm.region ? ` — ${farm.region}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="px-4 py-2.5 rounded-xl text-xs font-black uppercase text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all"
                >
                  {t('Назад', 'Back')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-600/25 active:scale-95 transition-all disabled:opacity-60"
                >
                  {isSaving
                    ? t('Збереження...', 'Saving...')
                    : editingId
                    ? t('Зберегти зміни', 'Save changes')
                    : t('Підключити', 'Connect')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default EnterpriseModal;
