export const PRE_IRRIGATION_LEVELS = [55, 60, 65, 70, 75, 80, 85, 90] as const;

export type PreIrrigationLevel = typeof PRE_IRRIGATION_LEVELS[number];

export const DEFAULT_PRE_IRRIGATION_LEVEL: PreIrrigationLevel = 70;
