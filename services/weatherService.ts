import type { DailyWeatherForecast } from '../types';

export interface ETData {
  current: number;
  tomorrow: number;
  weekly: { date: string; value: number }[];
  dailyForecast: DailyWeatherForecast[];
  unit: string;
  sunrise: string[];
  sunset: string[];
  fetchedAt?: number;
}

export const fetchET0Data = async (lat: number, lon: number): Promise<ETData> => {
  const latitude = lat.toFixed(4);
  const longitude = lon.toFixed(4);
  // 7-денний агрономічний прогноз Open-Meteo: ET₀, опади, імовірність опадів, температура, радіація, схід/захід сонця
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&daily=et0_fao_evapotranspiration,precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,shortwave_radiation_sum,sunrise,sunset` +
    `&forecast_days=7&timezone=auto`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Помилка API: ${response.status}`);
    }

    const data = await response.json();

    if (!data.daily || !data.daily.et0_fao_evapotranspiration) {
      throw new Error('Неповні дані в системі погоди');
    }

    const etValues: number[] = data.daily.et0_fao_evapotranspiration || [];
    const timeValues: string[] = data.daily.time || [];
    const precipValues: number[] = data.daily.precipitation_sum || [];
    const precipProbValues: number[] = data.daily.precipitation_probability_max || [];
    const tempMaxValues: number[] = data.daily.temperature_2m_max || [];
    const tempMinValues: number[] = data.daily.temperature_2m_min || [];
    const radiationValues: number[] = data.daily.shortwave_radiation_sum || [];
    const sunriseValues: string[] = data.daily.sunrise || [];
    const sunsetValues: string[] = data.daily.sunset || [];

    const weekly = timeValues.slice(0, 7).map((date: string, index: number) => ({
      date,
      value: Number(etValues[index] ?? 0),
    }));

    const dailyForecast: DailyWeatherForecast[] = timeValues.slice(0, 7).map((date: string, index: number) => ({
      date,
      et0: Number(etValues[index] ?? 0),
      precipitationSum: Number(precipValues[index] ?? 0),
      precipitationProbabilityMax: Number(precipProbValues[index] ?? 0),
      tempMax: Number(tempMaxValues[index] ?? 0),
      tempMin: Number(tempMinValues[index] ?? 0),
      shortwaveRadiationSum: Number(radiationValues[index] ?? 0),
    }));

    return {
      current: Number(etValues[0] ?? 0),
      tomorrow: Number(etValues[1] ?? 0),
      weekly,
      dailyForecast,
      unit: data.daily_units?.et0_fao_evapotranspiration || 'мм',
      sunrise: sunriseValues,
      sunset: sunsetValues,
      fetchedAt: Date.now(),
    };
  } catch (error) {
    console.error('Weather API detail error:', error);
    throw error;
  }
};
