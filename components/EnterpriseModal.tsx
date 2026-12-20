import React, { useState, useEffect } from 'react';
import { Building2, Plus, Trash2, Edit3, Check, X, FileSpreadsheet, ExternalLink, AlertCircle } from 'lucide-react';
import type { EnterpriseConfig } from '../types';
import { extractGoogleSheetId, DEFAULT_SHEET_NAME } from '../services/enterpriseService';

interface EnterpriseModalProps {
  isOpen: boolean;
  onClose: () => void;
  enterprises: EnterpriseConfig[];
  activeEnterpriseId: string;
  onSelectEnterprise: (id: string) => void;
  onSaveEnterprise: (enterprise: EnterpriseConfig) => void;
  onDeleteEnterprise: (id: string) => void;
}

const EnterpriseModal: React.FC<EnterpriseModalProps> = ({
  isOpen,
  onClose,
  enterprises,
  activeEnterpriseId,
  onSelectEnterprise,
  onSaveEnterprise,
  onDeleteEnterprise,
}) => {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [sheetName, setSheetName] = useState(DEFAULT_SHEET_NAME);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      setMode('list');
      setFormError(null);
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const openAddForm = () => {
    setEditingId(null);
    setName('');
    setSheetInput('');
    setSheetName(DEFAULT_SHEET_NAME);
    setFormError(null);
    setMode('form');
  };

  const openEditForm = (ent: EnterpriseConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(ent.id);
    setName(ent.name);
    setSheetInput(ent.sheetId);
    setSheetName(ent.sheetName || DEFAULT_SHEET_NAME);
    setFormError(null);
    setMode('form');
  };

  const handleDelete = (ent: EnterpriseConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    if (enterprises.length <= 1) return;
    onDeleteEnterprise(ent.id);
  };

  const extractedId = extractGoogleSheetId(sheetInput);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedId = extractGoogleSheetId(sheetInput);
    const trimmedSheetName = sheetName.trim() || DEFAULT_SHEET_NAME;

    if (!trimmedName) {
      setFormError('Вкажіть назву підприємства.');
      return;
    }
    if (!parsedId || parsedId.length < 15) {
      setFormError('Вкажіть коректне посилання на Google Таблицю або її ID.');
      return;
    }

    const existing = editingId ? enterprises.find(ent => ent.id === editingId) : null;
    const saved: EnterpriseConfig = {
      id: editingId || `ent-${Date.now()}`,
      name: trimmedName,
      sheetId: parsedId,
      sheetName: trimmedSheetName,
      isDefault: existing?.isDefault,
    };

    onSaveEnterprise(saved);
    setMode('list');
    setFormError(null);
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
                {mode === 'list' ? 'Підприємства (Google Таблиці)' : editingId ? 'Редагувати підприємство' : 'Додати підприємство'}
              </h2>
              <p className="text-[11px] font-bold text-gray-400">
                {mode === 'list'
                  ? 'Оберіть господарство для завантаження даних датчиків'
                  : 'Підключіть Google Таблицю з даними датчиків'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
            aria-label="Закрити"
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
                            {ent.name}
                          </span>
                          {isActive && (
                            <span className="px-2 py-0.5 text-[9px] font-black uppercase rounded-md bg-blue-600 text-white tracking-wider">
                              Активне
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-gray-400 font-medium">
                          <span className="truncate max-w-[180px] sm:max-w-[260px]" title={ent.sheetId}>
                            ID: {ent.sheetId}
                          </span>
                          <span>•</span>
                          <span>Аркуш: <strong className="text-gray-600 dark:text-gray-300">{ent.sheetName || DEFAULT_SHEET_NAME}</strong></span>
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
                        title="Відкрити Google Таблицю"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        onClick={(e) => openEditForm(ent, e)}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl transition-all"
                        title="Редагувати"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {enterprises.length > 1 && (
                        <button
                          onClick={(e) => handleDelete(ent, e)}
                          className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
                          title="Видалити"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                onClick={openAddForm}
                className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 dark:hover:border-blue-500 text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                Додати нове підприємство (Google Таблицю)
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
                  Назва підприємства *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Наприклад: ФГ Світанок або Теплиця №2"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                  Посилання на Google Таблицю або Sheet ID *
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
                      Розпізнаний ID: <strong className="text-gray-800 dark:text-gray-200 font-mono">{extractedId || '—'}</strong>
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1.5 tracking-wider">
                  Назва аркуша (Sheet)
                </label>
                <input
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  placeholder="data"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1.5 text-[11px] text-gray-400 font-medium leading-relaxed">
                  Для коректного завантаження у Google Таблиці має бути відкритий доступ: <strong className="text-gray-600 dark:text-gray-300">«Усі, хто має посилання — Переглядач»</strong>.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="px-4 py-2.5 rounded-xl text-xs font-black uppercase text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-600/25 active:scale-95 transition-all"
                >
                  {editingId ? 'Зберегти зміни' : 'Підключити'}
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
