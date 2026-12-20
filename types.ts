export type SheetRow = Record<string, string | number>;

export type MoistureState = 'AIR' | 'DRY' | 'WILTING' | 'OPTIMAL' | 'OVERWET' | 'OUT_OF_RANGE';

export type SensorModel = 'V1.2' | 'SEN0308';

export interface MoistureEvaluation {
  state: MoistureState;
  index: number | null; // 0..100 (normalized Moisture Index) or null if AIR/OUT_OF_RANGE
  rawAdc: number;
  model: SensorModel;
  modelName: string;
  labelUk: string;
  colorClass: string;
  badgeBgClass: string;
  descriptionUk: string;
  needsWatering: boolean;
}

export type MultiSensorChartDataPoint = {
  date: string;
  timestamp: number;
  [key: string]: any;
};

export interface SoilThresholds {
  pwp: number;
  fc: number;
  sat: number;
  dry?: number;     // 0..25
  wilting?: number; // 25..50
  optimal?: number; // 50..80
  overwet?: number; // 80..100
}

export interface SoilType {
  id: string;
  name: string;
  thresholds: SoilThresholds;
}

export interface EnterpriseConfig {
  id: string;
  name: string;
  sheetId: string;
  sheetName: string;
  isDefault?: boolean;
}

export interface SensorCalibration {
  model?: SensorModel;
  useCustomRange?: boolean;
  dryAdc?: number; // Raw ADC value for dry sensor (0%)
  wetAdc?: number; // Raw ADC value for wet sensor (100%)
}

