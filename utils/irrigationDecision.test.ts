import { describe, expect, it } from 'vitest';
import {
  classifyStationOverviewCategory,
  getFarmerStatusLabel,
  getStationPriorityRank,
  matchesOverviewFilter,
  type FarmOverviewCategory,
  type IrrigationDecisionCode,
} from './irrigationDecision';

const ALL_CODES: IrrigationDecisionCode[] = [
  'irrigate_now',
  'prepare',
  'no_irrigation',
  'overwet',
  'offline',
  'sensor_issue',
];

const FIVE_CATEGORIES: FarmOverviewCategory[] = [
  'irrigate_now',
  'prepare',
  'no_irrigation',
  'overwet',
  'no_data',
];

describe('Stage 4 farmer-first overview classification & priority helpers', () => {
  it('classifies every IrrigationDecisionCode into one of 5 mutually exclusive & exhaustive categories', () => {
    const counts: Record<FarmOverviewCategory, number> = {
      irrigate_now: 0,
      prepare: 0,
      no_irrigation: 0,
      overwet: 0,
      no_data: 0,
    };

    for (const code of ALL_CODES) {
      const category = classifyStationOverviewCategory(code);
      expect(FIVE_CATEGORIES).toContain(category);
      counts[category] += 1;
    }

    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    expect(total).toBe(ALL_CODES.length);
    expect(counts.irrigate_now).toBe(1);
    expect(counts.prepare).toBe(1);
    expect(counts.no_irrigation).toBe(1);
    expect(counts.overwet).toBe(1);
    expect(counts.no_data).toBe(2); // offline + sensor_issue
  });

  it('matches sidebar filters accurately without overlap across the 5 categories', () => {
    for (const code of ALL_CODES) {
      const decision = { code };
      expect(matchesOverviewFilter(decision, 'all')).toBe(true);

      const matchedCategories = FIVE_CATEGORIES.filter((cat) =>
        matchesOverviewFilter(decision, cat)
      );
      expect(matchedCategories).toHaveLength(1);
      expect(matchedCategories[0]).toBe(classifyStationOverviewCategory(code));
    }

    // Legacy aliases remain compatible
    expect(matchesOverviewFilter({ code: 'irrigate_now' }, 'needs_irrigation')).toBe(true);
    expect(matchesOverviewFilter({ code: 'prepare' }, 'needs_irrigation')).toBe(true);
    expect(matchesOverviewFilter({ code: 'no_irrigation' }, 'needs_irrigation')).toBe(false);
    expect(matchesOverviewFilter({ code: 'no_irrigation' }, 'optimal')).toBe(true);
    expect(matchesOverviewFilter({ code: 'overwet' }, 'optimal')).toBe(false);
  });

  it('orders stations by farmer attention priority', () => {
    const shuffled: IrrigationDecisionCode[] = [
      'no_irrigation',
      'overwet',
      'offline',
      'prepare',
      'sensor_issue',
      'irrigate_now',
    ];

    const sorted = [...shuffled].sort(
      (a, b) => getStationPriorityRank(a) - getStationPriorityRank(b)
    );

    expect(sorted).toEqual([
      'irrigate_now',
      'prepare',
      'sensor_issue',
      'offline',
      'overwet',
      'no_irrigation',
    ]);
  });

  it('returns plain-language farmer status labels in Ukrainian and English', () => {
    expect(getFarmerStatusLabel('irrigate_now', 'ua')).toBe('Потрібен полив сьогодні');
    expect(getFarmerStatusLabel('prepare', 'ua')).toBe('Підготуйтеся до поливу');
    expect(getFarmerStatusLabel('no_irrigation', 'ua')).toBe('Полив не потрібен');
    expect(getFarmerStatusLabel('overwet', 'ua')).toBe('Надлишок вологи');
    expect(getFarmerStatusLabel('offline', 'ua')).toBe('Станція не на зв’язку');
    expect(getFarmerStatusLabel('sensor_issue', 'ua')).toBe('Недостатньо даних');

    for (const code of ALL_CODES) {
      expect(getFarmerStatusLabel(code, 'en').length).toBeGreaterThan(4);
    }
  });
});
