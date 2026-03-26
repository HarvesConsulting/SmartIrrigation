
export interface ETData {
  current: number;
  tomorrow: number;
  weekly: { date: string; value: number }[];
  unit: string;
  sunrise: string[];
  sunset: string[];
}

export const fetchET0Data = async (lat: number, lon: number): Promise<ETData> => {
  const latitude = lat.toFixed(4);
  const longitude = lon.toFixed(4);
  // Запитуємо дані на 7 днів, включаючи схід та захід сонця
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=et0_fao_evapotranspiration,sunrise,sunset&timezone=auto`;
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Помилка API: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data.daily || !data.daily.et0_fao_evapotranspiration) {
      throw new Error('Неповні дані в системі погоди');
    }

    const etValues = data.daily.et0_fao_evapotranspiration;
    const timeValues = data.daily.time;
    const sunriseValues = data.daily.sunrise || [];
    const sunsetValues = data.daily.sunset || [];

    const weekly = timeValues.slice(0, 7).map((date: string, index: number) => ({
      date,
      value: etValues[index] || 0
    }));

    return {
      current: etValues[0] || 0,
      tomorrow: etValues[1] || 0,
      weekly,
      unit: data.daily_units?.et0_fao_evapotranspiration || 'мм',
      sunrise: sunriseValues,
      sunset: sunsetValues
    };
  } catch (error) {
    console.error('Weather API detail error:', error);
    throw error;
  }
};
