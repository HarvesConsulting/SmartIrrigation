
import { SoilType } from '../types';

/**
 * Дані базуються на наданій таблиці Soil textural classes
 * SAT (Saturation) - Вологоємність при насиченні
 * FC (Field Capacity) - Польова вологоємність
 * PWP (Permanent Wilting Point) - Точка в'янення
 */
export const SOIL_TYPES: SoilType[] = [
  { id: 'sand', name: 'Пісок (Sand)', thresholds: { pwp: 6, fc: 13, sat: 36 } },
  { id: 'loamy_sand', name: 'Супісок (Loamy sand)', thresholds: { pwp: 8, fc: 16, sat: 38 } },
  { id: 'sandy_loam', name: 'Піщаний суглинок (Sandy loam)', thresholds: { pwp: 10, fc: 22, sat: 41 } },
  { id: 'loam', name: 'Суглинок (Loam)', thresholds: { pwp: 15, fc: 31, sat: 46 } },
  { id: 'silt_loam', name: 'Пилуватий суглинок (Silt loam)', thresholds: { pwp: 13, fc: 33, sat: 46 } },
  { id: 'silt', name: 'Пил (Silt)', thresholds: { pwp: 9, fc: 33, sat: 43 } },
  { id: 'sandy_clay_loam', name: 'Піщано-глинистий суглинок (Sandy clay loam)', thresholds: { pwp: 20, fc: 32, sat: 47 } },
  { id: 'clay_loam', name: 'Глинистий суглинок (Clay loam)', thresholds: { pwp: 23, fc: 39, sat: 50 } },
  { id: 'silty_clay_loam', name: 'Пилувато-глинистий суглинок (Silty clay loam)', thresholds: { pwp: 23, fc: 44, sat: 52 } },
  { id: 'sandy_clay', name: 'Піщана глина (Sandy clay)', thresholds: { pwp: 27, fc: 39, sat: 50 } },
  { id: 'silty_clay', name: 'Пилувата глина (Silty clay)', thresholds: { pwp: 32, fc: 50, sat: 54 } },
  { id: 'clay', name: 'Глина (Clay)', thresholds: { pwp: 39, fc: 54, sat: 55 } },
  { id: 'peat_mix', name: 'Торфосуміш (Peat mix)', thresholds: { pwp: 35, fc: 65, sat: 85 } },
];
