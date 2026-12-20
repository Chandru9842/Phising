/**
 * PhishShield Node.js Threat Intelligence Engine
 * Pure JavaScript port of the core Python static analysis engines:
 * - Indian Banking Official Domain & Brand Registry (16 institutions)
 * - 26-feature static URL lexical & structural extraction
 * - Damerau-Levenshtein typosquatting & subdomain/keyword/path spoofing detection
 * - Zero-Trust risk calibration & feature attribution explanations
 * - SMS smishing text analysis & multi-URL scanning
 * - Social engineering linguistic indicator rules
 * - Defensive URL defanging & binary image magic-byte/dimension validation
 *
 * SECURITY RULE: Never visits, resolves, or executes submitted URLs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __engineDir = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_JSON_PATH = path.resolve(__engineDir, '../backend/app/core/indian_banks.json');

function inferBankCategory(name, domains) {
  const n = String(name || '').toLowerCase();
  if (n.includes('payments bank')) return 'Payments Bank';
  if (n.includes('small finance')) return 'Small Finance Bank';
  if (/(grameen|grameena|gramin|grama|rural bank)/.test(n)) return 'Regional Rural Bank';
  if (n.includes('local area') || n.includes(' lab ')) return 'Local Area Bank';
  if (/(nabard|export-import|housing bank|sidbi)/.test(n)) return 'All-India Financial Institution';
  if (/(state bank of india|bank of baroda|bank of india|bank of maharashtra|canara bank|central bank of india|indian bank|indian overseas bank|punjab & sind|punjab national bank|uco bank|union bank of india)/.test(n)) {
    return 'Public Sector Bank';
  }
  if (domains.some((d) => d.endsWith('.bank.in')) && /(axis|bandhan|csb|city union|dcb|dhanlaxmi|federal|hdfc|icici|indusind|idfc|jammu & kashmir|karnataka bank|karur vysya|kotak|nainital|rbl|south indian|tamilnad|yes bank|idbi)/.test(n)) {
    return 'Private Sector Bank';
  }
  return 'Foreign / Scheduled Bank';
}

function loadBankingRegistry() {
  const raw = JSON.parse(fs.readFileSync(REGISTRY_JSON_PATH, 'utf8'));
  return raw.map((entry) => {
    const domains = Array.from(new Set((entry.domains || []).map((d) => String(d).toLowerCase().trim()).filter(Boolean)));
    const tokens = Array.from(new Set((entry.tokens || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean)));
    return {
      name: entry.name,
      domains,
      tokens,
      brand_name: entry.name,
      primary_domain: domains[0] || '',
      official_domains: domains,
      keywords: tokens,
      category: inferBankCategory(entry.name, domains),
    };
  });
}

export const INDIAN_BANKING_REGISTRY = loadBankingRegistry();

const SUSPICIOUS_KEYWORDS = [
  'verify', 'verification', 'login', 'signin', 'sign-in', 'log-in',
  'update', 'banking', 'netbanking', 'secure', 'security', 'account',
  'kyc', 'pan', 'aadhar', 'aadhaar', 'otp', 'passcode', 'password',
  'service', 'support', 'confirm', 'confirmation', 'auth', 'authorize',
  'alert', 'billing', 'card', 'creditcard', 'debitcard', 'wallet',
  'refund', 'claim', 'reward', 'bonus', 'gift', 'cashback', 'bill',
  'electricity', 'suspend', 'suspended', 'deactivate', 'blocked', 'ebanking',
];

const URL_SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'buff.ly',
  'ow.ly', 'tiny.cc', 'rb.gy', 'rebrand.ly', 'cutt.ly', 'shorturl.at',
  'v.gd', 'qr.ae', 's.id', 't.ly', 'clck.ru', 'bl.ink',
]);

const HIGH_RISK_TLDS = new Set([
  'tk', 'ml', 'ga', 'cf', 'gq', 'xyz', 'top', 'buzz', 'club',
  'work', 'icu', 'vip', 'fit', 'online', 'click', 'link', 'rest',
  'cam', 'surf', 'monster', 'cfd', 'sbs', 'quest', 'beauty',
]);

const BANKING_LURE_TERMS = [
  'kyc', 'pan', 'aadhar', 'aadhaar', 'otp', 'verify', 'verification',
  'login', 'signin', 'update', 'netbanking', 'secure', 'security',
  'ebanking', 'reward', 'rewardpoint', 'points', 'redeem', 'bonus',
  'cashback', 'blocked', 'unblock', 'suspend', 'suspended', 'deactivate',
  'portal', 'auth', 'confirm', 'support', 'service', 'alert',
];

const MULTI_PART_SUFFIXES = [
  'co.in', 'net.in', 'org.in', 'ac.in', 'gov.in', 'bank.in', 'co.uk',
  'org.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'com.br',
];

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;

export const HIGH_SIGNAL_SMISHING_KEYWORDS = [
  'otp', 'kyc', 'pan', 'aadhaar', 'aadhar', 'bank', 'account',
  'blocked', 'block', 'verify', 'verification', 'urgent', 'update',
  'suspended', 'suspend', 'deactivated', 'deactivate', 'expired',
  'expire', 'reward', 'rewards', 'rewardpoint', 'points', 'bonus',
  'cashback', 'refund', 'lottery', 'winner', 'prize', 'electricity',
  'power', 'cut', 'bill', 'pin', 'cvv', 'password', 'netbanking',
  'ebanking', 'yono', 'imobile', 'sbi', 'hdfc', 'icici', 'axis',
  'pnb', 'kotak', 'bob', 'upi', 'unauthorized', 'immediately', 'today',
];

const URL_EXTRACT_REGEX = /\b((?:https?:\/\/|www\.)[^\s<>"'{}|\\^`]+|(?:[a-z0-9-]+\.)+(?:com|org|net|in|co|info|biz|top|xyz|club|live|online|site|app|bank|gov|edu|sbi)(?:\/[^\s<>"'{}|\\^`]*)?)/gi;
const SHORTENER_EXTRACT_REGEX = /\b((?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|ow\.ly|tiny\.cc|rb\.gy|cutt\.ly|shorturl\.at|s\.id|qr\.ae)\/[a-zA-Z0-9_-]+)\b/gi;

const INDICATOR_RULES = [
  {
    category: 'safety_advisory',
    label: 'Legitimate Bank Safety Advisory',
    severity: 'BENIGN_ADVISORY',
    pattern: /\b(?:never\s+share\s+(?:your\s+)?(?:otp|password|pin|mpin|cvv|credentials)|do\s+not\s+(?:share|disclose|reveal)\s+(?:your\s+)?(?:otp|password|pin|mpin|cvv)|bank\s+(?:never|will\s+never)\s+ask\s+(?:for\s+)?(?:otp|pin|password|cvv)|beware\s+of\s+(?:fraud|phishing|fake\s+(?:sms|calls?|sites?|portals?)|smishing)|safe\s+banking\s+guidelines|rbi\s+cautionary\s+notice|cyber\s+security\s+advisory|security\s+notice|government\s+advisory|cert-in\s+advisory|report\s+(?:cyber\s*crimes?|fraud|phishing)\s+(?:at|to|on))\b/gi,
    explanation: 'Authentic cybersecurity advisory alerting customers to safeguard their confidential credentials.',
  },
  {
    category: 'credential_harvesting',
    label: 'Confidential Authentication Credential Request',
    severity: 'CRITICAL',
    pattern: /\b(?:enter\s+(?:your\s+)?(?:netbanking\s+|login\s+|account\s+)?(?:user\s*id|customer\s*id|username|password|mpin|atm\s+pin|transaction\s+pin|pin)|submit\s+(?:your\s+)?(?:password|login\s+credentials|pin|user\s*id)|user\s*id|customer\s*id|login\s+password|netbanking\s+password|transaction\s+password|enter\s+(?:16[\s-]?digit\s+)?(?:card\s+number|debit\s+card|credit\s+card)|card\s+number|cvv2?|card\s+expiry|valid\s+thru|expiry\s+date|mother'?s\s+maiden\s+name|grid\s+card\s+values)\b/gi,
    explanation: 'High-risk request demanding direct entry or disclosure of banking credentials, passwords, or card security codes.',
  },
  {
    category: 'otp_interception',
    label: 'One-Time Password (OTP) Interception Demands',
    severity: 'HIGH',
    pattern: /\b(?:enter\s+(?:the\s+|your\s+)?(?:otp|one[\s-]?time\s+password|verification\s+code)|submit\s+(?:your\s+)?otp|share\s+(?:the\s+)?otp|provide\s+(?:the\s+)?otp|otp\s+(?:sent|received|required|code|sms|verification)|verify\s+(?:with\s+)?otp|resend\s+otp|one[\s-]?time\s+password)\b/gi,
    explanation: 'Solicits immediate entry or submission of an authentication OTP, commonly used by threat actors to authorize fraudulent transactions.',
  },
  {
    category: 'urgency_coercion',
    label: 'Urgency & Account Suspension Coercion',
    severity: 'HIGH',
    pattern: /\b(?:account\s+(?:is|will\s+be)\s+(?:blocked|suspended|deactivated|frozen|restricted|locked)|immediate\s+action\s+required|within\s+(?:24|12|48|2)\s*hours|action\s+required\s+within\s+\d+|to\s+avoid\s+(?:suspension|deactivation|penalty|legal\s+action)|unblock\s+(?:your\s+)?account|reactivate\s+(?:your\s+)?services|urgent\s+verification\s+notice)\b/gi,
    explanation: 'Psychological manipulation inducing panic via threats of imminent account suspension or banking penalties.',
  },
  {
    category: 'kyc_fraud',
    label: 'Fraudulent KYC / PAN / Aadhaar Compliance Warning',
    severity: 'HIGH',
    pattern: /\b(?:kyc\s+(?:is\s+)?(?:expired|suspended|incomplete|pending|required|rejected)|update\s+(?:your\s+)?kyc|complete\s+(?:your\s+)?kyc|re[\s-]?kyc\s+mandatory|link\s+(?:your\s+)?(?:pan|aadhaar|aadhar)\s+(?:immediately|to\s+avoid)|pan\s+(?:card\s+)?blocked|aadhaar\s+verification\s+pending)\b/gi,
    explanation: 'Exploits regulatory KYC mandates to deceive users into disclosing identity documents and financial credentials on rogue forms.',
  },
  {
    category: 'remote_access_trojan',
    label: 'Remote Screen-Sharing / Unofficial APK Coercion',
    severity: 'CRITICAL',
    pattern: /\b(?:install\s+(?:anydesk|teamviewer|rustdesk|quicksupport|zoho\s+assist|airdroid)|download\s+(?:the\s+)?(?:apk|support\s+app|banking\s+utility|security\s+patch)|grant\s+accessibility\s+permission|allow\s+screen\s+sharing)\b/gi,
    explanation: 'Instructs customer to install remote screen-sharing tools or rogue APKs, granting attackers complete device and SMS access.',
  },
  {
    category: 'financial_lure',
    label: 'Fraudulent Reward / Cashback / Refund Lure',
    severity: 'MEDIUM',
    pattern: /\b(?:congratulations\s+you\s+won|cashback\s+(?:credited|pending|approved)|reward\s+points?\s+(?:expired|credited|worth)|redeem\s+(?:your\s+)?(?:points|cashback|bonus)|refund\s+(?:of\s+rs\.?\s*\d+|pending\s+credit)|claim\s+(?:your\s+)?(?:reward|prize|cashback)|pre[\s-]?approved\s+instant\s+loan)\b/gi,
    explanation: 'Promises financial gain or rewards to entice the victim into clicking links and entering payment authentication details.',
  },
];

export function calculateEntropy(text) {
  if (!text) return 0;
  const freq = {};
  for (const ch of text) freq[ch] = (freq[ch] || 0) + 1;
  const len = text.length;
  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(4));
}

export function damerauLevenshteinDistance(s1, s2) {
  const len1 = s1.length;
  const len2 = s2.length;
  const dp = Array.from({ length: len1 + 1 }, () => new Array(len2 + 1).fill(0));
  for (let i = 0; i <= len1; i++) dp[i][0] = i;
  for (let j = 0; j <= len2; j++) dp[0][j] = j;
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s1[i - 1] === s2[j - 2] && s1[i - 2] === s2[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[len1][len2];
}

function splitDomain(hostname) {
  const host = (hostname || '').toLowerCase().replace(/\.+$/, '');
  if (!host || IPV4_REGEX.test(host) || host.includes(':')) {
    return { subdomain: '', domainSld: host, tld: '', registeredDomain: host };
  }
  const parts = host.split('.').filter(Boolean);
  if (parts.length < 2) {
    return { subdomain: '', domainSld: host, tld: '', registeredDomain: host };
  }
  const lastTwo = parts.slice(-2).join('.');
  const suffixParts = MULTI_PART_SUFFIXES.includes(lastTwo) && parts.length >= 3 ? 2 : 1;
  const tld = parts.slice(-suffixParts).join('.');
  const domainSld = parts[parts.length - suffixParts - 1] || '';
  const subdomain = parts.slice(0, parts.length - suffixParts - 1).join('.');
  const registeredDomain = domainSld ? `${domainSld}.${tld}` : host;
  return { subdomain, domainSld, tld, registeredDomain };
}

export function sanitizeAndParseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') throw new Error('URL must be a string');
  const url = rawUrl.trim();
  if (!url) throw new Error('URL cannot be empty');
  const target = /^https?:\/\//i.test(url) ? url : `http://${url}`;
  let parsed;
  try {
    parsed = new URL(target);
  } catch (err) {
    throw new Error(`Failed to parse URL: ${err.message}`);
  }
  const hostname = (parsed.hostname || '').toLowerCase();
  const { subdomain, domainSld, tld, registeredDomain } = splitDomain(hostname);
  return { rawUrl: url, parsed, hostname, subdomain, domainSld, tld, registeredDomain };
}

function keywordMatchesToken(keyword, text) {
  if (!keyword || !text) return false;
  const kw = keyword.toLowerCase();
  const txt = text.toLowerCase();
  if (kw.length < 4) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(txt);
  }
  return txt.includes(kw);
}

function findLureKeywords(text) {
  const lower = (text || '').toLowerCase();
  return BANKING_LURE_TERMS.filter((l) => lower.includes(l)).sort();
}

export function isOfficialDomain(domain, registry = INDIAN_BANKING_REGISTRY) {
  const d = (domain || '').toLowerCase().trim();
  return registry.some((bank) =>
    bank.official_domains.some((off) => d === off.toLowerCase() || d.endsWith(`.${off.toLowerCase()}`))
  );
}

export function extractFeaturesDict(rawUrl, registry = INDIAN_BANKING_REGISTRY) {
  const info = sanitizeAndParseUrl(rawUrl);
  const { rawUrl: url, parsed, hostname, subdomain, registeredDomain, tld } = info;
  const urlLower = url.toLowerCase();
  const path = parsed.pathname || '';
  const query = parsed.search ? parsed.search.slice(1) : '';
  const subdomainParts = subdomain ? subdomain.split('.').filter(Boolean) : [];

  let digits = 0;
  let specialChars = 0;
  const specialSet = new Set('@?=&%+~!$*,;');
  for (const ch of url) {
    if (ch >= '0' && ch <= '9') digits++;
    if (specialSet.has(ch)) specialChars++;
  }

  const hasIp = IPV4_REGEX.test(hostname) || hostname.includes(':') || hostname.startsWith('0x') || hostname.includes('.0x') ? 1 : 0;
  const hasAtSymbol = url.includes('@') ? 1 : 0;
  const hasDoubleSlashPath = path.includes('//') ? 1 : 0;
  const isHttps = urlLower.startsWith('https://') ? 1 : 0;
  const numQueryParams = parsed.searchParams ? Array.from(new Set(parsed.searchParams.keys())).length : 0;
  const isShortened = URL_SHORTENERS.has(registeredDomain) || URL_SHORTENERS.has(hostname) ? 1 : 0;
  const suspiciousKeywordCount = SUSPICIOUS_KEYWORDS.filter((kw) => urlLower.includes(kw)).length;

  let brandImpersonationKeyword = 0;
  if (registeredDomain && !isOfficialDomain(registeredDomain, registry)) {
    const untrusted = `${subdomain}.${path}`.toLowerCase();
    brandImpersonationKeyword = registry.some((b) => b.keywords.some((kw) => untrusted.includes(kw))) ? 1 : 0;
  }

  const hasPort = parsed.port && parsed.port !== '80' && parsed.port !== '443' ? 1 : 0;
  const hasSuspiciousTld = HIGH_RISK_TLDS.has(tld) ? 1 : 0;

  return {
    url_length: url.length,
    hostname_length: hostname.length,
    domain_length: registeredDomain.length,
    path_length: path.length,
    query_length: query.length,
    num_dots: (url.match(/\./g) || []).length,
    num_dots_hostname: (hostname.match(/\./g) || []).length,
    num_subdomains: subdomainParts.length,
    subdomain_length: subdomain.length,
    num_hyphens: (url.match(/-/g) || []).length,
    num_hyphens_domain: (registeredDomain.match(/-/g) || []).length,
    num_underscores: (url.match(/_/g) || []).length,
    num_digits: digits,
    digit_ratio: url.length ? Number((digits / url.length).toFixed(4)) : 0,
    num_special_chars: specialChars,
    is_https: isHttps,
    has_ip: hasIp,
    has_at_symbol: hasAtSymbol,
    has_double_slash_path: hasDoubleSlashPath,
    num_query_params: numQueryParams,
    is_shortened: isShortened,
    suspicious_keyword_count: suspiciousKeywordCount,
    brand_impersonation_keyword: brandImpersonationKeyword,
    shannon_entropy: calculateEntropy(url),
    has_port: hasPort,
    has_suspicious_tld: hasSuspiciousTld,
  };
}

export function detectBrandImpersonation(rawUrl, registry = INDIAN_BANKING_REGISTRY) {
  const { parsed, hostname, subdomain, domainSld, registeredDomain } = sanitizeAndParseUrl(rawUrl);
  const path = (parsed.pathname || '').toLowerCase();

  for (const bank of registry) {
    for (const official of bank.official_domains) {
      const offLower = official.toLowerCase();
      if (hostname === offLower || hostname.endsWith(`.${offLower}`)) {
        return {
          detected_brand: bank.brand_name,
          official_domain: bank.primary_domain,
          matched_official_domain: offLower,
          submitted_domain: registeredDomain || hostname,
          similarity_score: 1.0,
          edit_distance: 0,
          match_type: 'EXACT_OFFICIAL',
          is_official_domain: true,
          impersonation_suspected: false,
          reasons: [
            `Verified authentic banking portal: Domain matches official registered infrastructure of ${bank.brand_name} (${offLower}).`,
          ],
          all_matches: [],
        };
      }
    }
  }

  const candidates = [];
  for (const bank of registry) {
    const { brand_name: brandName, primary_domain: primaryDomain, keywords, official_domains: officialDomains } = bank;
    const officialSlds = new Set(officialDomains.map((o) => o.split('.')[0].toLowerCase()).filter((s) => s.length >= 4));

    if (subdomain) {
      for (const kw of keywords) {
        if (keywordMatchesToken(kw, subdomain)) {
          candidates.push({
            detected_brand: brandName,
            official_domain: primaryDomain,
            submitted_domain: registeredDomain || hostname,
            similarity_score: 0.95,
            edit_distance: 0,
            match_type: 'SUBDOMAIN_SPOOFING',
            is_official_domain: false,
            impersonation_suspected: true,
            reasons: [
              `Subdomain Spoofing: Brand identifier '${kw}' for ${brandName} appears in subdomain '${subdomain}' on untrusted domain '${registeredDomain}'.`,
            ],
            severity_rank: 10.0,
          });
          break;
        }
      }
    }

    if (domainSld) {
      for (const targetSld of officialSlds) {
        const dist = damerauLevenshteinDistance(domainSld, targetSld);
        const maxLen = Math.max(domainSld.length, targetSld.length);
        const ratio = maxLen ? Number((1 - dist / maxLen).toFixed(4)) : 1;
        if (dist > 0 && dist <= 2 && ratio >= 0.8) {
          candidates.push({
            detected_brand: brandName,
            official_domain: primaryDomain,
            submitted_domain: registeredDomain,
            similarity_score: ratio,
            edit_distance: dist,
            match_type: 'TYPOSQUATTING',
            is_official_domain: false,
            impersonation_suspected: true,
            reasons: [
              `Typosquatting Detected: Domain '${registeredDomain}' (${domainSld}) mimics official banking domain '${targetSld}' with Damerau-Levenshtein distance ${dist} (similarity: ${(ratio * 100).toFixed(1)}%).`,
            ],
            severity_rank: 9.5,
          });
        }
      }

      const isUnlistedCommercialTld = /\.(com|in|xyz|top|net)$/i.test(registeredDomain);
      for (const kw of keywords) {
        if (keywordMatchesToken(kw, domainSld)) {
          const lures = findLureKeywords(`${domainSld} ${path}`);
          const hasHyphen = domainSld.includes(`${kw}-`) || domainSld.includes(`-${kw}`);
          if (lures.length > 0 || hasHyphen || domainSld.length > kw.length + 3 || isUnlistedCommercialTld) {
            const lureDesc = lures.length ? ` with sensitive lure terms (${lures.slice(0, 4).join(', ')})` : '';
            const tldNote = isUnlistedCommercialTld && !lures.length && !hasHyphen
              ? ` Official domain uses '${primaryDomain}' — unlisted ${registeredDomain.split('.').pop()} domain is suspicious.`
              : '';
            candidates.push({
              detected_brand: brandName,
              official_domain: primaryDomain,
              submitted_domain: registeredDomain,
              similarity_score: 0.9,
              edit_distance: 0,
              match_type: 'SUSPICIOUS_KEYWORD_COMBO',
              is_official_domain: false,
              impersonation_suspected: true,
              reasons: [
                `Brand Keyword Abuse: Registered domain '${registeredDomain}' incorporates bank brand '${kw}'${lureDesc}.${tldNote}`,
              ],
              severity_rank: 9.0,
            });
            break;
          }
        }
      }
    }

    if (path && path !== '/') {
      for (const kw of keywords) {
        if (keywordMatchesToken(kw, path)) {
          const lures = findLureKeywords(path);
          const lureDesc = lures.length ? ` alongside authentication lures (${lures.slice(0, 3).join(', ')})` : '';
          candidates.push({
            detected_brand: brandName,
            official_domain: primaryDomain,
            submitted_domain: registeredDomain || hostname,
            similarity_score: 0.75,
            edit_distance: 0,
            match_type: 'PATH_SPOOFING',
            is_official_domain: false,
            impersonation_suspected: true,
            reasons: [
              `Path Spoofing: Target brand identifier '${kw}' (${brandName}) identified in URL path '${path}'${lureDesc} on untrusted host.`,
            ],
            severity_rank: 6.0,
          });
          break;
        }
      }
    }
  }

  if (candidates.length === 0) {
    return {
      detected_brand: null,
      official_domain: null,
      submitted_domain: registeredDomain || hostname,
      similarity_score: 0,
      edit_distance: -1,
      match_type: 'NONE',
      is_official_domain: false,
      impersonation_suspected: false,
      reasons: ['No Indian banking brand impersonation detected.'],
      all_matches: [],
    };
  }

  candidates.sort((a, b) => (b.severity_rank - a.severity_rank) || (b.similarity_score - a.similarity_score));
  const cleanedAll = candidates.map(({ severity_rank, ...rest }) => rest);
  return { ...cleanedAll[0], all_matches: cleanedAll };
}

function buildFeatureExplanation(features, score) {
  const baseValue = 0.25;
  const contributors = [];
  const push = (name, value, delta, desc) => {
    contributors.push({
      feature_name: name,
      feature_value: value,
      shap_value: Number(delta.toFixed(4)),
      abs_shap_value: Number(Math.abs(delta).toFixed(4)),
      direction: delta >= 0 ? 'increases_risk' : 'decreases_risk',
      description: desc,
    });
  };

  if (features.brand_impersonation_keyword) push('brand_impersonation_keyword', 1, 0.28, 'Banking brand keyword detected in untrusted subdomain or URL path.');
  if (features.has_ip) push('has_ip', 1, 0.26, 'Hostname is a direct IP address instead of a registered domain.');
  if (features.has_suspicious_tld) push('has_suspicious_tld', 1, 0.16, 'Domain uses a TLD frequently abused in phishing campaigns.');
  if (features.has_at_symbol) push('has_at_symbol', 1, 0.18, 'URL contains @ authority spoofing syntax.');
  if (features.is_shortened) push('is_shortened', 1, 0.14, 'URL uses a link shortener masking the true destination.');
  if (features.suspicious_keyword_count > 0) push('suspicious_keyword_count', features.suspicious_keyword_count, Math.min(0.22, features.suspicious_keyword_count * 0.07), 'Contains phishing lure terms (e.g., kyc, verify, login, otp).');
  if (features.num_hyphens_domain > 0) push('num_hyphens_domain', features.num_hyphens_domain, Math.min(0.14, features.num_hyphens_domain * 0.05), 'Hyphenated registered domain commonly used in spoofed banking portals.');
  if (features.subdomain_length > 10) push('subdomain_length', features.subdomain_length, 0.11, 'Extended subdomain length often used to disguise the apex domain.');
  if (features.digit_ratio > 0.1) push('digit_ratio', features.digit_ratio, 0.09, 'Elevated numeric character ratio indicative of generated or homoglyph hosts.');
  if (features.shannon_entropy > 4.2) push('shannon_entropy', features.shannon_entropy, 0.08, 'High character randomness in URL structure.');
  if (features.is_https) push('is_https', 1, -0.09, 'Uses HTTPS transport encryption.');
  else push('is_https', 0, 0.12, 'Unencrypted HTTP protocol increases credential interception risk.');
  if (features.num_subdomains <= 1 && !features.has_suspicious_tld) push('num_subdomains', features.num_subdomains, -0.07, 'Minimal subdomain nesting consistent with legitimate sites.');
  if (features.domain_length > 0 && features.domain_length <= 16) push('domain_length', features.domain_length, -0.05, 'Concise registered domain length.');

  const positive = contributors.filter((c) => c.shap_value > 0).sort((a, b) => b.shap_value - a.shap_value);
  const negative = contributors.filter((c) => c.shap_value < 0).sort((a, b) => a.shap_value - b.shap_value);
  return {
    base_value: baseValue,
    model_output: Number((score / 100).toFixed(4)),
    top_positive_contributors: positive.slice(0, 5),
    top_negative_contributors: negative.slice(0, 5),
    all_feature_contributions: [...contributors].sort((a, b) => b.abs_shap_value - a.abs_shap_value),
    summary: positive.length
      ? `Primary risk drivers: ${positive.slice(0, 2).map((c) => c.feature_name).join(', ')}.`
      : 'URL exhibits clean structural signals with no major risk contributors.',
  };
}

export function scanUrlFull(rawUrl, registry = INDIAN_BANKING_REGISTRY) {
  const features = extractFeaturesDict(rawUrl, registry);
  const brandAnalysis = detectBrandImpersonation(rawUrl, registry);

  // Heuristic risk score approximating the 26-feature Random Forest model
  let rawScore = 8;
  if (features.has_ip) rawScore += 62;
  if (features.has_at_symbol) rawScore += 50;
  if (features.has_suspicious_tld) rawScore += 28;
  if (features.is_shortened) rawScore += 26;
  if (features.brand_impersonation_keyword) rawScore += 34;
  if (features.suspicious_keyword_count > 0) rawScore += Math.min(30, features.suspicious_keyword_count * 10);
  if (features.num_hyphens_domain > 0) rawScore += Math.min(20, features.num_hyphens_domain * 8);
  if (features.num_subdomains >= 3) rawScore += 16;
  if (features.subdomain_length > 15) rawScore += 12;
  if (features.digit_ratio > 0.12) rawScore += 14;
  if (features.has_double_slash_path) rawScore += 10;
  if (features.has_port) rawScore += 12;
  if (features.shannon_entropy > 4.4) rawScore += 10;
  if (!features.is_https) rawScore += 14;
  if (features.url_length > 90) rawScore += 8;
  rawScore = Math.max(2, Math.min(99.5, rawScore));

  let calibratedScore = rawScore;
  let riskLevel = 'LOW';
  let isPhishing = false;
  let recommendation = 'SAFE_TO_PROCEED';
  let recommendationText = 'No known phishing signatures or brand impersonation patterns detected. Standard cybersecurity precautions still apply.';
  const reasons = [];

  if (brandAnalysis.is_official_domain) {
    calibratedScore = Math.min(rawScore, 5);
    riskLevel = 'LOW';
    isPhishing = false;
    recommendation = 'SAFE_TO_PROCEED';
    recommendationText = `This website is verified as official digital infrastructure of ${brandAnalysis.detected_brand}. It is safe to access and utilize for legitimate banking services.`;
    reasons.push(`Zero-Trust Verified: Matches authenticated canonical domain for ${brandAnalysis.detected_brand} (${brandAnalysis.official_domain}).`);
    reasons.push('Registered domain is cataloged in the Reserve Bank of India / Indian Banking Registry.');
  } else if (brandAnalysis.impersonation_suspected) {
    isPhishing = true;
    if (['TYPOSQUATTING', 'SUBDOMAIN_SPOOFING', 'SUSPICIOUS_KEYWORD_COMBO'].includes(brandAnalysis.match_type)) {
      calibratedScore = Math.max(rawScore, 92);
      riskLevel = 'CRITICAL';
      recommendation = 'BLOCK_AND_REPORT';
      recommendationText = `CRITICAL WARNING: This page appears to be a fraudulent clone impersonating ${brandAnalysis.detected_brand}. DO NOT submit login credentials, netbanking passwords, OTPs, ATM PINs, PAN, or Aadhaar numbers. Immediately close this tab and report to cybercrime.gov.in or helpline 1930.`;
      reasons.push(...brandAnalysis.reasons);
      reasons.push(`Severe Brand Impersonation: Untrusted domain spoofing ${brandAnalysis.detected_brand} via ${brandAnalysis.match_type}.`);
    } else {
      calibratedScore = Math.max(rawScore, 78);
      riskLevel = 'HIGH';
      recommendation = 'DO_NOT_ENTER_CREDENTIALS';
      recommendationText = `HIGH RISK: Bank brand '${brandAnalysis.detected_brand}' detected in URL path on an untrusted external server. Do not authenticate or enter financial information on this domain.`;
      reasons.push(...brandAnalysis.reasons);
    }
  } else if (features.has_ip === 1) {
    calibratedScore = Math.max(rawScore, 85);
    riskLevel = 'CRITICAL';
    isPhishing = true;
    recommendation = 'BLOCK_AND_REPORT';
    recommendationText = 'CRITICAL RISK: Destination utilizes a direct numerical IP address instead of a domain name. Legitimate financial institutions never conduct public retail banking from raw IP addresses.';
    reasons.push('Direct IP address in URL hostname: typical of fast-flux phishing hosts.');
  } else if (features.has_at_symbol === 1) {
    calibratedScore = Math.max(rawScore, 78);
    riskLevel = 'HIGH';
    isPhishing = true;
    recommendation = 'DO_NOT_ENTER_CREDENTIALS';
    recommendationText = "HIGH RISK: URL contains '@' character syntax used to mislead browser URL bars.";
    reasons.push("Authentication syntax '@' in URL used for user authority spoofing.");
  } else {
    if (features.has_suspicious_tld === 1 && calibratedScore >= 35) {
      calibratedScore = Math.min(100, calibratedScore + 12);
      reasons.push('Utilizes a high-risk TLD disproportionately associated with abuse.');
    }
    if (calibratedScore < 30) {
      riskLevel = 'LOW';
      recommendation = 'SAFE_TO_PROCEED';
      reasons.push(`Classified as low risk (${calibratedScore.toFixed(1)}%) by static heuristic engine.`);
    } else if (calibratedScore < 60) {
      riskLevel = 'MEDIUM';
      recommendation = 'PROCEED_WITH_CAUTION';
      recommendationText = 'Moderate anomaly signals detected in URL structure. Exercise caution before proceeding.';
      reasons.push(`Elevated lexical or structural features detected (risk score ${calibratedScore.toFixed(1)}%).`);
    } else if (calibratedScore < 80) {
      riskLevel = 'HIGH';
      isPhishing = true;
      recommendation = 'DO_NOT_ENTER_CREDENTIALS';
      recommendationText = 'High probability of malicious intent. Refrain from entering passwords or sensitive personal data.';
      reasons.push(`Elevated phishing probability (${calibratedScore.toFixed(1)}%).`);
    } else {
      riskLevel = 'CRITICAL';
      isPhishing = true;
      recommendation = 'BLOCK_AND_REPORT';
      recommendationText = 'Severe phishing characteristics detected across multiple features. Block and do not visit.';
      reasons.push(`Critical phishing probability (${calibratedScore.toFixed(1)}%) across structural features.`);
    }
  }

  const shapExplanation = buildFeatureExplanation(features, calibratedScore);
  const topDrivers = shapExplanation.top_positive_contributors
    .slice(0, 2)
    .filter((c) => c.shap_value > 0.02)
    .map((c) => `${c.feature_name} (+${c.shap_value.toFixed(2)})`);
  if (topDrivers.length) reasons.push(`Key risk drivers: ${topDrivers.join(', ')}.`);

  const rounded = Number(calibratedScore.toFixed(2));
  return {
    url: rawUrl.trim(),
    is_phishing: isPhishing,
    risk_score: rounded,
    risk_level: riskLevel,
    probabilities: {
      legitimate: Number((1 - rounded / 100).toFixed(4)),
      phishing: Number((rounded / 100).toFixed(4)),
    },
    brand_impersonation_flag: Boolean(brandAnalysis.impersonation_suspected),
    features,
    model_version: '1.0.0-node-heuristic',
    analyzed_at: new Date().toISOString(),
    brand_analysis: brandAnalysis,
    shap_explanation: shapExplanation,
    risk_assessment: {
      risk_score: rounded,
      risk_level: riskLevel,
      is_phishing: isPhishing,
      recommendation,
      recommendation_text: recommendationText,
      reasons,
      factors: {
        raw_ml_risk_score: Number(rawScore.toFixed(2)),
        calibrated_risk_score: rounded,
        is_official_bank_domain: brandAnalysis.is_official_domain,
        brand_impersonation_suspected: brandAnalysis.impersonation_suspected,
        detected_brand: brandAnalysis.detected_brand,
        match_type: brandAnalysis.match_type,
        structural_red_flags: {
          has_ip: Boolean(features.has_ip),
          has_at_symbol: Boolean(features.has_at_symbol),
          has_suspicious_tld: Boolean(features.has_suspicious_tld),
          is_shortened: Boolean(features.is_shortened),
        },
      },
      language: 'en',
    },
  };
}

export function extractUrlsFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const found = [];
  const seen = new Set();
  for (const regex of [URL_EXTRACT_REGEX, SHORTENER_EXTRACT_REGEX]) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(rawText)) !== null) {
      const cleaned = m[0].trim().replace(/[.,;!?:'")\]}]+$/, '');
      if (cleaned && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        found.push(cleaned);
      }
    }
  }
  return found.map((u) => (/^https?:\/\//i.test(u) ? u : `http://${u}`));
}

export function analyzeSocialEngineeringIndicators(text) {
  if (!text || !text.trim()) return [];
  const advisories = [];
  for (const rule of INDICATOR_RULES) {
    if (rule.category === 'safety_advisory') {
      rule.pattern.lastIndex = 0;
      let m;
      while ((m = rule.pattern.exec(text)) !== null) advisories.push(m[0].trim().toLowerCase());
    }
  }
  const results = [];
  const seen = new Set();
  for (const rule of INDICATOR_RULES) {
    rule.pattern.lastIndex = 0;
    let m;
    while ((m = rule.pattern.exec(text)) !== null) {
      const snippet = m[0].trim();
      if (
        ['otp_interception', 'credential_harvesting'].includes(rule.category) &&
        advisories.some((a) => a.includes(snippet.toLowerCase()) || snippet.toLowerCase().includes(a))
      ) {
        continue;
      }
      const key = `${rule.category}::${snippet.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          category: rule.category,
          label: rule.label,
          matched_text: snippet,
          severity: rule.severity,
          explanation: rule.explanation,
        });
      }
    }
  }
  return results;
}

export function scanSmsComprehensive(rawMessage, registry = INDIAN_BANKING_REGISTRY) {
  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    throw new Error('SMS message text cannot be empty.');
  }
  const message = rawMessage.trim();
  const lower = message.toLowerCase();
  const extractedUrls = extractUrlsFromText(message);
  const cleanedText = message
    .replace(URL_EXTRACT_REGEX, ' <URL> ')
    .replace(SHORTENER_EXTRACT_REGEX, ' <URL> ')
    .replace(/\s+/g, ' ')
    .trim();

  const keywordsDetected = HIGH_SIGNAL_SMISHING_KEYWORDS.filter((kw) =>
    new RegExp(`(^|[^a-z0-9])${kw}([^a-z0-9]|$)`, 'i').test(lower)
  );
  const indicators = analyzeSocialEngineeringIndicators(message);
  const isAdvisory = indicators.some((i) => i.category === 'safety_advisory');
  const hasMaliciousIndicator = indicators.some((i) => ['CRITICAL', 'HIGH'].includes(i.severity));

  let smsScore = 6;
  smsScore += Math.min(48, keywordsDetected.length * 8);
  if (extractedUrls.length > 0) smsScore += 18;
  for (const ind of indicators) {
    if (ind.severity === 'CRITICAL') smsScore += 32;
    else if (ind.severity === 'HIGH') smsScore += 22;
    else if (ind.severity === 'MEDIUM') smsScore += 12;
  }
  if (isAdvisory && !hasMaliciousIndicator && extractedUrls.length === 0) {
    smsScore = Math.min(smsScore, 14);
  }
  smsScore = Math.max(2, Math.min(98, smsScore));

  const smsRiskLevel = smsScore < 30 ? 'LOW' : smsScore < 60 ? 'MEDIUM' : smsScore < 80 ? 'HIGH' : 'CRITICAL';
  const urlScanResults = [];
  let maxUrlScore = 0;
  let targetBrand = null;
  let hasCriticalUrl = false;
  let hasHighUrl = false;
  let anyImpersonating = false;

  for (const url of extractedUrls) {
    try {
      const scan = scanUrlFull(url, registry);
      urlScanResults.push(scan);
      if (scan.risk_score > maxUrlScore) maxUrlScore = scan.risk_score;
      if (scan.risk_level === 'CRITICAL') hasCriticalUrl = true;
      if (scan.risk_level === 'HIGH') hasHighUrl = true;
      if (scan.brand_analysis?.impersonation_suspected) {
        anyImpersonating = true;
        targetBrand = targetBrand || scan.brand_analysis.detected_brand;
      }
    } catch {
      // Ignore unparseable URL token
    }
  }

  let compositeScore = extractedUrls.length > 0 ? Math.max(smsScore, maxUrlScore * 0.85 + smsScore * 0.15) : smsScore;
  if (anyImpersonating) compositeScore = Math.max(compositeScore, 92);
  if (hasCriticalUrl) compositeScore = Math.max(compositeScore, 88);
  else if (hasHighUrl) compositeScore = Math.max(compositeScore, 74);
  compositeScore = Number(Math.min(100, compositeScore).toFixed(2));

  const compositeLevel = compositeScore < 30 ? 'LOW' : compositeScore < 60 ? 'MEDIUM' : compositeScore < 80 ? 'HIGH' : 'CRITICAL';
  const isSmishing = compositeScore >= 55 || anyImpersonating || hasCriticalUrl;
  const reasons = [];
  if (anyImpersonating && targetBrand) reasons.push(`Embedded URL attempts to impersonate ${targetBrand}.`);
  for (const ind of indicators) reasons.push(`${ind.label}: "${ind.matched_text}"`);
  if (extractedUrls.length > 0) reasons.push(`Extracted and analyzed ${extractedUrls.length} embedded link(s).`);
  if (keywordsDetected.length > 0) reasons.push(`Detected ${keywordsDetected.length} high-signal smishing keyword(s): ${keywordsDetected.slice(0, 5).join(', ')}.`);
  if (reasons.length === 0) reasons.push('No coercive urgency, credential theft demands, or malicious URLs detected.');

  let recommendation = 'SAFE_TO_PROCEED';
  let recommendationText = 'Message appears informational or benign. Continue verifying sender IDs for financial alerts.';
  if (compositeLevel === 'CRITICAL') {
    recommendation = 'BLOCK_AND_REPORT';
    recommendationText = 'CRITICAL SMISHING ALERT: Do not click links or share OTPs/PINs. Block sender and report at cybercrime.gov.in (1930).';
  } else if (compositeLevel === 'HIGH') {
    recommendation = 'DO_NOT_ENTER_CREDENTIALS';
    recommendationText = 'HIGH RISK: Strong social engineering or suspicious link indicators detected. Verify directly via your bank’s official app.';
  } else if (compositeLevel === 'MEDIUM') {
    recommendation = 'PROCEED_WITH_CAUTION';
    recommendationText = 'Exercise caution. Avoid entering sensitive banking details via links received over SMS.';
  }

  return {
    message,
    is_smishing: isSmishing,
    composite_risk_score: compositeScore,
    composite_risk_level: compositeLevel,
    recommendation,
    recommendation_text: recommendationText,
    sms_text_analysis: {
      raw_message: message,
      cleaned_text: cleanedText,
      is_smishing: smsScore >= 50,
      sms_risk_score: Number(smsScore.toFixed(2)),
      sms_risk_level: smsRiskLevel,
      probabilities: {
        legitimate: Number((1 - smsScore / 100).toFixed(4)),
        phishing: Number((smsScore / 100).toFixed(4)),
      },
      keywords_detected: keywordsDetected,
      model_version: '1.0.0-node-heuristic',
    },
    extracted_urls: extractedUrls,
    url_count: extractedUrls.length,
    url_scan_results: urlScanResults,
    target_brand: targetBrand,
    reasons,
    analyzed_at: new Date().toISOString(),
    language: 'en',
  };
}

export function validateAndInspectImage(buffer) {
  if (!buffer || buffer.length < 12) {
    throw new Error('Empty or truncated image file.');
  }
  const pngSig = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpgSig = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const webpSig = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (pngSig) {
    const width = buffer.length >= 24 ? buffer.readUInt32BE(16) : 0;
    const height = buffer.length >= 24 ? buffer.readUInt32BE(20) : 0;
    return { format: 'PNG', width, height, channels: 4 };
  }
  if (jpgSig) {
    let width = 0;
    let height = 0;
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const len = buffer.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + len;
    }
    return { format: 'JPEG', width, height, channels: 3 };
  }
  if (webpSig) {
    return { format: 'WEBP', width: 0, height: 0, channels: 3 };
  }
  throw new Error('Unsupported or invalid image signature. Only PNG, JPEG, and WEBP are accepted.');
}

export function defangUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return url
    .replace(/http:\/\//gi, 'hxxp://')
    .replace(/https:\/\//gi, 'hxxps://')
    .replace(/ftp:\/\//gi, 'fxp://')
    .replace(/\./g, '[.]');
}

function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildMinimalPdfBuffer(lines) {
  const safeLines = lines.slice(0, 42).map(escapePdfText);
  const streamBody = [
    'BT',
    '/F1 11 Tf',
    '42 750 Td',
    '15 TL',
    ...safeLines.map((line, i) => (i === 0 ? `(${line}) Tj` : `T* (${line}) Tj`)),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(streamBody, 'utf8')} >> stream\n${streamBody}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
