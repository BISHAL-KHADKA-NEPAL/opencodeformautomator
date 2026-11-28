import type { Request, Response, NextFunction } from 'express';

// ============================================================================
// Configuration Constants
// ============================================================================

export const NVIDIA_INVOKE_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NVIDIA_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ============================================================================
// Multi-Key Rotation & Auto-Failover Engine (Closure-based, no global state)
// ============================================================================

export interface ApiKeyRotationState {
  currentKeyIndex: number;
}

/**
 * Creates a new key rotation state - use one per request or per serverless invocation
 * This avoids the global variable issue in Vercel serverless environments
 */
export function createKeyRotationState(): ApiKeyRotationState {
  return { currentKeyIndex: 0 };
}

export function getNvidiaApiKeys(): string[] {
  const keys: string[] = [];

  if (process.env.NVIDIA_API_KEYS) {
    keys.push(...process.env.NVIDIA_API_KEYS.split(',').map(k => k.trim()).filter(Boolean));
  }

  if (process.env.NVIDIA_API_KEY) {
    keys.push(...process.env.NVIDIA_API_KEY.split(',').map(k => k.trim()).filter(Boolean));
  }

  for (let i = 1; i <= 10; i++) {
    const key = process.env[`NVIDIA_API_KEY_${i}`];
    if (key && key.trim()) {
      keys.push(key.trim());
    }
  }

  return Array.from(new Set(keys)).filter(k => Boolean(k) && k !== 'undefined' && k !== 'null');
}

export function extractJsonObject(rawText: string): any {
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model returned invalid JSON output');
  }
}

export function normalizeAnswers(
  rawAnswers: Record<string, any> | undefined,
  flatQuestions: any[]
): Record<string, string> {
  const result: Record<string, string> = {};
  const source = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};

  for (const q of flatQuestions) {
    const id = q.entryId;
    if (!id || id === '-') continue;

    const bareId = String(id).replace(/^entry\./, '');
    const rawVal =
      source[id] !== undefined && source[id] !== null
        ? source[id]
        : source[bareId] !== undefined && source[bareId] !== null
          ? source[bareId]
          : source[`entry.${bareId}`];

    let val = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : '';
    const qType = String(q.type || '').toLowerCase();

    if (Array.isArray(q.options) && q.options.length > 0) {
      const opts = q.options.map((opt: any) =>
        typeof opt === 'string' ? opt : String(opt?.value ?? opt?.label ?? opt ?? '')
      ).filter(Boolean);

      if (opts.length > 0) {
        const exactMatch = opts.find((opt: string) => opt === val);
        if (exactMatch !== undefined) {
          val = exactMatch;
        } else {
          const ciMatch = opts.find(
            (opt: string) => opt.trim().toLowerCase() === val.toLowerCase()
          );
          if (ciMatch !== undefined) {
            val = ciMatch;
          } else {
            const partialMatch = val
              ? opts.find(
                  (opt: string) =>
                    val.toLowerCase().includes(opt.trim().toLowerCase()) ||
                    opt.trim().toLowerCase().includes(val.toLowerCase())
                )
              : undefined;
            val = partialMatch !== undefined
              ? partialMatch
              : opts[Math.floor(Math.random() * opts.length)];
          }
        }
      }
    } else if (qType.includes('date')) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        } else {
          val = '2026-04-15';
        }
      }
    } else if (qType.includes('time')) {
      const m = val.match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        val = `${String(parseInt(m[1], 10)).padStart(2, '0')}:${m[2]}`;
      } else {
        val = '10:30';
      }
    } else if (!val) {
      val = 'No additional comments';
    }

    result[id] = val;
  }

  return result;
}

export async function callNvidiaChatCompletion(
  systemPrompt: string,
  userPrompt: string,
  useJsonResponseFormat = true,
  keyRotationState: ApiKeyRotationState = createKeyRotationState()
): Promise<any> {
  const keys = getNvidiaApiKeys();
  if (keys.length === 0) {
    throw new Error(
      'NVIDIA_API_KEY is not configured. Please add NVIDIA_API_KEY in your .env file (or Vercel Environment Variables) and restart.'
    );
  }

  let lastError: any = null;
  const totalKeys = keys.length;

  for (let attempt = 0; attempt < totalKeys; attempt++) {
    const keyIdx = (keyRotationState.currentKeyIndex + attempt) % totalKeys;
    const apiKey = keys[keyIdx];

    const payload: Record<string, any> = {
      model: NVIDIA_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 1,
      top_p: 0.95,
      max_tokens: 16384,
      stream: false,
      chat_template_kwargs: {
        enable_thinking: false
      }
    };

    if (useJsonResponseFormat) {
      payload.response_format = { type: 'json_object' };
    }

    try {
      const resp = await fetch(NVIDIA_INVOKE_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => resp.statusText);
        if (useJsonResponseFormat && resp.status === 400 && errText.toLowerCase().includes('response_format')) {
          return await callNvidiaChatCompletion(systemPrompt, userPrompt, false, keyRotationState);
        }
        throw new Error(`NVIDIA API HTTP ${resp.status}: ${errText}`);
      }

      const data: any = await resp.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content || typeof content !== 'string') {
        throw new Error('NVIDIA API returned an empty completion');
      }

      keyRotationState.currentKeyIndex = (keyIdx + 1) % totalKeys;
      return extractJsonObject(content);
    } catch (err: any) {
      const maskedKey = apiKey.length > 8 ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}` : '***';
      console.warn(`[KeyRotation] NVIDIA call failed on key #${keyIdx + 1} (${maskedKey}):`, err?.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('All NVIDIA API keys in the rotation pool failed.');
}

// ============================================================================
// Question Flattening Utilities
// ============================================================================

export function flattenQuestions(questions: any[]): any[] {
  if (!Array.isArray(questions)) return [];
  const result: any[] = [];
  questions.forEach((q: any) => {
    const rows = q.rows || q.gridRows || q.subQuestions;
    if (Array.isArray(rows) && rows.length > 0) {
      rows.forEach((row: any) => {
        const topTitle = (q.title || q.name || q.label || '').trim();
        const rowTitle = (row.title || row.label || row.name || '').trim();
        const fullTitle = topTitle && rowTitle ? `${topTitle} → ${rowTitle}` : (rowTitle || topTitle);

        result.push({
          entryId: row.entryId || row.id || row.entry_id || q.entryId,
          title: fullTitle,
          type: q.type || 'multiple_choice_grid',
          options: row.options || row.choices || row.values || q.options || [],
          sectionId: q.sectionId ?? row.sectionId ?? 0
        });
      });
    } else {
      result.push({
        entryId: q.entryId || q.id || q.entry_id,
        title: q.title || q.name || q.label,
        type: q.type,
        options: q.options || q.choices || q.values || [],
        sectionId: q.sectionId ?? 0
      });
    }
  });
  return result;
}

// ============================================================================
// Google Form URL Utilities
// ============================================================================

export function convertToAutoSubmissionUrl(
  rawUrl: string
): { postUrl: string; viewformUrl: string; formBody: URLSearchParams } {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error('Invalid form URL format');
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Unsupported URL protocol');
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (host !== 'docs.google.com' && host !== 'forms.gle' && !host.endsWith('.docs.google.com')) {
    throw new Error('URL must be a Google Forms link (docs.google.com or forms.gle)');
  }

  // Preserve submitted parameters from incoming URL query string
  const incomingParams = new URLSearchParams(parsedUrl.search);

  // Handle forms.gle short URLs
  // Note: In serverless context, we can't follow redirects synchronously
  // The caller should expand forms.gle URLs before calling this

  // Normalize path to /formResponse and /viewform
  let formPath = parsedUrl.pathname.replace(/\/(viewform|edit|formResponse)\/?$/i, '');
  formPath = formPath.replace(/\/$/, '');
  const postUrl = `${parsedUrl.origin}${formPath}/formResponse`;
  const viewformUrl = `${parsedUrl.origin}${formPath}/viewform`;

  // Build URL-encoded POST body from parameters
  const formBody = new URLSearchParams();
  incomingParams.forEach((value, key) => {
    if (key === 'usp') return;
    formBody.append(key, value);
  });
  if (!formBody.has('fvv')) {
    formBody.set('fvv', '1');
  }
  formBody.set('submit', 'Submit');

  return { postUrl, viewformUrl, formBody };
}

// ============================================================================
// Google Form Submission Logic
// ============================================================================

export interface SubmitResult {
  success: boolean;
  status: number;
  error?: string;
}

export async function submitGoogleForm(
  rawUrl: string,
  options: { userAgent?: string } = {}
): Promise<SubmitResult> {
  const ua = options.userAgent || DEFAULT_USER_AGENT;

  // Expand forms.gle short URLs first
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return { success: false, status: 400, error: 'Invalid form URL format' };
  }

  if (parsedUrl.hostname === 'forms.gle') {
    try {
      const expandResp = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': ua }
      });
      parsedUrl = new URL(expandResp.url);
    } catch (e) {
      return { success: false, status: 400, error: 'Failed to expand short URL' };
    }
  }

  const { postUrl, viewformUrl, formBody } = convertToAutoSubmissionUrl(parsedUrl.toString());

  // Fetch viewform first to get fbzx token, cookies, and check sign-in / email requirements
  let cookieHeader = '';
  let requiresEmailInput = false;
  let foundFbzx = false;

  try {
    const viewResp = await fetch(viewformUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': ua }
    });

    if (viewResp.url.includes('accounts.google.com')) {
      return {
        success: false,
        status: 403,
        error: 'This Google Form requires Google Sign-In ("Limit to 1 response" or "Verified email" is enabled) and cannot be auto-submitted.'
      };
    }

    const rawSetCookie = typeof (viewResp.headers as any).getSetCookie === 'function'
      ? (viewResp.headers as any).getSetCookie()
      : (viewResp.headers.get('set-cookie') ? [viewResp.headers.get('set-cookie')] : []);
    if (Array.isArray(rawSetCookie) && rawSetCookie.length > 0) {
      cookieHeader = rawSetCookie
        .filter(Boolean)
        .map((c: string) => c.split(';')[0])
        .join('; ');
    }

    if (viewResp.ok) {
      const viewHtml = await viewResp.text();
      const fbzxInput = viewHtml.match(/<input[^>]*\bname=["']fbzx["'][^>]*>/i);
      const fbzxVal = fbzxInput?.[0]?.match(/\bvalue=["']([^"']+)["']/i)?.[1];
      if (fbzxVal && !formBody.has('fbzx')) {
        formBody.set('fbzx', fbzxVal);
        foundFbzx = true;
      }

      const fvvInput = viewHtml.match(/<input[^>]*\bname=["']fvv["'][^>]*>/i);
      const fvvVal = fvvInput?.[0]?.match(/\bvalue=["']([^"']+)["']/i)?.[1];
      if (fvvVal) {
        formBody.set('fvv', fvvVal);
      }

      requiresEmailInput = /name=["']emailAddress["']/i.test(viewHtml);
    }
  } catch (viewErr) {
    console.warn('Preflight viewform fetch warning:', viewErr);
  }

  const postResp = await fetch(postUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'User-Agent': ua,
      'Origin': 'https://docs.google.com',
      'Referer': viewformUrl,
      ...(cookieHeader ? { 'Cookie': cookieHeader } : {})
    },
    body: formBody.toString()
  });

  if (postResp.url.includes('accounts.google.com')) {
    return {
      success: false,
      status: 403,
      error: 'Google Forms redirected to Sign-In ("Limit to 1 response" or "Verified email" is enabled on this form).'
    };
  }

  const postHtml = await postResp.text();

  const hasConfirmationMarker =
    postHtml.includes('freebirdFormviewerViewResponseConfirmationMessage') ||
    postHtml.includes('vHW8K') ||
    /your response has been recorded/i.test(postHtml) ||
    /submit another response/i.test(postHtml);

  const reRenderedForm = /<form[^>]+action="[^"]*formResponse/i.test(postHtml);

  if (postResp.ok && hasConfirmationMarker && !reRenderedForm) {
    return { success: true, status: postResp.status };
  }

  let reason = `Google Forms rejected the submission (HTTP ${postResp.status}).`;
  if (postResp.status === 404) {
    reason = 'Google Form URL was not found (HTTP 404). Make sure you extracted a live public Google Form.';
  } else if (postResp.status === 401 || postResp.status === 403) {
    reason = 'Permission denied by Google Forms (HTTP ' + postResp.status + '). Form may require sign-in.';
  } else if (requiresEmailInput && !formBody.has('emailAddress')) {
    reason = 'This Google Form has "Collect email addresses" enabled, which requires an emailAddress field.';
  } else if (postResp.status === 400 || reRenderedForm) {
    const isMalformed400 = /malformed or illegal request/i.test(postHtml);
    const alertMatches = Array.from(
      postHtml.matchAll(/role=["']alert["'][^>]*>([\s\S]*?)<\/div>/gi)
    )
      .map(m => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const validationHint = alertMatches.length > 0 ? ` Google message: "${alertMatches[0]}"` : '';
    const entryCount = Array.from(formBody.keys()).filter(k => k.startsWith('entry.')).length;
    const diag = ` [fbzx=${foundFbzx ? 'ok' : 'missing'}, pageHistory=${formBody.get('pageHistory') || 'none'}, entries=${entryCount}${isMalformed400 ? ', malformed-request' : ''}]`;
    reason = `Google Forms validation failed (HTTP ${postResp.status}).${validationHint || ' Possible causes: missing required field, response validation rule (e.g. email/number), conditional section branching, or mismatched pageHistory.'}${diag}`;
  }

  return { success: false, status: postResp.ok ? 400 : postResp.status, error: reason };
}

// ============================================================================
// Google Form HTML Extraction
// ============================================================================

export interface FormDataResult {
  formData?: {
    sections: any[];
    questions: any[];
  };
  sections?: any[];
  questions?: any[];
}

export async function fetchFormHtml(
  formUrl: string,
  options: { userAgent?: string } = {}
): Promise<FormDataResult> {
  const ua = options.userAgent || DEFAULT_USER_AGENT;

  // Try external opkl service first
  try {
    const opklResp = await fetch(`https://opkl.vercel.app/api/fetch-html?url=${encodeURIComponent(formUrl)}`);
    if (opklResp.ok) {
      const data = await opklResp.json();
      const target = data.formData || data;
      if (target && ((target.questions && target.questions.length > 0) || (target.sections && target.sections.length > 0))) {
        return data;
      }
    }
  } catch (opklErr) {
    console.warn('External opkl fetch failed, attempting direct parser:', opklErr);
  }

  // Direct parsing fallback
  try {
    const gResp = await fetch(formUrl, {
      headers: { 'User-Agent': ua }
    });
    if (!gResp.ok) {
      throw new Error(`Form responded with HTTP status ${gResp.status}`);
    }
    const html = await gResp.text();
    const match = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]+?\]);\s*<\/script>/)
      || html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]+?\]);/);

    if (match) {
      try {
        const raw = new Function('return ' + match[1])();
        const formInfo = raw[1];
        const items = formInfo && formInfo[1] ? formInfo[1] : [];
        const sections: any[] = [{ id: 0, sectionId: 0, title: formInfo[8] || 'Form Section 1', description: formInfo[0] || '' }];
        const questions: any[] = [];
        let currentSection = 0;

        for (const item of items) {
          if (!item) continue;
          const type = item[3];
          const title = item[1] || '';
          const desc = item[2] || '';

          if (type === 8) {
            currentSection++;
            sections.push({
              id: currentSection,
              sectionId: currentSection,
              title: title || `Section ${currentSection + 1}`,
              description: desc
            });
            continue;
          }

          const elements = Array.isArray(item[4]) ? item[4] : [];
          if (elements.length > 0) {
            let typeStr = 'text';
            if (type === 0) typeStr = 'short_text';
            else if (type === 1) typeStr = 'paragraph';
            else if (type === 2) typeStr = 'multiple_choice';
            else if (type === 3) typeStr = 'dropdown';
            else if (type === 4) typeStr = 'checkboxes';
            else if (type === 5) typeStr = 'linear_scale';
            else if (type === 7) typeStr = 'multiple_choice_grid';
            else if (type === 9) typeStr = 'date';
            else if (type === 10) typeStr = 'time';

            if (type === 7 && elements.length > 1) {
              elements.forEach((elem: any) => {
                if (!elem || !elem[0]) return;
                const entryId = `entry.${elem[0]}`;
                const rawOpts = elem[1] || [];
                const options = rawOpts.map((o: any) => o && o[0]).filter(Boolean);
                const rowLabel = Array.isArray(elem[3]) ? elem[3][0] : (elem[3] || '');
                const fullTitle = title && rowLabel ? `${title} → ${rowLabel}` : (rowLabel || title);
                questions.push({
                  entryId,
                  title: fullTitle,
                  description: desc,
                  type: typeStr,
                  options,
                  sectionId: currentSection
                });
              });
            } else {
              const elem = elements[0];
              if (elem) {
                const entryId = elem[0] ? `entry.${elem[0]}` : undefined;
                const rawOpts = elem[1] || [];
                const options = rawOpts.map((o: any) => o && o[0]).filter(Boolean);

                questions.push({
                  entryId,
                  title,
                  description: desc,
                  type: typeStr,
                  options,
                  sectionId: currentSection
                });
              }
            }
          }
        }

        if (questions.length > 0) {
          return {
            formData: {
              sections,
              questions
            }
          };
        }
      } catch (parseErr) {
        console.error('FB_PUBLIC_LOAD_DATA parse error:', parseErr);
      }
    }

    throw new Error('Could not automatically extract questions from this Google Form. Please ensure the form is public.');
  } catch (directErr: any) {
    console.error('Direct form fetch error:', directErr);
    throw new Error(directErr?.message || 'Failed to fetch form');
  }
}

// ============================================================================
// Express Middleware Helpers
// ============================================================================

export function corsMiddleware(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
}

export function safeJsonBodyParser(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    return next();
  }
  const parser = require('express').json({ limit: '10mb' });
  return parser(req, res, next);
}

// ============================================================================
// Health Check
// ============================================================================

export function getHealthStatus() {
  const keys = getNvidiaApiKeys();
  return {
    status: 'ok',
    provider: 'nvidia',
    model: NVIDIA_MODEL,
    keysCount: keys.length,
    hasApiKey: keys.length > 0
  };
}

// ============================================================================
// URL Expansion
// ============================================================================

export async function expandShortUrl(
  shortUrl: string,
  options: { userAgent?: string } = {}
): Promise<string> {
  const ua = options.userAgent || DEFAULT_USER_AGENT;
  const response = await fetch(shortUrl, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': ua } });
  return response.url;
}