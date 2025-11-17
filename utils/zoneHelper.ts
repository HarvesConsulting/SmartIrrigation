interface ZoneInfo {
  name: string;
  color: string;
}

export const getZoneInfo = (value: number): ZoneInfo => {
  if (value <= 6) {
    return { name: 'Сухо', color: 'text-red-600 dark:text-red-400' };
  }
  if (value <= 9.5) {
    return { name: 'Розрив кап.', color: 'text-yellow-600 dark:text-yellow-400' };
  }
  if (value <= 13) {
    return { name: 'Оптимально', color: 'text-green-600 dark:text-green-400' };
  }
  return { name: 'Волого', color: 'text-emerald-600 dark:text-emerald-400' };
};
