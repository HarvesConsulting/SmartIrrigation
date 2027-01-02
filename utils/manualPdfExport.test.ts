import { describe, expect, it } from 'vitest';
import { buildUserManualPdfDefinition } from './manualPdfExport';

describe('User & Configuration Manual PDF builder', () => {
  it('builds a complete Ukrainian A4 pdfmake definition covering all 5 configuration steps and formulas', () => {
    const doc = buildUserManualPdfDefinition({
      lang: 'ua',
      generatedDateLabel: '1 січня 2027',
    }) as {
      pageSize: string;
      content: unknown[];
      info: { title: string };
    };

    expect(doc.pageSize).toBe('A4');
    expect(doc.info.title).toContain('Розумний полив 2.0');
    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('Крок 1. Культура');
    expect(serialized).toContain('Крок 2. Тип ґрунту');
    expect(serialized).toContain('Крок 3. Режим роботи');
    expect(serialized).toContain('Крок 4. Калібрування');
    expect(serialized).toContain('Крок 5. Система зрошення');
    expect(serialized).toContain('RAW AIR > RAW PWP > RAW FC > RAW SAT');
    expect(serialized).toContain('5-крокова формула');
    expect(serialized).toContain('Методики розрахунків (FAO-56 та інші)');
    expect(serialized).toContain('Penman-Monteith');
    expect(serialized).toContain('TAW = ((FC − PWP) / 100)');
    expect(serialized).toContain('Ks = (TAW − Dr) / (TAW − RAW)');
    expect(serialized).toContain('0.04 × (5 − ETc)');
    expect(serialized).toContain('Rallo et al. 2021');
    expect(serialized).toContain('Методика оновлена від 2025 року');
    expect(serialized).toContain('FAO Irrigation and Drainage Paper No. 56 Rev.1');
    expect(serialized).toContain('https://doi.org/10.4060/cd6621en');
    expect(serialized).toContain('GDD_daily = max(0, min(T_mean, T_upper) − T_base)');
  });

  it('builds an English A4 pdfmake definition and compiles cleanly into a real PDF buffer with Cyrillic/Latin fonts', async () => {
    const pdfMakeModule = await import('pdfmake/build/pdfmake');
    const pdfFontsModule = await import('pdfmake/build/vfs_fonts');
    const pdfMake = (pdfMakeModule as { default?: any }).default ?? pdfMakeModule;
    const vfs = (pdfFontsModule as { default?: any }).default ?? pdfFontsModule;

    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfs);
    }

    const uaDoc = buildUserManualPdfDefinition({ lang: 'ua', generatedDateLabel: '01.01.2027' });
    const uaBuffer: Uint8Array = await pdfMake.createPdf(uaDoc).getBuffer();
    expect(uaBuffer.byteLength).toBeGreaterThan(15000);
    // Verify valid PDF header "%PDF-"
    const header = Buffer.from(uaBuffer.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');

    const enDoc = buildUserManualPdfDefinition({ lang: 'en', generatedDateLabel: 'Jan 1, 2027' });
    const enBuffer: Uint8Array = await pdfMake.createPdf(enDoc).getBuffer();
    expect(enBuffer.byteLength).toBeGreaterThan(15000);
  });
});
