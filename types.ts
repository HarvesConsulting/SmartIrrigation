
export type SheetRow = Record<string, string | number>;

export type MultiSensorChartDataPoint = {
  date: string;
  timestamp: number;
  [sensorName: string]: number | string | null;
};

export interface SoilThresholds {
  pwp: number; // Permanent Wilting Point
  fc: number;  // Field Capacity
  sat: number; // Saturation
}

export interface SoilType {
  id: string;
  name: string;
  thresholds: SoilThresholds;
}
