import type { EnterpriseConfig } from '../types';

export const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
export const DEFAULT_SHEET_NAME = 'data';

export const DEFAULT_ENTERPRISE: EnterpriseConfig = {
  id: 'default-enterprise',
  name: 'Основне підприємство',
  sheetId: DEFAULT_SHEET_ID,
  sheetName: DEFAULT_SHEET_NAME,
  isDefault: true,
};

const STORAGE_KEYS = {
  ENTERPRISES: 'smart_irrigation_enterprises_v1',
  ACTIVE_ENTERPRISE: 'smart_irrigation_active_enterprise_v1',
};

/**
 * Extracts a Google Spreadsheet ID from a full URL or returns the cleaned raw ID.
 */
export const extractGoogleSheetId = (input: string): string => {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/);
  if (idParamMatch && idParamMatch[1]) {
    return idParamMatch[1];
  }

  return trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
};

export const getStoredEnterprises = (): EnterpriseConfig[] => {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ENTERPRISES);
    if (!saved) {
      return [DEFAULT_ENTERPRISE];
    }
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return [DEFAULT_ENTERPRISE];
  } catch {
    return [DEFAULT_ENTERPRISE];
  }
};

export const saveEnterprises = (enterprises: EnterpriseConfig[]): void => {
  try {
    localStorage.setItem(STORAGE_KEYS.ENTERPRISES, JSON.stringify(enterprises));
  } catch (e) {
    console.error('Failed to save enterprises:', e);
  }
};

export const getStoredActiveEnterpriseId = (enterprises: EnterpriseConfig[]): string => {
  try {
    const savedId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ENTERPRISE);
    if (savedId && enterprises.some(e => e.id === savedId)) {
      return savedId;
    }
    return enterprises[0]?.id || DEFAULT_ENTERPRISE.id;
  } catch {
    return enterprises[0]?.id || DEFAULT_ENTERPRISE.id;
  }
};

export const saveActiveEnterpriseId = (id: string): void => {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ENTERPRISE, id);
  } catch (e) {
    console.error('Failed to save active enterprise id:', e);
  }
};
