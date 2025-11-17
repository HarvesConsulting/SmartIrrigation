export type SheetRow = Record<string, string | number>;

export type MultiSensorChartDataPoint = {
  date: string;
  timestamp: number;
  [sensorName: string]: number | string;
};