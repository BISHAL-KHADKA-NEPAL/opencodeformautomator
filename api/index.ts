import express from 'express';
import type { Request, Response } from 'express';
import {
  callNvidiaChatCompletion,
  createKeyRotationState,
  corsMiddleware,
  expandShortUrl,
  extractJsonObject,
  fetchFormHtml,
  flattenQuestions,
  getHealthStatus,
  normalizeAnswers,
  safeJsonBodyParser,
  submitGoogleForm
} from '../src/lib/api-handlers.js';

// Create Express app instance for Vercel Serverless Function
const app = express();

// CORS Headers
app.use(corsMiddleware);

// Safe Body Parser for Vercel Serverless environment
app.use(safeJsonBodyParser);

// Create a NEW key rotation state per request to avoid cross-invocation state leakage in serverless
function createPerRequestKeyRotationState(req: Request, res: Response, next: Function) {
  (req as any).keyRotationState = createKeyRotationState();
  next();
}
app.use(createPerRequestKeyRotationState);

// Masked URL Redirect endpoint
const handleMaskedUrl = (req: Request, res: Response) => {
  try {
    const token = req.params.token;
    const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const targetUrl = Buffer.from(base64, 'base64').toString('utf-8');
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      return res.redirect(302, targetUrl);
    }
  } catch (e) {
    console.error('Redirect token error:', e);
  }
  res.status(400).send('Invalid or expired response link');
};

app.get('/r/:token', handleMaskedUrl);
app.get('/api/r/:token', handleMaskedUrl);

// Auto-submit single form endpoint
const handleSubmitSingleForm = async (req: Request, res: Response) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, error: 'URL is required' });
    }
    const result = await submitGoogleForm(url);
    if (!result.success) {
      return res.status(result.status >= 400 ? result.status : 400).json(result);
    }
    res.json(result);
  } catch (err: any) {
    console.error('Form auto-submit error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to submit form' });
  }
};

app.post('/api/submit-single-form', handleSubmitSingleForm);
app.post('/submit-single-form', handleSubmitSingleForm);

// Generate Personas with NVIDIA Nemotron
const handleGeneratePersonas = async (req: Request, res: Response) => {
  try {
    const { questions, variantIndex = 0, totalVariants = 1, responseLanguage = 'English' } = req.body;
    const flatQuestions = flattenQuestions(questions);

    const archetypesList = [
      "The Innovator / Power User",
      "The Traditional / Skeptic",
      "The Pragmatic Middle",
      "The Outlier / Edge Case",
      "The Budget-Conscious / Value Seeker",
      "The Time-Starved Professional",
      "The Passionate Enthusiast"
    ];
    const targetArchetype = archetypesList[variantIndex % archetypesList.length];

    const requiredEntryIds = flatQuestions
      .map((q: any) => q.entryId)
      .filter((id: any) => id && id !== '-');

    const systemPrompt = `You are a survey respondent simulation engine. Return ONLY a valid raw JSON object (no markdown, no explanation, no extra text).`;

    const userPrompt = `
      Here is the complete guide on how to create personas conceptually, domain-wise, and programmatically.
      Step 1: The 4 Pillars of a Persona
      Every persona should be defined across 4 core pillars: Demographics, Behaviors, Mindset/Traits, and Pain Points.
      
      Step 2: Persona Archetype Assignment
      You are generating persona variant ${variantIndex + 1} of ${totalVariants}.
      To guarantee distinctness across parallel requests, you MUST heavily lean into the following assigned archetype:
      ASSIGNED ARCHETYPE: "${targetArchetype}"
      
      Step 3: Tailor Personas to the Specific Form Domain
      Analyze the form's topic from its questions and infer the target audience, specifically applying the assigned archetype.
      
      Task:
      Generate exactly 1 highly distinct, realistic persona for the provided Google Form following the guide above.
      For the persona, you MUST provide their EXACT answers to the form's questions in the 'answers' object, mapped by 'entryId'.
      
      CRITICAL RULES:
      1. STRICT CASE-SENSITIVE OPTION MATCHING:
         - Google Forms option matching is strictly CASE-SENSITIVE.
         - When sampling a categorical choice or scale choice for an entry ID, ALWAYS select the exact string directly from the extracted q.options array.
         - DO NOT re-format, lowercase, or transform option strings (e.g., if extracted option is "Strongly Disagree", the payload MUST use "Strongly Disagree", NOT "Strongly disagree").
         
      2. MULTIPLE-CHOICE MATRIX / GRID HANDLING:
         - Detect matrix/grid questions where multiple sub-rows exist under the same parent question or construct.
         - Treat each grid sub-row as an individual entryId, but sample ALL sub-rows within the same grid using the SAME persona latent trait score. This guarantees consistent, natural Likert ratings across all rows of a matrix question.

      3. CHECKBOXES AND MULTIPLE-CHOICE:
         - For multiple-choice, dropdown, checkbox, or scale questions: Select EXACTLY 1 choice from the available options. Do NOT select multiple options for checkboxes.

      4. OPEN-ENDED RESPONSES:
         - For standard open-ended text questions, DO NOT write perfect, formal, or "AI-sounding" text.
         - Introduce human irregularities: minor typos, casual casing, colloquialisms, short sentences.
         - Write the responses primarily in ${responseLanguage}. Ensure the text has natural human phrasing and tone typical of native speakers of this language.
         - Keep responses varied in length.

      5. DATE QUESTIONS (DateItem / type includes "date" or "DateItem"):
         - The answer MUST be a valid calendar Date string formatted strictly as "YYYY-MM-DD" (e.g., "2026-04-18", "2025-11-05").
         - Output ONLY the formatted date "YYYY-MM-DD".

      6. TIME QUESTIONS (TimeItem / type includes "time" or "TimeItem"):
         - The answer MUST be a valid time value formatted strictly as "HH:MM" in 24-hour notation (e.g., "09:30", "14:15", "18:00").
         - Output ONLY the formatted time "HH:MM".

      REQUIRED OUTPUT JSON SCHEMA:
      {
        "id": "unique-string-id",
        "name": "Full Name",
        "archetype": "${targetArchetype}",
        "demographics": {
          "age": "string",
          "gender": "string",
          "occupation": "string",
          "country": "string"
        },
        "behaviors": "string",
        "mindset": "string",
        "painPoints": "string",
        "answers": {
          ${requiredEntryIds.map((id: string) => `"${id}": "exact string answer"`).join(',\n          ')}
        }
      }
      
      Form Questions (with entryIds and options):
      ${JSON.stringify(flatQuestions.map((q: any) => ({
        entryId: q.entryId,
        title: q.title,
        type: q.type,
        options: q.options
      })), null, 2)}
    `;

    const keyRotationState = (req as any).keyRotationState;
    const rawPersona = await callNvidiaChatCompletion(systemPrompt, userPrompt, true, keyRotationState);
    const persona = {
      id: rawPersona?.id || `persona-${Date.now()}-${variantIndex}`,
      name: rawPersona?.name || `Persona #${variantIndex + 1}`,
      archetype: rawPersona?.archetype || targetArchetype,
      demographics: {
        age: String(rawPersona?.demographics?.age || '28'),
        gender: String(rawPersona?.demographics?.gender || 'Prefer not to say'),
        occupation: String(rawPersona?.demographics?.occupation || 'Participant'),
        country: String(rawPersona?.demographics?.country || 'Global')
      },
      behaviors: String(rawPersona?.behaviors || ''),
      mindset: String(rawPersona?.mindset || ''),
      painPoints: String(rawPersona?.painPoints || ''),
      answers: normalizeAnswers(rawPersona?.answers, flatQuestions)
    };

    res.json({
      persona,
      personas: [persona]
    });
  } catch (error: any) {
    console.error('Error generating personas:', error);
    const message = error?.message || "Failed to generate personas";
    res.status(500).json({ error: message });
  }
};

app.post('/api/generate-personas', handleGeneratePersonas);
app.post('/generate-personas', handleGeneratePersonas);

// Generate Random Responses with NVIDIA Nemotron
const handleGenerateRandomResponses = async (req: Request, res: Response) => {
  try {
    const { questions, responseLanguage = 'English' } = req.body;
    const flatQuestions = flattenQuestions(questions);
    const uniqueSeed = Math.random().toString(36).substring(2, 15);

    const requiredEntryIds = flatQuestions
      .map((q: any) => q.entryId)
      .filter((id: any) => id && id !== '-');

    const systemPrompt = `You are a survey response generator. Return ONLY a valid raw JSON object (no markdown, no explanation, no extra text).`;

    const userPrompt = `
      Task:
      Generate exactly 1 UNCORRELATED, RANDOM, independent survey response for the provided Google Form questions.
      
      CRITICAL RULES FOR UNCORRELATED RANDOMIZATION:
      1. Every response must be completely independent from all other responses (ZERO correlation across questions or responses).
      - UNIQUE RANDOMIZATION SEED: ${uniqueSeed} (Use this mathematical seed to alter your probabilistic selection so parallel generations are truly distinct).
      2. STRICT CASE-SENSITIVE OPTION MATCHING:
         - Google Forms option matching is strictly CASE-SENSITIVE.
         - When sampling a categorical choice or scale choice for an entry ID, ALWAYS select the exact string directly from the extracted q.options array.
         - DO NOT re-format, lowercase, or transform option strings.
      3. For multiple-choice, dropdown, checkbox, or scale questions: Select EXACTLY 1 choice completely at random from the available options.
      4. For all open-ended text / paragraph questions: Generate a short, realistic 1-2 sentence random response in ${responseLanguage}.
      5. DATE QUESTIONS (DateItem / type includes "date" or "DateItem"):
         - The answer MUST be a valid calendar Date string formatted strictly as "YYYY-MM-DD" (e.g., "2026-05-12", "2025-10-24").
      6. TIME QUESTIONS (TimeItem / type includes "time" or "TimeItem"):
         - The answer MUST be a valid time value formatted strictly as "HH:MM" in 24-hour time (e.g., "08:30", "13:45", "17:15").

      REQUIRED OUTPUT JSON SCHEMA:
      {
        "answers": {
          ${requiredEntryIds.map((id: string) => `"${id}": "exact string answer"`).join(',\n          ')}
        }
      }
      
      Form Questions:
      ${JSON.stringify(flatQuestions.map((q: any) => ({
        entryId: q.entryId,
        title: q.title,
        type: q.type,
        options: q.options
      })), null, 2)}
    `;

    const keyRotationState = (req as any).keyRotationState;
    const rawItem = await callNvidiaChatCompletion(systemPrompt, userPrompt, true, keyRotationState);
    const item = {
      answers: normalizeAnswers(rawItem?.answers, flatQuestions)
    };

    res.json({
      item,
      items: [item]
    });
  } catch (error: any) {
    console.error('Random response generation error:', error);
    const message = error?.message || "Failed to generate random responses";
    res.status(500).json({ error: message });
  }
};

app.post('/api/generate-random-responses', handleGenerateRandomResponses);
app.post('/generate-random-responses', handleGenerateRandomResponses);

// Expand short URL endpoint
const handleExpandUrl = async (req: Request, res: Response) => {
  const shortUrl = req.query.url as string;
  if (!shortUrl) return res.status(400).json({ error: "Missing url parameter" });
  try {
    const expandedUrl = await expandShortUrl(shortUrl);
    return res.json({ expandedUrl });
  } catch (err: any) {
    console.error("Error expanding URL:", err);
    return res.status(500).json({ error: "Failed to expand URL" });
  }
};

app.get("/api/expand-url", handleExpandUrl);
app.get("/expand-url", handleExpandUrl);

// Health check endpoint
const handleHealth = (req: Request, res: Response) => {
  res.json(getHealthStatus());
};

app.get('/api/health', handleHealth);
app.get('/health', handleHealth);

// Fetch and parse Google Form HTML
const handleFetchHtml = async (req: Request, res: Response) => {
  const formUrl = req.query.url as string;
  if (!formUrl) {
    return res.status(400).json({ error: 'Missing form url parameter' });
  }

  try {
    const data = await fetchFormHtml(formUrl);
    return res.json(data);
  } catch (err: any) {
    console.error('Form fetch error:', err);
    return res.status(404).json({ error: err?.message || 'Could not extract questions from this Google Form' });
  }
};

app.get('/api/fetch-html', handleFetchHtml);
app.get('/fetch-html', handleFetchHtml);

// Vercel Serverless Function configuration
export const maxDuration = 60;
export default (req: any, res: any) => app(req, res);