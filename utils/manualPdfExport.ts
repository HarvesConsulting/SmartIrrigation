import type { Language } from '../contexts/LanguageContext';

export interface ManualPdfImages {
  heroIrrigation?: string;
  soilProfile?: string;
  dripZone?: string;
  fieldTelemetry?: string;
}

export interface BuildManualPdfOptions {
  lang: Language;
  images?: ManualPdfImages;
  generatedDateLabel?: string;
}

async function fetchImageAsDataUrl(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export async function loadManualImageDataUrls(
  urls: ManualPdfImages
): Promise<ManualPdfImages> {
  const [heroIrrigation, soilProfile, dripZone, fieldTelemetry] = await Promise.all([
    urls.heroIrrigation ? fetchImageAsDataUrl(urls.heroIrrigation) : Promise.resolve(undefined),
    urls.soilProfile ? fetchImageAsDataUrl(urls.soilProfile) : Promise.resolve(undefined),
    urls.dripZone ? fetchImageAsDataUrl(urls.dripZone) : Promise.resolve(undefined),
    urls.fieldTelemetry ? fetchImageAsDataUrl(urls.fieldTelemetry) : Promise.resolve(undefined),
  ]);
  return { heroIrrigation, soilProfile, dripZone, fieldTelemetry };
}

function buildCalibrationSvg(isEn: boolean): string {
  const topLabel = isEn
    ? 'Higher RAW ADC (Drier) ────────────────────── Lower RAW ADC (Wetter)'
    : 'Вищий RAW ADC (Сухіше) ────────────────────── Нижчий RAW ADC (Вологіше)';
  const air = isEn ? 'AIR' : 'ПОВІТРЯ';
  const dry = isEn ? 'DRY' : 'СУХО';
  const irr = isEn ? 'IRRIGATE' : 'ПОЛИВ';
  const opt = isEn ? 'OPTIMAL' : 'ОПТИМУМ';
  const exc = isEn ? 'EXCESS' : 'НАДЛИШОК';
  const thr = isEn ? 'Threshold' : 'Поріг';
  const rule = isEn
    ? 'Order rule: RAW AIR > RAW PWP > RAW FC > RAW SAT'
    : 'Правило порядку: RAW AIR > RAW PWP > RAW FC > RAW SAT';

  return `<svg width="510" height="108" viewBox="0 0 510 108" xmlns="http://www.w3.org/2000/svg">
    <text x="10" y="16" font-size="9" font-weight="bold" fill="#475569">${topLabel}</text>
    <rect x="10" y="26" width="76" height="22" rx="4" fill="#94a3b8"/>
    <rect x="89" y="26" width="96" height="22" rx="3" fill="#ef4444"/>
    <rect x="188" y="26" width="96" height="22" rx="3" fill="#f59e0b"/>
    <rect x="287" y="26" width="118" height="22" rx="3" fill="#10b981"/>
    <rect x="408" y="26" width="92" height="22" rx="4" fill="#0ea5e9"/>
    <text x="48" y="40" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ffffff">${air}</text>
    <text x="137" y="40" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ffffff">${dry}</text>
    <text x="236" y="40" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ffffff">${irr}</text>
    <text x="346" y="40" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ffffff">${opt}</text>
    <text x="454" y="40" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ffffff">${exc}</text>
    <line x1="87" y1="22" x2="87" y2="62" stroke="#0f172a" stroke-width="1.5"/>
    <line x1="186" y1="22" x2="186" y2="62" stroke="#0f172a" stroke-width="1.5"/>
    <line x1="285" y1="22" x2="285" y2="62" stroke="#0f172a" stroke-width="1.5"/>
    <line x1="406" y1="22" x2="406" y2="62" stroke="#0f172a" stroke-width="1.5"/>
    <line x1="498" y1="22" x2="498" y2="62" stroke="#0f172a" stroke-width="1.5"/>
    <text x="87" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#0f172a">RAW AIR</text>
    <text x="186" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#0f172a">RAW PWP (0%)</text>
    <text x="285" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#0f172a">${thr}</text>
    <text x="406" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#0f172a">RAW FC (100%)</text>
    <text x="498" y="74" text-anchor="end" font-size="8.5" font-weight="bold" fill="#0f172a">RAW SAT</text>
    <text x="255" y="96" text-anchor="middle" font-size="9" font-weight="bold" fill="#047857">${rule}</text>
  </svg>`;
}

function buildConfigStepsSvg(isEn: boolean): string {
  const labels = isEn
    ? ['1. Crop', '2. Soil', '3. Mode', '4. Calibration', '5. Irrigation']
    : ['1. Культура', '2. Ґрунт', '3. Режим', '4. Калібрування', '5. Зрошення'];
  const subs = isEn
    ? ['Stage & GPS', 'FC / PWP / K', 'FAO-56 thr.', 'SEN0308 / RAW', 'Area, fw, flow']
    : ['Фаза і GPS', 'FC / PWP / K', 'Поріг FAO-56', 'SEN0308 / RAW', 'Площа, fw, Q'];

  const boxes = labels
    .map((label, i) => {
      const x = 6 + i * 101;
      const arrow =
        i < 4
          ? `<line x1="${x + 93}" y1="28" x2="${x + 100}" y2="28" stroke="#059669" stroke-width="1.5"/>`
          : '';
      return `<rect x="${x}" y="6" width="92" height="44" rx="7" fill="#ecfdf5" stroke="#10b981" stroke-width="1.2"/>
        <text x="${x + 46}" y="24" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#065f46">${label}</text>
        <text x="${x + 46}" y="39" text-anchor="middle" font-size="7.5" fill="#334155">${subs[i]}</text>
        ${arrow}`;
    })
    .join('');

  return `<svg width="512" height="58" viewBox="0 0 512 58" xmlns="http://www.w3.org/2000/svg">${boxes}</svg>`;
}

function buildNormPipelineSvg(isEn: boolean): string {
  const items = isEn
    ? [
        ['1. Net (mm)', '(Target-VWC)×Zr×0.1'],
        ['2. FieldNet', 'Net × fw'],
        ['3. Gross (mm)', 'FieldNet ÷ η'],
        ['4. Volume (m³)', 'Gross × 10 × Area'],
        ['5. Duration', 'Volume ÷ Flow Q'],
      ]
    : [
        ['1. Net (мм)', '(Ціль-VWC)×Zr×0.1'],
        ['2. FieldNet', 'Net × fw'],
        ['3. Gross (мм)', 'FieldNet ÷ η'],
        ['4. Об’єм (м³)', 'Gross × 10 × S'],
        ['5. Тривалість', 'Об’єм ÷ Q'],
      ];

  const boxes = items
    .map(([title, formula], i) => {
      const x = 6 + i * 101;
      const arrow =
        i < 4
          ? `<line x1="${x + 93}" y1="28" x2="${x + 100}" y2="28" stroke="#2563eb" stroke-width="1.5"/>`
          : '';
      return `<rect x="${x}" y="6" width="92" height="44" rx="7" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.2"/>
        <text x="${x + 46}" y="23" text-anchor="middle" font-size="8.2" font-weight="bold" fill="#1d4ed8">${title}</text>
        <text x="${x + 46}" y="39" text-anchor="middle" font-size="7.4" fill="#0f172a">${formula}</text>
        ${arrow}`;
    })
    .join('');

  return `<svg width="512" height="58" viewBox="0 0 512 58" xmlns="http://www.w3.org/2000/svg">${boxes}</svg>`;
}

/**
 * Builds the complete A4 pdfmake document definition for the Smart Irrigation 2.0
 * User & Configuration Manual (Ukrainian & English).
 */
export function buildUserManualPdfDefinition({
  lang,
  images = {},
  generatedDateLabel,
}: BuildManualPdfOptions): Record<string, unknown> {
  const isEn = lang === 'en';
  const dateStr =
    generatedDateLabel ||
    new Date().toLocaleDateString(isEn ? 'en-US' : 'uk-UA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

  const sectionHeader = (num: string, title: string, pageBreakBefore = false) => ({
    stack: [
      {
        text: `${num}  ·  ${isEn ? 'SMART IRRIGATION 2.0' : 'РОЗУМНИЙ ПОЛИВ 2.0'}`,
        style: 'sectionKicker',
      },
      { text: title, style: 'h1' },
      {
        canvas: [
          { type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1, lineColor: '#d1fae5' },
        ],
        margin: [0, 4, 0, 10],
      },
    ],
    ...(pageBreakBefore ? { pageBreak: 'before' } : {}),
  });

  const calloutBox = (title: string, body: string, fill = '#f8fafc', border = '#cbd5e1') => ({
    table: {
      widths: ['*'],
      body: [
        [
          {
            stack: [
              { text: title, bold: true, fontSize: 9.5, color: '#0f172a', margin: [0, 0, 0, 3] },
              { text: body, fontSize: 9, color: '#334155', lineHeight: 1.35 },
            ],
            fillColor: fill,
            margin: [10, 8, 10, 8],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.8,
      vLineWidth: () => 0.8,
      hLineColor: () => border,
      vLineColor: () => border,
    },
    margin: [0, 6, 0, 10],
  });

  const content: unknown[] = [];

  // ==================== COVER / INTRO ====================
  content.push(
    {
      text: isEn ? 'OPERATIONAL & CONFIGURATION HANDBOOK' : 'ПОВНИЙ ПОСІБНИК КОРИСТУВАЧА ТА КОНФІГУРАЦІЇ',
      fontSize: 9,
      bold: true,
      color: '#047857',
      characterSpacing: 1.2,
      margin: [0, 0, 0, 6],
    },
    {
      text: isEn ? 'Smart Irrigation 2.0' : 'Розумний полив 2.0',
      fontSize: 24,
      bold: true,
      color: '#0f172a',
      margin: [0, 0, 0, 4],
    },
    {
      text: isEn
        ? 'Complete guide to working with the dashboard, 5-step station configuration, sensor calibration, FAO-56 irrigation norm calculation, 7-day forecasting, Voice Agronomist, and Technical Diagnostics.'
        : 'Детальна інструкція з роботи на дашборді, покрокового налаштування станцій (Конфігурація, кроки 1–5), польового калібрування датчиків, розрахунку норми поливу за FAO-56, 7-денного прогнозування, Голосового агронома та Технічної діагностики.',
      fontSize: 10.5,
      color: '#475569',
      lineHeight: 1.4,
      margin: [0, 0, 0, 12],
    }
  );

  if (images.heroIrrigation) {
    content.push({
      image: images.heroIrrigation,
      width: 515,
      margin: [0, 2, 0, 6],
    });
    content.push({
      text: isEn
        ? 'Fig. 1 — Wireless soil moisture telemetry station operating in a precision drip-irrigated field.'
        : 'Рис. 1 — Бездротова телеметрична станція контролю вологості ґрунту на ділянці з краплинним зрошенням.',
      style: 'caption',
    });
  }

  content.push(
    calloutBox(
      isEn ? 'Contents of this manual' : 'Зміст посібника',
      isEn
        ? '01. Getting Started & Dashboard Interface  ·  02. Station Configuration (Steps 1–5 in detail)  ·  03. Charts, 7-Day Forecast & Irrigation Norm Formula  ·  04. Calculation Methodologies (FAO-56 & Others) & Core Formulas  ·  05. Voice Agronomist & Technical Diagnostics  ·  06. Commissioning Checklist'
        : '01. Початок роботи та інтерфейс дашборду  ·  02. Детальна конфігурація станцій (Кроки 1–5)  ·  03. Графіки, 7-денний прогноз та формула норми поливу  ·  04. Методики розрахунків (FAO-56 та інші) і основні формули  ·  05. Голосовий агроном і Технічна діагностика  ·  06. Чек-лист запуску нової станції',
      '#ecfdf5',
      '#a7f3d0'
    )
  );

  content.push({
    text: `${isEn ? 'Prepared' : 'Сформовано'}: ${dateStr}`,
    fontSize: 8.5,
    color: '#64748b',
    margin: [0, 2, 0, 14],
  });

  // ==================== CHAPTER 1: DASHBOARD ====================
  content.push(
    sectionHeader('01', isEn ? 'Getting Started & Dashboard Overview' : 'Початок роботи та огляд інтерфейсу дашборду', true),
    {
      text: isEn
        ? 'Sign in with your Google account and select your farm enterprise (or explore the isolated Demo Farm). Every station connected to your enterprise Google Sheet appears as an interactive field card sorted by irrigation priority.'
        : 'Увійдіть через Google-акаунт та оберіть ваше підприємство (або скористайтесь ізольованим Демо-режимом). Кожна станція, підключена до Google Таблиці господарства, відображається окремою карткою ділянки з пріоритетним сортуванням за потребою поливу.',
      style: 'body',
    },
    {
      ul: isEn
        ? [
            { text: [{ text: 'Top Embedded Monitor: ', bold: true }, 'Normally displays the combined soil moisture curve across all active sensors. Hovering or tapping any card speedometer immediately switches the monitor to show two large key values — Next Irrigation Date and Recommended Irrigation Norm (m³/ha).'] },
            { text: [{ text: 'Field Cards: ', bold: true }, 'Show field & crop title, online/offline status, corrected battery %, agronomic decision banner (pulses when irrigation is needed today), 4-zone speedometer with threshold marker, soil temperature, moisture trend sparkline, and crop growth-stage scale with animated phase icons.'] },
            { text: [{ text: 'Extended Data Toggle: ', bold: true }, 'Reveals VWC%, PWP/FC/SAT constants, water reserve/deficit, FAO-56 parameters (Kc, p, Zr, ET0/ETc), calibration status, raw ADC, and deduplicated sector volume summary.'] },
            { text: [{ text: 'Bottom Station Monitor & Menu: ', bold: true }, 'Compact status bar of all stations plus the sandwich menu containing farm statistics, global time interval selector, Voice Agronomist, Technical Diagnostics, Configuration, and this Guide.'] },
          ]
        : [
            { text: [{ text: 'Верхній вбудований монітор: ', bold: true }, 'У звичайному режимі показує сумарний графік вологості всіх активних датчиків. При наведенні або натисканні на спідометр будь-якої картки монітор миттєво виводить крупним шрифтом два головні показники — дату наступного поливу та норму поливу.'] },
            { text: [{ text: 'Картки ділянок: ', bold: true }, 'Містять назву поля й культури, зв’язок і заряд АКБ, банер агрономічного рішення (плавно пульсує, коли «Потрібен полив сьогодні»), 4-зонний спідометр із маркером порогу, температуру ґрунту, міні-графік динаміки та шкалу фаз розвитку з анімованими іконками.'] },
            { text: [{ text: 'Кнопка «Розширені дані»: ', bold: true }, 'Відкриває VWC%, гідрофізичні константи FC/PWP/SAT, запас і дефіцит у мм, коефіцієнти FAO-56 (Kc, p, Zr, ET₀/ETc), статус калібрування, сирий RAW ADC та зведений об’єм поливу по секторах без дублювання.'] },
            { text: [{ text: 'Нижній монітор станцій і меню (сендвіч-кнопка): ', bold: true }, 'Компактний рядок статусів усіх станцій та меню швидкого доступу до статистики, вибору інтервалу, Голосового агронома, Технічної діагностики, Конфігурації та цього посібника.'] },
          ],
      style: 'list',
    }
  );

  // ==================== CHAPTER 2: CONFIGURATION (STEPS 1-5) ====================
  content.push(
    sectionHeader('02', isEn ? 'Station Configuration — Complete 5-Step Walkthrough' : 'Детальна конфігурація станцій (Кроки 1–5)', true),
    {
      text: isEn
        ? 'The Configuration modal is the heart of Smart Irrigation 2.0. Changes never modify raw ADC rows in Google Sheets — all charts, thresholds, forecasts, and norms recalculate automatically after saving. Use the left sidebar to switch between stations, or click "Compare stations" to review all plots side-by-side.'
        : 'Вікно «Конфігурація станцій» — головний етап налаштування програми. Усі зміни зберігаються у хмарному профілі та не змінюють сирі записи RAW ADC у Google Таблиці: після збереження вся історія графіків, порогів, прогнозів і норм поливу перераховується автоматично. У лівій панелі обирайте потрібний датчик, а кнопка «Порівняння станцій» дозволяє переглянути налаштування всіх ділянок в одній таблиці.',
      style: 'body',
    },
    {
      svg: buildConfigStepsSvg(isEn),
      width: 512,
      margin: [0, 4, 0, 10],
    }
  );

  // Step 1: Crop
  content.push(
    { text: isEn ? 'Step 1. Crop, Field & Vegetation Timeline' : 'Крок 1. Культура, ділянка та вегетація', style: 'h2' },
    {
      ul: isEn
        ? [
            { text: [{ text: 'Station / Field Name & Shared Harvest Fields: ', bold: true }, 'Assign a clear field label (e.g., "Greenhouse #2 · Cucumber") or link an existing Harvest field passport to sync crop, planting date, and area automatically.'] },
            { text: [{ text: 'Crop Selection (11 Vegetable Crops): ', bold: true }, 'Tomato, pepper, eggplant, cabbage, broccoli, cucumber, zucchini, onion, carrot, watermelon, or celery. Each crop automatically loads scientifically validated Kc, p, and active root depth Zr across 5 growth stages.'] },
            { text: [{ text: 'Cultivation Mode: ', bold: true }, 'Choose Open Field (outdoor rain included, K_gh = 1.0), Greenhouse (outdoor rain ignored P_eff = 0, cover factor K_gh = 0.75 by default, ET adjusted by sensor soil/air temperature), or Nursery (4 specialized shallow-root stages 5–10 cm, high sensitivity p = 0.15–0.25).'] },
            { text: [{ text: 'Growth Stage (Automatic vs Manual): ', bold: true }, 'Enter the planting/sowing date and total vegetation days to automatically advance growth stages and display the vegetation timeline with animated phase icons; or select the stage manually.'] },
            { text: [{ text: 'Field Coordinates (GPS): ', bold: true }, 'Set individual latitude/longitude for Open-Meteo 7-day weather (ET0 and rain) or inherit the shared farm location.'] },
          ]
        : [
            { text: [{ text: 'Назва ділянки та спільні поля Harvest: ', bold: true }, 'Задайте зрозумілу назву (наприклад, «Теплиця №2 · Огірок») або підключіть паспорт поля зі спільного реєстру Harvest для автоматичної синхронізації культури, дати висадки й площі.'] },
            { text: [{ text: 'Вибір культури (11 овочевих культур): ', bold: true }, 'Томати, перець, баклажан, капуста, броколі, огірок, кабачок, цибуля, морква, кавун, селера. Програма автоматично підставляє коефіцієнт культури Kc, допустиме виснаження p та глибину коренів Zr для кожної з 5 фаз.'] },
            { text: [{ text: 'Тип вирощування: ', bold: true }, '«Відкритий ґрунт» (враховуються дощі Open-Meteo, K_тепл = 1,0), «Теплиця» (зовнішні опади ігноруються P_eff = 0, коефіцієнт покриття за замовчуванням K_тепл = 0,75) або режим «Розсадник» (4 спеціалізовані фази для касет/стаканчиків з коренями 5–10 см і підвищеною чутливістю p = 0,15–0,25).'] },
            { text: [{ text: 'Фаза розвитку (автоматично або вручну): ', bold: true }, 'Вкажіть дату висадки та тривалість вегетації, щоб програма сама визначала поточну фазу, день вегетації й будувала шкалу розвитку на картці; за потреби фазу можна обрати вручну.'] },
            { text: [{ text: 'Координати ділянки (GPS): ', bold: true }, 'Задайте широту й довготу конкретного поля для точного прогнозу Open-Meteo (ET₀ і дощі) або залиште спільні координати господарства.'] },
          ],
      style: 'list',
    }
  );

  // Step 2: Soil
  content.push(
    { text: isEn ? 'Step 2. Soil Type & Hydrophysical Constants' : 'Крок 2. Тип ґрунту та гідрофізичні параметри', style: 'h2' },
    {
      text: isEn
        ? 'Select the soil texture of the plot. The table below lists the default Field Capacity (FC), Permanent Wilting Point (PWP), Saturation (SAT), and Soil Adjustment Factor (K_soil). For peat/substrate mixes or laboratory-tested soils, enable manual refinement to enter exact values.'
        : 'Оберіть механічний склад ґрунту ділянки. Базові константи польової вологоємності (FC / НВ), точки в’янення (PWP / ВЗ), повного насичення (SAT) та коефіцієнта ґрунту (K_ґр) підставляються автоматично. Для торфосумішей, субстратів або за результатами агрохімічного аналізу скористайтеся кнопкою ручного уточнення.',
      style: 'body',
    },
    {
      table: {
        headerRows: 1,
        widths: ['*', 55, 55, 55, 55],
        body: [
          [
            { text: isEn ? 'Soil Type' : 'Тип ґрунту', style: 'tableHeader' },
            { text: 'FC, %', style: 'tableHeader', alignment: 'right' },
            { text: 'PWP, %', style: 'tableHeader', alignment: 'right' },
            { text: 'SAT, %', style: 'tableHeader', alignment: 'right' },
            { text: isEn ? 'K_soil' : 'K_ґр', style: 'tableHeader', alignment: 'right' },
          ],
          [isEn ? 'Sandy' : 'Пісок', { text: '15', alignment: 'right' }, { text: '6', alignment: 'right' }, { text: '38', alignment: 'right' }, { text: '1.10', alignment: 'right' }],
          [isEn ? 'Sandy Loam' : 'Супісок', { text: '22', alignment: 'right' }, { text: '10', alignment: 'right' }, { text: '42', alignment: 'right' }, { text: '1.05', alignment: 'right' }],
          [isEn ? 'Loam' : 'Суглинок', { text: '30', alignment: 'right' }, { text: '15', alignment: 'right' }, { text: '46', alignment: 'right' }, { text: '1.00', alignment: 'right' }],
          [isEn ? 'Clay Loam' : 'Важкий суглинок', { text: '35', alignment: 'right' }, { text: '20', alignment: 'right' }, { text: '49', alignment: 'right' }, { text: '0.95', alignment: 'right' }],
          [isEn ? 'Clay' : 'Глина', { text: '40', alignment: 'right' }, { text: '25', alignment: 'right' }, { text: '52', alignment: 'right' }, { text: '0.90', alignment: 'right' }],
          [isEn ? 'Peat / Substrate' : 'Торфосуміш / субстрат', { text: isEn ? 'Custom' : 'Вручну', colSpan: 4, alignment: 'right', italics: true }, {}, {}, {}],
        ],
      },
      layout: 'lightHorizontalLines',
      fontSize: 9,
      margin: [0, 4, 0, 10],
    }
  );

  if (images.soilProfile) {
    content.push({
      image: images.soilProfile,
      width: 280,
      alignment: 'center',
      margin: [0, 4, 0, 4],
    });
    content.push({
      text: isEn
        ? 'Fig. 2 — Correct vertical placement of the moisture probe inside the active root zone (Zr).'
        : 'Рис. 2 — Правильне вертикальне встановлення ємнісного датчика в активній кореневій зоні культури (Zr).',
      style: 'caption',
    });
  }

  // Step 3: Mode & Threshold
  content.push(
    { text: isEn ? 'Step 3. Interpretation Mode & Pre-Irrigation Threshold' : 'Крок 3. Режим роботи та передполивний поріг', style: 'h2' },
    {
      ul: isEn
        ? [
            { text: [{ text: 'Agronomic Mode (AW% / VWC%) — Recommended: ', bold: true }, 'Converts sensor readings into physical volumetric water content (% VWC) and available water (% AW), unlocking automatic FAO-56 thresholds, 7-day weather forecasts, and physical irrigation norms (mm, m³/ha, m³, duration).'] },
            { text: [{ text: 'Relative Mode (0–100 Index): ', bold: true }, 'Simplified visual indicator for uncalibrated probes. Physical water norms are never estimated from an uncalibrated index; you may specify a manual fixed norm (m³/ha) in Step 5 instead.'] },
            { text: [{ text: 'Dynamic FAO-56 Threshold (Default): ', bold: true }, 'Adjusts allowable depletion p according to today’s crop evapotranspiration ETc: on hot high-ET days the threshold rises slightly so irrigation starts earlier before stress occurs.'] },
            { text: [{ text: 'Static FAO-56 Threshold: ', bold: true }, 'Uses fixed p_adj = p_stage × K_soil without daily weather shift (useful if you want a constant threshold throughout a growth stage).'] },
            { text: [{ text: 'Manual Threshold: ', bold: true }, 'Directly set your preferred pre-irrigation level (% AW or relative index).'] },
          ]
        : [
            { text: [{ text: 'Агрономічний режим (AW% / VWC%) — рекомендовано: ', bold: true }, 'Перераховує сигнал у фізичну об’ємну вологість (% VWC) і доступну воду (% AW), активує автоматичний поріг FAO-56, 7-денний прогноз і точний розрахунок норм поливу (мм, м³/га, м³, тривалість).'] },
            { text: [{ text: 'Відносний режим (індекс 0–100): ', bold: true }, 'Спрощений візуальний індикатор для некаліброваних датчиків. Фізична норма води з датчика не обчислюється — на Кроці 5 можна задати власну ручну норму в м³/га.'] },
            { text: [{ text: 'Динамічний поріг FAO-56 (за замовчуванням): ', bold: true }, 'Адаптує допустиме виснаження p під добове випаровування ETc: у спекотні дні передполивний поріг автоматично підвищується, щоб полив розпочався раніше без стресу для рослин.'] },
            { text: [{ text: 'Статичний поріг FAO-56: ', bold: true }, 'Розраховується за сталою формулою p_скор = p_фази × K_ґр без щоденної корекції на погоду.'] },
            { text: [{ text: 'Ручний поріг: ', bold: true }, 'Дозволяє самостійно зафіксувати бажаний рівень запуску поливу (% AW або одиниці індексу).'] },
          ],
      style: 'list',
    }
  );

  // Step 4: Calibration
  content.push(
    { text: isEn ? 'Step 4. Sensor & Battery Calibration' : 'Крок 4. Калібрування датчика та акумулятора', style: 'h2', pageBreak: 'before' },
    {
      text: isEn
        ? 'Step 4 contains two sub-tabs: "Sensor" and "Battery". Choose the installed probe model: DFRobot SEN0308 (default) or Capacitive V1.6.1.'
        : 'Розділ містить дві підвкладки — «Датчик» та «Акумулятор». Спершу оберіть фізичну модель датчика на станції: DFRobot SEN0308 або Capacitive V1.6.1.',
      style: 'body',
    },
    calloutBox(
      isEn ? 'DFRobot SEN0308 — Experimental Table Default' : 'DFRobot SEN0308 — експериментальна таблиця за замовчуванням',
      isEn
        ? 'For SEN0308 sensors, the built-in 19-point experimental calibration curve is enabled by default and automatically adapts to the soil type chosen in Step 2. You only need to verify the AIR threshold. For maximum field precision, switch to 4-point field calibration and check "Confirmed by field measurement".'
        : 'Для датчиків SEN0308 за замовчуванням увімкнена вбудована 19-точкова експериментальна таблиця, яка автоматично підлаштовується під тип ґрунту з Кроку 2. Для максимальної точності на конкретному полі ви можете виконати 4-точкове польове калібрування та встановити прапорець «Підтверджено польовим вимірюванням».',
      '#eff6ff',
      '#bfdbfe'
    ),
    {
      svg: buildCalibrationSvg(isEn),
      width: 510,
      margin: [0, 4, 0, 8],
    },
    {
      text: isEn ? 'How to measure the 4 reference points in actual field soil:' : 'Як правильно виміряти 4 опорні точки у реальному ґрунті:',
      bold: true,
      fontSize: 9.5,
      color: '#0f172a',
      margin: [0, 4, 0, 4],
    },
    {
      ol: isEn
        ? [
            { text: [{ text: 'RAW AIR (Air): ', bold: true }, 'Wipe the probe dry and hold it in open air without touching the blade. Wait 1–2 min and click "Now" to capture live ADC (or enter manually).'] },
            { text: [{ text: 'RAW SAT (Saturation — lowest ADC): ', bold: true }, 'Insert the probe firmly into a 3–5 L drained container with field soil and saturate thoroughly. Wait 15–30 min and record the lowest stable ADC.'] },
            { text: [{ text: 'RAW FC (Field Capacity — 100% AW, key point): ', bold: true }, 'Cover the saturated container (or irrigated field spot around the probe) with plastic film to stop evaporation and let gravitational water drain for 24 h (12–24 h sand, 24–48 h loam/clay), then record ADC.'] },
            { text: [{ text: 'RAW PWP (Wilting Point — 0% AW, never equal to AIR): ', bold: true }, 'Air-dry soil sample until barely damp (does not form a ball), pack tightly around the probe, wait 20–30 min, and record ADC (or measure with an indicator plant in a pot).'] },
          ]
        : [
            { text: [{ text: 'RAW AIR (Повітря): ', bold: true }, 'Протріть датчик насухо і потримайте в повітрі, не торкаючись чутливої поверхні. Зачекайте 1–2 хв і натисніть кнопку «Зараз» для фіксації поточного ADC.'] },
            { text: [{ text: 'RAW SAT (Насичення — найнижчий ADC): ', bold: true }, 'Щільно вставте датчик у ємність 3–5 л із дренажними отворами, заповнену ґрунтом із ділянки, і рясно пролийте водою. Через 15–30 хв зафіксуйте найнижчий стабільний ADC.'] },
            { text: [{ text: 'RAW FC (Польова вологоємність — 100% AW, головна точка): ', bold: true }, 'Накрийте ту саму ємність (або ділянку поля після рясного поливу) плівкою від випаровування та зачекайте 24 год для стікання гравітаційної води (пісок 12–24 год, суглинок/глина 24–48 год), після чого зафіксуйте ADC.'] },
            { text: [{ text: 'RAW PWP (Точка в’янення — 0% AW, ніколи не дорівнює AIR): ', bold: true }, 'Підсушіть зразок ґрунту до ледь вологого стану (грудка розсипається в руці), щільно притисніть до датчика, зачекайте 20–30 хв і запишіть ADC (або визначте за рослиною-індикатором).'] },
          ],
      style: 'list',
    },
    {
      text: isEn
        ? 'Battery Sub-tab: Adjust the voltage correction factor if a multimeter reading on the station battery differs slightly from telemetry, ensuring accurate battery % and low-charge alerts.'
        : 'Підвкладка «Акумулятор»: дозволяє скоригувати коефіцієнт вимірювання напруги АКБ за показами мультиметра для точного відображення відсотка заряду та попереджень про розряд.',
      style: 'body',
    }
  );

  // Step 5: Irrigation System
  content.push(
    { text: isEn ? 'Step 5. Irrigation System & Sector Norm Parameters' : 'Крок 5. Система зрошення та параметри поливного сектора', style: 'h2' },
    {
      text: isEn
        ? 'Configure the physical irrigation equipment so the program converts root-zone moisture deficit into exact application depth (mm), norm (m³/ha), total volume (m³), and pump runtime (hours & minutes).'
        : 'Налаштування цього кроку дозволяють перевести дефіцит вологи у кореневій зоні в точну норму подачі (мм і м³/га), сумарний об’єм води на ділянку (м³) та тривалість роботи поливу (год і хв).',
      style: 'body',
    },
    {
      ul: isEn
        ? [
            { text: [{ text: 'Irrigation Method & Efficiency (η): ', bold: true }, 'Drip (default η = 90%), Sprinkler (75%), or Surface (60%). Editable from 10% to 100%.'] },
            { text: [{ text: 'Sector Area (ha) & Shared Sector ID: ', bold: true }, 'Enter irrigated area in hectares. If 2+ sensors monitor the same hydraulic valve/sector, enter the identical Sector ID on each sensor — the farm summary deduplicates volume instead of counting the same sector twice.'] },
            { text: [{ text: 'Max Single Dose (mm): ', bold: true }, 'Optional upper limit per irrigation cycle. If gross norm exceeds this limit, the program automatically splits irrigation into equal applications (e.g., 2 × 12 mm).'] },
            { text: [{ text: 'Target Moisture After Irrigation (% VWC): ', bold: true }, 'Defaults to Field Capacity (FC). You can set a lower target (must remain above the pre-irrigation threshold and ≤ FC).'] },
            { text: [{ text: 'VWC Coverage Basis & Wetted Area Fraction (fw): ', bold: true }, 'For drip irrigation select "Local wetted zone" and enter fw (5–100%) manually or calculate automatically from Strip Width ÷ Line Spacing (overlapping strips cap at 100%). For sprinkler/surface select "Field average" so fw is not applied twice. Advanced option α adjusts local ET extraction share (default α = fw).'] },
            { text: [{ text: 'Sector Flow Rate (m³/h): ', bold: true }, 'Measured sector flow rate always takes priority. If unknown for drip systems, enter emitter flow (L/h), emitter spacing (m), and line spacing (m) for automatic flow calculation.'] },
          ]
        : [
            { text: [{ text: 'Метод зрошення та ККД (η): ', bold: true }, 'Краплинне (за замовчуванням η = 90%), Дощування (75%) або Поверхневе (60%). Можна змінювати в межах 10–100%.'] },
            { text: [{ text: 'Площа сектора (га) та ID спільного сектора: ', bold: true }, 'Вкажіть поливну площу в гектарах. Якщо в одному поливному секторі (на одному крані) стоїть 2 і більше датчиків, впишіть їм однаковий ID сектора — тоді програма усереднить норму і не буде подвоювати сумарний об’єм води по господарству.'] },
            { text: [{ text: 'Максимальна разова доза (мм): ', bold: true }, 'Необов’язкове обмеження на один запуск. Якщо розрахункова норма більша, програма автоматично розіб’є її на кілька рівних поливів.'] },
            { text: [{ text: 'Цільова вологість після поливу (% VWC): ', bold: true }, 'За замовчуванням дорівнює НВ (FC). Можна задати нижчу ціль, але обов’язково вищу за передполивний поріг і не вищу за FC.'] },
            { text: [{ text: 'Що відображає датчик VWC і частка зволоженої площі (fw): ', bold: true }, 'Для краплинного поливу оберіть «Локальна зона» та задайте частку зволоження (5–100%) вручну або за геометрією («Ширина зволоженої смуги ÷ Крок ліній»). Для дощування оберіть «Середня по площі», щоб fw не застосовувалося повторно. Розширений параметр α задає частку локального ET (за замовчуванням α = fw).'] },
            { text: [{ text: 'Продуктивність поливного сектора (м³/год): ', bold: true }, 'Фактична витрата води має найвищий пріоритет. Якщо її не виміряно, для краплинного поливу введіть вилив крапельниці (л/год), крок крапельниць (м) і міжряддя (м) — витрата обчислиться автоматично.'] },
          ],
      style: 'list',
    }
  );

  if (images.dripZone) {
    content.push({
      image: images.dripZone,
      width: 285,
      alignment: 'center',
      margin: [0, 4, 0, 4],
    });
    content.push({
      text: isEn
        ? 'Fig. 3 — Drip irrigation wetted bulbs along crop rows vs. dry inter-row space (wetted area fraction fw).'
        : 'Рис. 3 — Локальні зони зволоження під краплинними лініями відносно сухого міжряддя (частка зволоженої площі fw).',
      style: 'caption',
    });
  }

  content.push(
    calloutBox(
      isEn ? 'Saving & Post-Irrigation Verification' : 'Збереження та перевірка точності після поливу',
      isEn
        ? 'Always review the live preview bar at the top of Configuration before clicking "Save changes". After the next heavy irrigation, moisture should rise above FC (>100% AW) and settle near FC (~100% AW) within 12–24 hours. If it settles at 85% or 115% AW, adjust only RAW FC to match the 24-hour ADC value.'
        : 'Перед натисканням «Зберегти зміни» перевірте рядок живого попереднього перегляду вгорі вікна. Після наступного рясного поливу вологість має піднятися вище FC (>100% AW), а через 12–24 год стабілізуватися біля FC (~100% AW). Якщо через добу датчик показує, наприклад, 85% або 115% AW — підкоригуйте лише точку RAW FC під значення ADC через 24 год після поливу.',
      '#ecfdf5',
      '#a7f3d0'
    )
  );

  // ==================== CHAPTER 3: CHARTS, FORECAST & FORMULA ====================
  content.push(
    sectionHeader('03', isEn ? 'Charts, 7-Day Forecast & Irrigation Norm Formula' : 'Графіки, 7-денний прогноз та формула норми поливу', true),
    {
      text: isEn
        ? 'Clicking any field card opens the detailed view with three tabs: Irrigation Forecast, Soil Moisture, and Soil Temperature. Directly in the chart toolbar you can switch intervals in one tap: 24h, 3d, Week, 14d, Month, All time, or choose custom Dates.'
        : 'Натискання на картку ділянки відкриває детальний режим із трьома вкладками: «Прогноз поливу», «Вологість ґрунту» та «Температура ґрунту». Безпосередньо на панелі графіка доступне швидке перемикання інтервалів: 24 год, 3 дні, Тиждень, 14 дн, Місяць, Весь час або вибір довільних дат («Дати»).',
      style: 'body',
    },
    { text: isEn ? '7-Day Water Balance Forecast (Open-Meteo)' : '7-денний водний баланс (Open-Meteo)', style: 'h2' },
    {
      ul: isEn
        ? [
            'Daily crop water loss: ETc = ET0 × K_gh × Kc (1 mm = 10 m³/ha).',
            'Usable reserve above threshold: W = ((VWC − θ_thr) / 100) × Zr × 1000 (mm).',
            'Daily balance projection: W_i = W_(i−1) − ETc,i + P_eff,i. The first day where W_i ≤ 0 predicts the next irrigation date.',
            'Expected rain is reported as a planning note and is NEVER automatically subtracted from a current irrigation deficit.',
          ]
        : [
            'Добове водоспоживання культури: ETc = ET₀ × K_тепл × Kc (1 мм = 10 м³/га).',
            'Поточний запас доступної води до порогу: W = ((VWC − θ_пп) / 100) × Zr × 1000 (мм).',
            'Щоденний баланс на 7 днів: Wᵢ = Wᵢ₋₁ − ETc,ᵢ + P_eff,ᵢ. Перший день, коли Wᵢ ≤ 0, визначає прогнозовану дату наступного поливу.',
            'Очікувані опади виводяться окремою підказкою для планування і не віднімаються автоматично від поточного дефіциту.',
          ],
      style: 'list',
    },
    { text: isEn ? '5-Step Irrigation Norm & Duration Formula' : '5-крокова формула розрахунку норми та тривалості поливу', style: 'h2' },
    {
      svg: buildNormPipelineSvg(isEn),
      width: 512,
      margin: [0, 4, 0, 8],
    },
    {
      ol: isEn
        ? [
            'Local root-zone deficit: Net_mm = max(0, (TargetVWC − CurrentVWC) / 100 × Zr_cm × 10). Active only when CurrentVWC ≤ ThresholdVWC and CurrentVWC < FC.',
            'Field-basis net depth: FieldNet_mm = Net_mm × fw (where fw = wetted fraction in local mode, or 1.0 in field-average mode).',
            'Gross application depth: Gross_mm = FieldNet_mm ÷ η (compensating for system efficiency η).',
            'Per-hectare norm & sector volume: Norm (m³/ha) = Gross_mm × 10; Total Volume (m³) = Norm × Area (ha).',
            'Duration & splitting: Duration (h) = Total Volume ÷ Flow Q (m³/h). If Gross_mm > MaxSingleDose, splits evenly into N = ceil(Gross_mm / MaxSingleDose) cycles.',
          ]
        : [
            'Локальний дефіцит у кореневій зоні: Net_мм = max(0, (VWC_ціль − VWC_пот) / 100 × Zr_см × 10). Розраховується лише при VWC_пот ≤ VWC_поріг та VWC_пот < FC.',
            'Чиста норма по полю: FieldNet_мм = Net_мм × fw (у режимі «Локальна зона» береться частка зволоження fw; у режимі «Середня по площі» fw = 1,0).',
            'Норма подачі брутто: Gross_мм = FieldNet_мм ÷ η (урахування ККД системи зрошення η).',
            'Норма на гектар і загальний об’єм: Норма (м³/га) = Gross_мм × 10; Об’єм V (м³) = Норма × Площа S (га).',
            'Тривалість та розбиття: Тривалість T (год) = V ÷ Q (м³/год). Якщо Gross_мм > Макс. разової дози, полив ділиться на N = ceil(Gross_мм / Макс. доза) рівних циклів.',
          ],
      style: 'list',
    },
    calloutBox(
      isEn ? 'Worked Example' : 'Числовий приклад розрахунку',
      isEn
        ? 'Target VWC = 22%, Current VWC = 17%, root depth Zr = 35 cm, drip irrigation (fw = 0.50, η = 0.90), area S = 2 ha, flow Q = 40 m³/h:\n1) Net = (22 − 17)/100 × 35 × 10 = 17.5 mm   2) FieldNet = 17.5 × 0.50 = 8.75 mm   3) Gross = 8.75 / 0.90 = 9.72 mm   4) Norm = 97.2 m³/ha; Volume = 194.4 m³   5) Duration = 194.4 / 40 = 4.86 h (~4 h 52 min).'
        : 'Нехай VWC_ціль = 22%, VWC_поточна = 17%, глибина коренів Zr = 35 см, краплинний полив (fw = 0,50, η = 0,90), площа S = 2 га, витрата Q = 40 м³/год:\n1) Net = (22 − 17)/100 × 35 × 10 = 17,5 мм   2) FieldNet = 17,5 × 0,50 = 8,75 мм   3) Gross = 8,75 / 0,90 = 9,72 мм   4) Норма = 97,2 м³/га; Об’єм = 194,4 м³   5) Тривалість = 194,4 / 40 = 4,86 год (~4 год 52 хв).',
      '#f8fafc',
      '#cbd5e1'
    )
  );

  // ==================== CHAPTER 4: METHODOLOGIES (FAO-56 & OTHERS) & FORMULAS ====================
  content.push(
    sectionHeader(
      '04',
      isEn
        ? 'Calculation Methodologies (FAO-56 & Others) & Core Formulas'
        : 'Методики розрахунків (FAO-56 та інші) і основні формули',
      true
    ),
    {
      text: isEn
        ? 'Methodology updated as of 2025 in accordance with FAO Irrigation and Drainage Paper No. 56 Rev.1 (Pereira, L.S., Allen, R.G., Paredes, P. et al., 2025; https://doi.org/10.4060/cd6621en). All calculations in Smart Irrigation 2.0 combine FAO-56 Rev.1 (2025) and FAO-56 (Allen et al., 1998) with FAO-217 greenhouse adaptation, localized drip water-balance modeling, updated perennial orchard methodology (FAO-56 Rev.1 Tables 6.3, 6.10, 8.3; Rallo et al., 2021; OMAFRA), and physical capacitive probe calibration.'
        : 'Методика оновлена від 2025 року відповідно до FAO Irrigation and Drainage Paper No. 56 Rev.1 (Pereira, L.S., Allen, R.G., Paredes, P. et al., 2025; https://doi.org/10.4060/cd6621en). Усі розрахунки програми «Розумний полив 2.0» поєднують оновлений стандарт FAO-56 Rev.1 (2025) та FAO-56 (Allen et al., 1998), адаптацію для теплиць (FAO-217), модель локального краплинного зволоження, методику для багаторічних плодових садів (FAO-56 Rev.1 Табл. 6.3, 6.10, 8.3; Rallo et al., 2021; OMAFRA) та фізичне калібрування ємнісних датчиків.',
      style: 'body',
    },
    {
      text: isEn
        ? '4.1. FAO-56 Penman-Monteith (ET0) & Crop Evapotranspiration (ETc)'
        : '4.1. FAO-56: Еталонна евапотранспірація (Penman-Monteith) та ETc',
      style: 'h2',
    },
    calloutBox(
      isEn ? 'FAO-56 Penman-Monteith (Eq. 6) & Greenhouse Adaptation (FAO-217)' : 'Рівняння Пенмана-Монтейта (FAO-56, Eq. 6) та теплиця (FAO-217)',
      isEn
        ? 'ET0 = [ 0.408 * Delta * (Rn - G) + gamma * (900 / (T + 273)) * u2 * (es - ea) ] / [ Delta + gamma * (1 + 0.34 * u2) ]\n' +
          'Open field & orchard:  ETc = ET0 * Kc   (1 mm = 10 m³/ha)\n' +
          'Greenhouse (FAO-217):  ETc_gh = ET0 * K_gh * Kc   (P_eff = 0; K_gh: shaded 0.65, film/PC 0.75, glass 0.80, heated 0.95)'
        : 'ET0 = [ 0.408 * Δ * (Rn − G) + γ * (900 / (T + 273)) * u2 * (es − ea) ] / [ Δ + γ * (1 + 0.34 * u2) ]\n' +
          'Відкритий ґрунт і сад:  ETc = ET0 × Kc   (1 мм = 10 м³/га)\n' +
          'Теплиця (FAO-217):  ETc_тепл = ET0 × K_тепл × Kc   (P_eff = 0; K_тепл: притінення 0.65, плівка/ПК 0.75, скло 0.80, опалювана 0.95)',
      '#ecfdf5',
      '#a7f3d0'
    ),
    {
      text: isEn
        ? '4.2. FAO-56 Soil Water Storage (AW%, TAW, RAW) & Water Stress (Ks)'
        : '4.2. FAO-56: Запаси вологи (AW%, TAW, RAW) та коефіцієнт стресу Ks',
      style: 'h2',
    },
    {
      ul: isEn
        ? [
            'Available Water: AW% = clamp(100 * (VWC - PWP) / (FC - PWP), 0, 100). Moisture above FC is drainable gravitational excess tracked in VWC% up to SAT.',
            'Total Available Water (TAW): TAW = ((FC - PWP) / 100) * Zr_cm * 10 (mm).',
            'Readily Available Water (RAW): RAW = TAW * p (mm); current depletion Dr = max(0, ((FC - min(VWC, FC)) / 100) * Zr_cm * 10) (mm).',
            'Water stress coefficient Ks (FAO-56 Eq. 84): Ks = 1 when Dr <= RAW; Ks = (TAW - Dr) / (TAW - RAW) when RAW < Dr < TAW; Ks = 0 when Dr >= TAW.',
            'Actual evapotranspiration under water stress: ET_actual = ETc * Ks.',
          ]
        : [
            'Доступна волога: AW% = clamp(100 × (VWC − PWP) / (FC − PWP), 0, 100). Вода вище FC — гравітаційний надлишок (дренаж), що фіксується у VWC% до SAT.',
            'Загальна доступна волога кореневої зони (TAW): TAW = ((FC − PWP) / 100) × Zr_см × 10 (мм).',
            'Легкодоступна волога (RAW): RAW = TAW × p (мм); поточне виснаження Dr = max(0, ((FC − min(VWC, FC)) / 100) × Zr_см × 10) (мм).',
            'Коефіцієнт водного стресу Ks (FAO-56 Eq. 84): Ks = 1 при Dr ≤ RAW; Ks = (TAW − Dr) / (TAW − RAW) при RAW < Dr < TAW; Ks = 0 при Dr ≥ TAW.',
            'Фактичне водоспоживання з урахуванням стресу: ET_actual = ETc × Ks.',
          ],
      style: 'list',
    },
    {
      text: isEn
        ? '4.3. FAO-56 Table 22 Pre-Irrigation Threshold (Static & Dynamic)'
        : '4.3. Передполивний поріг FAO-56 (Таблиця 22: статичний та динамічний)',
      style: 'h2',
    },
    calloutBox(
      isEn
        ? 'Allowable Depletion (p), Soil Adjustment (FAO-56 Rev.1 pp. 256–257) & Threshold Conversion'
        : 'Допустиме виснаження (p), корекція за ґрунтом (FAO-56 Rev.1, с. 256–257) та поріг',
      isEn
        ? 'Static base depletion (K_soil applied once: sand 1.10 -> loam 1.00 -> clay 0.90):   p_base = clamp(p_stage * K_soil, 0.05, 0.85)\n' +
          'Dynamic FAO-56 (ETc):    p_adj  = clamp(p_base + 0.04 * (5 - ETc), 0.10, 0.80)\n' +
          'Threshold in % AW / VWC: Thr_AW = (1 - p_adj) * 100%;   theta_thr = FC - p_adj * (FC - PWP)'
        : 'Статичне виснаження (K_ґр застосовується 1 раз: пісок 1.10 -> суглинок 1.00 -> глина 0.90):  p_баз = clamp(p_фази × K_ґр, 0.05, 0.85)\n' +
          'Динамічна корекція за ETc:   p_скор = clamp(p_баз + 0.04 × (5 − ETc), 0.10, 0.80)\n' +
          'Поріг у % AW та % VWC:       Поріг_AW = (1 − p_скор) × 100%;   θ_пп = FC − p_скор × (FC − PWP)',
      '#f8fafc',
      '#cbd5e1'
    ),
    {
      text: isEn
        ? '4.4. Daily Water Balance, Effective Rain & Localized Drip Model (fw, alpha)'
        : '4.4. Добовий баланс, ефективні опади (P_eff) та локальне краплинне зрошення (fw, α)',
      style: 'h2',
    },
    {
      ul: isEn
        ? [
            'Field-average balance: W_i = W_(i-1) + P_eff,i + I_net,i - ET_actual,i - DP_i (DP = deep percolation above FC).',
            'Effective precipitation heuristic (open field/orchard): P_eff = 0 if P < 2 mm or probability < 35%; otherwise P_eff = P * 0.80 * k_prob (k_prob = 1.0 if prob >= 60%, else 0.65). Greenhouse: P_eff = 0.',
            'Localized drip zone: fw = clamp(stripWidth / rowSpacing, 0.05, 1.00); ET_local = ET_actual * (alpha / fw) (neutral default alpha = fw); I_local = I_field_net / fw (rain P_eff is never divided by fw).',
            'Calibrating alpha from rain-free drying history: alpha = clamp(((DeltaVWC_obs / 100) * Zr_cm * 10 / ET_actual) * fw, 0.05, 1.00).',
            'Calculated drip flow rate (when measured Q is absent): Q_ha (m³/ha·h) = (10 * q_emitter) / (emitterSpacing * lineSpacing); Q (m³/h) = Q_ha * Area_ha.',
          ]
        : [
            'Загальний баланс по полю: W_i = W_(i-1) + P_eff,i + I_net,i − ET_actual,i − DP_i (DP — гравітаційний дренаж понад FC).',
            'Ефективні опади (поле/сад): при P < 2 мм або ймовірності < 35% P_eff = 0; інакше P_eff = P × 0.80 × k_prob (k_prob = 1.0 при ≥ 60% або 0.65 при 35–59%). У теплиці P_eff = 0.',
            'Локальна зона краплинного поливу: fw = clamp(b_звол / b_ряд, 0.05, 1.00); ET_local = ET_actual × (α / fw) (нейтрально α = fw); I_local = I_field_net / fw (опади P_eff на fw не діляться).',
            'Калібрування α за фактичним висиханням без опадів: α = clamp(((ΔVWC_спост / 100) × Zr_см × 10 / ET_actual) × fw, 0.05, 1.00).',
            'Продуктивність краплинної системи (за відсутності фактичної Q): Q_га (м³/га·год) = (10 × q_крап) / (a_крап × b_ряд); Q (м³/год) = Q_га × S (га).',
          ],
      style: 'list',
    },
    {
      text: isEn
        ? '4.5. Perennial Orchards (FAO-56 Table 12, Rallo et al. 2021, OMAFRA) & Sensor Physics'
        : '4.5. Багаторічні сади (FAO-56, Rallo et al. 2021, OMAFRA) та фізика датчика',
      style: 'h2',
    },
    {
      ul: isEn
        ? [
            'Orchard planting density: Trees/ha = 10000 / (rowSpacing * treeSpacing); N_est = Trees/ha * Area_ha (actual tree count takes priority).',
            'Young orchard canopy Kc scaling: Kc_young = Kc_base + (Kc_mature - Kc_base) * min(1, CanopyPct / 70%). Apple Kc (ini/mid/end): bare 0.45/0.95/0.70, cover 0.50/1.20/0.95. Apricot & cherry: bare 0.45/0.90/0.65, cover 0.50/1.15/0.85.',
            'Parallel phase overlap (flower bud differentiation): Threshold_final = max(Threshold_phase, Threshold_flowerBud).',
            'Per-tree norm & orchard flow: L/tree = (Gross_mm * 10 * Area_ha * 1000) / N_trees; Q_emitters (m³/h) = (N_trees * emittersPerTree * q_emitter) / 1000.',
            '4-point capacitive sensor conversion (RAW AIR > RAW PWP > RAW FC > RAW SAT): PWP..FC segment VWC = PWP + ((RAW_PWP - ADC) / (RAW_PWP - RAW_FC)) * (FC - PWP); FC..SAT segment VWC = FC + ((RAW_FC - ADC) / (RAW_FC - RAW_SAT)) * (SAT - FC). Battery correction: U_corr = U_raw * k_batt.',
          ]
        : [
            'Густота посадки саду: Дерев/га = 10 000 / (b_ряд × a_дерев); N_розрах = Дерев/га × S (фактична кількість дерев має пріоритет).',
            'Корекція Kc молодого саду за кроною: Kc_мол = Kc_баз + (Kc_плод − Kc_баз) × min(1, C% / 70%). Яблуня Kc (ini/mid/end): пар 0.45/0.95/0.70, травостій 0.50/1.20/0.95; абрикос і черешня: пар 0.45/0.90/0.65, травостій 0.50/1.15/0.85.',
            'Накладання фаз (диференціація квіткових бруньок): Поріг_фін = max(Поріг_фази, Поріг_квіткових_бруньок).',
            'Норма на дерево та витрата саду: л/дерево = (Gross_мм × 10 × S × 1000) / N_дерев; Q_крап (м³/год) = (N_дерев × n_крап × q_крап) / 1000.',
            '4-точкове перетворення датчика (RAW AIR > RAW PWP > RAW FC > RAW SAT): на відрізку PWP…FC VWC = PWP + ((RAW_PWP − ADC) / (RAW_PWP − RAW_FC)) × (FC − PWP); на відрізку FC…SAT VWC = FC + ((RAW_FC − ADC) / (RAW_FC − RAW_SAT)) × (SAT − FC). Корекція АКБ: U_скор = U_сир × k_АКБ.',
          ],
      style: 'list',
    },
    {
      text: isEn
        ? '4.6. FAO-56 Rev.1 (2025) Update: Growing Degree Days (Eq. 6.23) & Smooth Kc Curve'
        : '4.6. Оновлення FAO-56 Rev.1 (2025): теплові суми GDD (Eq. 6.23) та плавна крива Kc',
      style: 'h2',
    },
    calloutBox(
      isEn
        ? 'FAO-56 Rev.1 (2025) GDD Equation 6.23 & Continuous Trapezoidal Kc Curve (Experimental Mode)'
        : 'Рівняння GDD 6.23 та плавна трапецієподібна крива Kc FAO-56 Rev.1 (2025) (Експериментальний режим)',
      isEn
        ? 'Air-temperature GDD (Eq. 6.23):  T_mean = (T_max + T_min) / 2;   GDD_daily = max(0, min(T_mean, T_upper) - T_base)\n' +
          'Smooth Kc curve:  Initial = Kc_ini  |  Development = Kc_ini + (Kc_mid - Kc_ini) * f_dev  |  Mid = Kc_mid  |  Late = Kc_mid + (Kc_end - Kc_mid) * f_late\n' +
          'Tables 6.1, 6.10, 6.11 (field-measured) & 6.12 (climate-estimated); Orchards: Tables 6.3, 6.10, 8.3.\n' +
          'Opt-in experimental mode (OFF by default) with side-by-side comparison. Live sensor readings remain the primary decision basis.'
        : 'Теплова сума повітря GDD (Eq. 6.23):  T_mean = (T_max + T_min) / 2;   GDD_daily = max(0, min(T_mean, T_upper) − T_base)\n' +
          'Плавна крива Kc:  Initial = Kc_ini  |  Development = Kc_ini + (Kc_mid − Kc_ini) × f_dev  |  Mid = Kc_mid  |  Late = Kc_mid + (Kc_end − Kc_mid) × f_late\n' +
          'Таблиці 6.1, 6.10, 6.11 (польові вимірювання) та 6.12 (кліматична оцінка); Сади: Табл. 6.3, 6.10, 8.3.\n' +
          'Доступно в експериментальному режимі (за замовчуванням вимкнено) з таблицею порівняння. Основним джерелом рішення залишаються фактичні дані датчика.',
      '#eef2ff',
      '#c7d2fe'
    )
  );

  // ==================== CHAPTER 5: VOICE & DIAGNOSTICS ====================
  content.push(
    sectionHeader('05', isEn ? 'Voice Agronomist & Technical Diagnostics' : 'Голосовий агроном і Технічна діагностика', true),
    {
      ul: isEn
        ? [
            { text: [{ text: 'Voice Agronomist: ', bold: true }, 'Generates concise spoken Ukrainian briefings — Morning Summary, Agronomic Irrigation Report, and Technical Status Report — using the built-in local Ukrainian voice library.'] },
            { text: [{ text: 'Technical Diagnostics Module: ', bold: true }, 'Monitors receiver heartbeat, LoRa radio signal quality (RSSI/SNR), Wi-Fi connection stability, station battery voltage & reserve, packet delivery delays, and lets you download a full diagnostics report (HTML/PDF, CSV, JSON).'] },
            { text: [{ text: 'Critical Station Alerts: ', bold: true }, 'AIR (probe lost soil contact — compact soil around blade), > FC (>100% AW for >24–48 h — check for waterlogging), ERROR (no data >30 min), OFFLINE (no data >90 min — forecasting pauses until telemetry resumes).'] },
          ]
        : [
            { text: [{ text: 'Голосовий агроном: ', bold: true }, 'Формує лаконічні озвучені зведення — Ранковий, Агрономічний та Технічний звіти — на базі локальної української аудіобібліотеки.'] },
            { text: [{ text: 'Модуль «Технічна діагностика»: ', bold: true }, 'Контролює активність приймача, якість радіоканалу LoRa (RSSI/SNR), стабільність Wi-Fi, напругу та запас заряду АКБ, затримки пакетів і дозволяє завантажити готовий звіт (HTML/друк у PDF, CSV, JSON).'] },
            { text: [{ text: 'Ключові попередження станцій: ', bold: true }, 'AIR (датчик у повітрі — ущільніть ґрунт навколо леза), > FC (>100% AW довше 24–48 год — ризик перезволоження), ERROR (немає даних >30 хв), OFFLINE (немає даних >90 хв — прогноз тимчасово призупиняється).'] },
          ],
      style: 'list',
    }
  );

  if (images.fieldTelemetry) {
    content.push({
      image: images.fieldTelemetry,
      width: 440,
      alignment: 'center',
      margin: [0, 4, 0, 4],
    });
    content.push({
      text: isEn
        ? 'Fig. 4 — Field telemetry station installed between a polycarbonate greenhouse and open vegetable rows.'
        : 'Рис. 4 — Польова телеметрична станція на сонячному живленні біля теплиці та ділянки відкритого ґрунту.',
      style: 'caption',
    });
  }

  // ==================== CHAPTER 6: COMMISSIONING CHECKLIST ====================
  content.push(
    sectionHeader('06', isEn ? 'Quick Commissioning Checklist for a New Station' : 'Чек-лист запуску нової станції в експлуатацію', false),
    {
      ol: isEn
        ? [
            'Install the probe vertically in the active root zone (away from air pockets and directly inside the wetted zone for drip irrigation).',
            'Verify that telemetry rows arrive in the dashboard and the station displays "Online" with healthy battery voltage.',
            'Open Configuration → Step 1 (Crop): set plot name, crop, cultivation type, planting date, and field GPS coordinates.',
            'Step 2 (Soil): choose soil type (or enter custom FC/PWP/SAT for substrate).',
            'Step 3 (Mode): switch to Agronomic Mode (AW%) and keep Dynamic FAO-56 threshold.',
            'Step 4 (Calibration): choose SEN0308 (experimental table active by default) or V1.6.1; verify RAW AIR and field-calibrate RAW FC when possible.',
            'Step 5 (Irrigation): enter irrigation method, sector area (ha), shared Sector ID (if multiple probes share a valve), wetted fraction fw, and sector flow rate (m³/h).',
            'Check the Live Preview values, click "Save changes", and verify post-irrigation settlement near 100% AW after 24 hours.',
          ]
        : [
            'Встановіть датчик вертикально в активну кореневу зону (без повітряних порожнин; для краплинного поливу — безпосередньо в межах зволоженої смуги).',
            'Переконайтеся, що на дашборді надходять свіжі дані, станція має статус «Онлайн» і коректний заряд АКБ.',
            'Відкрийте «Конфігурація» → Крок 1 (Культура): задайте назву поля, культуру, тип вирощування, дату висадки та GPS-координати ділянки.',
            'Крок 2 (Ґрунт): оберіть тип ґрунту або уточніть FC / PWP / SAT вручну для торфосуміші.',
            'Крок 3 (Режим): увімкніть «Агрономічний (AW%)» і залиште «Динамічний FAO-56» поріг.',
            'Крок 4 (Калібрування): оберіть модель SEN0308 (експериментальна таблиця вже активна за замовчуванням) або V1.6.1; перевірте RAW AIR та за можливості проведіть польову перевірку RAW FC.',
            'Крок 5 (Зрошення): вкажіть метод поливу, площу сектора (га), ID спільного сектора (якщо датчиків кілька на один кран), частку зволоження fw і продуктивність сектора (м³/год).',
            'Перевірте значення у рядку попереднього перегляду, натисніть «Зберегти зміни» та проконтролюйте стабілізацію вологості біля 100% AW через 24 год після першого рясного поливу.',
          ],
      style: 'list',
    }
  );

  return {
    pageSize: 'A4',
    pageMargins: [40, 48, 40, 48],
    info: {
      title: isEn
        ? 'Smart Irrigation 2.0 — User & Configuration Manual'
        : 'Розумний полив 2.0 — Посібник користувача та конфігурації',
      author: 'Smart Irrigation 2.0',
      subject: isEn ? 'User Manual and Station Configuration' : 'Інструкція користувача та конфігурація станцій',
    },
    header: (currentPage: number) => {
      if (currentPage === 1) return null;
      return {
        columns: [
          {
            text: isEn ? 'Smart Irrigation 2.0 · User & Configuration Manual' : 'Розумний полив 2.0 · Посібник користувача та конфігурації',
            fontSize: 8,
            color: '#64748b',
          },
          {
            text: dateStr,
            fontSize: 8,
            color: '#94a3b8',
            alignment: 'right',
          },
        ],
        margin: [40, 18, 40, 0],
      };
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: isEn ? 'FAO-56 Precision Irrigation Telemetry' : 'Точне зрошення та телеметрія за методикою FAO-56',
          fontSize: 8,
          color: '#94a3b8',
        },
        {
          text: isEn ? `Page ${currentPage} of ${pageCount}` : `Стор. ${currentPage} з ${pageCount}`,
          fontSize: 8,
          bold: true,
          color: '#475569',
          alignment: 'right',
        },
      ],
      margin: [40, 10, 40, 0],
    }),
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9.5,
      color: '#1e293b',
      lineHeight: 1.35,
    },
    styles: {
      sectionKicker: {
        fontSize: 8,
        bold: true,
        color: '#059669',
        characterSpacing: 1,
        margin: [0, 0, 0, 2],
      },
      h1: {
        fontSize: 16,
        bold: true,
        color: '#0f172a',
        margin: [0, 0, 0, 2],
      },
      h2: {
        fontSize: 12,
        bold: true,
        color: '#065f46',
        margin: [0, 10, 0, 4],
      },
      body: {
        fontSize: 9.5,
        color: '#334155',
        lineHeight: 1.4,
        margin: [0, 0, 0, 7],
      },
      list: {
        fontSize: 9.2,
        color: '#334155',
        lineHeight: 1.38,
        margin: [0, 0, 0, 8],
      },
      caption: {
        fontSize: 8,
        italics: true,
        color: '#64748b',
        alignment: 'center',
        margin: [0, 0, 0, 10],
      },
      tableHeader: {
        bold: true,
        fontSize: 8.5,
        color: '#0f172a',
        fillColor: '#f1f5f9',
      },
    },
    content,
  };
}

/**
 * Generates and directly triggers a browser download of the illustrated A4 PDF manual.
 * Uses lazy dynamic import of pdfmake + Roboto Cyrillic virtual filesystem so main bundle stays light.
 */
export async function downloadUserManualPdf(
  lang: Language,
  imageUrls: ManualPdfImages
): Promise<void> {
  const [pdfMakeModule, pdfFontsModule, imageDataUrls] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
    loadManualImageDataUrls(imageUrls),
  ]);

  const pdfMake = (pdfMakeModule as { default?: any }).default ?? pdfMakeModule;
  const vfs = (pdfFontsModule as { default?: any }).default ?? pdfFontsModule;

  if (typeof pdfMake.addVirtualFileSystem === 'function') {
    pdfMake.addVirtualFileSystem(vfs);
  } else if (pdfMake.vfs === undefined) {
    pdfMake.vfs = vfs;
  }

  const docDefinition = buildUserManualPdfDefinition({
    lang,
    images: imageDataUrls,
  });

  const pdfDoc = pdfMake.createPdf(docDefinition);
  const blob: Blob = await pdfDoc.getBlob();

  const filename =
    lang === 'en'
      ? 'Smart_Irrigation_2_0_User_Manual_EN.pdf'
      : 'Rozumnyi_Polyv_2_0_Instruktsiia_UA.pdf';

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
