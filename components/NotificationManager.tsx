import React, { useState, useEffect, useCallback } from 'react';
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { formatLocalizedSensorTitle } from '../utils/i18nHelpers';

interface NotificationManagerProps {
    latestData: any;
    sensorLabels: Record<string, string>;
    sensorColumns: string[];
    renderCustomUI?: (props: {
        isEnabled: boolean;
        isSoundEnabled: boolean;
        toggleNotifications: () => void;
        toggleSound: () => void;
    }) => React.ReactNode;
}

const ALERT_THRESHOLD_LOW = 3;
const ALERT_THRESHOLD_HIGH = 30;
const COOLDOWN_PERIOD = 30 * 60 * 1000; // 30 minutes cooldown for the same sensor

export const NotificationManager: React.FC<NotificationManagerProps> = ({ latestData, sensorLabels, sensorColumns, renderCustomUI }) => {
    const { lang, t } = useLanguage();
    const [isEnabled, setIsEnabled] = useState(() => {
        const saved = localStorage.getItem('notifications_enabled');
        return saved === null ? true : saved === 'true';
    });
    const [isSoundEnabled, setIsSoundEnabled] = useState(() => {
        const saved = localStorage.getItem('notification_sound_enabled');
        return saved === null ? true : saved === 'true';
    });
    const [lastAlerts, setLastAlerts] = useState<Record<string, number>>({});

    const playAlertSound = useCallback(() => {
        if (!isSoundEnabled) return;
        try {
            const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
            audio.play().catch(e => console.warn('Audio play failed:', e));
        } catch (e) {
            console.error('Error playing sound:', e);
        }
    }, [isSoundEnabled]);

    const sendNotification = useCallback((sensorName: string, temp: number, type: 'frost' | 'heat') => {
        if (!isEnabled) return;

        const label = formatLocalizedSensorTitle(sensorName, sensorLabels[sensorName], lang);
        const title = type === 'frost'
            ? t('⚠️ Попередження про заморозки!', '⚠️ Frost alert!')
            : t('🔥 Попередження про перегрів!', '🔥 Overheating alert!');
        const body = type === 'frost' 
            ? t(`Температура на ${label} опустилася до ${temp.toFixed(1)}°C!`, `Temperature on ${label} dropped to ${temp.toFixed(1)}°C!`)
            : t(`Температура на ${label} піднялася до ${temp.toFixed(1)}°C!`, `Temperature on ${label} rose to ${temp.toFixed(1)}°C!`);

        if (Notification.permission === 'granted') {
            new Notification(title, {
                body,
                icon: '/favicon.ico',
                tag: `${type}-alert-${sensorName}`,
            });
            playAlertSound();
        }
    }, [isEnabled, sensorLabels, playAlertSound, lang, t]);

    useEffect(() => {
        if (isEnabled && Notification.permission === 'default') {
            Notification.requestPermission().then(permission => {
                if (permission !== 'granted') {
                    setIsEnabled(false);
                    localStorage.setItem('notifications_enabled', 'false');
                }
            });
        }
    }, [isEnabled]);

    useEffect(() => {
        if (!isEnabled || !latestData) return;

        const now = Date.now();
        sensorColumns.forEach(sensor => {
            const temp = latestData[`temp_${sensor}`];
            if (temp !== undefined && temp !== null) {
                // Get sensor-specific threshold
                let lowThreshold = ALERT_THRESHOLD_LOW;
                if (sensor === 'Датчик вологості №1' || sensor === 'Датчик вологості №4') {
                    lowThreshold = 17;
                }

                // Frost alert
                if (temp < lowThreshold) {
                    const lastAlertTime = lastAlerts[`frost_${sensor}`] || 0;
                    if (now - lastAlertTime > COOLDOWN_PERIOD) {
                        sendNotification(sensor, temp, 'frost');
                        setLastAlerts(prev => ({ ...prev, [`frost_${sensor}`]: now }));
                    }
                }
                // Heat alert
                else if (temp > ALERT_THRESHOLD_HIGH) {
                    const lastAlertTime = lastAlerts[`heat_${sensor}`] || 0;
                    if (now - lastAlertTime > COOLDOWN_PERIOD) {
                        sendNotification(sensor, temp, 'heat');
                        setLastAlerts(prev => ({ ...prev, [`heat_${sensor}`]: now }));
                    }
                }
            }
        });
    }, [latestData, sensorColumns, isEnabled, lastAlerts, sendNotification]);

    const toggleNotifications = () => {
        const newState = !isEnabled;
        if (newState) {
            Notification.requestPermission().then(permission => {
                if (permission === 'granted') {
                    setIsEnabled(true);
                    localStorage.setItem('notifications_enabled', 'true');
                } else {
                    console.warn(
                        t(
                            'Будь ласка, дозвольте сповіщення у налаштуваннях браузера.',
                            'Please allow notifications in your browser settings.'
                        )
                    );
                }
            });
        } else {
            setIsEnabled(false);
            localStorage.setItem('notifications_enabled', 'false');
        }
    };

    const toggleSound = () => {
        const newState = !isSoundEnabled;
        setIsSoundEnabled(newState);
        localStorage.setItem('notification_sound_enabled', String(newState));
        if (newState) {
            // Play a test sound to confirm
            const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
            audio.play().catch(() => {});
        }
    };

    if (renderCustomUI) {
        return <>{renderCustomUI({ isEnabled, isSoundEnabled, toggleNotifications, toggleSound })}</>;
    }

    return (
        <div className="flex items-center gap-2">
            <button
                onClick={toggleNotifications}
                className={`p-2 rounded-xl transition-all flex items-center gap-2 ${
                    isEnabled 
                    ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800' 
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-400 border border-gray-200 dark:border-gray-700'
                }`}
                title={isEnabled ? t('Сповіщення увімкнено', 'Notifications enabled') : t('Увімкнути сповіщення', 'Enable notifications')}
            >
                {isEnabled ? <Bell size={18} strokeWidth={3} /> : <BellOff size={18} strokeWidth={3} />}
                <span className="text-[10px] font-black uppercase tracking-tighter hidden sm:inline">
                    {isEnabled ? t('Сповіщення активні', 'Alerts on') : t('Сповіщення вимк.', 'Alerts off')}
                </span>
            </button>

            {isEnabled && (
                <button
                    onClick={toggleSound}
                    className={`p-2 rounded-xl transition-all ${
                        isSoundEnabled 
                        ? 'bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 border border-orange-100 dark:border-orange-800' 
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-400 border border-gray-200 dark:border-gray-700'
                    }`}
                    title={isSoundEnabled ? t('Звук увімкнено', 'Sound on') : t('Звук вимкнено', 'Sound off')}
                >
                    {isSoundEnabled ? <Volume2 size={18} strokeWidth={3} /> : <VolumeX size={18} strokeWidth={3} />}
                </button>
            )}
        </div>
    );
};
