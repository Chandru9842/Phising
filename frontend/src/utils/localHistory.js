export const LOCAL_HISTORY_KEY = 'phishshield_local_history';
const MAX_LOCAL_HISTORY = 100;
const DEDUPE_WINDOW_MS = 2 * 60 * 1000;

function generateLocalId(prefix = 'local') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function normalizeRiskLevel(rawLevel, fallback = 'SAFE') {
  const level = typeof rawLevel === 'string' ? rawLevel.trim().toUpperCase() : '';
  return level || fallback;
}

function isPhishingLevel(level, explicitFlag) {
  if (typeof explicitFlag === 'boolean') return explicitFlag;
  return level === 'CRITICAL' || level === 'HIGH' || level === 'PHISHING';
}

function toIsoTimestamp(raw) {
  if (!raw) return new Date().toISOString();
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString();
  return parsed.toISOString();
}

function extractShapFeatures(shapExplanation) {
  if (!shapExplanation) return [];
  const pos = Array.isArray(shapExplanation.top_positive_contributors)
    ? shapExplanation.top_positive_contributors.slice(0, 4)
    : [];
  const neg = Array.isArray(shapExplanation.top_negative_contributors)
    ? shapExplanation.top_negative_contributors.slice(0, 2)
    : [];
  return [...pos, ...neg].map((item) => ({
    name: String(item.feature_name || item.name || item.token || '').slice(0, 80),
    shap: typeof item.shap_value === 'number' ? item.shap_value : Number(item.shap) || 0,
  }));
}

export function normalizeUrlScanRecord(data, fallbackUrl = '') {
  if (!data || typeof data !== 'object') return null;
  const targetInput = String(data.url || fallbackUrl || '').trim();
  if (!targetInput) return null;

  const riskLevel = normalizeRiskLevel(
    data.risk_level || data.risk_assessment?.risk_level,
    'SAFE'
  );
  const rawScore = Number(data.risk_score);
  const brand = data.brand_analysis || {};
  const reasons = Array.isArray(data.risk_assessment?.reasons)
    ? data.risk_assessment.reasons
    : Array.isArray(data.reasons)
      ? data.reasons
      : [];

  return {
    id: data.scan_id || data.id || generateLocalId('local_url'),
    scan_type: 'url',
    target_input: targetInput.slice(0, 2000),
    target_brand: brand.detected_brand ? String(brand.detected_brand).slice(0, 120) : '',
    is_brand_impersonation: Boolean(brand.impersonation_suspected),
    impersonation_technique: brand.match_type ? String(brand.match_type).slice(0, 80) : '',
    risk_score: Number.isFinite(rawScore) ? rawScore : null,
    risk_level: riskLevel,
    is_phishing: isPhishingLevel(riskLevel, data.is_phishing),
    created_at: toIsoTimestamp(data.analyzed_at || data.created_at),
    reasons: reasons.slice(0, 10).map((r) => String(r).slice(0, 500)),
    shap_features: extractShapFeatures(data.shap_explanation),
    source: data.scan_id || data.id ? 'server' : 'local',
    synced: Boolean(data.scan_id || data.id),
  };
}

export function normalizeSmsScanRecord(data, fallbackMessage = '') {
  if (!data || typeof data !== 'object') return null;
  const targetInput = String(data.message || fallbackMessage || '').trim();
  if (!targetInput) return null;

  const riskLevel = normalizeRiskLevel(
    data.composite_risk_level || data.risk_level,
    'SAFE'
  );
  const rawScore = Number(
    data.composite_risk_score !== undefined ? data.composite_risk_score : data.risk_score
  );
  const urlResults = Array.isArray(data.url_scan_results) ? data.url_scan_results : [];
  const impersonatedUrl = urlResults.find((u) => u?.brand_analysis?.impersonation_suspected);
  const detectedBrand =
    data.target_brand ||
    impersonatedUrl?.brand_analysis?.detected_brand ||
    urlResults.find((u) => u?.brand_analysis?.detected_brand)?.brand_analysis?.detected_brand ||
    '';
  const reasons = Array.isArray(data.reasons) ? data.reasons : [];

  return {
    id: data.scan_id || data.id || generateLocalId('local_sms'),
    scan_type: 'sms',
    target_input: targetInput.slice(0, 2000),
    target_brand: detectedBrand ? String(detectedBrand).slice(0, 120) : '',
    is_brand_impersonation: Boolean(impersonatedUrl),
    impersonation_technique: impersonatedUrl?.brand_analysis?.match_type
      ? String(impersonatedUrl.brand_analysis.match_type).slice(0, 80)
      : '',
    risk_score: Number.isFinite(rawScore) ? rawScore : null,
    risk_level: riskLevel,
    is_phishing: isPhishingLevel(riskLevel, data.is_smishing),
    created_at: toIsoTimestamp(data.analyzed_at || data.created_at),
    reasons: reasons.slice(0, 10).map((r) => String(r).slice(0, 500)),
    shap_features: [],
    source: data.scan_id || data.id ? 'server' : 'local',
    synced: Boolean(data.scan_id || data.id),
  };
}

export function loadLocalHistory() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && item.target_input)
      .slice(0, MAX_LOCAL_HISTORY);
  } catch {
    return [];
  }
}

function writeLocalHistory(records) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      LOCAL_HISTORY_KEY,
      JSON.stringify(records.slice(0, MAX_LOCAL_HISTORY))
    );
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export function saveLocalHistoryEntry(entry) {
  if (!entry || !entry.target_input) return loadLocalHistory();
  const current = loadLocalHistory();
  const merged = mergeHistoryRecords(current, [entry]);
  writeLocalHistory(merged);
  return merged;
}

export function markLocalEntriesSynced(syncedIds = []) {
  if (!Array.isArray(syncedIds) || syncedIds.length === 0) return;
  const idSet = new Set(syncedIds.map((id) => String(id)));
  const current = loadLocalHistory();
  const updated = current.map((item) =>
    idSet.has(String(item.id)) ? { ...item, synced: true } : item
  );
  writeLocalHistory(updated);
}

function areSimilarScans(a, b) {
  if (!a || !b) return false;
  if (String(a.id) === String(b.id)) return true;

  const typeA = String(a.scan_type || 'url').toLowerCase();
  const typeB = String(b.scan_type || 'url').toLowerCase();
  if (typeA !== typeB) return false;

  const targetA = String(a.target_input || '').trim().toLowerCase();
  const targetB = String(b.target_input || '').trim().toLowerCase();
  if (!targetA || targetA !== targetB) return false;

  const timeA = new Date(a.created_at || 0).getTime();
  const timeB = new Date(b.created_at || 0).getTime();
  if (Number.isNaN(timeA) || Number.isNaN(timeB)) return false;

  return Math.abs(timeA - timeB) <= DEDUPE_WINDOW_MS;
}

export function mergeHistoryRecords(...recordLists) {
  const result = [];

  for (const list of recordLists) {
    if (!Array.isArray(list)) continue;
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object' || !rawItem.target_input) continue;

      const existingIdx = result.findIndex((existing) => areSimilarScans(existing, rawItem));
      if (existingIdx === -1) {
        result.push(rawItem);
      } else {
        const existing = result[existingIdx];
        const existingIsLocal = String(existing.id || '').startsWith('local_');
        const nextIsLocal = String(rawItem.id || '').startsWith('local_');
        // Prefer canonical cloud/server records over temporary local-prefixed IDs
        if (existingIsLocal && !nextIsLocal) {
          result[existingIdx] = rawItem;
        }
      }
    }
  }

  return result.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
}

export function isLocalOnlyRecord(record) {
  if (!record || record.id === undefined || record.id === null) return true;
  return String(record.id).startsWith('local_');
}
