export type SheetRow = Record<string, string | number>;

export type MultiSensorChartDataPoint = {
  date: string;
  [sensorName: string]: number | string;
};
