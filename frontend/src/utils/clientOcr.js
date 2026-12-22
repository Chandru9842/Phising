import { createWorker } from 'tesseract.js';

function detectFormatFromFile(file) {
  const mime = (file?.type || '').toLowerCase();
  if (mime.includes('png')) return 'PNG';
  if (mime.includes('webp')) return 'WEBP';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPEG';

  const ext = (file?.name || '').split('.').pop().toLowerCase();
  if (ext === 'png') return 'PNG';
  if (ext === 'webp') return 'WEBP';
  if (ext === 'jpg' || ext === 'jpeg') return 'JPEG';
  return 'PNG';
}

function normalizeBoundingBox(bbox) {
  if (!bbox) return [];
  const x0 = Math.max(0, Math.round(Number(bbox.x0) || 0));
  const y0 = Math.max(0, Math.round(Number(bbox.y0) || 0));
  const x1 = Math.max(x0, Math.round(Number(bbox.x1) || 0));
  const y1 = Math.max(y0, Math.round(Number(bbox.y1) || 0));
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function extractTextBlocks(data) {
  const rawLines = [];

  if (Array.isArray(data?.blocks)) {
    for (const block of data.blocks) {
      const paragraphs = Array.isArray(block?.paragraphs) ? block.paragraphs : [];
      for (const para of paragraphs) {
        const lines = Array.isArray(para?.lines) ? para.lines : [];
        for (const line of lines) {
          rawLines.push(line);
        }
      }
    }
  } else if (Array.isArray(data?.lines)) {
    rawLines.push(...data.lines);
  }

  const blocks = [];

  for (const line of rawLines) {
    const cleanText = String(line?.text || '').replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;
    const rawConf = Number(line?.confidence);
    const normalizedConf = Number.isFinite(rawConf)
      ? Math.max(0, Math.min(1, rawConf > 1 ? rawConf / 100 : rawConf))
      : 0.85;
    blocks.push({
      text: cleanText,
      confidence: Number(normalizedConf.toFixed(4)),
      bounding_box: normalizeBoundingBox(line?.bbox),
    });
    if (blocks.length >= 500) break;
  }

  // Fallback for Tesseract output variants without populated blocks/lines arrays
  if (blocks.length === 0 && typeof data?.text === 'string' && data.text.trim()) {
    const lines = data.text
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    for (const line of lines.slice(0, 500)) {
      blocks.push({
        text: line,
        confidence: 0.85,
        bounding_box: [],
      });
    }
  }

  return blocks;
}

/**
 * Runs Tesseract.js OCR strictly in browser memory so screenshots are never
 * decoded or loaded into EasyOCR/PyTorch on the server.
 */
export async function extractTextInBrowser(file, { onProgress, imageDimensions } = {}) {
  if (!file) {
    throw new Error('No screenshot file provided for text extraction.');
  }

  const start = performance.now();
  let worker = null;

  try {
    worker = await createWorker('eng', 1, {
      logger: (msg) => {
        if (typeof onProgress === 'function' && msg?.status) {
          onProgress({
            status: msg.status,
            progress: typeof msg.progress === 'number' ? msg.progress : 0,
          });
        }
      },
    });

    const result = await worker.recognize(file, {}, { text: true, blocks: true });
    const data = result?.data || {};
    const extractedText = String(data.text || '').trim().slice(0, 50000);
    const textBlocks = extractTextBlocks(data);
    const processingTimeMs = Number((performance.now() - start).toFixed(2));

    return {
      success: true,
      filename: file.name || 'screenshot.png',
      processing_status: 'ocr_completed',
      ocr_engine: 'Tesseract.js (Client-Side)',
      language: 'en',
      extracted_text: extractedText,
      text_blocks: textBlocks,
      text_block_count: textBlocks.length,
      processing_time_ms: processingTimeMs,
      detected_format: detectFormatFromFile(file),
      image_width: imageDimensions?.width || null,
      image_height: imageDimensions?.height || null,
      analyzed_at: new Date().toISOString(),
    };
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch (termErr) {
        console.warn('Could not terminate Tesseract worker cleanly:', termErr);
      }
    }
  }
}
