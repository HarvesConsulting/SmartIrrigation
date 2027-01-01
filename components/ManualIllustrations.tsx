import React, { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import heroIrrigationImg from '../src/assets/images/manual_hero_irrigation_1798825005440.jpg';
import soilProfileImg from '../src/assets/images/manual_soil_profile_1798825005929.jpg';
import dripZoneImg from '../src/assets/images/manual_drip_zone_1798825008291.jpg';
import fieldTelemetryImg from '../src/assets/images/manual_field_telemetry_1798825008807.jpg';

export const MANUAL_IMAGE_ASSETS = {
  heroIrrigation: heroIrrigationImg,
  soilProfile: soilProfileImg,
  dripZone: dripZoneImg,
  fieldTelemetry: fieldTelemetryImg,
} as const;

interface ManualFigureProps {
  src: string;
  alt: string;
  figureNumber: string;
  caption: string;
  aspectClass?: string;
}

export const ManualFigure: React.FC<ManualFigureProps> = ({
  src,
  alt,
  figureNumber,
  caption,
  aspectClass = 'aspect-[16/9]',
}) => {
  const [hasError, setHasError] = useState(false);

  return (
    <figure className="my-5">
      <div
        className={`w-full overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-900 ${aspectClass}`}
      >
        {!hasError ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setHasError(true)}
            className="w-full h-full object-cover block"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-gradient-to-br from-emerald-50 to-slate-100 dark:from-emerald-950/30 dark:to-gray-900">
            <ImageIcon className="w-7 h-7 text-emerald-700 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 max-w-sm">
              {alt}
            </span>
          </div>
        )}
      </div>
      <figcaption className="mt-2 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
        <span className="font-bold text-gray-700 dark:text-gray-300">{figureNumber}</span>
        {' — '}
        {caption}
      </figcaption>
    </figure>
  );
};

interface DiagramProps {
  isEn: boolean;
}

/**
 * Vector annotated diagram: Dashboard Field Card & Top Monitor Anatomy
 */
export const DashboardCardAnatomyDiagram: React.FC<DiagramProps> = ({ isEn }) => (
  <figure className="my-5">
    <div className="w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/70 p-4 sm:p-5 overflow-x-auto">
      <svg
        viewBox="0 0 760 310"
        className="w-full min-w-[540px] h-auto block"
        role="img"
        aria-label={
          isEn
            ? 'Annotated diagram of the dashboard field card and top monitor'
            : 'Схема елементів картки поля дашборду та верхнього монітора'
        }
      >
        {/* Top Monitor Strip */}
        <rect x="20" y="14" width="720" height="48" rx="12" className="fill-slate-900 dark:fill-slate-950 stroke-slate-700" strokeWidth="1.2" />
        <text x="38" y="34" className="fill-emerald-400" fontSize="10" fontWeight="700">
          {isEn ? 'TOP EMBEDDED MONITOR' : 'ВЕРХНІЙ МОНІТОР'}
        </text>
        <text x="38" y="51" className="fill-slate-200" fontSize="12" fontWeight="700">
          {isEn
            ? 'Default: combined moisture curve · On gauge hover: Irrigation Date + Norm (m³/ha)'
            : 'За замовчуванням: сумарний графік вологості · При наведенні на спідометр: Дата і Норма поливу'}
        </text>
        {/* Mini sparkline in top monitor */}
        <polyline
          points="595,46 618,40 640,42 664,33 690,37 716,28"
          fill="none"
          stroke="#34d399"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Mock Field Card */}
        <rect x="20" y="82" width="320" height="214" rx="16" className="fill-white dark:fill-gray-900 stroke-gray-300 dark:stroke-gray-700" strokeWidth="1.4" />

        {/* Card Header */}
        <text x="36" y="106" className="fill-gray-900 dark:fill-white" fontSize="13" fontWeight="800">
          {isEn ? 'Greenhouse #1 · Tomato' : 'Теплиця №1 · Томати'}
        </text>
        <text x="36" y="121" className="fill-gray-500 dark:fill-gray-400" fontSize="10" fontWeight="600">
          {isEn ? 'Sensor #1 · Loam · 1.2 ha' : 'Датчик №1 · Суглинок · 1,2 га'}
        </text>
        <text x="322" y="106" textAnchor="end" className="fill-emerald-600 dark:fill-emerald-400" fontSize="10" fontWeight="700">
          {isEn ? 'Online · 94%' : 'Онлайн · 94%'}
        </text>

        {/* Status Banner (Pulsing when irrigation needed) */}
        <rect x="36" y="132" width="288" height="28" rx="8" fill="#fef2f2" stroke="#fecaca" strokeWidth="1" />
        <text x="48" y="150" fill="#dc2626" fontSize="11.5" fontWeight="800">
          {isEn ? 'Irrigation needed today (pulsing)' : 'Потрібен полив сьогодні (пульсує)'}
        </text>

        {/* Semicircle Speedometer Gauge */}
        <path d="M 118 224 A 62 62 0 0 1 138 178" fill="none" stroke="#ef4444" strokeWidth="10" strokeLinecap="round" />
        <path d="M 140 176 A 62 62 0 0 1 180 162" fill="none" stroke="#f59e0b" strokeWidth="10" />
        <path d="M 182 162 A 62 62 0 0 1 224 180" fill="none" stroke="#10b981" strokeWidth="10" />
        <path d="M 226 182 A 62 62 0 0 1 242 224" fill="none" stroke="#0ea5e9" strokeWidth="10" strokeLinecap="round" />
        {/* Needle */}
        <line x1="180" y1="224" x2="150" y2="184" className="stroke-gray-900 dark:stroke-white" strokeWidth="3" strokeLinecap="round" />
        <circle cx="180" cy="224" r="5" fill="#dc2626" />
        {/* Threshold tick */}
        <line x1="200" y1="158" x2="205" y2="173" className="stroke-gray-900 dark:stroke-white" strokeWidth="2.2" />
        <text x="180" y="246" textAnchor="middle" className="fill-gray-900 dark:fill-white" fontSize="15" fontWeight="900">
          64,5% AW
        </text>

        {/* Growth Stage Timeline */}
        <text x="36" y="266" className="fill-gray-700 dark:fill-gray-300" fontSize="9.5" fontWeight="700">
          {isEn ? 'Fruit set · Day 62/110' : 'Формування плодів · День 62/110'}
        </text>
        <rect x="36" y="274" width="42" height="7" rx="3.5" fill="#059669" />
        <rect x="81" y="274" width="60" height="7" rx="3.5" fill="#059669" />
        <rect x="144" y="274" width="52" height="7" rx="3.5" fill="#059669" />
        <rect x="199" y="274" width="76" height="7" rx="3.5" fill="#34d399" />
        <rect x="278" y="274" width="46" height="7" rx="3.5" className="fill-gray-200 dark:fill-gray-700" />

        {/* Callout Lines & Descriptions on the right */}
        {[
          {
            yLine: 108,
            yBox: 84,
            num: '1',
            title: isEn ? 'Field, Crop, Signal & Battery' : 'Поле, культура, зв’язок та АКБ',
            desc: isEn
              ? 'Custom plot title, soil type, area (ha), connection status and corrected battery %.'
              : 'Назва ділянки, тип ґрунту, площа (га), статус зв’язку та заряд АКБ.',
          },
          {
            yLine: 146,
            yBox: 132,
            num: '2',
            title: isEn ? 'Agronomic Decision Banner' : 'Статус-рішення щодо поливу',
            desc: isEn
              ? 'Clear action state. Pulses automatically whenever irrigation is needed today.'
              : 'Чіткий вердикт для агронома. Пульсує, коли полив потрібен сьогодні.',
          },
          {
            yLine: 204,
            yBox: 182,
            num: '3',
            title: isEn ? '4-Zone Speedometer & Threshold' : 'Спідометр (4 зони) і поріг поливу',
            desc: isEn
              ? 'Hover or tap the gauge to show the irrigation date & norm in the top monitor.'
              : 'Наведення або клік виводить дату та норму поливу у верхній монітор.',
          },
          {
            yLine: 277,
            yBox: 234,
            num: '4',
            title: isEn ? 'Growth Stage Scale with Animated Icons' : 'Шкала фаз розвитку з анімованими іконками',
            desc: isEn
              ? 'Shows current vegetation day, crop stage icons, and progress along the season.'
              : 'День вегетації, іконки кожної фази культури та поточна позиція в сезоні.',
          },
        ].map((item) => (
          <g key={item.num}>
            <line
              x1="340"
              y1={item.yLine}
              x2="376"
              y2={item.yBox + 20}
              className="stroke-emerald-500/70"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <circle cx="388" cy={item.yBox + 20} r="11" fill="#059669" />
            <text x="388" y={item.yBox + 24} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="800">
              {item.num}
            </text>
            <text x="408" y={item.yBox + 15} className="fill-gray-900 dark:fill-white" fontSize="11.5" fontWeight="800">
              {item.title}
            </text>
            <text x="408" y={item.yBox + 31} className="fill-gray-600 dark:fill-gray-400" fontSize="10" fontWeight="500">
              {item.desc}
            </text>
          </g>
        ))}
      </svg>
    </div>
    <figcaption className="mt-2 text-xs text-gray-500 dark:text-gray-400">
      <span className="font-bold text-gray-700 dark:text-gray-300">
        {isEn ? 'Diagram 1' : 'Схема 1'}
      </span>
      {' — '}
      {isEn
        ? 'Main interactive zones of a dashboard field card and the embedded top monitor.'
        : 'Основні елементи картки ділянки на дашборді та взаємодія з верхнім монітором.'}
    </figcaption>
  </figure>
);

/**
 * Vector diagram: 5-Step Configuration Wizard Overview
 */
export const ConfigWizardMapDiagram: React.FC<DiagramProps> = ({ isEn }) => {
  const steps = isEn
    ? [
        { num: '1', title: 'Crop', sub: 'Name, crop, stage, date, coords' },
        { num: '2', title: 'Soil', sub: 'Soil type, FC, PWP, SAT, K_soil' },
        { num: '3', title: 'Mode', sub: 'Agronomic / Relative, FAO-56 thr.' },
        { num: '4', title: 'Calibration', sub: 'SEN0308 table / 4 RAW + Battery' },
        { num: '5', title: 'Irrigation', sub: 'Method, area, fw, η, flow rate' },
      ]
    : [
        { num: '1', title: 'Культура', sub: 'Назва, культура, фаза, дата, GPS' },
        { num: '2', title: 'Ґрунт', sub: 'Тип ґрунту, FC, PWP, SAT, K_ґр' },
        { num: '3', title: 'Режим', sub: 'Агроном. / Відносн., поріг FAO-56' },
        { num: '4', title: 'Калібрування', sub: 'Таблиця SEN0308 / 4 RAW + АКБ' },
        { num: '5', title: 'Зрошення', sub: 'Метод, площа, fw, η, витрата' },
      ];

  return (
    <figure className="my-5">
      <div className="w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/70 p-4 sm:p-5 overflow-x-auto">
        <svg
          viewBox="0 0 760 148"
          className="w-full min-w-[560px] h-auto block"
          role="img"
          aria-label={
            isEn
              ? 'Five-step station configuration flow'
              : 'Схема 5 кроків конфігурації станції'
          }
        >
          {steps.map((st, idx) => {
            const x = 14 + idx * 149;
            return (
              <g key={st.num}>
                <rect
                  x={x}
                  y="16"
                  width="134"
                  height="86"
                  rx="12"
                  className="fill-white dark:fill-gray-900 stroke-emerald-500/50 dark:stroke-emerald-600/50"
                  strokeWidth="1.4"
                />
                <circle cx={x + 22} cy="38" r="11" fill="#059669" />
                <text x={x + 22} y="42" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="800">
                  {st.num}
                </text>
                <text x={x + 40} y="42" className="fill-gray-900 dark:fill-white" fontSize="11.5" fontWeight="800">
                  {st.title}
                </text>
                <text x={x + 12} y="66" className="fill-gray-600 dark:fill-gray-400" fontSize="9.2" fontWeight="500">
                  {st.sub.split(',')[0]}
                </text>
                <text x={x + 12} y="81" className="fill-gray-600 dark:fill-gray-400" fontSize="9.2" fontWeight="500">
                  {st.sub.split(',').slice(1).join(',').trim()}
                </text>
                {idx < steps.length - 1 && (
                  <path
                    d={`M ${x + 136} 59 L ${x + 146} 59 M ${x + 142} 55 L ${x + 146} 59 L ${x + 142} 63`}
                    fill="none"
                    stroke="#059669"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })}
          {/* Live preview & save bar */}
          <rect x="14" y="114" width="732" height="24" rx="8" className="fill-emerald-50 dark:fill-emerald-950/40 stroke-emerald-200 dark:stroke-emerald-900" strokeWidth="1" />
          <text x="380" y="130" textAnchor="middle" className="fill-emerald-800 dark:fill-emerald-300" fontSize="10.5" fontWeight="700">
            {isEn
              ? 'Live Preview Bar (RAW ADC → VWC% / AW% · Active Threshold · Water Reserve) → Save Changes to Cloud'
              : 'Живий попередній перегляд (RAW ADC → VWC% / AW% · Активний поріг · Запас води) → «Зберегти зміни» у хмару'}
          </text>
        </svg>
      </div>
      <figcaption className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        <span className="font-bold text-gray-700 dark:text-gray-300">
          {isEn ? 'Diagram 2' : 'Схема 2'}
        </span>
        {' — '}
        {isEn
          ? 'Sequence of the 5 sections in Station Configuration with real-time agronomic preview.'
          : 'Послідовність 5 розділів вікна «Конфігурація станцій» з миттєвим перерахунком результатів.'}
      </figcaption>
    </figure>
  );
};

/**
 * Vector diagram: 4-Point Capacitive Sensor Calibration Scale (RAW AIR > RAW PWP > RAW FC > RAW SAT)
 */
export const CalibrationScaleDiagram: React.FC<DiagramProps> = ({ isEn }) => (
  <figure className="my-5">
    <div className="w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/70 p-4 sm:p-5 overflow-x-auto">
      <svg
        viewBox="0 0 760 154"
        className="w-full min-w-[540px] h-auto block"
        role="img"
        aria-label={
          isEn
            ? 'Capacitive sensor calibration ordering scale from RAW AIR to RAW SAT'
            : 'Шкала калібрування ємнісного датчика від RAW AIR до RAW SAT'
        }
      >
        <text x="20" y="22" className="fill-gray-600 dark:fill-gray-300" fontSize="11" fontWeight="700">
          {isEn ? 'Higher RAW ADC (Drier) ───────────────────────────────▶ Lower RAW ADC (Wetter)' : 'Вищий RAW ADC (Сухіше) ───────────────────────────────▶ Нижчий RAW ADC (Вологіше)'}
        </text>

        {/* Color zones bar */}
        <rect x="20" y="42" width="110" height="24" rx="6" fill="#9ca3af" />
        <rect x="134" y="42" width="142" height="24" rx="4" fill="#ef4444" />
        <rect x="280" y="42" width="142" height="24" rx="4" fill="#f59e0b" />
        <rect x="426" y="42" width="170" height="24" rx="4" fill="#10b981" />
        <rect x="600" y="42" width="140" height="24" rx="6" fill="#0ea5e9" />

        <text x="75" y="58" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
          {isEn ? 'AIR' : 'ПОВІТРЯ'}
        </text>
        <text x="205" y="58" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
          {isEn ? 'CRITICALLY DRY' : 'КРИТИЧНО СУХО'}
        </text>
        <text x="351" y="58" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
          {isEn ? 'IRRIGATION NEEDED' : 'ПОТРІБЕН ПОЛИВ'}
        </text>
        <text x="511" y="58" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
          {isEn ? 'OPTIMAL (θ_thr … FC)' : 'ОПТИМУМ (θ_пп … FC)'}
        </text>
        <text x="670" y="58" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
          {isEn ? 'DRAINAGE (>FC)' : 'ДРЕНАЖ (>FC)'}
        </text>

        {/* Marker ticks */}
        {[
          { x: 132, label: 'RAW AIR', sub: isEn ? 'Out of soil' : 'Поза ґрунтом' },
          { x: 278, label: 'RAW PWP', sub: '0% AW' },
          { x: 424, label: isEn ? 'θ_thr' : 'θ_пп (Поріг)', sub: isEn ? 'Auto FAO-56' : 'Авто FAO-56' },
          { x: 598, label: 'RAW FC', sub: '100% AW' },
          { x: 736, label: 'RAW SAT', sub: isEn ? 'Saturation' : 'Насичення' },
        ].map((pt) => (
          <g key={pt.label}>
            <line x1={pt.x} y1="36" x2={pt.x} y2="86" className="stroke-gray-800 dark:stroke-gray-200" strokeWidth="2" />
            <circle cx={pt.x} cy="86" r="3.5" className="fill-gray-900 dark:fill-white" />
            <text
              x={pt.x === 736 ? 736 : pt.x}
              y="104"
              textAnchor={pt.x === 736 ? 'end' : 'middle'}
              className="fill-gray-900 dark:fill-white"
              fontSize="11"
              fontWeight="800"
            >
              {pt.label}
            </text>
            <text
              x={pt.x === 736 ? 736 : pt.x}
              y="119"
              textAnchor={pt.x === 736 ? 'end' : 'middle'}
              className="fill-gray-500 dark:fill-gray-400"
              fontSize="9.5"
              fontWeight="600"
            >
              {pt.sub}
            </text>
          </g>
        ))}

        <text x="380" y="144" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-400" fontSize="10.5" fontWeight="800">
          {isEn
            ? 'Mandatory order for SEN0308 & V1.6.1:  RAW AIR  >  RAW PWP  >  RAW FC  >  RAW SAT'
            : 'Обов’язкове правило порядку для SEN0308 і V1.6.1:  RAW AIR  >  RAW PWP  >  RAW FC  >  RAW SAT'}
        </text>
      </svg>
    </div>
    <figcaption className="mt-2 text-xs text-gray-500 dark:text-gray-400">
      <span className="font-bold text-gray-700 dark:text-gray-300">
        {isEn ? 'Diagram 3' : 'Схема 3'}
      </span>
      {' — '}
      {isEn
        ? 'Relationship between raw ADC points, soil moisture zones, and the automatic FAO-56 pre-irrigation threshold.'
        : 'Взаємозв’язок 4 опорних точок RAW ADC, колірних зон вологості та автоматичного порогу FAO-56.'}
    </figcaption>
  </figure>
);

/**
 * Vector diagram: 5-Stage Irrigation Norm & Duration Pipeline
 */
export const IrrigationFormulaDiagram: React.FC<DiagramProps> = ({ isEn }) => {
  const nodes = isEn
    ? [
        { title: '1. Local Net', formula: '(Target − VWC) / 100 × Zr × 10', unit: 'mm' },
        { title: '2. Field Net', formula: 'Net × fw', unit: 'mm (wetted area)' },
        { title: '3. Gross Depth', formula: 'FieldNet ÷ η', unit: 'mm (efficiency)' },
        { title: '4. Volume', formula: 'Gross × 10 × Area', unit: 'm³/ha & m³' },
        { title: '5. Duration', formula: 'Volume ÷ Flow Q', unit: 'h · min' },
      ]
    : [
        { title: '1. Дефіцит Net', formula: '(Ціль − VWC) / 100 × Zr × 10', unit: 'мм у коренях' },
        { title: '2. По полю', formula: 'Net × fw', unit: 'мм (частка fw)' },
        { title: '3. Подача Gross', formula: 'FieldNet ÷ η', unit: 'мм (ККД η)' },
        { title: '4. Норма й об’єм', formula: 'Gross × 10 × S', unit: 'м³/га та м³' },
        { title: '5. Тривалість', formula: 'Об’єм ÷ Q', unit: 'год · хв' },
      ];

  return (
    <figure className="my-5">
      <div className="w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/70 p-4 sm:p-5 overflow-x-auto">
        <svg
          viewBox="0 0 760 112"
          className="w-full min-w-[560px] h-auto block"
          role="img"
          aria-label={
            isEn
              ? 'Five-step irrigation norm and duration formula pipeline'
              : 'Схема 5-крокової формули розрахунку норми та тривалості поливу'
          }
        >
          {nodes.map((node, idx) => {
            const x = 10 + idx * 150;
            return (
              <g key={node.title}>
                <rect
                  x={x}
                  y="12"
                  width="138"
                  height="88"
                  rx="12"
                  className="fill-white dark:fill-gray-900 stroke-blue-500/45 dark:stroke-blue-400/45"
                  strokeWidth="1.4"
                />
                <text x={x + 12} y="33" className="fill-blue-700 dark:fill-blue-400" fontSize="10.5" fontWeight="800">
                  {node.title}
                </text>
                <text x={x + 12} y="58" className="fill-gray-900 dark:fill-white" fontSize="9.8" fontWeight="700">
                  {node.formula}
                </text>
                <text x={x + 12} y="82" className="fill-gray-500 dark:fill-gray-400" fontSize="9.5" fontWeight="600">
                  {node.unit}
                </text>
                {idx < nodes.length - 1 && (
                  <path
                    d={`M ${x + 140} 56 L ${x + 148} 56 M ${x + 144} 52 L ${x + 148} 56 L ${x + 144} 60`}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        <span className="font-bold text-gray-700 dark:text-gray-300">
          {isEn ? 'Diagram 4' : 'Схема 4'}
        </span>
        {' — '}
        {isEn
          ? 'Step-by-step physical conversion from root-zone moisture deficit to sector irrigation duration.'
          : 'Послідовний фізичний перерахунок дефіциту вологи у кореневій зоні в норму, об’єм та тривалість поливу.'}
      </figcaption>
    </figure>
  );
};
