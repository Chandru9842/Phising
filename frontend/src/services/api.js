import axios from 'axios';

const DEFAULT_API_BASE_URL = 'https://phishshield-api-w7aj.onrender.com';

export function normalizeBaseUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const candidate = trimmed || DEFAULT_API_BASE_URL;
  return candidate.replace(/\/+$/, '');
}

export const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export function buildRequestUrl(path = '') {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${cleanPath}`;
}

export function diagnoseApiError(error, path = '/api/health') {
  const requestUrl = buildRequestUrl(path);
  const rawMessage = error?.message || '';

  if (
    error?.code === 'ECONNABORTED' ||
    /timeout/i.test(rawMessage)
  ) {
    return {
      requestUrl,
      kind: 'timeout',
      statusCode: null,
      reason: `Request timed out (${rawMessage || 'exceeded 60s cold-start window'}). The Render backend may still be waking up.`,
      message: rawMessage || 'Request timeout',
    };
  }

  if (error?.response) {
    const status = error.response.status;
    const statusText = error.response.statusText || '';
    const detail =
      error.response.data?.detail ||
      error.response.data?.message ||
      error.response.data?.error ||
      '';
    const detailText =
      typeof detail === 'string' && detail
        ? ` — ${detail}`
        : '';
    return {
      requestUrl,
      kind: 'http',
      statusCode: status,
      reason: `HTTP ${status}${statusText ? ` ${statusText}` : ''}${detailText}`,
      message: rawMessage || `HTTP ${status}`,
    };
  }

  if (error?.request) {
    return {
      requestUrl,
      kind: 'cors_or_network',
      statusCode: null,
      reason:
        'Network / CORS error — no response received from server. Verify CORS_ORIGINS includes this frontend origin or check internet connectivity.',
      message: rawMessage || 'Network Error',
    };
  }

  return {
    requestUrl,
    kind: 'unknown',
    statusCode: null,
    reason: rawMessage || 'Unexpected request failure',
    message: rawMessage || 'Unexpected request failure',
  };
}

function isTransientColdStartError(diagnostic) {
  if (!diagnostic) return false;
  if (diagnostic.kind === 'timeout' || diagnostic.kind === 'cors_or_network') {
    return true;
  }
  if (
    diagnostic.kind === 'http' &&
    [502, 503, 504, 429].includes(diagnostic.statusCode)
  ) {
    return true;
  }
  return false;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000,
});

/**
 * Updates the global Accept-Language header for backend requests
 */
export function setApiLanguage(langCode) {
  if (langCode) {
    apiClient.defaults.headers.common['Accept-Language'] = langCode;
  }
}

// API Service Functions
export const apiService = {
  // Health & System (supports Render free-tier cold starts with 60s timeout + retries)
  getHealth: async ({ retries = 3, timeoutMs = 60000, onRetry } = {}) => {
    const path = '/api/health';
    const maxAttempts = Math.max(1, retries + 1);
    const backoffDelays = [1500, 3000, 5000];
    let lastDiagnostic = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await apiClient.get(path, { timeout: timeoutMs });
        const data = response.data || {};
        const bankCount =
          typeof data.bank_count === 'number'
            ? data.bank_count
            : data.services?.supported_banks_count;

        return {
          ...data,
          status: data.status === 'degraded' ? 'degraded' : 'ok',
          bank_count: bankCount,
          services: {
            ...(data.services || {}),
            ...(typeof bankCount === 'number'
              ? { supported_banks_count: bankCount }
              : {}),
          },
        };
      } catch (error) {
        lastDiagnostic = diagnoseApiError(error, path);
        const shouldRetry =
          attempt < maxAttempts && isTransientColdStartError(lastDiagnostic);

        console.warn(
          `Backend health check attempt ${attempt}/${maxAttempts} failed (${lastDiagnostic.requestUrl}): ${lastDiagnostic.reason}`
        );

        if (!shouldRetry) {
          break;
        }

        const delayMs = backoffDelays[Math.min(attempt - 1, backoffDelays.length - 1)];
        if (typeof onRetry === 'function') {
          onRetry({
            attempt: attempt + 1,
            maxAttempts,
            delayMs,
            requestUrl: lastDiagnostic.requestUrl,
            diagnostics: lastDiagnostic,
          });
        }
        await sleep(delayMs);
      }
    }

    return {
      status: 'disconnected',
      error: lastDiagnostic?.reason || 'Unable to reach backend',
      diagnostics: {
        ...(lastDiagnostic || {
          requestUrl: buildRequestUrl(path),
          kind: 'unknown',
          statusCode: null,
          reason: 'Unable to reach backend',
        }),
        attempts: maxAttempts,
      },
      app_name: 'PhishShield',
      services: { database: 'offline' },
    };
  },

  // Indian Banking Registry
  getRegisteredBanks: async () => {
    try {
      const response = await apiClient.get('/api/v1/banks');
      return response.data;
    } catch (error) {
      console.warn('Failed to fetch registered banks:', error.message);
      return { total_banks: 0, banks: [] };
    }
  },

  // Scan History & Metrics
  getHistory: async (limit = 20, params = {}, idToken = null) => {
    try {
      const queryParams = new URLSearchParams({ limit, ...params });
      const headers = idToken ? { Authorization: `Bearer ${idToken}` } : undefined;
      const response = await apiClient.get(`/api/v1/history?${queryParams.toString()}`, {
        headers,
      });
      return response.data;
    } catch (error) {
      console.warn('Failed to fetch history:', error.message);
      return [];
    }
  },

  getHistoryRecord: async (recordId) => {
    const response = await apiClient.get(`/api/v1/history/${recordId}`);
    return response.data;
  },

  getStats: async () => {
    try {
      const response = await apiClient.get('/api/v1/history/stats');
      return response.data;
    } catch (error) {
      console.warn('Failed to fetch stats:', error.message);
      return {
        total_scans: 0,
        phishing_detected: 0,
        brand_impersonations: 0,
        safe_scans: 0,
        protection_status: 'Standby'
      };
    }
  },

  // Security Scanners (with automatic retry for transient network / cold-start errors)
  scanUrl: async (url, { retries = 2 } = {}) => {
    const path = '/api/v1/urls/scan';
    const maxAttempts = Math.max(1, retries + 1);
    const delays = [1200, 2500];
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await apiClient.post(path, { url }, { timeout: 60000 });
        return response.data;
      } catch (error) {
        lastError = error;
        const diag = diagnoseApiError(error, path);
        if (attempt >= maxAttempts || !isTransientColdStartError(diag)) {
          throw error;
        }
        await sleep(delays[Math.min(attempt - 1, delays.length - 1)]);
      }
    }
    throw lastError;
  },

  scanSms: async (message, { retries = 2 } = {}) => {
    const path = '/api/v1/sms/scan';
    const maxAttempts = Math.max(1, retries + 1);
    const delays = [1200, 2500];
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await apiClient.post(path, { message }, { timeout: 60000 });
        return response.data;
      } catch (error) {
        lastError = error;
        const diag = diagnoseApiError(error, path);
        if (attempt >= maxAttempts || !isTransientColdStartError(diag)) {
          throw error;
        }
        await sleep(delays[Math.min(attempt - 1, delays.length - 1)]);
      }
    }
    throw lastError;
  },

  // Screenshot Upload & Processing (Phase 5A)
  uploadScreenshot: async (file, onUploadProgress, idToken = null) => {
    const formData = new FormData();
    formData.append('file', file);
    const headers = {
      'Content-Type': 'multipart/form-data',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    };
    const response = await apiClient.post('/api/v1/screenshot/upload', formData, {
      headers,
      onUploadProgress: (progressEvent) => {
        if (onUploadProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onUploadProgress(percent);
        }
      },
    });
    return response.data;
  },

  // Screenshot OCR Text Extraction (Phase 5B)
  extractScreenshotText: async (file, onUploadProgress) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/api/v1/screenshot/ocr', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (progressEvent) => {
        if (onUploadProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onUploadProgress(percent);
        }
      },
      // OCR inference may take a few seconds on CPU
      timeout: 60000,
    });
    return response.data;
  },

  // Screenshot Full Threat Intelligence Analysis (Phase 5C - legacy image upload)
  analyzeScreenshotThreats: async (file, onUploadProgress) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/api/v1/screenshot/analyze', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (progressEvent) => {
        if (onUploadProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onUploadProgress(percent);
        }
      },
      timeout: 90000,
    });
    return response.data;
  },

  // Lightweight Screenshot Threat Analysis from client-side Tesseract.js OCR text
  analyzeScreenshotText: async (payload, { retries = 2, idToken = null } = {}) => {
    const path = '/api/v1/screenshot/analyze-text';
    const maxAttempts = Math.max(1, retries + 1);
    const delays = [1200, 2500];
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : undefined;
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await apiClient.post(path, payload, { headers, timeout: 60000 });
        return response.data;
      } catch (error) {
        lastError = error;
        const diag = diagnoseApiError(error, path);
        if (attempt >= maxAttempts || !isTransientColdStartError(diag)) {
          throw error;
        }
        await sleep(delays[Math.min(attempt - 1, delays.length - 1)]);
      }
    }
    throw lastError;
  },

  // Razorpay Payments (server-verified)
  getPaymentConfig: async () => {
    const response = await apiClient.get('/api/payments/config', { timeout: 15000 });
    return response.data;
  },

  getPaymentStatus: async (idToken) => {
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : {};
    const response = await apiClient.get('/api/payments/status', {
      headers,
      timeout: 60000,
    });
    return response.data;
  },

  createPaymentOrder: async ({ uid, email }, idToken) => {
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : {};
    const response = await apiClient.post(
      '/api/payments/create-order',
      { uid, email },
      { headers, timeout: 60000 }
    );
    return response.data;
  },

  verifyPayment: async (
    { uid, razorpay_order_id, razorpay_payment_id, razorpay_signature },
    idToken
  ) => {
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : {};
    const response = await apiClient.post(
      '/api/payments/verify',
      {
        uid,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      },
      { headers, timeout: 60000 }
    );
    return response.data;
  },

  // Asynchronous Screenshot Threat Analysis (Phase 6B)
  analyzeScreenshotThreatsAsync: async (file, idToken = null) => {
    const formData = new FormData();
    formData.append('file', file);
    const headers = {
      'Content-Type': 'multipart/form-data',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    };
    const response = await apiClient.post('/api/v1/screenshot/analyze/async', formData, {
      headers,
    });
    return response.data;
  },

  getScreenshotJobStatus: async (jobId, idToken = null) => {
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : undefined;
    const response = await apiClient.get(`/api/v1/screenshot/jobs/${jobId}`, { headers });
    return response.data;
  },

  getOcrQueueStatus: async (idToken = null) => {
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : undefined;
    const response = await apiClient.get('/api/v1/screenshot/queue/status', { headers });
    return response.data;
  },

  // Phase 6C: Threat Dossier Export
  getDossierJson: async (scanId) => {
    const response = await apiClient.get(`/api/v1/dossier/${scanId}/json`);
    return response.data;
  },

  downloadDossierPdf: async (scanId) => {
    const response = await apiClient.get(`/api/v1/dossier/${scanId}/pdf`, {
      responseType: 'blob'
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `phishshield-threat-dossier-${scanId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  },

  // Phase 6C: Authentication & RBAC
  login: async (username, password) => {
    const response = await apiClient.post('/api/v1/auth/login', { username, password });
    if (response.data && response.data.access_token) {
      localStorage.setItem('phishshield_token', response.data.access_token);
      apiClient.defaults.headers.common['Authorization'] = `Bearer ${response.data.access_token}`;
    }
    return response.data;
  },

  getMe: async () => {
    const token = localStorage.getItem('phishshield_token');
    if (!token) return null;
    apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    const response = await apiClient.get('/api/v1/auth/me');
    return response.data;
  },

  logout: () => {
    localStorage.removeItem('phishshield_token');
    delete apiClient.defaults.headers.common['Authorization'];
  },

  // Phase 6C: Admin Governance
  listAdminUsers: async () => {
    const response = await apiClient.get('/api/v1/admin/users');
    return response.data;
  },

  createAdminUser: async (userData) => {
    const response = await apiClient.post('/api/v1/admin/users', userData);
    return response.data;
  },

  updateAdminUser: async (userId, data) => {
    const response = await apiClient.patch(`/api/v1/admin/users/${userId}`, data);
    return response.data;
  },

  deleteAdminUser: async (userId) => {
    const response = await apiClient.delete(`/api/v1/admin/users/${userId}`);
    return response.data;
  },

  listManagedBanks: async () => {
    const response = await apiClient.get('/api/v1/admin/banks');
    return response.data;
  },

  addManagedBank: async (bankData) => {
    const response = await apiClient.post('/api/v1/admin/banks', bankData);
    return response.data;
  },

  deleteManagedBank: async (bankId) => {
    const response = await apiClient.delete(`/api/v1/admin/banks/${bankId}`);
    return response.data;
  },

  listWebhooks: async () => {
    const response = await apiClient.get('/api/v1/admin/webhooks');
    return response.data;
  },

  createWebhook: async (webhookData) => {
    const response = await apiClient.post('/api/v1/admin/webhooks', webhookData);
    return response.data;
  },

  testWebhook: async (webhookId) => {
    const response = await apiClient.post(`/api/v1/admin/webhooks/${webhookId}/test`);
    return response.data;
  },

  deleteWebhook: async (webhookId) => {
    const response = await apiClient.delete(`/api/v1/admin/webhooks/${webhookId}`);
    return response.data;
  },

  getAuditLogs: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const response = await apiClient.get(`/api/v1/admin/audit-logs${query ? '?' + query : ''}`);
    return response.data;
  },
};

export default apiClient;

