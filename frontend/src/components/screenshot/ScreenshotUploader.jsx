import React, { useState, useRef, useCallback, useEffect } from 'react';
import { apiService } from '../../services/api';
import { extractTextInBrowser } from '../../utils/clientOcr';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  UploadCloud,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileCheck,
  RefreshCw,
  Trash2,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  ShieldCheck,
  ShieldAlert,
  Eye,
  EyeOff,
  Info,
  Lock,
  Sliders,
  Layers,
  ArrowRight,
  RotateCcw,
  FileText,
  Binary,
  Code2,
  Cpu,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  AlertOctagon,
  HelpCircle,
  CheckCircle,
  Radio,
  FileSearch,
  KeyRound,
  PhoneCall,
  LifeBuoy,
  Download,
  X
} from 'lucide-react';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Defensive URL defanging helper:
 * Replaces 'http://' with 'hxxp://', 'https://' with 'hxxps://', and '.' with '[.]'
 * Prevents accidental clicking or unwanted auto-linking in chat / email / incident tickets.
 */
function defangUrlString(url) {
  if (!url) return '';
  return url
    .replace(/^https:\/\//i, 'hxxps://')
    .replace(/^http:\/\//i, 'hxxp://')
    .replace(/\./g, '[.]');
}

/**
 * Robust clipboard copy helper with fallback for iframe or insecure context
 */
async function copyTextToClipboard(text) {
  if (!text) return false;
  if (navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      console.warn('navigator.clipboard.writeText failed, falling back to execCommand:', e);
    }
  }
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    textArea.style.top = '-9999px';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Clipboard copy completely failed:', err);
    return false;
  }
}

export default function ScreenshotUploader({ onScanComplete, user = null }) {
  const { t, localizeVerdict, localizeReason, localizeDirective, localizeRecommendation } = useTranslation();

  const callWithAuthRetry = useCallback(async (requestFn) => {
    if (!user || typeof user.getIdToken !== 'function') {
      throw new Error('Please sign in with Google to use the Screenshot Threat Scanner.');
    }
    const token = await user.getIdToken();
    if (!token) {
      throw new Error('Your sign-in session could not be verified. Please sign in again.');
    }
    try {
      return await requestFn(token);
    } catch (err) {
      if (err?.response?.status === 401) {
        const refreshedToken = await user.getIdToken(true);
        if (refreshedToken && refreshedToken !== token) {
          return await requestFn(refreshedToken);
        }
      }
      throw err;
    }
  }, [user]);

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [imageDimensions, setImageDimensions] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExtractingOcr, setIsExtractingOcr] = useState(false);
  const [isAnalyzingThreats, setIsAnalyzingThreats] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingStatusText, setProcessingStatusText] = useState('');
  const [elapsedTime, setElapsedTime] = useState(0);

  // Results
  const [resultMetadata, setResultMetadata] = useState(null);
  const [ocrResult, setOcrResult] = useState(null);
  const [threatReport, setThreatReport] = useState(null);

  // Errors & Feedback
  const [error, setError] = useState(null);
  const [ocrError, setOcrError] = useState(null);
  const [threatError, setThreatError] = useState(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedOcrText, setCopiedOcrText] = useState(false);
  const [copiedUrlIndex, setCopiedUrlIndex] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  // UI Views & Toggles
  const [activeTab, setActiveTab] = useState('threats'); // 'threats' | 'urls' | 'brands' | 'indicators' | 'ocr'
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [defangUrls, setDefangUrls] = useState(true);

  const fileInputRef = useRef(null);
  const tabsListRef = useRef(null);

  // Timer for honest processing elapsed time
  useEffect(() => {
    let timer = null;
    if (isAnalyzingThreats || isExtractingOcr || isProcessing) {
      setElapsedTime(0);
      timer = setInterval(() => {
        setElapsedTime((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(timer);
    }
    return () => clearInterval(timer);
  }, [isAnalyzingThreats, isExtractingOcr, isProcessing]);

  // Toast auto-dismissal
  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Keyboard escape for lightbox
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isLightboxOpen) {
        setIsLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen]);

  // Client-side file validation
  const validateFile = (file) => {
    if (!file) return 'No file selected.';

    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return `Unsupported file format '${ext}'. Allowed formats: PNG, JPG, JPEG, and WEBP.`;
    }

    if (file.type && !ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      return `Invalid MIME type '${file.type}'. Allowed MIME types: image/png, image/jpeg, image/webp.`;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5.0 MB maximum limit.`;
    }

    if (file.size === 0) {
      return 'The selected file is empty (0 bytes).';
    }

    return null;
  };

  const handleFileSelect = (file) => {
    setError(null);
    setOcrError(null);
    setThreatError(null);
    setResultMetadata(null);
    setOcrResult(null);
    setThreatReport(null);
    setUploadProgress(0);

    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);

    // Read natural dimensions
    const img = new Image();
    img.onload = () => {
      setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = objectUrl;
  };

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      handleFileSelect(file);
    }
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleReset = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setImageDimensions(null);
    setResultMetadata(null);
    setOcrResult(null);
    setThreatReport(null);
    setError(null);
    setOcrError(null);
    setThreatError(null);
    setUploadProgress(0);
    setProcessingStatusText('');
    setElapsedTime(0);
    setIsLightboxOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Phase 5A: Safe Ingestion & Normalization Only
  const handleUploadAndProcess = async () => {
    if (!selectedFile) {
      setError('Please select an image file to process.');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setUploadProgress(15);
    setProcessingStatusText('Validating image signature and normalizing dimensions in memory...');

    try {
      const data = await callWithAuthRetry((idToken) =>
        apiService.uploadScreenshot(selectedFile, (percent) => {
          setUploadProgress(percent);
        }, idToken)
      );
      setResultMetadata(data);
      setToastMessage('Image ingestion & security validation completed.');
    } catch (err) {
      console.error('Screenshot upload error:', err);
      if (err.response && err.response.data && err.response.data.detail) {
        setError(err.response.data.detail);
      } else {
        setError(err.message || 'Failed to process screenshot on backend server.');
      }
    } finally {
      setIsProcessing(false);
      setProcessingStatusText('');
    }
  };

  const formatOcrProgressStatus = ({ status, progress }) => {
    const pct = Math.round(Math.max(0, Math.min(1, progress || 0)) * 100);
    if (status === 'recognizing text') {
      return `Reading text locally in your browser... ${pct}%`;
    }
    if (status === 'loading language traineddata') {
      return `Loading English OCR language data... ${pct}%`;
    }
    if (status === 'loading tesseract core') {
      return 'Preparing local OCR engine...';
    }
    return 'Reading text locally in your browser...';
  };

  // Phase 5B: Client-Side Tesseract.js Text Extraction Only (keeps image in browser memory)
  const handleExtractOcr = async () => {
    if (!selectedFile) {
      setError('Please select an image file to extract text from.');
      return;
    }

    setIsExtractingOcr(true);
    setOcrError(null);
    setUploadProgress(10);
    setProcessingStatusText('Preparing local OCR engine in your browser...');

    try {
      const ocrData = await extractTextInBrowser(selectedFile, {
        imageDimensions,
        onProgress: (info) => {
          const pct = Math.round(Math.max(0, Math.min(1, info.progress || 0)) * 100);
          setUploadProgress(Math.max(10, pct));
          setProcessingStatusText(formatOcrProgressStatus(info));
        },
      });
      setOcrResult(ocrData);
      setToastMessage(`Text extraction complete: ${ocrData.text_block_count || 0} text blocks found.`);
    } catch (err) {
      console.error('Client OCR extraction error:', err);
      setOcrError(err?.message || 'Could not extract text from this screenshot in your browser.');
    } finally {
      setIsExtractingOcr(false);
      setProcessingStatusText('');
    }
  };

  // Phase 5C & 5E: Client-Side OCR + Lightweight Backend Threat Intelligence Analysis
  const handleAnalyzeThreats = async () => {
    if (!selectedFile) {
      setThreatError('Please select a screenshot image to analyze.');
      return;
    }

    setIsAnalyzingThreats(true);
    setThreatError(null);
    setUploadProgress(5);
    setProcessingStatusText('Reading text locally in your browser...');

    try {
      const ocrData = await extractTextInBrowser(selectedFile, {
        imageDimensions,
        onProgress: (info) => {
          const scaled = info.status === 'recognizing text'
            ? 20 + Math.round((info.progress || 0) * 55)
            : 5 + Math.round((info.progress || 0) * 15);
          setUploadProgress(Math.min(75, scaled));
          setProcessingStatusText(formatOcrProgressStatus(info));
        },
      });

      setUploadProgress(85);
      setProcessingStatusText('Analyzing extracted text against phishing rules and 127 RBI-listed banks...');

      const report = await callWithAuthRetry((idToken) =>
        apiService.analyzeScreenshotText({
          filename: selectedFile.name || 'screenshot.png',
          extracted_text: ocrData.extracted_text,
          text_blocks: ocrData.text_blocks,
          detected_format: ocrData.detected_format,
          image_width: ocrData.image_width,
          image_height: ocrData.image_height,
          ocr_engine: ocrData.ocr_engine,
          ocr_processing_time_ms: ocrData.processing_time_ms,
        }, { idToken })
      );

      setUploadProgress(100);
      setThreatReport(report);
      setActiveTab('threats');
      if (report.ocr_summary) {
        setOcrResult({
          ...report.ocr_summary,
          text_blocks: ocrData.text_blocks || [],
          processing_time_ms: report.processing_time_ms,
        });
      }
      setToastMessage(`Analysis finished in ${(report.processing_time_ms / 1000).toFixed(2)}s.`);
      if (onScanComplete) {
        onScanComplete();
      }
    } catch (err) {
      console.error('Screenshot threat analysis error:', err);
      if (err.response && err.response.data && err.response.data.detail) {
        const detail = err.response.data.detail;
        setThreatError(typeof detail === 'object' ? (detail.message || JSON.stringify(detail)) : detail);
      } else {
        setThreatError(err.message || 'Screenshot threat analysis failed. Verify backend services are active.');
      }
    } finally {
      setIsAnalyzingThreats(false);
      setProcessingStatusText('');
    }
  };

  // Robust Report Exporter with Full Context
  const handleCopyReport = async () => {
    if (!threatReport) return;
    const assessment = threatReport.screenshot_assessment || {};
    const riskScoreText =
      assessment.risk_score !== null && assessment.risk_score !== undefined
        ? `${assessment.risk_score}%`
        : 'N/A (Insufficient Typography / No Evidence)';

    const reportText = `================================================================================
PHISHSHIELD — SCREENSHOT THREAT REPORT
================================================================================
Target Image File : ${threatReport.filename}
Session ID        : ${threatReport.upload_id}
Analysis Timestamp: ${threatReport.analyzed_at}
Pipeline Runtime  : ${threatReport.processing_time_ms} ms

--------------------------------------------------------------------------------
1. EXECUTIVE THREAT ASSESSMENT
--------------------------------------------------------------------------------
Verdict           : ${assessment.risk_level || 'UNKNOWN'}
Calibrated Score  : ${riskScoreText}
Engine Confidence : ${assessment.confidence || 'unspecified'}
Assessment Summary:
${assessment.summary || 'No summary available.'}

Key Threat Factors:
${assessment.key_threat_factors && assessment.key_threat_factors.length > 0
        ? assessment.key_threat_factors.map((f) => `  * ${f}`).join('\n')
        : '  * No critical threat factors identified.'
      }

--------------------------------------------------------------------------------
2. EXTRACTED URL CANDIDATES (${threatReport.extracted_urls?.length || 0} DETECTED)
--------------------------------------------------------------------------------
${threatReport.extracted_urls && threatReport.extracted_urls.length > 0
        ? threatReport.extracted_urls
          .map((u, i) => {
            const scan = u.url_scan_result;
            return `[URL Candidate #${i + 1}]
  Normalized URL : ${defangUrlString(u.normalized_url)} (Defanged)
  Raw URL Value  : ${u.normalized_url}
  Raw OCR Text   : "${u.original_text}"
  Reconstruction : ${u.reconstruction_status}
  OCR Confidence : ${Math.round((u.ocr_confidence || 0) * 100)}%
  Model Verdict  : ${scan?.risk_level || 'UNSCANNED'} (${scan?.risk_score !== undefined ? scan.risk_score + '%' : 'N/A'})
  Phishing State : ${scan?.is_phishing ? 'PHISHING CONFIRMED' : 'LEGITIMATE / UNCONFIRMED'}`;
          })
          .join('\n\n')
        : '  * No URL candidates were extracted from image typography.'
      }

--------------------------------------------------------------------------------
3. INDIAN BANKING REGISTRY CROSS-REFERENCING (${threatReport.bank_brand_evidence?.length || 0} MATCHES)
--------------------------------------------------------------------------------
${threatReport.bank_brand_evidence && threatReport.bank_brand_evidence.length > 0
        ? threatReport.bank_brand_evidence
          .map((b) => {
            return `[Brand: ${b.brand_name}]
  Source Detection  : ${b.detection_source}
  Official Domain   : ${b.is_official_match ? 'MATCHED OFFICIAL DOMAIN' : 'NOT OFFICIAL DOMAIN'}
  Domain Mismatch   : ${b.domain_mismatch_detected ? 'CRITICAL MISMATCH DETECTED' : 'None detected'}
  Mismatch Details  : ${b.mismatch_details || 'N/A'}
  Registered Domains: ${(b.official_domains || []).join(', ')}`;
          })
          .join('\n\n')
        : '  * No registered Indian banking brand keywords were identified.'
      }

--------------------------------------------------------------------------------
4. SOCIAL ENGINEERING & COERCION PATTERNS (${threatReport.social_engineering_indicators?.length || 0} SIGNALS)
--------------------------------------------------------------------------------
${threatReport.social_engineering_indicators && threatReport.social_engineering_indicators.length > 0
        ? threatReport.social_engineering_indicators
          .map((ind) => `  * [${ind.severity}] ${ind.label} (${ind.category}): "${ind.matched_text}" -> ${ind.explanation}`)
          .join('\n')
        : '  * No psychological coercion, urgency, or credential harvesting patterns detected.'
      }

--------------------------------------------------------------------------------
5. DEFENSIVE RECOMMENDATIONS & INCIDENT RESPONSE
--------------------------------------------------------------------------------
${threatReport.recommendations && threatReport.recommendations.length > 0
        ? threatReport.recommendations.map((r) => `  * ${r}`).join('\n')
        : '  * Standard caution advised: verify links before sharing information.'
      }
${assessment.risk_level === 'CRITICAL' || assessment.risk_level === 'HIGH'
        ? `
INCIDENT RESPONSE PROTOCOL:
  * National Cybercrime Helpline: Call 1930 immediately
  * National Cybercrime Reporting Portal: https://cybercrime.gov.in
  * If credentials were submitted: Freeze debit/credit cards and netbanking via official banking helpline
  * Reset netbanking and UPI passwords from a clean, trusted device`
        : ''
      }

--------------------------------------------------------------------------------
IMPORTANT STATIC LIMITATIONS:
- Offline static analysis only: Does not establish outbound network sockets or execute remote JavaScript.
- Analysis is strictly heuristic and machine-learning based on visible typography.
================================================================================
`;

    const success = await copyTextToClipboard(reportText);
    if (success) {
      setCopiedReport(true);
      setToastMessage('Full Markdown Threat Dossier copied to clipboard.');
      setTimeout(() => setCopiedReport(false), 2000);
    } else {
      setError('Could not write to clipboard. Please check browser permissions.');
    }
  };

  const handleCopyOcrText = async () => {
    const textToCopy =
      threatReport?.ocr_summary?.extracted_text || ocrResult?.extracted_text;
    if (!textToCopy) return;
    const success = await copyTextToClipboard(textToCopy);
    if (success) {
      setCopiedOcrText(true);
      setToastMessage('Raw OCR typography stream copied to clipboard.');
      setTimeout(() => setCopiedOcrText(false), 2000);
    }
  };

  const handleCopySingleUrl = async (url, idx) => {
    const textToCopy = defangUrls ? defangUrlString(url) : url;
    const success = await copyTextToClipboard(textToCopy);
    if (success) {
      setCopiedUrlIndex(idx);
      setToastMessage(`URL ${defangUrls ? '(defanged)' : '(raw)'} copied to clipboard.`);
      setTimeout(() => setCopiedUrlIndex(null), 1500);
    }
  };

  // In-Browser Synthetic Threat Generator for Instant Demonstrations
  const handleGenerateSyntheticTest = (scenarioType) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 750;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0a0e17';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (scenarioType === 'BANK_KYC_SCAM') {
      // Top browser bar with OCR-corrupted phishing scheme
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, canvas.width, 45);
      ctx.fillStyle = '#f87171';
      ctx.font = '14px monospace';
      ctx.fillText('https:IIaxisbank-kyc-verification.top/login.htm', 40, 28);

      // Top brand header
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 45, canvas.width, 75);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('BANK KYC VERIFICATION - CUSTOMER NETBANKING PORTAL', 40, 92);

      // Urgent phishing banner
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(80, 150, 1040, 70);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('URGENT: Your Axis Bank Account will be blocked within 24 hours due to pending KYC verification!', 110, 192);

      // Mock Form Card
      ctx.fillStyle = '#131926';
      if (ctx.roundRect) {
        ctx.roundRect(350, 250, 500, 420, 10);
        ctx.fill();
      } else {
        ctx.fillRect(350, 250, 500, 420);
      }

      // Form inputs
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(390, 330, 420, 42);
      ctx.fillRect(390, 420, 420, 42);
      ctx.fillRect(390, 510, 420, 42);

      // Labels
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.fillText('User ID / NetBanking Username:', 390, 315);
      ctx.fillText('Login Password / MPIN:', 390, 405);
      ctx.fillText('Enter OTP sent to your registered mobile:', 390, 495);

      // Phishing Submit Button
      ctx.fillStyle = '#0284c7';
      if (ctx.roundRect) {
        ctx.roundRect(390, 580, 420, 48, 8);
        ctx.fill();
      } else {
        ctx.fillRect(390, 580, 420, 48);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Verify KYC & Unblock Account Immediately', 440, 610);

      // Watermark
      ctx.fillStyle = '#475569';
      ctx.font = '12px monospace';
      ctx.fillText('PhishShield Sample Phishing Simulation', 40, 720);

      canvas.toBlob((blob) => {
        const file = new File([blob], 'bank_kyc_scam_simulation.png', { type: 'image/png' });
        handleFileSelect(file);
      }, 'image/png');

    } else if (scenarioType === 'VERIFIED_BANK_PORTAL') {
      // Top browser bar with authenticated official domain
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, canvas.width, 45);
      ctx.fillStyle = '#4ade80';
      ctx.font = '14px monospace';
      ctx.fillText('https://netbanking.hdfcbank.com/netbanking/', 40, 28);

      // Official brand header
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 45, canvas.width, 75);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('HDFC Bank - Official NetBanking Portal', 40, 92);

      // Legitimate safety advisory box
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(80, 150, 1040, 60);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '15px sans-serif';
      ctx.fillText('Security Tips: Never share your OTP, password or PIN with anyone. Bank officials never ask for confidential credentials.', 110, 186);

      // Standard Login Form
      ctx.fillStyle = '#131926';
      if (ctx.roundRect) {
        ctx.roundRect(350, 240, 500, 420, 10);
        ctx.fill();
      } else {
        ctx.fillRect(350, 240, 500, 420);
      }

      // Form inputs
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(390, 340, 420, 42);
      ctx.fillRect(390, 430, 420, 42);

      // Labels
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.fillText('Customer Username:', 390, 325);
      ctx.fillText('Password:', 390, 415);

      // Login Button
      ctx.fillStyle = '#0284c7';
      if (ctx.roundRect) {
        ctx.roundRect(390, 520, 420, 48, 8);
        ctx.fill();
      } else {
        ctx.fillRect(390, 520, 420, 48);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Login to Personal NetBanking', 480, 550);

      // RBI notice
      ctx.fillStyle = '#64748b';
      ctx.font = '12px sans-serif';
      ctx.fillText('Authorized and regulated by the Reserve Bank of India.', 460, 620);

      canvas.toBlob((blob) => {
        const file = new File([blob], 'verified_bank_portal_simulation.png', { type: 'image/png' });
        handleFileSelect(file);
      }, 'image/png');

    } else {
      // Blank Canvas (No identifiable typography)
      ctx.fillStyle = '#1e293b';
      ctx.font = '16px monospace';
      ctx.fillText('Blank Screenshot Canvas (No Readable Typography)', 400, 375);

      canvas.toBlob((blob) => {
        const file = new File([blob], 'blank_canvas_simulation.png', { type: 'image/png' });
        handleFileSelect(file);
      }, 'image/png');
    }
  };

  // Keyboard navigation for tab list
  const handleTabKeyDown = (e, currentTab) => {
    const tabs = ['threats', 'urls', 'brands', 'indicators', 'ocr'];
    const currentIndex = tabs.indexOf(currentTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextTab = tabs[(currentIndex + 1) % tabs.length];
      setActiveTab(nextTab);
      const nextBtn = document.getElementById(`tab-${nextTab}`);
      if (nextBtn) nextBtn.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevTab = tabs[(currentIndex - 1 + tabs.length) % tabs.length];
      setActiveTab(prevTab);
      const prevBtn = document.getElementById(`tab-${prevTab}`);
      if (prevBtn) prevBtn.focus();
    }
  };

  // Accessible Risk Badge Component (Dual indicator: Icon + Text)
  const renderRiskBadge = (level) => {
    switch (level) {
      case 'CRITICAL':
        return (
          <span
            className="cyber-badge cyber-badge-danger"
            role="status"
            aria-label="Critical Phishing Threat"
          >
            <AlertOctagon className="w-3.5 h-3.5 text-verdict-danger shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('CRITICAL')}</span>
          </span>
        );
      case 'HIGH':
        return (
          <span
            className="cyber-badge cyber-badge-warn"
            role="status"
            aria-label="High Risk Phishing"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-verdict-warn shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('HIGH')}</span>
          </span>
        );
      case 'MEDIUM':
        return (
          <span
            className="cyber-badge cyber-badge-warn"
            role="status"
            aria-label="Medium Risk Caution"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-verdict-warn shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('MEDIUM')}</span>
          </span>
        );
      case 'LOW':
        return (
          <span
            className="cyber-badge cyber-badge-neutral"
            role="status"
            aria-label="Low Risk Informational"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('LOW')}</span>
          </span>
        );
      case 'SAFE':
        return (
          <span
            className="cyber-badge cyber-badge-safe"
            role="status"
            aria-label="Authentic Verified Portal"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-verdict-safe shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('SAFE')}</span>
          </span>
        );
      case 'INSUFFICIENT_EVIDENCE':
      default:
        return (
          <span
            className="cyber-badge cyber-badge-neutral"
            role="status"
            aria-label="Insufficient Typography / Unconfirmed"
          >
            <HelpCircle className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
            <span>{localizeVerdict('UNKNOWN')}</span>
          </span>
        );
    }
  };

  // Safe formatting for risk score: strictly prevents rendering null as 0%
  const formatRiskScore = (score) => {
    if (score === null || score === undefined) {
      return 'N/A (Insufficient Typography)';
    }
    return `${score}%`;
  };

  return (
    <div className="space-y-6">
      {/* Toast Announcement Notification (Screen reader accessible) */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 pointer-events-none"
      >
        {toastMessage && (
          <div className="bg-surface border border-line-strong text-ink-primary text-xs font-medium px-4 py-3 rounded-lg flex items-center gap-2 pointer-events-auto animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-verdict-safeText shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>

      {/* Lightbox / Fullscreen Modal */}
      {isLightboxOpen && previewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot Full Resolution Preview"
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
        >
          <div className="w-full max-w-5xl flex items-center justify-between pb-3 text-xs text-slate-200">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-slate-200" />
              <span className="font-medium">Full resolution preview ({selectedFile?.name})</span>
              {imageDimensions && (
                <span className="text-slate-400 font-mono tabular-nums">
                  {imageDimensions.width} × {imageDimensions.height} px
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition-colors"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="max-w-5xl max-h-[85vh] overflow-auto rounded-lg border border-slate-700 bg-slate-900 p-2 flex items-center justify-center">
            <img
              src={previewUrl}
              alt="High resolution screenshot target"
              className="max-h-[80vh] w-auto max-w-full object-contain rounded"
            />
          </div>
          <p className="text-xs text-slate-400 pt-3">
            Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 font-mono text-[11px]">Esc</kbd> or click close to return.
          </p>
        </div>
      )}

      {/* 1. Header & Privacy Notice */}
      <div className="cyber-card p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-heading font-bold text-ink-primary">
            Screenshot Threat Scanner
          </h2>
          <p className="text-sm text-ink-secondary">
            Upload a screenshot of a suspicious bank message, link, or webpage to check for phishing signs safely in memory.
          </p>
        </div>

        <div className="pt-3 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-ink-secondary">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-verdict-safe shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-ink-primary">Safe in-memory analysis:</strong> Screenshots are inspected without opening, visiting, or connecting to any link found inside the image.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t('screenshotScan.ocrNotice', {}, 'Text recognition reads English screenshots. Your selected language applies to verdicts, explanations, and safety guidance.')}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Upload Zone or Preview Panel */}
      <div className="cyber-card p-5 sm:p-6 space-y-5">
        {!previewUrl ? (
          <div>
            {/* Upload Drag & Drop Area */}
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              tabIndex={0}
              role="button"
              aria-label="Upload banking screenshot or phishing image"
              className={`p-8 sm:p-12 rounded-lg border-2 border-dashed transition-all cursor-pointer text-center space-y-4 focus:outline-none focus:ring-2 focus:ring-accent/20 ${isDragging
                ? 'border-accent bg-accent-subtle '
                : 'border-line hover:border-line-strong hover:bg-surface-subtle bg-surface'
                }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileSelect(e.target.files[0]);
                  }
                }}
                className="hidden"
              />

              <div className="w-14 h-14 rounded-md bg-accent-subtle border border-[var(--accent-border)] text-accent flex items-center justify-center mx-auto ">
                <UploadCloud className="w-7 h-7 text-accent" />
              </div>

              <div className="space-y-1">
                <h3 className="text-sm font-heading font-semibold text-ink-primary">
                  Drag and drop a screenshot here
                </h3>
                <p className="text-xs text-ink-secondary">
                  or <span className="text-accent font-medium hover:underline">browse files</span> from your device
                </p>
              </div>

              <p className="pt-1 text-xs text-ink-muted">
                PNG, JPG, JPEG, or WEBP · Max 5.0 MB · Up to 4096 × 4096 px
              </p>
            </div>

            {/* Sample Screenshot Tests */}
            <div className="mt-5 pt-4 border-t border-line">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-ink-secondary">
                  Or try a sample screenshot
                </span>
                <span className="text-xs text-ink-muted">Generated locally in your browser</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleGenerateSyntheticTest('BANK_KYC_SCAM')}
                  className="p-3.5 rounded-lg bg-surface-subtle border border-line hover:border-verdict-dangerBorder hover:bg-verdict-dangerBg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="text-xs font-semibold text-verdict-dangerText flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-verdict-danger shrink-0" />
                    <span>Fake bank KYC screen</span>
                  </span>
                  <span className="text-xs text-ink-muted mt-1 block">
                    Lookalike .top link with urgent OTP prompt
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleGenerateSyntheticTest('VERIFIED_BANK_PORTAL')}
                  className="p-3.5 rounded-lg bg-surface-subtle border border-line hover:border-verdict-safeBorder hover:bg-verdict-safeBg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="text-xs font-semibold text-verdict-safeText flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 text-verdict-safe shrink-0" />
                    <span>Official bank login screen</span>
                  </span>
                  <span className="text-xs text-ink-muted mt-1 block">
                    Verified banking domain with safety notice
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleGenerateSyntheticTest('BLANK')}
                  className="p-3.5 rounded-lg bg-surface-subtle border border-line hover:border-line-strong hover:bg-surface-muted text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                    <span>Blank image</span>
                  </span>
                  <span className="text-xs text-ink-muted mt-1 block">
                    Checks handling when no readable text is found
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Image Preview & Interactive Analysis Controls */
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
              <div className="flex items-center space-x-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-accent shrink-0" />
                <span className="text-sm font-heading font-semibold text-ink-primary shrink-0">
                  Selected screenshot
                </span>
                <span className="text-xs font-mono text-ink-muted truncate" title={selectedFile?.name}>
                  {selectedFile?.name}
                </span>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="cyber-btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
                  title="Expand to full resolution"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Full size</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isProcessing || isExtractingOcr || isAnalyzingThreats}
                  className="cyber-btn-secondary text-xs px-2.5 py-1.5 hover:text-verdict-dangerText flex items-center gap-1.5"
                  title="Remove image and select another"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Replace</span>
                </button>
              </div>
            </div>

            {/* Preview Box & Analysis Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div
                className="lg:col-span-2 rounded-lg overflow-hidden bg-surface-subtle border border-line relative group flex items-center justify-center p-2 min-h-[260px] max-h-[380px] cursor-pointer"
                onClick={() => setIsLightboxOpen(true)}
                title="Click to view full resolution"
              >
                <img
                  src={previewUrl}
                  alt="Target screenshot for threat analysis"
                  className="max-h-[360px] w-auto max-w-full object-contain rounded-lg"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                  <span className="px-3 py-1.5 rounded-lg bg-surface/95 border border-line-strong text-ink-primary text-xs font-mono flex items-center gap-1.5">
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Click to Zoom</span>
                  </span>
                </div>
              </div>

              {/* Action & Metadata Box */}
              <div className="p-4 rounded-lg bg-surface-subtle border border-line flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <span className="text-xs font-semibold text-ink-primary block border-b border-line pb-2">
                    File details
                  </span>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>File</span>
                      <span className="text-ink-primary font-mono font-medium truncate max-w-[160px]" title={selectedFile?.name}>
                        {selectedFile?.name}
                      </span>
                    </div>

                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>Size</span>
                      <span className="text-ink-primary font-mono tabular-nums font-medium">
                        {(selectedFile?.size / 1024).toFixed(1)} KB
                      </span>
                    </div>

                    {imageDimensions && (
                      <div className="flex justify-between gap-2 text-ink-muted">
                        <span>Dimensions</span>
                        <span className="text-ink-primary font-mono tabular-nums font-medium">
                          {imageDimensions.width} × {imageDimensions.height} px
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>Format</span>
                      <span className="text-verdict-safeText font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified image</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Main Action Buttons */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleAnalyzeThreats}
                    disabled={isProcessing || isExtractingOcr || isAnalyzingThreats}
                    className="cyber-btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
                  >
                    {isAnalyzingThreats ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-white" />
                        <span>Analyzing screenshot...</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-4 h-4" />
                        <span>Scan screenshot</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleExtractOcr}
                      disabled={isProcessing || isExtractingOcr || isAnalyzingThreats}
                      className="cyber-btn-secondary py-2 text-xs flex items-center justify-center gap-1.5"
                      title="Extract readable text only"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Extract text</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleUploadAndProcess}
                      disabled={isProcessing || isExtractingOcr || isAnalyzingThreats}
                      className="cyber-btn-secondary py-2 text-xs flex items-center justify-center gap-1.5"
                      title="Validate image format and dimensions"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Validate image</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Processing State */}
        {(isProcessing || isExtractingOcr || isAnalyzingThreats) && (
          <div className="p-4 sm:p-5 rounded-lg bg-surface border border-line-strong space-y-4 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-accent animate-spin" />
                <span className="text-sm font-semibold text-ink-primary">
                  Scanning screenshot
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-ink-muted">
                <span>
                  Elapsed: <span className="text-ink-primary font-mono tabular-nums font-medium">{elapsedTime}s</span>
                </span>
                <span>Typically 6–15s</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="w-full bg-surface-muted h-1.5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(8, Math.min(100, uploadProgress))}%` }}
                />
              </div>
              <p className="text-xs text-ink-secondary">
                {processingStatusText || 'Reading text locally and checking phishing signals...'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                <span className="text-ink-primary font-medium block">1. Image check</span>
                <span className="text-ink-muted">Stays in browser memory</span>
              </div>
              <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                <span className="text-ink-primary font-medium block">2. Text extraction</span>
                <span className="text-ink-muted">Local browser OCR</span>
              </div>
              <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                <span className="text-ink-primary font-medium block">3. Bank registry</span>
                <span className="text-ink-muted">Checking 127 RBI-listed banks</span>
              </div>
              <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                <span className="text-ink-primary font-medium block">4. Risk assessment</span>
                <span className="text-ink-muted">Urgency, OTP & spoof signals</span>
              </div>
            </div>
          </div>
        )}

        {/* Actionable Error Banners with Dismiss Actions */}
        {error && (
          <div className="p-3.5 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-start justify-between space-x-2.5">
            <div className="flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-verdict-dangerText mt-0.5" />
              <div>
                <span className="font-semibold block">Image validation error</span>
                <span className="opacity-95">{error}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-verdict-dangerText hover:underline font-medium text-xs shrink-0 ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {ocrError && (
          <div className="p-3.5 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-start justify-between space-x-2.5">
            <div className="flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-verdict-danger mt-0.5" />
              <div>
                <span className="font-semibold block text-verdict-dangerText">Text extraction error</span>
                <span className="opacity-95">{ocrError}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOcrError(null)}
              className="text-verdict-dangerText hover:underline font-medium text-xs shrink-0 ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {threatError && (
          <div className="p-3.5 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs text-verdict-dangerText flex items-start justify-between space-x-2.5">
            <div className="flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-verdict-danger mt-0.5" />
              <div>
                <span className="font-semibold block text-verdict-dangerText">Analysis error</span>
                <span className="opacity-95">{threatError}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setThreatError(null)}
              className="text-verdict-dangerText hover:underline font-medium text-xs shrink-0 ml-2"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* 3. Screenshot Scan Report */}
      {threatReport && (
        <div className="cyber-card p-5 sm:p-6 space-y-6 animate-fadeIn">
          {/* Top Report Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <FileSearch className="w-4 h-4 text-accent" />
                <h3 className="text-base font-heading font-semibold text-ink-primary">
                  Screenshot scan report
                </h3>
              </div>
              <span className="text-xs text-ink-muted font-mono tabular-nums block">
                Report {threatReport.upload_id} · {threatReport.analyzed_at}
              </span>
            </div>

            <div className="flex items-center self-start sm:self-auto flex-wrap gap-2">
              {renderRiskBadge(threatReport.screenshot_assessment?.risk_level)}
              <button
                type="button"
                onClick={handleCopyReport}
                className="cyber-btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
                title="Copy full text report"
              >
                {copiedReport ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-verdict-safeText" />
                    <span className="text-verdict-safeText">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy report</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(threatReport, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `phishshield-threat-report-${threatReport.upload_id || 'scan'}.json`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="cyber-btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
                title="Download JSON report"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          {/* Core Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line border border-line rounded-lg overflow-hidden">
            <div className="p-3.5 bg-surface-subtle">
              <span className="text-xs text-ink-muted block">Risk score</span>
              <span className="text-lg font-heading font-semibold tabular-nums mt-0.5 block text-ink-primary">
                {formatRiskScore(threatReport.screenshot_assessment?.risk_score)}
              </span>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-xs text-ink-muted block">Extracted URLs</span>
              <span className="text-ink-primary font-heading font-semibold tabular-nums text-lg mt-0.5 block">
                {threatReport.extracted_urls?.length || 0}
              </span>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-xs text-ink-muted block">Brand matches</span>
              <span className="text-verdict-warnText font-heading font-semibold tabular-nums text-lg mt-0.5 block">
                {threatReport.bank_brand_evidence?.length || 0}
              </span>
            </div>

            <div className="p-3.5 bg-surface-subtle">
              <span className="text-xs text-ink-muted block">Warning signals</span>
              <span className="text-verdict-dangerText font-heading font-semibold tabular-nums text-lg mt-0.5 block">
                {threatReport.social_engineering_indicators?.length || 0}
              </span>
            </div>
          </div>

          {/* Executive Summary Banner (Task 3) */}
          <div
            className={`p-4 rounded-lg border flex items-start space-x-3 text-xs  ${threatReport.screenshot_assessment?.risk_level === 'CRITICAL' || threatReport.screenshot_assessment?.risk_level === 'HIGH'
                ? 'bg-verdict-dangerBg border-verdict-dangerBorder text-verdict-dangerText'
                : threatReport.screenshot_assessment?.risk_level === 'MEDIUM' || threatReport.screenshot_assessment?.risk_level === 'SUSPICIOUS'
                  ? 'bg-verdict-warnBg border-verdict-warnBorder text-verdict-warnText'
                  : threatReport.screenshot_assessment?.risk_level === 'INSUFFICIENT_EVIDENCE' || threatReport.screenshot_assessment?.risk_level === 'LOW'
                    ? 'bg-surface-subtle border-line text-ink-secondary'
                    : 'bg-verdict-safeBg border-verdict-safeBorder text-verdict-safeText'
              }`}
          >
            {threatReport.screenshot_assessment?.risk_level === 'CRITICAL' || threatReport.screenshot_assessment?.risk_level === 'HIGH' ? (
              <AlertOctagon className="w-5 h-5 shrink-0 mt-0.5 text-verdict-danger" />
            ) : threatReport.screenshot_assessment?.risk_level === 'MEDIUM' || threatReport.screenshot_assessment?.risk_level === 'SUSPICIOUS' ? (
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-verdict-warn" />
            ) : threatReport.screenshot_assessment?.risk_level === 'INSUFFICIENT_EVIDENCE' ? (
              <HelpCircle className="w-5 h-5 shrink-0 mt-0.5 text-ink-primary" />
            ) : (
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-verdict-safe" />
            )}

            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm block text-ink-primary">
                  Summary
                </span>
                <span className="text-xs opacity-80">
                  Confidence: <span className="font-semibold capitalize">{threatReport.screenshot_assessment?.confidence || 'normal'}</span>
                </span>
              </div>
              <p className="leading-relaxed opacity-95 text-sm">
                {threatReport.screenshot_assessment?.summary}
              </p>

              {/* Key factors */}
              {threatReport.screenshot_assessment?.key_threat_factors?.length > 0 && (
                <div className="pt-1.5 flex flex-wrap gap-1.5">
                  {threatReport.screenshot_assessment.key_threat_factors.map((factor, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded text-xs font-medium bg-surface border border-line text-ink-primary"
                    >
                      {factor}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Actionable Incident Response Protocol Callout (Task 6) */}
          {(threatReport.screenshot_assessment?.risk_level === 'CRITICAL' ||
            threatReport.screenshot_assessment?.risk_level === 'HIGH' ||
            threatReport.social_engineering_indicators?.some(
              (i) => i.category === 'credential_harvesting' || i.category === 'otp_interception'
            )) && (
              <div className="p-4 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder text-xs space-y-3">
                <div className="flex items-center space-x-2 text-verdict-dangerText">
                  <LifeBuoy className="w-4 h-4 text-verdict-dangerText" />
                  <span className="font-semibold text-sm">
                    Immediate steps if you shared details
                  </span>
                </div>
                <p className="text-ink-secondary leading-relaxed">
                  If you entered passwords, card details, or OTPs on this screen, act right away:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-surface border border-verdict-dangerBorder space-y-1">
                    <div className="flex items-center gap-1.5 text-verdict-dangerText font-semibold">
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call 1930 helpline</span>
                    </div>
                    <p className="text-ink-muted">
                      National Cyber Financial Fraud Hotline (India).
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-surface border border-verdict-dangerBorder space-y-1">
                    <div className="flex items-center gap-1.5 text-ink-primary font-semibold">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>cybercrime.gov.in</span>
                    </div>
                    <p className="text-ink-muted">
                      File an incident report on the official Government portal.
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-surface border border-verdict-dangerBorder space-y-1">
                    <span className="text-verdict-warnText font-semibold block">Freeze cards & UPI</span>
                    <p className="text-ink-muted">
                      Contact your bank&apos;s emergency number to lock netbanking and cards.
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-surface border border-verdict-dangerBorder space-y-1">
                    <span className="text-verdict-safeText font-semibold block">Reset passwords</span>
                    <p className="text-ink-muted">
                      Update netbanking and UPI passwords from a separate, trusted device.
                    </p>
                  </div>
                </div>
              </div>
            )}

          {/* Navigation Tabs for Deep Dive Evidence */}
          <div
            ref={tabsListRef}
            role="tablist"
            aria-label="Scan report sections"
            className="flex border-b border-line gap-1 sm:gap-2 text-xs font-medium overflow-x-auto"
          >
            <button
              id="tab-threats"
              role="tab"
              aria-selected={activeTab === 'threats'}
              aria-controls="panel-threats"
              tabIndex={activeTab === 'threats' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 'threats')}
              type="button"
              onClick={() => setActiveTab('threats')}
              className={`pb-2.5 px-3 transition-colors shrink-0 border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-t ${activeTab === 'threats'
                ? 'border-accent text-accent font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
            >
              Signals ({threatReport.evidence?.length || 0})
            </button>

            <button
              id="tab-urls"
              role="tab"
              aria-selected={activeTab === 'urls'}
              aria-controls="panel-urls"
              tabIndex={activeTab === 'urls' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 'urls')}
              type="button"
              onClick={() => setActiveTab('urls')}
              className={`pb-2.5 px-3 transition-colors shrink-0 border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-t ${activeTab === 'urls'
                ? 'border-accent text-accent font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
            >
              URLs ({threatReport.extracted_urls?.length || 0})
            </button>

            <button
              id="tab-brands"
              role="tab"
              aria-selected={activeTab === 'brands'}
              aria-controls="panel-brands"
              tabIndex={activeTab === 'brands' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 'brands')}
              type="button"
              onClick={() => setActiveTab('brands')}
              className={`pb-2.5 px-3 transition-colors shrink-0 border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-t ${activeTab === 'brands'
                ? 'border-accent text-accent font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
            >
              Bank brands ({threatReport.bank_brand_evidence?.length || 0})
            </button>

            <button
              id="tab-indicators"
              role="tab"
              aria-selected={activeTab === 'indicators'}
              aria-controls="panel-indicators"
              tabIndex={activeTab === 'indicators' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 'indicators')}
              type="button"
              onClick={() => setActiveTab('indicators')}
              className={`pb-2.5 px-3 transition-colors shrink-0 border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-t ${activeTab === 'indicators'
                ? 'border-accent text-accent font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
            >
              Urgency & lures ({threatReport.social_engineering_indicators?.length || 0})
            </button>

            <button
              id="tab-ocr"
              role="tab"
              aria-selected={activeTab === 'ocr'}
              aria-controls="panel-ocr"
              tabIndex={activeTab === 'ocr' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 'ocr')}
              type="button"
              onClick={() => setActiveTab('ocr')}
              className={`pb-2.5 px-3 transition-colors shrink-0 border-b-2 -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-t ${activeTab === 'ocr'
                ? 'border-accent text-accent font-semibold'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
            >
              Extracted text ({threatReport.ocr_summary?.text_block_count || 0})
            </button>
          </div>

          {/* TAB 1: Evidence List & Recommendations */}
          {activeTab === 'threats' && (
            <div
              id="panel-threats"
              role="tabpanel"
              aria-labelledby="tab-threats"
              className="space-y-4"
            >
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-ink-primary block">
                  Detected warning signals
                </span>

                {threatReport.evidence && threatReport.evidence.length > 0 ? (
                  <div className="space-y-2">
                    {threatReport.evidence.map((ev, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-lg border text-xs flex items-start space-x-3 ${ev.severity === 'CRITICAL' || ev.severity === 'HIGH'
                            ? 'bg-verdict-dangerBg border-verdict-dangerBorder text-verdict-dangerText'
                            : ev.severity === 'MEDIUM'
                              ? 'bg-verdict-warnBg border-verdict-warnBorder text-verdict-warnText'
                              : 'bg-surface-subtle border-line text-ink-secondary'
                          }`}
                      >
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold capitalize shrink-0 mt-0.5 bg-surface border border-line text-ink-primary">
                          {String(ev.severity || '').toLowerCase()}
                        </span>
                        <div className="space-y-0.5 flex-1 min-w-0">
                          <span className="text-ink-primary font-semibold block">{ev.title}</span>
                          <p className="text-xs opacity-90 leading-relaxed">
                            {ev.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-lg bg-surface-subtle border border-line text-xs text-ink-secondary">
                    No high-risk warning signals were found in this screenshot.
                  </div>
                )}
              </div>

              {/* Actionable Recommendations */}
              <div className="p-4 rounded-lg bg-surface-subtle border border-line space-y-2.5">
                <span className="text-xs text-ink-primary font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-verdict-safe" />
                  <span>Recommended actions</span>
                </span>

                <ul className="space-y-1.5 text-xs text-ink-secondary list-disc list-inside">
                  {(threatReport.recommendations || []).map((rec, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {localizeReason(rec)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* TAB 2: Extracted URLs */}
          {activeTab === 'urls' && (
            <div
              id="panel-urls"
              role="tabpanel"
              aria-labelledby="tab-urls"
              className="space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-primary block">
                  Extracted URLs ({threatReport.extracted_urls?.length || 0})
                </span>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setDefangUrls(!defangUrls)}
                    className="cyber-btn-secondary text-xs px-2.5 py-1 flex items-center gap-1.5"
                    title="Toggle safe defanged display (hxxps://, [.])"
                  >
                    {defangUrls ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Defanged view (hxxps://)</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-ink-muted" />
                        <span>Raw URL view</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-verdict-warnBg border border-verdict-warnBorder text-xs text-verdict-warnText flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Detected URLs are displayed as plain text and are never clickable.
                </span>
              </div>

              {threatReport.extracted_urls && threatReport.extracted_urls.length > 0 ? (
                <div className="space-y-3">
                  {threatReport.extracted_urls.map((cand, idx) => {
                    const uRes = cand.url_scan_result;
                    const bRes = cand.brand_analysis;
                    const shapExp = uRes?.shap_explanation;
                    const displayUrl = defangUrls ? defangUrlString(cand.normalized_url) : cand.normalized_url;

                    return (
                      <div
                        key={idx}
                        className="p-4 rounded-lg bg-surface-subtle border border-line space-y-3 text-xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-line pb-3">
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-ink-muted">
                                URL {idx + 1}
                              </span>
                              <span className="text-[11px] font-medium text-ink-secondary">
                                {cand.reconstruction_status}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <code className="text-ink-primary font-mono font-semibold text-xs sm:text-sm break-all bg-surface px-2.5 py-1 rounded border border-line select-all">
                                {displayUrl}
                              </code>

                              <button
                                type="button"
                                onClick={() => handleCopySingleUrl(cand.normalized_url, idx)}
                                className="cyber-btn-secondary text-xs px-2 py-1 shrink-0"
                                title="Copy URL"
                              >
                                {copiedUrlIndex === idx ? (
                                  <>
                                    <Check className="w-3 h-3 text-verdict-safeText" />
                                    <span className="text-verdict-safeText">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {cand.original_text !== cand.normalized_url && (
                              <span className="text-xs text-ink-muted block truncate font-mono">
                                Raw text: &ldquo;{cand.original_text}&rdquo;
                              </span>
                            )}
                          </div>

                          <div className="flex items-center shrink-0 self-start sm:self-auto">
                            {uRes && (
                              <span
                                className={`cyber-badge tabular-nums ${uRes.is_phishing
                                  ? 'cyber-badge-danger'
                                  : 'cyber-badge-safe'
                                  }`}
                              >
                                {uRes.risk_level} ({uRes.risk_score}%)
                              </span>
                            )}
                          </div>
                        </div>

                        {uRes && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div>
                              <span className="text-ink-muted block">Classification</span>
                              <span className="text-ink-primary font-semibold">
                                {uRes.is_phishing ? 'Likely phishing' : 'Appears legitimate'}
                              </span>
                            </div>

                            <div>
                              <span className="text-ink-muted block">Brand check</span>
                              <span className="text-ink-primary font-semibold">
                                {bRes?.match_type || 'None'}
                              </span>
                            </div>

                            <div>
                              <span className="text-ink-muted block">Text confidence</span>
                              <span className="text-ink-primary font-mono tabular-nums font-semibold">
                                {Math.round(cand.ocr_confidence * 100)}%
                              </span>
                            </div>
                          </div>
                        )}

                        {shapExp?.top_positive_contributors?.length > 0 && (
                          <div className="pt-2 border-t border-line space-y-1.5">
                            <span className="text-xs text-ink-secondary block font-medium">
                              Key risk indicators
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {shapExp.top_positive_contributors.slice(0, 4).map((feat, fIdx) => (
                                <span
                                  key={fIdx}
                                  className="px-2 py-0.5 rounded text-xs font-mono bg-verdict-dangerBg text-verdict-dangerText"
                                >
                                  {feat.feature_name} (+{feat.shap_value?.toFixed(3)})
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-lg bg-surface-subtle border border-dashed border-line-strong text-center text-xs text-ink-muted">
                  No URLs were detected in this screenshot.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Banking Brand Evidence & Domain Mismatch */}
          {activeTab === 'brands' && (
            <div
              id="panel-brands"
              role="tabpanel"
              aria-labelledby="tab-brands"
              className="space-y-3"
            >
              <span className="text-xs font-semibold text-ink-primary block">
                Matched Indian banks ({threatReport.bank_brand_evidence?.length || 0})
              </span>

              {threatReport.bank_brand_evidence && threatReport.bank_brand_evidence.length > 0 ? (
                <div className="space-y-3">
                  {threatReport.bank_brand_evidence.map((b, idx) => (
                    <div
                      key={idx}
                      className={`p-4 rounded-lg border space-y-3 text-xs ${b.domain_mismatch_detected
                        ? 'bg-verdict-dangerBg border-verdict-dangerBorder'
                        : b.is_official_match
                          ? 'bg-verdict-safeBg border-verdict-safeBorder'
                          : 'bg-surface-subtle border-line'
                        }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-2">
                        <span className="text-ink-primary font-heading font-semibold text-sm">{b.brand_name}</span>
                        <div className="flex items-center space-x-2">
                          {b.domain_mismatch_detected ? (
                            <span className="cyber-badge cyber-badge-danger">
                              Domain mismatch
                            </span>
                          ) : b.is_official_match ? (
                            <span className="cyber-badge cyber-badge-safe">
                              Official domain verified
                            </span>
                          ) : (
                            <span className="cyber-badge cyber-badge-neutral">
                              Brand mention
                            </span>
                          )}
                        </div>
                      </div>

                      {b.domain_mismatch_detected && (
                        <div className="p-3 rounded-lg bg-surface border border-verdict-dangerBorder text-verdict-dangerText text-xs flex items-start space-x-2">
                          <AlertTriangle className="w-4 h-4 text-verdict-danger shrink-0 mt-0.5" />
                          <p className="leading-relaxed">{b.mismatch_details}</p>
                        </div>
                      )}

                      <div className="text-xs space-y-1">
                        <span className="text-ink-muted block">
                          Official registered domains
                        </span>
                        <p className="font-mono text-ink-primary">
                          {(b.official_domains || []).join(', ')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-lg bg-surface-subtle border border-dashed border-line-strong text-center text-xs text-ink-muted">
                  No Indian banking brand names were detected in this screenshot.
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Social Engineering Indicators */}
          {activeTab === 'indicators' && (
            <div
              id="panel-indicators"
              role="tabpanel"
              aria-labelledby="tab-indicators"
              className="space-y-3"
            >
              <span className="text-xs font-semibold text-ink-primary block">
                Urgency and social engineering signals ({threatReport.social_engineering_indicators?.length || 0})
              </span>

              {threatReport.social_engineering_indicators && threatReport.social_engineering_indicators.length > 0 ? (
                <div className="space-y-2.5">
                  {threatReport.social_engineering_indicators.map((ind, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-lg bg-surface-subtle border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-ink-primary font-semibold">{ind.label}</span>
                          <span className="text-ink-muted capitalize">{String(ind.category || '').replace(/_/g, ' ')}</span>
                        </div>
                        <p className="text-ink-secondary">
                          Matched text: <span className="text-ink-primary font-mono font-medium">&ldquo;{ind.matched_text}&rdquo;</span>
                        </p>
                        <p className="text-ink-muted leading-relaxed">
                          {ind.explanation}
                        </p>
                      </div>

                      <div className="shrink-0 self-end sm:self-center">
                        <span
                          className={`cyber-badge capitalize ${ind.severity === 'CRITICAL'
                            ? 'cyber-badge-danger'
                            : ind.severity === 'HIGH'
                              ? 'cyber-badge-warn'
                              : ind.severity === 'BENIGN_ADVISORY'
                                ? 'cyber-badge-safe'
                                : 'cyber-badge-neutral'
                            }`}
                        >
                          {String(ind.severity || '').replace(/_/g, ' ').toLowerCase()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-lg bg-surface-subtle border border-dashed border-line-strong text-center text-xs text-ink-muted">
                  No urgency, coercion, or credential-theft phrases were detected.
                </div>
              )}
            </div>
          )}

          {/* TAB 5: Extracted Text */}
          {activeTab === 'ocr' && (
            <div
              id="panel-ocr"
              role="tabpanel"
              aria-labelledby="tab-ocr"
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-primary">
                  Extracted text ({threatReport.ocr_summary?.text_block_count || 0} blocks)
                </span>
                <button
                  type="button"
                  onClick={handleCopyOcrText}
                  className="cyber-btn-secondary text-xs px-2.5 py-1 flex items-center gap-1.5"
                >
                  {copiedOcrText ? <Check className="w-3.5 h-3.5 text-verdict-safeText" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedOcrText ? 'Copied' : 'Copy text'}</span>
                </button>
              </div>

              <div className="p-4 rounded-lg bg-surface-subtle border border-line font-mono text-xs text-ink-primary leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap select-all">
                {threatReport.ocr_summary?.extracted_text || 'No text extracted from this screenshot.'}
              </div>
            </div>
          )}

          {/* Footer Reset & New Scan */}
          <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-ink-muted">
            <span className="tabular-nums">Completed in {(threatReport.processing_time_ms / 1000).toFixed(2)}s</span>
            <button
              type="button"
              onClick={handleReset}
              className="cyber-btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Scan another screenshot</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. Text-Only Results Section */}
      {!threatReport && ocrResult && (
        <div className="cyber-card p-5 sm:p-6 space-y-4 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-verdict-safe" />
              <h3 className="text-sm font-heading font-semibold text-ink-primary">
                Extracted text
              </h3>
            </div>
            <button
              type="button"
              onClick={handleAnalyzeThreats}
              className="cyber-btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Run full screenshot scan</span>
            </button>
          </div>

          <div className="p-4 rounded-lg bg-surface-subtle border border-line font-mono text-xs text-ink-primary leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
            {ocrResult.extracted_text || 'No readable text detected.'}
          </div>
        </div>
      )}
    </div>
  );
}
