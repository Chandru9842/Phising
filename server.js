import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import {
  INDIAN_BANKING_REGISTRY,
  scanUrlFull,
  scanSmsComprehensive,
  validateAndInspectImage,
  defangUrl,
  buildMinimalPdfBuffer,
} from './server/engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

// Runtime secret for JWT HMAC signing (uses env var if set, ephemeral CSPRNG otherwise)
const JWT_SECRET = process.env.SECRET_KEY || crypto.randomBytes(32).toString('hex');
const PBKDF2_ITERATIONS = Number(process.env.PBKDF2_ITERATIONS || 100000);
const INITIAL_ADMIN_PASSWORD = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();

// In-memory state (AI Studio ephemeral runtime)
let nextScanId = 1;
let nextUserId = 1;
let nextBankId = 500;
let nextWebhookId = 1;
let nextAuditId = 1;

const scanHistory = [];
const customBanks = [];
const webhooks = [];
const auditLogs = [];
const ocrJobs = new Map();
const loginAttempts = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iters = Number(parts[1]);
  const salt = parts[2];
  const expected = Buffer.from(parts[3], 'hex');
  const derived = crypto.pbkdf2Sync(password, salt, iters, expected.length, 'sha256');
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

function createToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (data.exp && data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

const users = INITIAL_ADMIN_PASSWORD
  ? [
      {
        id: nextUserId++,
        username: 'admin',
        email: 'admin@phishshield.internal',
        password_hash: hashPassword(INITIAL_ADMIN_PASSWORD),
        role: 'Administrator',
        is_active: true,
        created_at: new Date().toISOString(),
        last_login: null,
      },
    ]
  : [];

if (!INITIAL_ADMIN_PASSWORD) {
  console.warn(
    '[SECURITY NOTICE] ADMIN_INITIAL_PASSWORD is not set. Skipping default administrator bootstrap in server.js.'
  );
}

function getActiveRegistry() {
  return [...INDIAN_BANKING_REGISTRY, ...customBanks];
}

function recordAudit({ actor_username, actor_role, action, entity_type, entity_id = null, details = {}, ip_address = '127.0.0.1' }) {
  const prev_hash = auditLogs.length ? auditLogs[auditLogs.length - 1].entry_hash : '0'.repeat(64);
  const timestamp = new Date().toISOString();
  const payload = `${prev_hash}|${timestamp}|${actor_username}|${action}|${entity_type}|${entity_id}|${JSON.stringify(details)}`;
  const entry_hash = crypto.createHash('sha256').update(payload).digest('hex');
  auditLogs.push({
    id: nextAuditId++,
    timestamp,
    actor_username,
    actor_role,
    action,
    entity_type,
    entity_id,
    details,
    ip_address,
    prev_hash,
    entry_hash,
  });
}

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return res.status(401).json({ detail: 'Missing or invalid Authorization header. Bearer token required.' });
  }
  const payload = verifyToken(auth.slice(7));
  if (!payload || !payload.sub) {
    return res.status(401).json({ detail: 'Invalid or expired access token.' });
  }
  const user = users.find((u) => u.username === payload.sub);
  if (!user || !user.is_active) {
    return res.status(401).json({ detail: 'Authenticated user not found or deactivated.' });
  }
  req.user = user;
  next();
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (req.user.role === 'Administrator' || allowedRoles.includes(req.user.role)) {
        return next();
      }
      return res.status(403).json({ detail: `Forbidden: requires role ${allowedRoles.join(' or ')}.` });
    });
  };
}

function validateWebhookUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('Webhook URL must use http or https protocol.');
  }
  const h = parsed.hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.startsWith('169.254.') || h.startsWith('10.') || h.startsWith('192.168.')) {
    throw new Error('Private or loopback webhook destinations are blocked by SSRF policy.');
  }
}

function buildScreenshotReport(filename, meta, buffer) {
  const started = Date.now();
  const uploadId = crypto.randomUUID();
  const analyzedAt = new Date().toISOString();
  return {
    success: true,
    analysis_status: 'completed',
    filename,
    upload_id: uploadId,
    screenshot_assessment: {
      risk_level: 'INSUFFICIENT_EVIDENCE',
      risk_score: null,
      summary: 'Screenshot validated in memory. Optical text extraction (EasyOCR/PyTorch) is not available in this Node.js runtime, so paste any visible URL or SMS text into the URL/SMS scanners for full threat scoring.',
      confidence: 'insufficient',
      key_threat_factors: [],
      reasons: [
        `Image verified as valid ${meta.format}${meta.width ? ` (${meta.width}x${meta.height} px)` : ''}, ${(buffer.length / 1024).toFixed(1)} KB.`,
        'Server-side EasyOCR deep learning engine requires the Python ML runtime.',
      ],
    },
    ocr_summary: {
      ocr_engine: 'EasyOCR (Unavailable in Node.js Runtime)',
      text_block_count: 0,
      extracted_text_preview: '',
      extracted_text: '',
      image_width: meta.width,
      image_height: meta.height,
      detected_format: meta.format,
    },
    extracted_urls: [],
    bank_brand_evidence: [],
    social_engineering_indicators: [],
    evidence: [],
    recommendations: [
      'Copy any suspicious URL or SMS message text from the screenshot into the URL Scanner or SMS Scanner for full static and brand-impersonation analysis.',
    ],
    processing_time_ms: Date.now() - started,
    analyzed_at: analyzedAt,
    language: 'en',
    ocr_engine_language: 'en',
  };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// --- Health ---
const handleHealth = (_req, res) => {
  res.json({
    status: 'ok',
    bank_count: getActiveRegistry().length,
  });
};
app.get('/api/health', handleHealth);
app.get('/api/v1/health', handleHealth);

// --- Banks ---
app.get('/api/v1/banks', (_req, res) => {
  const banks = getActiveRegistry();
  res.json({ total_banks: banks.length, banks });
});

// --- History & Stats ---
app.get('/api/v1/history/stats', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload || !payload.sub) {
    return res.json({
      total_scans: 0,
      phishing_detected: 0,
      brand_impersonations: 0,
      safe_scans: 0,
      scan_types: { url: 0, sms: 0, screenshot: 0 },
      protection_status: 'Active',
      system_version: '0.1.0',
    });
  }

  const user = users.find((u) => u.username === payload.sub && u.is_active);
  if (!user) {
    return res.status(401).json({ detail: 'Authenticated user not found or deactivated.' });
  }
  const isAdmin = user.role === 'Administrator';
  const callerUid = `admin:${user.id}`;
  const scoped = isAdmin ? scanHistory : scanHistory.filter((s) => s.owner_uid === callerUid);

  const total = scoped.length;
  const phishing_detected = scoped.filter((s) => s.is_phishing || ['CRITICAL', 'HIGH'].includes(s.risk_level)).length;
  const brand_impersonations = scoped.filter((s) => s.is_brand_impersonation).length;
  const safe_scans = scoped.filter((s) => ['SAFE', 'LOW'].includes(s.risk_level) && !s.is_phishing).length;
  return res.json({
    total_scans: total,
    phishing_detected,
    brand_impersonations,
    safe_scans,
    scan_types: {
      url: scoped.filter((s) => s.scan_type === 'url').length,
      sms: scoped.filter((s) => s.scan_type === 'sms').length,
      screenshot: scoped.filter((s) => s.scan_type === 'screenshot').length,
    },
    protection_status: 'Active',
    system_version: '0.1.0',
  });
});

app.get('/api/v1/history', requireAuth, (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const scanType = String(req.query.scan_type || '').toLowerCase();
  const riskLevel = String(req.query.risk_level || '').toUpperCase();
  const search = String(req.query.search || '').trim().toLowerCase();
  const isAdmin = req.user.role === 'Administrator';
  const callerUid = `admin:${req.user.id}`;

  let items = [...scanHistory].reverse();
  if (!isAdmin) items = items.filter((s) => s.owner_uid === callerUid);
  if (scanType && scanType !== 'all') items = items.filter((s) => s.scan_type === scanType);
  if (riskLevel && riskLevel !== 'ALL') {
    if (riskLevel === 'PHISHING') items = items.filter((s) => s.is_phishing || ['CRITICAL', 'HIGH'].includes(s.risk_level));
    else if (riskLevel === 'SUSPICIOUS') items = items.filter((s) => ['SUSPICIOUS', 'MEDIUM'].includes(s.risk_level));
    else if (riskLevel === 'SAFE') items = items.filter((s) => ['SAFE', 'LOW'].includes(s.risk_level) && !s.is_phishing);
    else items = items.filter((s) => s.risk_level === riskLevel);
  }
  if (search) {
    items = items.filter(
      (s) =>
        String(s.target_input || '').toLowerCase().includes(search) ||
        String(s.target_brand || '').toLowerCase().includes(search)
    );
  }
  res.json(items.slice(0, limit));
});

app.get('/api/v1/history/:id', requireAuth, (req, res) => {
  const isAdmin = req.user.role === 'Administrator';
  const callerUid = `admin:${req.user.id}`;
  const record = scanHistory.find(
    (s) => s.id === Number(req.params.id) && (isAdmin || s.owner_uid === callerUid)
  );
  if (!record) return res.status(404).json({ detail: `Scan record #${req.params.id} not found.` });
  res.json(record);
});

// --- URL Scanner ---
app.post('/api/v1/urls/scan', (req, res) => {
  const rawUrl = String(req.body?.url || '').trim();
  if (!rawUrl) return res.status(400).json({ detail: 'URL cannot be empty.' });
  try {
    const result = scanUrlFull(rawUrl, getActiveRegistry());
    const topShap = (result.shap_explanation?.top_positive_contributors || []).slice(0, 3).map((c) => ({
      name: c.feature_name,
      shap: c.shap_value,
      dir: c.direction,
    }));
    scanHistory.push({
      id: nextScanId++,
      scan_type: 'url',
      target_input: rawUrl,
      risk_score: result.risk_score,
      risk_level: result.risk_level,
      is_phishing: result.is_phishing,
      target_brand: result.brand_analysis?.detected_brand || null,
      is_brand_impersonation: Boolean(result.brand_analysis?.impersonation_suspected),
      impersonation_technique: result.brand_analysis?.match_type || null,
      reasons: result.risk_assessment?.reasons || [],
      shap_features: topShap,
      created_at: new Date().toISOString(),
    });
    res.json(result);
  } catch (err) {
    res.status(422).json({ detail: err.message });
  }
});

app.get('/api/v1/urls/model-info', (_req, res) => {
  res.json({
    status: 'ready',
    engine: 'node-static-heuristic',
    metadata: { version: '1.0.0-node-heuristic', features: 26 },
  });
});

// --- SMS Scanner ---
app.post('/api/v1/sms/scan', (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ detail: 'SMS message text cannot be empty.' });
  try {
    const result = scanSmsComprehensive(message, getActiveRegistry());
    scanHistory.push({
      id: nextScanId++,
      scan_type: 'sms',
      target_input: message,
      risk_score: result.composite_risk_score,
      risk_level: result.composite_risk_level,
      is_phishing: result.is_smishing,
      target_brand: result.target_brand || null,
      is_brand_impersonation: Boolean(result.target_brand),
      impersonation_technique: result.target_brand ? 'smishing_brand_spoofing' : null,
      reasons: result.reasons || [],
      shap_features: (result.sms_text_analysis?.keywords_detected || []).slice(0, 5).map((token) => ({
        token,
        type: 'keyword_flag',
      })),
      created_at: new Date().toISOString(),
    });
    res.json(result);
  } catch (err) {
    res.status(422).json({ detail: err.message });
  }
});

app.get('/api/v1/sms/model-info', (_req, res) => {
  res.json({
    status: 'ready',
    engine: 'node-static-heuristic',
    metadata: { version: '1.0.0-node-heuristic' },
  });
});

// --- Screenshot Endpoints ---
app.post('/api/v1/screenshot/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ detail: 'No screenshot file uploaded.' });
  try {
    const meta = validateAndInspectImage(req.file.buffer);
    res.json({
      success: true,
      filename: req.file.originalname,
      detected_format: meta.format,
      image_width: meta.width,
      image_height: meta.height,
      file_size: req.file.size,
      aspect_ratio: meta.height ? Number((meta.width / meta.height).toFixed(2)) : 0,
      color_channels: meta.channels,
      processing_status: 'validated',
      upload_id: crypto.randomUUID(),
      analyzed_at: new Date().toISOString(),
    });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.post('/api/v1/screenshot/ocr', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ detail: 'No screenshot file uploaded.' });
  try {
    const meta = validateAndInspectImage(req.file.buffer);
    res.json({
      success: true,
      filename: req.file.originalname,
      processing_status: 'ocr_unavailable_in_node_runtime',
      ocr_engine: 'EasyOCR (Unavailable in Node.js Runtime)',
      language: 'en',
      extracted_text: '',
      text_blocks: [],
      text_block_count: 0,
      processing_time_ms: 1,
      detected_format: meta.format,
      image_width: meta.width,
      image_height: meta.height,
      analyzed_at: new Date().toISOString(),
    });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.post('/api/v1/screenshot/analyze', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ detail: 'No screenshot file uploaded.' });
  try {
    const meta = validateAndInspectImage(req.file.buffer);
    const report = buildScreenshotReport(req.file.originalname, meta, req.file.buffer);
    scanHistory.push({
      id: nextScanId++,
      scan_type: 'screenshot',
      target_input: req.file.originalname,
      risk_score: null,
      risk_level: 'INSUFFICIENT_EVIDENCE',
      is_phishing: false,
      target_brand: null,
      is_brand_impersonation: false,
      impersonation_technique: null,
      reasons: report.screenshot_assessment.reasons,
      shap_features: [],
      created_at: new Date().toISOString(),
    });
    res.json(report);
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.post('/api/v1/screenshot/analyze/async', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ detail: 'No screenshot file uploaded.' });
  try {
    const meta = validateAndInspectImage(req.file.buffer);
    const jobId = crypto.randomUUID();
    const report = buildScreenshotReport(req.file.originalname, meta, req.file.buffer);
    ocrJobs.set(jobId, {
      job_id: jobId,
      filename: req.file.originalname,
      status: 'completed',
      created_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
      result: report,
    });
    res.status(202).json({
      job_id: jobId,
      filename: req.file.originalname,
      status: 'completed',
      created_at: new Date().toISOString(),
      poll_url: `/api/v1/screenshot/jobs/${jobId}`,
      message: 'Screenshot validation job completed.',
    });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.get('/api/v1/screenshot/jobs/:jobId', (req, res) => {
  const job = ocrJobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ detail: `Scan job '${req.params.jobId}' not found.` });
  res.json(job);
});

app.get('/api/v1/screenshot/queue/status', (_req, res) => {
  res.json({
    status: 'healthy',
    telemetry: {
      max_concurrent_ocr: 1,
      active_jobs: 0,
      queued_jobs: 0,
      total_processed: ocrJobs.size,
      ocr_runtime: 'unavailable_in_nodejs',
    },
  });
});

// --- Auth ---
app.post('/api/v1/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const ip = req.ip || '127.0.0.1';
  const key = `${ip}:${username}`;
  const now = Date.now();
  const attempts = (loginAttempts.get(key) || []).filter((t) => now - t < 60000);
  if (attempts.length >= 10) {
    return res.status(429).json({ detail: 'Too many failed login attempts. Please wait 60 seconds.' });
  }
  const user = users.find((u) => u.username === username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    attempts.push(now);
    loginAttempts.set(key, attempts);
    recordAudit({ actor_username: username || 'unknown', actor_role: 'Unauthenticated', action: 'USER_LOGIN_FAILED', entity_type: 'user', ip_address: ip });
    return res.status(401).json({ detail: 'Invalid username or password.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ detail: 'Your account has been deactivated.' });
  }
  loginAttempts.delete(key);
  user.last_login = new Date().toISOString();
  const access_token = createToken({ sub: user.username, role: user.role, uid: user.id });
  recordAudit({ actor_username: user.username, actor_role: user.role, action: 'USER_LOGIN_SUCCESS', entity_type: 'user', entity_id: String(user.id), ip_address: ip });
  res.json({
    access_token,
    token_type: 'bearer',
    user: { id: user.id, username: user.username, email: user.email, role: user.role, created_at: user.created_at, last_login: user.last_login },
  });
});

app.get('/api/v1/auth/me', requireAuth, (req, res) => {
  const u = req.user;
  res.json({ id: u.id, username: u.username, email: u.email, role: u.role, is_active: u.is_active, created_at: u.created_at, last_login: u.last_login });
});

// --- Dossier Export ---
app.get('/api/v1/dossier/:scanId/json', requireRole(['Analyst', 'Administrator']), (req, res) => {
  const scan = scanHistory.find((s) => s.id === Number(req.params.scanId));
  if (!scan) return res.status(404).json({ detail: `Scan record #${req.params.scanId} not found.` });
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'DOSSIER_EXPORT_JSON', entity_type: 'scan_dossier', entity_id: String(scan.id) });
  res.json({
    report_metadata: {
      dossier_id: `DOSSIER-${String(scan.id).padStart(6, '0')}`,
      generated_at: new Date().toISOString(),
      scan_timestamp: scan.created_at,
      export_engine: 'PhishShield Threat Intelligence v0.1.0',
      classification: 'CONFIDENTIAL // TLP:AMBER',
    },
    target_assessment: {
      scan_id: scan.id,
      scan_type: scan.scan_type,
      target_input_defanged: defangUrl(scan.target_input),
      risk_verdict: scan.risk_level,
      composite_risk_score: scan.risk_score,
      is_phishing_confirmed: Boolean(scan.is_phishing),
      is_brand_impersonation: Boolean(scan.is_brand_impersonation),
      impersonated_institution: scan.target_brand,
      impersonation_technique: scan.impersonation_technique,
    },
    threat_evidence: {
      heuristics_and_reasons: scan.reasons || [],
      shap_feature_attributions: scan.shap_features || [],
    },
    recommendations: [
      scan.is_phishing ? 'Block defanged indicator at perimeter firewall and email gateway.' : 'No immediate perimeter block required.',
      scan.is_brand_impersonation ? `Notify fraud operations regarding impersonation attempt against ${scan.target_brand}.` : 'No brand impersonation alerts triggered.',
      'Verify with official Indian bank domain whitelist before initiating transactions.',
    ],
  });
});

app.get('/api/v1/dossier/:scanId/pdf', requireRole(['Analyst', 'Administrator']), (req, res) => {
  const scan = scanHistory.find((s) => s.id === Number(req.params.scanId));
  if (!scan) return res.status(404).json({ detail: `Scan record #${req.params.scanId} not found.` });
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'DOSSIER_EXPORT_PDF', entity_type: 'scan_dossier', entity_id: String(scan.id) });
  const lines = [
    'PHISHSHIELD THREAT INTELLIGENCE DOSSIER',
    `Dossier ID: DOSSIER-${String(scan.id).padStart(6, '0')}`,
    `Generated: ${new Date().toISOString()}`,
    `Scan Type: ${String(scan.scan_type || '').toUpperCase()}`,
    `Target (Defanged): ${defangUrl(scan.target_input)}`,
    `Verdict: ${scan.risk_level} (Score: ${scan.risk_score ?? 'N/A'})`,
    `Brand Impersonation: ${scan.is_brand_impersonation ? scan.target_brand : 'None detected'}`,
    '',
    'Key Evidence & Reasons:',
    ...(scan.reasons || []).map((r) => `- ${r}`),
  ];
  const pdf = buildMinimalPdfBuffer(lines);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="phishshield-threat-dossier-${String(scan.id).padStart(6, '0')}.pdf"`);
  res.send(pdf);
});

// --- Admin Governance ---
app.get('/api/v1/admin/users', requireRole(['Administrator']), (_req, res) => {
  res.json(users.map(({ password_hash, ...safe }) => safe));
});

app.post('/api/v1/admin/users', requireRole(['Administrator']), (req, res) => {
  const { username, email, password, role = 'Viewer' } = req.body || {};
  if (!username || !email || !password || String(password).length < 8) {
    return res.status(400).json({ detail: 'Valid username, email, and password (>= 8 chars) are required.' });
  }
  if (!['Administrator', 'Analyst', 'Viewer'].includes(role)) {
    return res.status(400).json({ detail: 'Invalid role.' });
  }
  if (users.some((u) => u.username === username.trim() || u.email === email.trim().toLowerCase())) {
    return res.status(400).json({ detail: 'A user with that username or email already exists.' });
  }
  const newUser = {
    id: nextUserId++,
    username: username.trim(),
    email: email.trim().toLowerCase(),
    password_hash: hashPassword(password),
    role,
    is_active: true,
    created_at: new Date().toISOString(),
    last_login: null,
  };
  users.push(newUser);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'USER_CREATED', entity_type: 'user', entity_id: String(newUser.id), details: { created_user: newUser.username, role } });
  const { password_hash, ...safe } = newUser;
  res.status(201).json(safe);
});

app.patch('/api/v1/admin/users/:id', requireRole(['Administrator']), (req, res) => {
  const target = users.find((u) => u.id === Number(req.params.id));
  if (!target) return res.status(404).json({ detail: 'User not found.' });
  const { role, is_active, password } = req.body || {};
  if (role && ['Administrator', 'Analyst', 'Viewer'].includes(role)) target.role = role;
  if (typeof is_active === 'boolean') {
    if (target.id === req.user.id && !is_active) {
      return res.status(400).json({ detail: 'Administrators cannot deactivate themselves.' });
    }
    target.is_active = is_active;
  }
  if (password && String(password).length >= 8) target.password_hash = hashPassword(password);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'USER_UPDATED', entity_type: 'user', entity_id: String(target.id) });
  res.json({ message: 'User updated successfully.', user_id: target.id });
});

app.delete('/api/v1/admin/users/:id', requireRole(['Administrator']), (req, res) => {
  const idx = users.findIndex((u) => u.id === Number(req.params.id));
  if (idx === -1) return res.status(404).json({ detail: 'User not found.' });
  if (users[idx].id === req.user.id) {
    return res.status(400).json({ detail: 'Administrators cannot delete their own account.' });
  }
  const [removed] = users.splice(idx, 1);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'USER_DELETED', entity_type: 'user', entity_id: String(removed.id), details: { deleted_username: removed.username } });
  res.json({ message: `User '${removed.username}' deleted successfully.` });
});

app.get('/api/v1/admin/banks', requireRole(['Administrator']), (_req, res) => {
  const institutions = [
    ...INDIAN_BANKING_REGISTRY.map((b, i) => ({ id: i + 1, ...b, is_custom: false })),
    ...customBanks,
  ];
  res.json({
    total_institutions: institutions.length,
    canonical_count: INDIAN_BANKING_REGISTRY.length,
    custom_count: customBanks.length,
    institutions,
  });
});

app.post('/api/v1/admin/banks', requireRole(['Administrator']), (req, res) => {
  const { brand_name, primary_domain, official_domains, keywords, category = 'Commercial Bank' } = req.body || {};
  if (!brand_name || !primary_domain) {
    return res.status(400).json({ detail: 'brand_name and primary_domain are required.' });
  }
  const entry = {
    id: nextBankId++,
    brand_name: String(brand_name).trim(),
    primary_domain: String(primary_domain).trim().toLowerCase(),
    official_domains: Array.isArray(official_domains) && official_domains.length ? official_domains : [String(primary_domain).trim().toLowerCase()],
    keywords: Array.isArray(keywords) && keywords.length ? keywords : [String(brand_name).trim().toLowerCase().replace(/\s+/g, '')],
    category,
    is_custom: true,
    created_by: req.user.username,
  };
  customBanks.push(entry);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'BANK_REGISTRY_ENTRY_ADDED', entity_type: 'bank_registry', entity_id: String(entry.id), details: { brand_name: entry.brand_name } });
  res.status(201).json({ ...entry, message: `Successfully registered '${entry.brand_name}'.` });
});

app.delete('/api/v1/admin/banks/:id', requireRole(['Administrator']), (req, res) => {
  const idx = customBanks.findIndex((b) => b.id === Number(req.params.id));
  if (idx === -1) return res.status(404).json({ detail: 'Custom bank record not found.' });
  const [removed] = customBanks.splice(idx, 1);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'BANK_REGISTRY_ENTRY_REMOVED', entity_type: 'bank_registry', entity_id: String(removed.id), details: { removed_brand: removed.brand_name } });
  res.json({ message: `Custom institution '${removed.brand_name}' removed from whitelist.` });
});

app.get('/api/v1/admin/webhooks', requireRole(['Administrator']), (_req, res) => {
  res.json(webhooks.map(({ secret_token, ...safe }) => ({ ...safe, has_secret_token: Boolean(secret_token) })));
});

app.post('/api/v1/admin/webhooks', requireRole(['Administrator']), (req, res) => {
  const { name, url, is_active = false, events = ['CRITICAL_THREAT_DETECTED'], secret_token = null } = req.body || {};
  if (!name || !url) return res.status(400).json({ detail: 'name and url are required.' });
  try {
    validateWebhookUrl(url);
  } catch (err) {
    return res.status(400).json({ detail: `Webhook Security Validation Failed: ${err.message}` });
  }
  const hook = {
    id: nextWebhookId++,
    name: String(name).trim(),
    url: String(url).trim(),
    is_active: Boolean(is_active),
    events,
    secret_token,
    last_delivery_status: null,
    last_delivery_at: null,
    last_error: null,
    created_at: new Date().toISOString(),
  };
  webhooks.push(hook);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'WEBHOOK_CREATED', entity_type: 'webhook', entity_id: String(hook.id), details: { name: hook.name } });
  res.status(201).json({ id: hook.id, name: hook.name, url: hook.url, is_active: hook.is_active, message: 'Alert webhook configured successfully.' });
});

app.post('/api/v1/admin/webhooks/:id/test', requireRole(['Administrator']), async (req, res) => {
  const hook = webhooks.find((w) => w.id === Number(req.params.id));
  if (!hook) return res.status(404).json({ detail: 'Webhook not found.' });
  try {
    validateWebhookUrl(hook.url);
    const resp = await fetch(hook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hook.secret_token ? { 'X-PhishShield-Token': hook.secret_token } : {}),
      },
      body: JSON.stringify({ event: 'TEST_VERIFICATION', scan_id: 0, risk_level: 'CRITICAL', risk_score: 99.9 }),
      redirect: 'manual',
    });
    hook.last_delivery_status = `TEST SUCCESS (HTTP ${resp.status})`;
    hook.last_delivery_at = new Date().toISOString();
    hook.last_error = null;
    res.json({ status: 'success', http_code: resp.status, detail: 'Test alert payload accepted.' });
  } catch (err) {
    hook.last_delivery_status = 'TEST FAILED';
    hook.last_error = err.message;
    res.status(502).json({ detail: `Egress test failed: ${err.message}` });
  }
});

app.delete('/api/v1/admin/webhooks/:id', requireRole(['Administrator']), (req, res) => {
  const idx = webhooks.findIndex((w) => w.id === Number(req.params.id));
  if (idx === -1) return res.status(404).json({ detail: 'Webhook not found.' });
  const [removed] = webhooks.splice(idx, 1);
  recordAudit({ actor_username: req.user.username, actor_role: req.user.role, action: 'WEBHOOK_DELETED', entity_type: 'webhook', entity_id: String(removed.id), details: { name: removed.name } });
  res.json({ message: `Webhook '${removed.name}' deleted successfully.` });
});

app.get('/api/v1/admin/audit-logs', requireRole(['Administrator']), (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const action = String(req.query.action || '');
  const actor = String(req.query.actor || '');
  let filtered = [...auditLogs].reverse();
  if (action) filtered = filtered.filter((l) => l.action === action);
  if (actor) filtered = filtered.filter((l) => l.actor_username === actor);
  res.json({ total: filtered.length, limit, offset, logs: filtered.slice(offset, offset + limit) });
});

// --- Multer Error Handling ---
app.use((err, _req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ detail: 'File exceeds maximum upload limit of 5.0 MB.' });
  }
  if (err) {
    console.error('[server error]', err);
    return res.status(500).json({ detail: 'Internal Server Error' });
  }
  next();
});

async function start() {
  const frontendDir = path.join(__dirname, 'frontend');
  const distDir = path.join(frontendDir, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: frontendDir,
      configFile: path.join(frontendDir, 'vite.config.js'),
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`PhishShield server listening on http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start PhishShield server:', err);
  process.exit(1);
});
