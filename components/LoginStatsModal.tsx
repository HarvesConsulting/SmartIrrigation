import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  X,
  RefreshCw,
  Users,
  UserCheck,
  CalendarDays,
  TrendingUp,
  Search,
  AlertCircle,
  Clock,
  Download,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useLanguage } from '../contexts/LanguageContext';
import {
  fetchLoginStatistics,
  getLocalDayKey,
  type LoginStatisticsSnapshot,
} from '../services/loginStatsService';
import { downloadUkrainianVoiceDictionary } from '../utils/voiceDictionaryUk';

interface LoginStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type DayRangeOption = 7 | 14 | 30;

const LoginStatsModal: React.FC<LoginStatsModalProps> = ({ isOpen, onClose }) => {
  const { locale, t } = useLanguage();
  const [stats, setStats] = useState<LoginStatisticsSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [daysWindow, setDaysWindow] = useState<DayRangeOption>(14);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const loadStats = useCallback(async (windowDays: DayRangeOption) => {
    setLoading(true);
    setError(null);
    try {
      const snapshot = await fetchLoginStatistics(windowDays);
      setStats(snapshot);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.toLowerCase().includes('quota exceeded')) {
        setError(
          t(
            'Перевищено денний ліміт Firestore. Квота відновиться наступної доби.',
            'Daily Firestore quota exceeded. Quota resets the next day.'
          )
        );
      } else if (raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('insufficient')) {
        setError(
          t(
            'Доступ до статистики входів дозволено лише адміністратору застосунку.',
            'Login statistics are restricted to the application administrator.'
          )
        );
      } else {
        setError(
          t(
            'Не вдалося завантажити статистику входів. Спробуйте оновити дані.',
            'Failed to load login statistics. Please try refreshing.'
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!isOpen) return;
    loadStats(daysWindow);
  }, [isOpen, daysWindow, loadStats]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const todayKey = useMemo(() => getLocalDayKey(), []);

  const filteredUsers = useMemo(() => {
    if (!stats) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stats.users;
    return stats.users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [stats, searchQuery]);

  const formatDateTime = useCallback(
    (ms: number) => {
      try {
        return new Date(ms).toLocaleString(locale, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        return '—';
      }
    },
    [locale]
  );

  const formatDateOnly = useCallback(
    (ms: number) => {
      try {
        return new Date(ms).toLocaleDateString(locale, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
      } catch {
        return '—';
      }
    },
    [locale]
  );

  if (!isOpen) return null;

  const maxDailyUsers = stats
    ? Math.max(1, ...stats.dailySeries.map((d) => d.uniqueUsers))
    : 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/55 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-stats-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="login-stats-modal-title"
                className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight truncate"
              >
                {t('Статистика входів користувачів', 'Unique User Login Statistics')}
              </h2>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate">
                {t(
                  'Облік унікальних користувачів та щоденної активності',
                  'Unique signed-in users and daily activity overview'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={downloadUkrainianVoiceDictionary}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
              title={t(
                'Завантажити український словник Голосового агронома (voice_dictionary_uk.json)',
                'Download Ukrainian Voice Agronomist dictionary (voice_dictionary_uk.json)'
              )}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('Словник голосу (JSON)', 'Voice dictionary (JSON)')}</span>
            </button>
            <button
              type="button"
              onClick={() => loadStats(daysWindow)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
              title={t('Оновити статистику', 'Refresh statistics')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t('Оновити', 'Refresh')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              aria-label={t('Закрити', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {error && (
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm font-semibold leading-relaxed">{error}</div>
            </div>
          )}

          {loading && !stats ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-gray-500 dark:text-gray-400">
              <RefreshCw className="w-6 h-6 animate-spin text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs font-bold">
                {t('Завантаження статистики...', 'Loading statistics...')}
              </p>
            </div>
          ) : stats ? (
            <>
              {/* KPI Summary Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-700/70">
                  <div className="flex items-center justify-between gap-2 text-gray-500 dark:text-gray-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">
                      {t('Унікальних всього', 'Total unique')}
                    </span>
                    <Users className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tabular-nums">
                    {stats.totalUniqueUsers}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                    {t(`Всього входів: ${stats.totalLogins}`, `Total logins: ${stats.totalLogins}`)}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50">
                  <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                    <span className="text-[11px] font-bold uppercase tracking-wider">
                      {t('Сьогодні', 'Today')}
                    </span>
                    <UserCheck className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-black text-emerald-800 dark:text-emerald-200 tabular-nums">
                    {stats.activeToday}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-emerald-700/80 dark:text-emerald-400/80">
                    {t('Унікальних за добу', 'Unique today')}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-700/70">
                  <div className="flex items-center justify-between gap-2 text-gray-500 dark:text-gray-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">
                      {t('За 7 днів', 'Last 7 days')}
                    </span>
                    <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tabular-nums">
                    {stats.activeLast7Days}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    {t('Активних користувачів', 'Active users')}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-700/70">
                  <div className="flex items-center justify-between gap-2 text-gray-500 dark:text-gray-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">
                      {t('За 30 днів', 'Last 30 days')}
                    </span>
                    <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tabular-nums">
                    {stats.activeLast30Days}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    {t('Активних користувачів', 'Active users')}
                  </div>
                </div>
              </div>

              {/* Daily Unique Logins Bar Chart */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-900/60 border border-gray-200 dark:border-gray-800">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-sm font-black text-gray-900 dark:text-white">
                      {t('Унікальні входи по днях', 'Daily unique logins')}
                    </h3>
                    <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                      {t(
                        'Кількість унікальних користувачів за кожну добу',
                        'Count of unique users signing in per calendar day'
                      )}
                    </p>
                  </div>

                  <div className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200/70 dark:border-gray-700/70">
                    {([7, 14, 30] as DayRangeOption[]).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDaysWindow(opt)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors tabular-nums ${
                          daysWindow === opt
                            ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                        }`}
                      >
                        {t(`${opt} дн`, `${opt}d`)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="w-full h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.dailySeries}
                      margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(148, 163, 184, 0.25)"
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                        axisLine={false}
                        tickLine={false}
                        interval={daysWindow === 30 ? 2 : 0}
                      />
                      <YAxis
                        allowDecimals={false}
                        domain={[0, Math.max(2, maxDailyUsers)]}
                        width={36}
                        tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 163, 184, 0.25)',
                          backgroundColor: 'rgba(255, 255, 255, 0.96)',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#0f172a',
                        }}
                        formatter={(value: number) => [
                          value,
                          t('Унікальних користувачів', 'Unique users'),
                        ]}
                        labelFormatter={(_label, payload) => {
                          const dayKey = payload?.[0]?.payload?.dayKey;
                          return dayKey ? String(dayKey) : String(_label);
                        }}
                      />
                      <Bar
                        dataKey="uniqueUsers"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={32}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Unique Users List */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden bg-white dark:bg-gray-900/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-gray-900 dark:text-white">
                      {t('Користувачі', 'Users')}
                    </h3>
                    <span className="px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-[11px] font-black tabular-nums">
                      {filteredUsers.length}
                    </span>
                  </div>

                  {stats.users.length > 3 && (
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t("Пошук за ім'ям або email...", 'Search by name or email...')}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs font-medium bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                  )}
                </div>

                {filteredUsers.length === 0 ? (
                  <div className="py-10 text-center text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {searchQuery.trim()
                      ? t('За вашим запитом користувачів не знайдено.', 'No users match your search.')
                      : t('Ще немає зафіксованих входів користувачів.', 'No user logins recorded yet.')}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-80 overflow-y-auto">
                    {filteredUsers.map((item) => {
                      const isToday = item.lastLoginDay === todayKey;
                      const initials = item.displayName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || '')
                        .join('');

                      return (
                        <div
                          key={item.uid}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {item.photoURL && !failedAvatars[item.uid] ? (
                              <img
                                src={item.photoURL}
                                alt={item.displayName}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedAvatars((prev) => ({ ...prev, [item.uid]: true }))
                                }
                                className="w-9 h-9 rounded-xl object-cover shrink-0 border border-gray-200 dark:border-gray-700"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                                {initials || 'U'}
                              </div>
                            )}

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">
                                  {item.displayName}
                                </span>
                                {isToday && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                                    {t('Сьогодні', 'Today')}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                                {item.email}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-5 text-xs shrink-0 pl-12 sm:pl-0">
                            <div className="text-left sm:text-right">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                                {t('Останній вхід', 'Last login')}
                              </div>
                              <div className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">
                                {formatDateTime(item.lastLoginAtMs)}
                              </div>
                              <div className="text-[10px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
                                {t('Перший:', 'First:')} {formatDateOnly(item.firstLoginAtMs)}
                              </div>
                            </div>

                            <div className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-gray-800 border border-gray-200/80 dark:border-gray-700/70 text-center min-w-[64px]">
                              <div className="text-sm font-black text-gray-900 dark:text-white tabular-nums leading-none">
                                {item.loginCount}
                              </div>
                              <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400 mt-0.5">
                                {t('входів', 'logins')}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        {stats && (
          <div className="px-5 sm:px-6 py-3 border-t border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/80 flex items-center justify-between text-[11px] font-medium text-gray-500 dark:text-gray-400 shrink-0">
            <span className="flex items-center gap-1.5 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {t('Оновлено:', 'Updated:')} {formatDateTime(stats.loadedAtMs)}
            </span>
            <span>
              {t('Відображено до 200 останніх унікальних користувачів', 'Showing up to 200 most recent unique users')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default LoginStatsModal;
