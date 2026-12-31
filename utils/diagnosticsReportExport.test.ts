import { describe, expect, it } from 'vitest';
import {
  buildDiagnosticsCsvReport,
  buildDiagnosticsHtmlReport,
  buildDiagnosticsJsonReport,
  buildDiagnosticsReportFilename,
  escapeCsvCell,
  escapeHtml,
  generateDiagnosticsReportContent,
  type DiagnosticsReportInput,
} from './diagnosticsReportExport';
import { buildDemoDiagnosticsDataset } from '../services/diagnosticsService';
import {
  buildReceiverDiagnosticsSummaries,
  buildStationDiagnosticsSummaries,
  generateDiagnosticAlerts,
} from './diagnosticsEngine';

function createSampleReportInput(isEn = false): DiagnosticsReportInput {
  const dataset = buildDemoDiagnosticsDataset('demo-farm', 'demo-sheet', '24h');
  const stations = buildStationDiagnosticsSummaries({
    rows: dataset.sensorRows,
    sensorColumns: [
      'Датчик вологості №1',
      'Датчик вологості №2',
      'Датчик вологості №3',
      'Датчик вологості №4',
    ],
    sensorLabels: {
      'Датчик вологості №1': 'Пшениця №1',
      'Датчик вологості №2': 'Кукурудза №2',
    },
    sensorCalibrations: {},
    period: '24h',
    referenceNowMs: dataset.referenceNowMs,
  });

  const visibleReceivers = buildReceiverDiagnosticsSummaries({
    rows: dataset.receiverRows,
    sensorRows: dataset.sensorRows,
    activeSensorCount: stations.length,
    period: '24h',
    referenceNowMs: dataset.referenceNowMs,
    verifiedBoundReceiverIds: ['RX-DEMO-01'],
  });

  const alerts = generateDiagnosticAlerts({
    receivers: visibleReceivers,
    stations,
    period: '24h',
    includeReceivers: visibleReceivers.length > 0,
    hasReceiverStatusSheet: dataset.hasReceiverStatusSheet,
  });

  return {
    enterpriseName: 'Harvest Demo Farm',
    enterpriseId: 'demo-farm',
    period: '24h',
    dataset,
    visibleReceivers,
    stations,
    alerts,
    isDemoMode: true,
    isEn,
    locale: isEn ? 'en-US' : 'uk-UA',
    generatedAtMs: Date.UTC(2027, 6, 15, 12, 0, 0),
  };
}

describe('Technical Diagnostics Report Export', () => {
  it('builds safe, readable filenames across formats and Unicode farm names', () => {
    const ts = new Date(2026, 11, 31, 9, 5).getTime();
    expect(buildDiagnosticsReportFilename('Агрофірма "Світанок" №1', '7d', 'html', ts)).toBe(
      'tech-diagnostics_агрофірма-світанок-1_7d_2026-12-31_09-05.html'
    );
    expect(buildDiagnosticsReportFilename('   ', '24h', 'csv', ts)).toBe(
      'tech-diagnostics_farm_24h_2026-12-31_09-05.csv'
    );
  });

  it('escapes HTML entities and neutralizes CSV formula injection while keeping numeric negatives', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    );
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCsvCell(-82)).toBe('-82');
    expect(escapeCsvCell('A, "B"')).toBe('"A, ""B"""');
  });

  it('generates complete standalone HTML report with alerts, receivers, and stations', () => {
    const input = createSampleReportInput(false);
    const html = buildDiagnosticsHtmlReport({
      ...input,
      enterpriseName: 'ФГ <Тест> "Оріон"',
    });

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Розумний полив — Звіт технічної діагностики');
    expect(html).toContain('ФГ &lt;Тест&gt; &quot;Оріон&quot;');
    expect(html).not.toContain('<Тест>');
    expect(html).toContain('Пшениця №1');
    expect(html).toContain(input.visibleReceivers[0].receiverId);
    expect(html).toContain('Діагностика приймачів');
    expect(html).toContain('Діагностика датчиків');
  });

  it('generates UTF-8 BOM CSV report with all diagnostic sections', () => {
    const input = createSampleReportInput(false);
    const csv = buildDiagnosticsCsvReport(input);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('АВТОМАТИЧНІ ПОПЕРЕДЖЕННЯ');
    expect(csv).toContain('ДІАГНОСТИКА ПРИЙМАЧІВ');
    expect(csv).toContain('ДІАГНОСТИКА ДАТЧИКІВ');
    expect(csv).toContain('Пшениця №1');
    expect(csv).toContain(input.visibleReceivers[0].receiverId);
  });

  it('generates valid structured JSON report respecting visible receivers isolation', () => {
    const input = createSampleReportInput(true);
    const jsonStr = buildDiagnosticsJsonReport({
      ...input,
      visibleReceivers: [],
    });
    const parsed = JSON.parse(jsonStr);

    expect(parsed.reportType).toBe('technical_diagnostics');
    expect(parsed.period).toBe('24h');
    expect(parsed.overview.receiversMonitored).toBe(0);
    expect(parsed.receivers).toEqual([]);
    expect(parsed.stations.length).toBe(input.stations.length);
  });

  it('returns correct MIME types and extensions from generateDiagnosticsReportContent', () => {
    const input = createSampleReportInput(false);
    const htmlRes = generateDiagnosticsReportContent(input, 'html');
    const csvRes = generateDiagnosticsReportContent(input, 'csv');
    const jsonRes = generateDiagnosticsReportContent(input, 'json');

    expect(htmlRes.mimeType).toBe('text/html;charset=utf-8');
    expect(htmlRes.filename.endsWith('.html')).toBe(true);
    expect(csvRes.mimeType).toBe('text/csv;charset=utf-8');
    expect(csvRes.filename.endsWith('.csv')).toBe(true);
    expect(jsonRes.mimeType).toBe('application/json;charset=utf-8');
    expect(jsonRes.filename.endsWith('.json')).toBe(true);
  });
});
