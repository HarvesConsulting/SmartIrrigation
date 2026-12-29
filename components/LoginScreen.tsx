import React, { useMemo, useState } from 'react';
import {
  Droplets,
  ShieldCheck,
  Building2,
  Sliders,
  AlertCircle,
  Loader2,
  Eye,
  ArrowRight,
  X,
  CheckCircle2,
  UserPlus,
} from 'lucide-react';
import { useAuth, type SavedBrowserAccount } from '../contexts/AuthContext';
import { useLanguage, LanguageSwitcher } from '../contexts/LanguageContext';
import { hasLocalLegacyData } from '../services/userFirestoreService';

const GoogleIcon: React.FC = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

const SavedAccountButton: React.FC<{
  account: SavedBrowserAccount;
  disabled: boolean;
  isSigningIn: boolean;
  onSelect: () => void;
  onRemove: () => void;
}> = ({ account, disabled, isSigningIn, onSelect, onRemove }) => {
  const { t } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);

  const initials = account.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="relative group flex items-center">
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className="w-full flex items-center gap-3 px-4 py-3 pr-11 rounded-2xl bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 shadow-lg shadow-gray-900/15 dark:shadow-white/10 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-left"
      >
        {account.photoURL && !imgFailed ? (
          <img
            src={account.photoURL}
            alt={account.displayName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/20 dark:border-gray-300"
          />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white text-sm font-black flex items-center justify-center shrink-0">
            {initials || 'U'}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-300 dark:text-gray-500 leading-none mb-1">
            {t('Увійти в профіль', 'Continue as')}
          </p>
          <p className="text-sm font-black truncate leading-tight">
            {account.displayName}
          </p>
          <p className="text-[11px] font-medium text-gray-300 dark:text-gray-600 truncate leading-tight mt-0.5">
            {account.email}
          </p>
        </div>

        <div className="shrink-0">
          {isSigningIn ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin" />
          ) : (
            <ArrowRight className="w-[18px] h-[18px] opacity-80 group-hover:translate-x-0.5 transition-transform" />
          )}
        </div>
      </button>

      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        title={t('Забути акаунт у цьому браузері', 'Remove account from this browser')}
        aria-label={t('Забути акаунт у цьому браузері', 'Remove account from this browser')}
        className="absolute right-2 top-2 p-1 rounded-lg text-gray-400 hover:text-white dark:hover:text-gray-900 hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const LoginScreen: React.FC = () => {
  const {
    signInWithGoogle,
    enterDemoMode,
    savedAccounts,
    removeSavedAccount,
    authLoading,
    authError,
  } = useAuth();
  const { t } = useLanguage();
  const [activeEmailLogin, setActiveEmailLogin] = useState<string | null>(null);
  const hasBrowserData = useMemo(() => hasLocalLegacyData(), []);

  const handleSavedAccountSignIn = async (email: string) => {
    setActiveEmailLogin(email);
    try {
      await signInWithGoogle({ loginHint: email });
    } finally {
      setActiveEmailLogin(null);
    }
  };

  const renderAuthError = (code: string) => {
    switch (code) {
      case 'POPUP_BLOCKED':
        return t(
          'Браузер заблокував спливаюче вікно Google. Дозвольте спливаючі вікна для цього сайту та спробуйте ще раз.',
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
        );
      case 'NETWORK_ERROR':
        return t(
          'Помилка мережі. Перевірте інтернет-з’єднання та повторіть спробу.',
          'Network error. Please check your internet connection and try again.'
        );
      case 'UNAUTHORIZED_DOMAIN':
        return t(
          'Домен не авторизовано для входу через Google. Зверніться до адміністратора проєкту або скористайтеся демо-входом нижче.',
          'This domain is not authorized for Google Sign-In. Contact the project administrator or use demo mode below.'
        );
      default:
        return t(
          'Не вдалося виконати вхід через Google. Спробуйте ще раз.',
          'Failed to sign in with Google. Please try again.'
        );
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex flex-col items-center justify-between px-4 py-6 sm:py-10 transition-colors duration-500">
      {/* Top Bar */}
      <div className="w-full max-w-5xl flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/25">
            <Droplets className="w-5 h-5" strokeWidth={2.5} />
          </div>
          <span className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight">
            {t('Розумний полив', 'Smart Irrigation')}
          </span>
        </div>
        <LanguageSwitcher />
      </div>

      {/* Main Sign-In Card */}
      <div className="w-full max-w-md my-8">
        <div className="bg-white dark:bg-gray-900 rounded-[2rem] p-7 sm:p-9 shadow-2xl border border-gray-300/80 dark:border-gray-800 space-y-6">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white flex items-center justify-center shadow-xl shadow-blue-600/25">
              <Droplets className="w-8 h-8" strokeWidth={2.4} />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                {t('Персональний кабінет', 'Personal Farm Dashboard')}
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
                {savedAccounts.length > 0
                  ? t(
                      'Натисніть на ваш збережений акаунт у браузері, щоб миттєво перейти у свій профіль.',
                      'Click your saved browser account below to sign right back into your profile.'
                    )
                  : t(
                      'Увійдіть через Google, щоб переглядати власні господарства, датчики вологості, калібрування та прогноз поливу.',
                      'Sign in with Google to access your own farms, soil moisture sensors, calibrations, and irrigation forecasts.'
                    )}
              </p>
            </div>
          </div>

          {hasBrowserData && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {t(
                  'У браузері знайдено збережені налаштування господарства — при першому вході вони автоматично прив’яжуться до вашого профілю.',
                  'Saved browser farm settings found — they will be automatically linked to your profile on first sign-in.'
                )}
              </span>
            </div>
          )}

          {authError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400 text-xs font-bold leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{renderAuthError(authError)}</span>
            </div>
          )}

          <div className="space-y-3">
            {savedAccounts.length > 0 ? (
              <>
                <div className="space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500 px-1">
                    {t('Швидкий вхід (збережені в браузері)', 'Quick sign-in (saved in browser)')}
                  </p>
                  {savedAccounts.map((acc) => (
                    <SavedAccountButton
                      key={acc.email}
                      account={acc}
                      disabled={authLoading}
                      isSigningIn={authLoading && activeEmailLogin === acc.email}
                      onSelect={() => handleSavedAccountSignIn(acc.email)}
                      onRemove={() => removeSavedAccount(acc.email)}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => signInWithGoogle({ forceSelectAccount: true })}
                  disabled={authLoading}
                  className="w-full flex items-center justify-center gap-2.5 px-5 py-3 rounded-2xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 font-black text-xs sm:text-sm transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {authLoading && !activeEmailLogin ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>
                    {t('Увійти в інший акаунт Google', 'Sign in with another Google account')}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                disabled={authLoading}
                className="w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-2xl bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 font-black text-sm shadow-xl shadow-gray-900/15 dark:shadow-white/10 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {authLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <GoogleIcon />
                )}
                <span>
                  {authLoading
                    ? t('Виконується вхід...', 'Signing in...')
                    : t('Увійти через Google', 'Sign in with Google')}
                </span>
              </button>
            )}

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                {t('або', 'or')}
              </span>
              <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
            </div>

            <button
              type="button"
              onClick={enterDemoMode}
              disabled={authLoading}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-2xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 font-black text-sm transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Eye className="w-[18px] h-[18px] shrink-0" />
              <span>{t('Демо-вхід (без акаунту)', 'Demo mode (no account)')}</span>
            </button>

            <p className="text-[11px] text-center text-gray-400 dark:text-gray-500 font-medium">
              {t(
                'Інтерактивне демо-господарство Harvest Demo Farm: 4 поля, модельний літній сезон, графіки, прогнози та симуляція поливу без реєстрації.',
                'Interactive Harvest Demo Farm: 4 fields, modeled summer season, charts, forecasts, and irrigation simulation without signing in.'
              )}
            </p>
          </div>

          <div className="pt-2 border-t border-gray-100 dark:border-gray-800 grid grid-cols-1 gap-3">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-900/25 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-black text-gray-800 dark:text-gray-200">
                  {t('Власні господарства та таблиці', 'Your own farms & sheets')}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                  {t(
                    'Підключайте одну або кілька Google Таблиць із телеметрією ваших станцій.',
                    'Connect one or more Google Sheets containing your sensor station telemetry.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-black text-gray-800 dark:text-gray-200">
                  {t('Хмарна синхронізація калібрувань', 'Cloud-synced calibrations')}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                  {t(
                    'Усі налаштування датчиків, культур, ґрунтів та акумуляторів доступні з будь-якого пристрою.',
                    'All sensor, crop, soil, and battery settings stay synced across your phone and desktop.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-900/25 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-black text-gray-800 dark:text-gray-200">
                  {t('Приватний доступ до профілю', 'Private per-user profile')}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                  {t(
                    'Кожен користувач бачить виключно свої господарства та власні датчики.',
                    'Every user sees only their own farms and configured sensor stations.'
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="text-[11px] font-bold text-gray-400 dark:text-gray-600 text-center">
        {t('Розумний полив · Персональний моніторинг вологості ґрунту', 'Smart Irrigation · Personal Soil Moisture Monitoring')}
      </p>
    </div>
  );
};

export default LoginScreen;
