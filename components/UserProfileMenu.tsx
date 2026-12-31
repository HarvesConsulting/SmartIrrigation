import React, { useState, useRef, useEffect } from 'react';
import { Building2, LogOut, ChevronDown, CheckCircle2, Eye, LogIn, ArrowLeftRight, BarChart3, Compass, RotateCcw, Activity, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { isAdminEmail } from '../services/loginStatsService';
import { downloadUkrainianVoiceDictionary } from '../utils/voiceDictionaryUk';

interface UserProfileMenuProps {
  enterpriseCount: number;
  onOpenEnterprises: () => void;
  onOpenDiagnostics?: () => void;
  onOpenLoginStats?: () => void;
  hasDemoChanges?: boolean;
  onResetDemo?: () => void;
  onCreateOwnFarm?: () => void;
  onStartGuide?: () => void;
  compact?: boolean;
}

const UserProfileMenu: React.FC<UserProfileMenuProps> = ({
  enterpriseCount,
  onOpenEnterprises,
  onOpenDiagnostics,
  onOpenLoginStats,
  hasDemoChanges = false,
  onResetDemo,
  onCreateOwnFarm,
  onStartGuide,
  compact = false,
}) => {
  const { user, profile, isDemoMode, signInWithGoogle, signOutUser, exitDemoMode, authLoading } = useAuth();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user && !isDemoMode) return null;

  if (!user && isDemoMode) {
    return (
      <div className="relative shrink-0" ref={menuRef}>
        <button
          type="button"
          data-guide="demo-profile-btn"
          onClick={() => setOpen((prev) => !prev)}
          className={`flex items-center gap-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/70 hover:border-amber-400 dark:hover:border-amber-600 text-amber-900 dark:text-amber-200 shadow-sm transition-all active:scale-95 ${
            compact ? 'p-1 pr-2' : 'p-1 sm:pl-1.5 sm:pr-2.5'
          }`}
          title={t('Демо-режим · Harvest Demo Farm', 'Demo mode · Harvest Demo Farm')}
          aria-expanded={open}
          aria-haspopup="menu"
        >
          <div className="w-7 h-7 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4" />
          </div>
          {!compact && (
            <span className="hidden lg:inline text-xs font-black truncate max-w-[110px]">
              {t('Демо', 'Demo')}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Eye className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                  {t('Harvest Demo Farm', 'Harvest Demo Farm')}
                </p>
                <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                  {t(
                    'Модельні дані · 15 липня 2027 · ізольований режим',
                    'Modeled data · Jul 15, 2027 · isolated sandbox'
                  )}
                </p>
              </div>
            </div>

            <div className="p-2 space-y-1">
              <button
                type="button"
                disabled={authLoading}
                onClick={async () => {
                  setOpen(false);
                  if (onCreateOwnFarm) {
                    onCreateOwnFarm();
                  } else {
                    await signInWithGoogle();
                  }
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors disabled:opacity-50"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                {t('Створити своє господарство', 'Create your own farm')}
              </button>

              {hasDemoChanges && onResetDemo && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onResetDemo();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  {t('Відновити демонстрацію', 'Reset demo')}
                </button>
              )}

              {onOpenDiagnostics && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenDiagnostics();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  {t('Технічна діагностика', 'Technical diagnostics')}
                </button>
              )}

              {onStartGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onStartGuide();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
                >
                  <Compass className="w-4 h-4 shrink-0" />
                  {t('Інтерактивний гід', 'Interactive guide')}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  exitDemoMode();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                {t('Вийти з демо-режиму', 'Exit demo mode')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const displayName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'User';
  const email = profile?.email || user?.email || '';
  const photoURL = profile?.photoURL || user?.photoURL || '';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
  const isAdmin = isAdminEmail(email);
  const canViewLoginStats = Boolean(onOpenLoginStats && isAdmin);

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-2 rounded-2xl bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 hover:border-blue-400 dark:hover:border-blue-600 text-gray-800 dark:text-gray-100 shadow-sm transition-all active:scale-95 ${
          compact ? 'p-1 pr-2' : 'p-1 sm:pl-1.5 sm:pr-2.5'
        }`}
        title={displayName}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {photoURL && !avatarFailed ? (
          <img
            src={photoURL}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            className="w-7 h-7 rounded-xl object-cover shrink-0 border border-gray-200 dark:border-gray-700"
          />
        ) : (
          <div className="w-7 h-7 rounded-xl bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
            {initials || 'U'}
          </div>
        )}
        {!compact && (
          <span className="hidden lg:inline text-xs font-black truncate max-w-[110px]">
            {displayName.split(' ')[0]}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
            {photoURL && !avatarFailed ? (
              <img
                src={photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-10 h-10 rounded-xl object-cover shrink-0 border border-gray-200 dark:border-gray-700"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white text-sm font-black flex items-center justify-center shrink-0">
                {initials || 'U'}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                {displayName}
              </p>
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                {email}
              </p>
              <div className="flex items-center gap-1 mt-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{t('Профіль синхронізовано', 'Profile synced')}</span>
              </div>
            </div>
          </div>

          <div className="p-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenEnterprises();
              }}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {t('Мої господарства', 'My farms')}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-black">
                {enterpriseCount}
              </span>
            </button>

            {onOpenDiagnostics && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenDiagnostics();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                {t('Технічна діагностика', 'Technical diagnostics')}
              </button>
            )}

            {canViewLoginStats && onOpenLoginStats && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenLoginStats();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {t('Статистика входів', 'Login statistics')}
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  downloadUkrainianVoiceDictionary();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                title={t('Завантажити voice_dictionary_uk.json', 'Download voice_dictionary_uk.json')}
              >
                <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                {t('Словник голосу (JSON)', 'Voice dictionary (JSON)')}
              </button>
            )}

            {onStartGuide && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onStartGuide();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
              >
                <Compass className="w-4 h-4 shrink-0" />
                {t('Інтерактивний гід', 'Interactive guide')}
              </button>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                setOpen(false);
                await signInWithGoogle({ forceSelectAccount: true });
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              <ArrowLeftRight className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              {t('Змінити акаунт', 'Switch account')}
            </button>

            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                setOpen(false);
                await signOutUser();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              {t('Вийти з акаунту', 'Sign out')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserProfileMenu;
