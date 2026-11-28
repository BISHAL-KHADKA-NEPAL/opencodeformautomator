import React, { useState, useEffect } from 'react';
import { Link, Loader2, AlertCircle, LayoutList, FileQuestion, Code, Copy, CheckCircle2, Users, CheckSquare, Square, Zap, RotateCcw, ExternalLink, Send, X, Shuffle, Info, KeyRound, HelpCircle, ChevronDown, ChevronUp, ChevronsDown, ChevronsUp, Maximize2, Minimize2, Calendar, Clock, Edit2, User, LogOut, Settings, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from './context/AuthContext';
import { UserMenu, AuthForm } from './components/AuthForms';
import { Pricing, RedeemCodeForm } from './components/Pricing';
import { profiles } from './lib/supabase';
import { formatDate, limitText, planName } from './lib/plans';

interface FormSection {
  id?: string | number;
  sectionId?: string | number;
  title?: string;
  description?: string;
  [key: string]: any;
}

interface FormQuestion {
  section?: string | number;
  sectionId?: string | number;
  title?: string;
  type?: string;
  entryId?: string;
  options?: string[];
  [key: string]: any;
}

interface Persona {
  id: string;
  name: string;
  archetype: string;
  demographics: {
    age: string;
    gender: string;
    occupation: string;
    country: string;
  };
  behaviors: string;
  mindset: string;
  painPoints: string;
  answers: Record<string, string>;
}

const getSectionId = (s: any) => s.id || s.sectionId || s.section_id || s.section || '-';
const getTitle = (item: any) => item.title || item.name || item.label || item.question || '-';
const getDescription = (s: any) => s.description || s.desc || '-';
const getQuestionSection = (q: any) => q.section || q.sectionId || q.section_id || '-';
const getEntryId = (q: any) => q.entryId || q.entry_id || q.id || q.name || '-';
const getOptions = (q: any) => {
  if (Array.isArray(q.options)) return q.options;
  if (Array.isArray(q.choices)) return q.choices;
  if (typeof q.options === 'string') return [q.options];
  return [];
};

export const isDateItem = (q: any): boolean => {
  if (!q) return false;
  const t = String(q.type || q.inputType || q.questionType || '').toLowerCase().trim();
  return t === 'date' || t === 'dateitem' || t.includes('date') || q.type === 9;
};

export const isTimeItem = (q: any): boolean => {
  if (!q) return false;
  const t = String(q.type || q.inputType || q.questionType || '').toLowerCase().trim();
  return t === 'time' || t === 'timeitem' || t.includes('time') || q.type === 10;
};

export const getRandomDateString = (): string => {
  const now = new Date();
  const offsetDays = Math.floor(Math.random() * 210) - 180;
  const targetDate = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, '0');
  const day = String(targetDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getRandomTimeString = (): string => {
  const hour = String(Math.floor(Math.random() * 24)).padStart(2, '0');
  const minute = String(Math.floor(Math.random() * 12) * 5).padStart(2, '0');
  return `${hour}:${minute}`;
};

export const normalizeDateAnswer = (val: any): string => {
  if (!val) return getRandomDateString();
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return getRandomDateString();
};

export const normalizeTimeAnswer = (val: any): string => {
  if (!val) return getRandomTimeString();
  const str = String(val).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    const h = String(parseInt(match[1], 10)).padStart(2, '0');
    const m = match[2];
    return `${h}:${m}`;
  }
  return getRandomTimeString();
};

const getType = (q: any) => {
  if (isDateItem(q)) return 'DateItem';
  if (isTimeItem(q)) return 'TimeItem';
  return q.type || q.inputType || q.questionType || '-';
};

/**
 * STRICT ALGORITHM TO PREVENT OFF-BY-ONE BUGS IN GOOGLE FORM `pageHistory` CALCULATION:
 *
 * 1. DETERMINE MAXIMUM SECTION INDEX:
 *    Find the maximum section index present among ALL extracted questions in the form:
 *    maxSectionIndex = Math.max(...extractedQuestions.map(q => q.sectionId || 0))
 *
 * 2. GENERATE `pageHistory` STRING INCLUSIVELY:
 *    - IF maxSectionIndex === 0 (Single-page form): pageHistory = "0" (or omitted)
 *    - IF maxSectionIndex > 0 (Multi-page form):
 *      Generate complete inclusive sequence from 0 UP TO AND INCLUDING maxSectionIndex:
 *      pageHistoryString = Array.from({ length: maxSectionIndex + 1 }, (_, i) => i).join(",")
 *
 *    EXAMPLES:
 *    * Form with 1 Section (maxSectionIndex = 0)  -> pageHistory = "0"
 *    * Form with 2 Sections (maxSectionIndex = 1) -> pageHistory = "0,1"
 *    * Form with 3 Sections (maxSectionIndex = 2) -> pageHistory = "0,1,2"
 *    * Form with 4 Sections (maxSectionIndex = 3) -> pageHistory = "0,1,2,3"
 *
 * 3. VALIDATION UNIT TEST BEFORE ATTACHING PAYLOAD:
 *    Assert that if ANY question in the payload belongs to sectionId = K,
 *    then pageHistory MUST contain K in its comma-separated list.
 */

export const calculateMaxSectionIndex = (
  extractedQuestions: any[] = [],
  extractedSections: any[] = []
): number => {
  const questionIndices: number[] = [];
  const sectionObjIndices: number[] = [];

  if (Array.isArray(extractedQuestions) && extractedQuestions.length > 0) {
    extractedQuestions.forEach(q => {
      const rawSec = q?.sectionId ?? q?.section ?? q?.section_id;
      if (typeof rawSec === 'number' && !isNaN(rawSec) && rawSec >= 0) {
        questionIndices.push(Math.floor(rawSec));
      } else if (typeof rawSec === 'string') {
        const num = parseInt(rawSec.trim(), 10);
        if (!isNaN(num) && num >= 0) {
          questionIndices.push(num);
        } else {
          const match = rawSec.match(/\d+/);
          if (match) {
            const parsed = parseInt(match[0], 10);
            if (!isNaN(parsed) && parsed >= 0) {
              questionIndices.push(parsed);
            }
          }
        }
      }
    });
  }

  if (Array.isArray(extractedSections) && extractedSections.length > 0) {
    extractedSections.forEach(s => {
      const rawSecId = s?.id ?? s?.sectionId ?? s?.section_id;
      if (typeof rawSecId === 'number' && !isNaN(rawSecId) && rawSecId >= 0) {
        sectionObjIndices.push(Math.floor(rawSecId));
      } else if (typeof rawSecId === 'string') {
        const num = parseInt(rawSecId.trim(), 10);
        if (!isNaN(num) && num >= 0) {
          sectionObjIndices.push(num);
        }
      }
    });
  }

  const allRaw = [...questionIndices, ...sectionObjIndices];
  if (allRaw.length === 0) {
    return Array.isArray(extractedSections) && extractedSections.length > 0
      ? Math.max(0, extractedSections.length - 1)
      : 0;
  }

  // Detect 1-indexed section IDs (e.g., 1 section with id=1, or sections 1..N)
  const minId = Math.min(...allRaw);
  const maxId = Math.max(...allRaw);
  if (Array.isArray(extractedSections) && extractedSections.length > 0 && minId >= 1 && maxId <= extractedSections.length) {
    return Math.max(0, extractedSections.length - 1);
  }

  const maxFromSections = Array.isArray(extractedSections) && extractedSections.length > 0
    ? extractedSections.length - 1
    : 0;
  return Math.max(0, maxId, maxFromSections);
};

export const generatePageHistoryString = (maxSectionIndex: number): string => {
  const safeMax = Math.max(0, Math.floor(maxSectionIndex || 0));
  if (safeMax === 0) {
    return "0";
  }
  // Inclusive sequence from 0 up to and including maxSectionIndex (e.g. 3 -> "0,1,2,3")
  return Array.from({ length: safeMax + 1 }, (_, i) => i).join(",");
};

export const validatePageHistory = (
  pageHistoryString: string,
  extractedQuestions: any[] = [],
  extractedSections: any[] = []
): { isValid: boolean; missingSections: number[] } => {
  const pageList = pageHistoryString.split(',').map(p => p.trim());
  const missing: number[] = [];

  // Detect if section IDs are 1-indexed (e.g., sections 1..N instead of 0..N-1)
  const allSecIds: number[] = [];
  if (Array.isArray(extractedQuestions)) {
    extractedQuestions.forEach(q => {
      const rawSec = q?.sectionId ?? q?.section ?? q?.section_id;
      if (typeof rawSec === 'number' && !isNaN(rawSec) && rawSec >= 0) {
        allSecIds.push(Math.floor(rawSec));
      } else if (typeof rawSec === 'string') {
        const num = parseInt(rawSec.trim(), 10);
        if (!isNaN(num) && num >= 0) {
          allSecIds.push(num);
        }
      }
    });
  }
  if (Array.isArray(extractedSections)) {
    extractedSections.forEach(s => {
      const rawSecId = s?.id ?? s?.sectionId ?? s?.section_id;
      if (typeof rawSecId === 'number' && !isNaN(rawSecId) && rawSecId >= 0) {
        allSecIds.push(Math.floor(rawSecId));
      } else if (typeof rawSecId === 'string') {
        const num = parseInt(rawSecId.trim(), 10);
        if (!isNaN(num) && num >= 0) {
          allSecIds.push(num);
        }
      }
    });
  }
  const looksOneIndexed = allSecIds.length > 0 && 
    Array.isArray(extractedSections) && extractedSections.length > 0 &&
    Math.min(...allSecIds) >= 1 && Math.max(...allSecIds) <= extractedSections.length;

  if (Array.isArray(extractedQuestions)) {
    extractedQuestions.forEach(q => {
      const rawSec = q?.sectionId ?? q?.section ?? q?.section_id;
      let k: number | null = null;
      if (typeof rawSec === 'number' && !isNaN(rawSec) && rawSec >= 0) {
        k = Math.floor(rawSec);
      } else if (typeof rawSec === 'string') {
        const num = parseInt(rawSec.trim(), 10);
        if (!isNaN(num) && num >= 0) {
          k = num;
        }
      }

      // Normalize 1-indexed section IDs to 0-indexed for pageHistory comparison
      if (k !== null && looksOneIndexed) {
        k = k - 1;
      }

      if (k !== null && !pageList.includes(String(k))) {
        missing.push(k);
      }
    });
  }

  const uniqueMissing = Array.from(new Set(missing));
  if (uniqueMissing.length > 0) {
    console.warn(`[pageHistory Validation Assertion] Warning: pageHistory "${pageHistoryString}" does not contain section(s) [${uniqueMissing.join(', ')}] found in questions payload.`);
    return { isValid: false, missingSections: uniqueMissing };
  }

  return { isValid: true, missingSections: [] };
};

const convertToAutoSubmissionUrl = (
  prefilledUrl: string,
  questionsOrMaxIndex: FormQuestion[] | number = 0,
  sections: FormSection[] = []
): string => {
  if (!prefilledUrl) return '';

  let maxSectionIndex = 0;
  let questionsList: FormQuestion[] = [];

  if (typeof questionsOrMaxIndex === 'number') {
    maxSectionIndex = Math.max(0, questionsOrMaxIndex);
  } else if (Array.isArray(questionsOrMaxIndex)) {
    questionsList = questionsOrMaxIndex;
    maxSectionIndex = calculateMaxSectionIndex(questionsList, sections);
  }

  if (Array.isArray(sections) && sections.length > 0) {
    maxSectionIndex = Math.max(maxSectionIndex, sections.length - 1);
  }

  let pageHistoryString = generatePageHistoryString(maxSectionIndex);

  // Assertion check before attaching payload - validatePageHistory now handles 1-indexed detection internally
  if (questionsList.length > 0) {
    const validation = validatePageHistory(pageHistoryString, questionsList, sections);
    if (!validation.isValid) {
      const allNeeded = [
        ...pageHistoryString.split(',').map(p => parseInt(p, 10)).filter(n => !isNaN(n)),
        ...validation.missingSections
      ];
      const fixedMax = Math.max(...allNeeded);
      pageHistoryString = generatePageHistoryString(fixedMax);
    }
  }

  const flatQList = flattenQuestions(questionsList);

  const appendNormalizedEntry = (target: URLSearchParams, key: string, value: string) => {
    const matchingQ = flatQList.find(q => {
      const qId = q.entryId || q.id || q.entry_id;
      const normalizedQId = qId && /^\d+$/.test(String(qId)) ? `entry.${qId}` : qId;
      return normalizedQId === key;
    });

    if (matchingQ && isDateItem(matchingQ)) {
      const match = normalizeDateAnswer(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (match) {
        target.append(`${key}_year`, match[1]);
        target.append(`${key}_month`, String(parseInt(match[2], 10)));
        target.append(`${key}_day`, String(parseInt(match[3], 10)));
        return;
      }
    }

    if (matchingQ && isTimeItem(matchingQ)) {
      const match = normalizeTimeAnswer(value).match(/^(\d{2}):(\d{2})/);
      if (match) {
        target.append(`${key}_hour`, match[1]);
        target.append(`${key}_minute`, match[2]);
        return;
      }
    }

    target.append(key, value);
  };

  try {
    const urlObj = new URL(prefilledUrl);
    // Normalize '/viewform', '/edit', or bare form URL to '/formResponse'
    if (/\/(viewform|edit)\/?$/i.test(urlObj.pathname)) {
      urlObj.pathname = urlObj.pathname.replace(/\/(viewform|edit)\/?$/i, '/formResponse');
    } else if (urlObj.pathname.includes('/viewform')) {
      urlObj.pathname = urlObj.pathname.replace(/\/viewform(\/.*)?$/i, '/formResponse');
    } else if (urlObj.pathname.includes('/edit')) {
      urlObj.pathname = urlObj.pathname.replace(/\/edit(\/.*)?$/i, '/formResponse');
    } else if (!urlObj.pathname.endsWith('/formResponse')) {
      urlObj.pathname = urlObj.pathname.replace(/\/$/, '') + '/formResponse';
    }
    
    const params = new URLSearchParams(urlObj.search);
    params.delete('usp');
    params.delete('submit');
    
    const entryParams: [string, string][] = [];
    const otherParams: [string, string][] = [];

    if (pageHistoryString !== undefined && pageHistoryString !== '') {
      params.set('pageHistory', pageHistoryString);
    }

    params.forEach((value, key) => {
      if (key.startsWith('entry.')) {
        entryParams.push([key, value]);
      } else {
        otherParams.push([key, value]);
      }
    });

    const finalParams = new URLSearchParams();
    otherParams.forEach(([k, v]) => finalParams.append(k, v));
    entryParams.forEach(([k, v]) => appendNormalizedEntry(finalParams, k, v));
    finalParams.append('submit', 'Submit');
    
    urlObj.search = finalParams.toString();
    return urlObj.href;
  } catch (e) {
    let baseUrl = prefilledUrl.split('?')[0];
    if (/\/(viewform|edit)\/?$/i.test(baseUrl)) {
      baseUrl = baseUrl.replace(/\/(viewform|edit)\/?$/i, '/formResponse');
    } else if (baseUrl.includes('/viewform') || baseUrl.includes('/edit')) {
      baseUrl = baseUrl.replace(/\/viewform(\/.*)?$/i, '/formResponse')
                       .replace(/\/edit(\/.*)?$/i, '/formResponse');
    } else if (!baseUrl.endsWith('/formResponse')) {
      baseUrl = baseUrl.replace(/\/$/, '') + '/formResponse';
    }

    const queryString = prefilledUrl.includes('?') ? prefilledUrl.split('?')[1] : '';
    const searchParams = new URLSearchParams(queryString);
    searchParams.delete('usp');
    searchParams.delete('submit');
    if (pageHistoryString) {
      searchParams.set('pageHistory', pageHistoryString);
    }

    const finalParams = new URLSearchParams();
    searchParams.forEach((val, key) => {
      if (!key.startsWith('entry.')) finalParams.append(key, val);
    });
    searchParams.forEach((val, key) => {
      if (key.startsWith('entry.')) appendNormalizedEntry(finalParams, key, val);
    });
    finalParams.append('submit', 'Submit');
    return `${baseUrl}?${finalParams.toString()}`;
  }
};

const getMaskedUrl = (rawUrl: string): string => {
  if (!rawUrl) return '';
  try {
    const encoded = btoa(unescape(encodeURIComponent(rawUrl)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `${window.location.origin}/r/${encoded}`;
  } catch (e) {
    return rawUrl;
  }
};

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn('navigator.clipboard failed, trying fallback execCommand:', err);
    }
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Fallback copy failed:', err);
    return false;
  }
};

const flattenQuestions = (questions: any[]): any[] => {
  if (!Array.isArray(questions)) return [];
  const result: any[] = [];
  questions.forEach((q: any) => {
    const rawSection = q.sectionId ?? q.section ?? q.section_id ?? 0;
    const rows = q.rows || q.gridRows || q.subQuestions;
    if (Array.isArray(rows) && rows.length > 0) {
      rows.forEach((row: any) => {
        const topTitle = (q.title || q.name || q.label || '').trim();
        const rowTitle = (row.title || row.label || row.name || '').trim();
        const fullTitle = topTitle && rowTitle ? `${topTitle} → ${rowTitle}` : (rowTitle || topTitle);

        result.push({
          ...q,
          entryId: row.entryId || row.id || row.entry_id || q.entryId,
          title: fullTitle,
          type: q.type || 'multiple_choice_grid',
          options: row.options || row.choices || row.values || q.options || [],
          sectionId: row.sectionId ?? rawSection
        });
      });
    } else {
      result.push({
        ...q,
        sectionId: rawSection
      });
    }
  });
  return result;
};

const generateClientRandomResponses = (questions: any[], count: number) => {
  const items: { answers: Record<string, string> }[] = [];
  const flattenedQuestions = flattenQuestions(questions);
  
  for (let i = 0; i < count; i++) {
    const answers: Record<string, string> = {};
    flattenedQuestions.forEach((q: any) => {
      const entryId = q.entryId || q.id || q.entry_id;
      if (!entryId || entryId === '-') return;
      
      const options = q.options || q.choices || q.values || [];
      const optsList = Array.isArray(options) ? options.map((o: any) => typeof o === 'string' ? o : o.value || o.label || String(o)) : [];

      if (optsList.length > 0) {
        // Pick a completely random option independently (zero correlation)
        const randomOpt = optsList[Math.floor(Math.random() * optsList.length)];
        answers[entryId] = randomOpt;
      } else if (isDateItem(q)) {
        // DateItem: answer must be a valid Date (YYYY-MM-DD), not normal text
        answers[entryId] = getRandomDateString();
      } else if (isTimeItem(q)) {
        // TimeItem: answer needs a time value (HH:MM), not normal text
        answers[entryId] = getRandomTimeString();
      } else {
        // For open-ended questions, set "Sample response"
        answers[entryId] = "Sample response";
      }
    });
    items.push({ answers });
  }
  return items;
};

const generateClientPersonas = (questions: any[], count: number, language: string = 'English'): Persona[] => {
  const archetypes = [
    {
      archetype: "The Innovator / Power User",
      mindset: "Forward-thinking, highly analytical, and eager to leverage automated capabilities",
      behaviors: "Rapid early adopter, provides thorough actionable feedback, seeks efficiency gains",
      painPoints: "Frustrated by legacy manual workflows and lack of deep customization",
      names: ["Alex Mercer", "Priya Sharma", "Elena Rostova", "Marcus Vance", "Siddharth Thapa", "Aarav Adhikari"]
    },
    {
      archetype: "The Traditional / Skeptic",
      mindset: "Values proven reliability, simplicity, and clear track records over novelty",
      behaviors: "Hesitant with rapid workflow alterations; checks data integrity and consistency carefully",
      painPoints: "Steep learning curves, frequent UI changes, and unnecessary complexity",
      names: ["David Campbell", "Sunita Gurung", "George Miller", "Martha Hayes", "Binod Karki", "Sarah Jenkins"]
    },
    {
      archetype: "The Pragmatic Middle",
      mindset: "Goal-oriented, focusing strictly on daily operational completion with zero fuss",
      behaviors: "Consistently utilizes core features without digging into specialized configuration menus",
      painPoints: "Slow performance, confusing navigation hierarchies, and opaque pricing",
      names: ["Chloe Dubois", "Rohan Joshi", "Lisa Martinez", "James Wilson", "Anjali Shrestha", "Daniel Lee"]
    },
    {
      archetype: "The Outlier / Edge Case",
      mindset: "Exploratory, creative, and tests system boundaries with unconventional inputs",
      behaviors: "Adopts unique usage configurations that stress-test system validation routines",
      painPoints: "Rigid defaults that fail to accommodate specialized edge-case requirements",
      names: ["Sasha Bennett", "Kiran Basnet", "Liam O'Connor", "Fatima Al-Mansoor", "Pooja Bhattarai", "Nico Richter"]
    },
    {
      archetype: "The Time-Starved Professional",
      mindset: "Prioritizes immediate turnaround, concise summaries, and swift actionability",
      behaviors: "Scans interfaces rapidly and expects single-click execution",
      painPoints: "Excessive required form inputs and redundant confirmation dialogs",
      names: ["Rachel Green", "Bikash Pokhrel", "Michael Chang", "Amelia Stone", "Kritika Rai", "Omar Farooq"]
    },
    {
      archetype: "The Budget-Conscious / Value Seeker",
      mindset: "Carefully measures utility against investment and seeks optimal efficiency",
      behaviors: "Benchmarks tools methodically against accessible market alternatives",
      painPoints: "Hidden costs, aggressive subscription locks, and high switching friction",
      names: ["Tara Neupane", "Julian Davies", "Meera Sen", "Carlos Mendez", "Prabesh Giri", "Hannah Schmidt"]
    }
  ];

  const countries = ["Nepal", "United States", "India", "United Kingdom", "Germany", "Canada", "Australia"];
  const occupations = ["Software Engineer", "Product Manager", "Academic Researcher", "Marketing Specialist", "Operations Lead", "Postgraduate Student", "Business Analyst"];
  const genders = ["Female", "Male", "Non-binary", "Prefer not to say"];
  const ages = ["21-25", "26-32", "33-40", "41-50", "50+"];

  const flattenedQuestions = flattenQuestions(questions);
  const result: Persona[] = [];

  for (let i = 0; i < count; i++) {
    const arch = archetypes[i % archetypes.length];
    const name = arch.names[(i + Math.floor(Math.random() * arch.names.length)) % arch.names.length];
    const country = countries[i % countries.length];
    const occupation = occupations[i % occupations.length];
    const gender = genders[i % genders.length];
    const age = ages[i % ages.length];

    const answers: Record<string, string> = {};

    flattenedQuestions.forEach((q: any) => {
      const entryId = q.entryId || q.id || q.entry_id;
      if (!entryId || entryId === '-') return;

      const options = q.options || q.choices || q.values || [];
      const optsList = Array.isArray(options) ? options.map((o: any) => typeof o === 'string' ? o : o.value || o.label || String(o)) : [];

      if (optsList.length > 0) {
        let selectedOpt = optsList[Math.floor(Math.random() * optsList.length)];
        if (arch.archetype.includes('Innovator') && optsList.length >= 2) {
          selectedOpt = optsList[0];
        } else if (arch.archetype.includes('Skeptic') && optsList.length >= 3) {
          selectedOpt = optsList[Math.min(2, optsList.length - 1)];
        }
        answers[entryId] = selectedOpt;
      } else if (isDateItem(q)) {
        answers[entryId] = getRandomDateString();
      } else if (isTimeItem(q)) {
        answers[entryId] = getRandomTimeString();
      } else {
        if (language.includes('Nepali')) {
          const nepaliTexts = [
            "समग्र अनुभव निकै सन्तोषजनक रह्यो। प्लेटफर्म छिटो र प्रभावकारी छ।",
            "दैनिक प्रयोजनका लागि उपयोगी प्रणाली। केही साना सुधारले अझ स्तरीय बनाउनेछ।",
            "प्रयोग गर्न निकै सहज लाग्यो। समय बचत गर्न निकै मद्दत गर्दछ।",
            "आवश्यक सबै मुख्य सुविधाहरू उपलब्ध छन्। राम्रो काम!"
          ];
          answers[entryId] = nepaliTexts[i % nepaliTexts.length];
        } else if (language.includes('Spanish')) {
          const spanishTexts = [
            "La experiencia general fue muy positiva y cumple con las expectativas.",
            "Herramienta muy práctica e intuitiva para nuestro trabajo cotidiano.",
            "Excelente desempeño y tiempos de respuesta rápidos.",
            "Muy recomendable para automatizar tareas repetitivas."
          ];
          answers[entryId] = spanishTexts[i % spanishTexts.length];
        } else {
          const englishTexts = [
            "Overall experience was exceptionally smooth and met all project requirements.",
            "The automated process saved our team substantial hours of manual input.",
            "Intuitive interface with consistent performance across daily tasks.",
            "Reliable and straightforward functionality that simplifies our survey workflows."
          ];
          answers[entryId] = englishTexts[i % englishTexts.length];
        }
      }
    });

    result.push({
      id: `persona-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
      name,
      archetype: arch.archetype,
      demographics: { age, gender, occupation, country },
      behaviors: arch.behaviors,
      mindset: arch.mindset,
      painPoints: arch.painPoints,
      answers
    });
  }

  return result;
};

export default function App() {
  const { user, profile, loading: authLoading, canSubmitForm, quota, refreshProfile } = useAuth();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [sections, setSections] = useState<FormSection[]>([]);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [rawData, setRawData] = useState<any>(null);
  const [hasFetched, setHasFetched] = useState(false);
  const [isQuestionsExpanded, setIsQuestionsExpanded] = useState(false);

  // Generator State
  const [generationMode, setGenerationMode] = useState<'persona' | 'direct'>('persona');
  const [personaCount, setPersonaCount] = useState<number>(5);
  const [randomCount, setRandomCount] = useState<number>(5);
  const [responseLanguage, setResponseLanguage] = useState<string>('English');
  const [isGeneratingRandom, setIsGeneratingRandom] = useState(false);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedPersonaIds, setSelectedPersonaIds] = useState<Set<string>>(new Set());
  const [generatedUrls, setGeneratedUrls] = useState<string[]>([]);
  const [isAutoSubmitMode, setIsAutoSubmitMode] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [tweakerPersona, setTweakerPersona] = useState<Persona | null>(null);

  // Batch Submission State
  const [isSubmittingAll, setIsSubmittingAll] = useState(false);
  const [submitProgress, setSubmitProgress] = useState<{ current: number; total: number; message: string } | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submittingStatuses, setSubmittingStatuses] = useState<Record<number, 'loading' | 'success' | 'error'>>({});

  const [isDifferenceModalOpen, setIsDifferenceModalOpen] = useState(false);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  // Auth-related state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const cx = cv.getContext('2d');
    if (!cx) return;
    const chars = ' .:-=+*#%@';
    const cw = 9;
    const ch = 13;
    const bl = [
      [0.9, 0.15, 170, 1],
      [0.1, 0.7, 110, 0.7],
      [0.5, 0.9, 260, 0.12],
      [0.6, 0.1, 140, 0.3]
    ];
    const draw = () => {
      const w = (cv.width = cv.clientWidth);
      const h = (cv.height = cv.clientHeight);
      if (!w || !h) return;
      cx.font = '9px ui-monospace,Menlo,monospace';
      cx.textBaseline = 'top';
      for (let y = 0; y < h; y += ch) {
        for (let x = 0; x < w; x += cw) {
          let v = 0.04 + Math.random() * 0.05;
          for (let i = 0; i < bl.length; i++) {
            const b = bl[i];
            const dx = x - b[0] * w;
            const dy = y - b[1] * h;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < b[2]) v += b[3] * (1 - d / b[2]) * (0.5 + Math.random() * 0.7);
          }
          v = Math.min(v, 1);
          const c = chars[Math.floor(v * (chars.length - 1))];
          if (c === ' ') continue;
          cx.fillStyle = `rgba(${Math.round(40 + v * 120)},${Math.round(70 + v * 130)},255,${0.12 + v * 0.85})`;
          cx.fillText(c, x, y);
        }
      }
    };
    draw();
    let t: any;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(draw, 150);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const loadDemoForm = () => {

    const demoUrl = 'https://docs.google.com/forms/d/e/1FAIpQLSc_SampleCustomerSatisfactionSurvey/viewform';
    setUrl(demoUrl);
    setError(null);
    setHasFetched(true);
    setGeneratedUrls([]);
    setPersonas([]);
    setSelectedPersonaIds(new Set());
    setSubmitSuccess(null);

    const demoSections: FormSection[] = [
      {
        id: 0,
        sectionId: 0,
        title: 'Customer Satisfaction & Experience',
        description: 'Please help us enhance our platform by sharing your honest feedback.'
      },
      {
        id: 1,
        sectionId: 1,
        title: 'Work Profile & Usage',
        description: 'A few quick questions regarding your team and typical usage patterns.'
      }
    ];

    const demoQuestions: FormQuestion[] = [
      {
        entryId: 'entry.1001001',
        title: 'Overall Satisfaction',
        description: 'How would you rate your overall experience with our service?',
        type: 'multiple_choice',
        options: ['Very Satisfied', 'Satisfied', 'Neutral', 'Dissatisfied', 'Very Dissatisfied'],
        sectionId: 0
      },
      {
        entryId: 'entry.1001002',
        title: 'Most Valued Feature',
        description: 'Which functionality do you find most useful?',
        type: 'dropdown',
        options: ['Automated Batch Submission', 'AI Persona Generation', 'Direct Link Pre-filling', 'Rate Limit Safe Execution'],
        sectionId: 0
      },
      {
        entryId: 'entry.1001003',
        title: 'Recommendation Score (1 - 10)',
        description: 'How likely are you to recommend us to a colleague or peer?',
        type: 'linear_scale',
        options: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
        sectionId: 0
      },
      {
        entryId: 'entry.1001004',
        title: 'Product Improvement Suggestions',
        description: 'What is one specific feature you would like to see added?',
        type: 'paragraph',
        options: [],
        sectionId: 0
      },
      {
        entryId: 'entry.1001005',
        title: 'Industry / Domain',
        description: 'Which industry best describes your primary work?',
        type: 'multiple_choice',
        options: ['Technology & Software', 'Education & Research', 'Marketing & Growth', 'Healthcare & Life Sciences', 'Other'],
        sectionId: 1
      },
      {
        entryId: 'entry.1001006',
        title: 'Google Form Usage Frequency',
        description: 'How frequently do you work with or analyze Google Forms?',
        type: 'multiple_choice',
        options: ['Daily', 'Weekly', 'Monthly', 'Occasionally'],
        sectionId: 1
      },
      {
        entryId: 'entry.1001007',
        title: 'Project Inception Date',
        description: 'Target starting date for the project rollout.',
        type: 'DateItem',
        options: [],
        sectionId: 1
      },
      {
        entryId: 'entry.1001008',
        title: 'Daily Standup Time',
        description: 'Preferred time window for your sync meeting.',
        type: 'TimeItem',
        options: [],
        sectionId: 1
      }
    ];

    setSections(demoSections);
    setQuestions(demoQuestions);
  };

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    if (!url.includes('docs.google.com/forms') && !url.includes('forms.gle')) {
      setError('Please enter a valid Google Form URL (e.g., docs.google.com/forms/... or forms.gle/...)');
      return;
    }

    setLoading(true);
    setError(null);
    setHasFetched(false);
    setSections([]);
    setQuestions([]);
    setRawData(null);
    setGeneratedUrls([]);
    setPersonas([]);
    setSelectedPersonaIds(new Set());

    try {
      let targetUrl = url;
      if (targetUrl.includes('forms.gle')) {
        try {
          const expandResp = await fetch(`/api/expand-url?url=${encodeURIComponent(targetUrl)}`);
          if (expandResp.ok) {
            const expandData = await expandResp.json();
            if (expandData.expandedUrl) {
              targetUrl = expandData.expandedUrl;
              setUrl(targetUrl);
            }
          }
        } catch (err) {
          console.warn('Failed to expand forms.gle URL:', err);
        }
      }

      let data: any = null;

      // 1. Try local server endpoint first
      try {
        const localResp = await fetch(`/api/fetch-html?url=${encodeURIComponent(targetUrl)}`);
        if (localResp.ok) {
          data = await localResp.json();
        }
      } catch (localErr) {
        console.warn('Local fetch-html attempt failed, trying fallback:', localErr);
      }

      // 2. Fallback to opkl.vercel.app if needed
      if (!data || (!data.questions && !data.formData?.questions)) {
        const response = await fetch(`https://opkl.vercel.app/api/fetch-html?url=${encodeURIComponent(targetUrl)}`);
        if (!response.ok) {
          throw new Error(`Server returned ${response.status}: ${response.statusText}`);
        }
        data = await response.json();
      }

      setRawData(data);
      
      let parsedSections: FormSection[] = [];
      let parsedQuestions: FormQuestion[] = [];

      const targetData = data.formData || data;

      if (targetData.sections && Array.isArray(targetData.sections)) {
        parsedSections = targetData.sections;
      }
      
      if (targetData.questions && Array.isArray(targetData.questions)) {
        parsedQuestions = targetData.questions;
      }

      if (parsedSections.length === 0 && parsedQuestions.length === 0) {
        Object.keys(targetData).forEach(key => {
          if (Array.isArray(targetData[key])) {
            if (key.toLowerCase().includes('section')) parsedSections = targetData[key];
            else if (key.toLowerCase().includes('question') || key.toLowerCase().includes('field')) parsedQuestions = targetData[key];
          }
        });
        
        // If still empty and it's an array itself
        if (Array.isArray(targetData)) {
            parsedQuestions = targetData; // fallback mapping all to questions
        }
      }

      setSections(parsedSections);
      setQuestions(flattenQuestions(parsedQuestions));
      setHasFetched(true);

    } catch (err: any) {
      console.error(err);
      setError(err.message || 'An unexpected error occurred while fetching the form details.');
    } finally {
      setLoading(false);
    }
  };

  const [isGeneratingPersonas, setIsGeneratingPersonas] = useState(false);

  const fetchPersonas = async () => {
    setIsGeneratingPersonas(true);
    setError(null);
    try {
      setPersonas([]);
      setSelectedPersonaIds(new Set());
      setGeneratedUrls([]);

      let lastErrorMsg = '';
      let successCount = 0;

      // Generate in parallel
      const promises = Array.from({ length: personaCount }).map(async (_, i) => {
        try {
          const response = await fetch('/api/generate-personas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questions, variantIndex: i, totalVariants: personaCount, responseLanguage })
          });

          if (!response.ok) {
            const errData = await response.json().catch(() => null);
            const msg = errData?.error || `HTTP ${response.status}: ${response.statusText}`;
            lastErrorMsg = msg;
            console.error(`Error generating persona variant ${i + 1}:`, msg);
            return;
          }
          
          const data = await response.json();
          const newPersona = data.persona || (Array.isArray(data.personas) && data.personas[0]);
          if (!newPersona || !newPersona.id) return;
          
          successCount++;
          setPersonas(prev => {
            const updated = [...prev, newPersona];
            setSelectedPersonaIds(new Set(updated.map(p => p.id)));
            return updated;
          });
        } catch (err: any) {
          console.error("Persona fetch error:", err);
          lastErrorMsg = err?.message || 'Network error';
        }
      });

      await Promise.all(promises);

      // Fill in gaps if some or all parallel requests failed due to rate limits or errors
      if (successCount < personaCount) {
        const missingCount = personaCount - successCount;
        const fallbackPersonas = generateClientPersonas(questions, missingCount, responseLanguage);
        
        setPersonas(prev => {
          const updated = [...prev, ...fallbackPersonas];
          setSelectedPersonaIds(new Set(updated.map(p => p.id)));
          return updated;
        });

        if (successCount === 0) {
          if (lastErrorMsg.includes('NVIDIA_API_KEY') || lastErrorMsg.includes('Vercel Environment Variables')) {
            setError('Configuration Notice: NVIDIA_API_KEY is not configured in your environment variables. Generated realistic offline personas as a fallback. Add NVIDIA_API_KEY to your .env file (or Vercel Environment Variables) to enable live NVIDIA AI generation.');
          } else if (lastErrorMsg) {
            setError(`AI generation service notice: ${lastErrorMsg}. Generated offline survey personas as fallback.`);
          }
        } else {
          setError(`Notice: Generated ${successCount} AI personas. The remaining ${missingCount} were generated offline to fulfill the request due to API rate limits or network issues.`);
        }
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error generating personas');
    } finally {
      setIsGeneratingPersonas(false);
    }
  };

  const fetchRandomResponses = async () => {
    setIsGeneratingRandom(true);
    setError(null);
    try {
      let items: { answers: Record<string, string> }[] = [];
      setPersonas([]);
      setSelectedPersonaIds(new Set());
      setGeneratedUrls([]);

      let lastErrorMsg = '';

      // Generate in parallel
      const promises = Array.from({ length: randomCount }).map(async (_, i) => {
        try {
          const response = await fetch('/api/generate-random-responses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questions, responseLanguage })
          });
          
          if (response.ok) {
            const data = await response.json();
            const item = data.item || (Array.isArray(data.items) && data.items[0]);
            if (item) {
               items.push(item);
               
               // Format pseudo-persona
               const newPersona: Persona = {
                 id: `random-${Date.now()}-${i}`,
                 name: `Respondent #${i + 1}`,
                 archetype: 'Uncorrelated Random',
                 demographics: { age: 'N/A', gender: 'N/A', occupation: 'Survey Participant', country: 'Global' },
                 behaviors: 'Uncorrelated independent random response',
                 mindset: 'Neutral / Independent',
                 painPoints: 'None',
                 answers: item.answers
               };
               
               setPersonas(prev => {
                 const updated = [...prev, newPersona];
                 setSelectedPersonaIds(new Set(updated.map(p => p.id)));
                 return updated;
               });
            }
          } else {
            const errData = await response.json().catch(() => null);
            const msg = errData?.error || `HTTP ${response.status}: ${response.statusText}`;
            lastErrorMsg = msg;
            console.error(`Error fetching random response ${i + 1}:`, msg);
          }
        } catch (e: any) {
          console.warn('API random response generation failed:', e);
          lastErrorMsg = e?.message || 'Network error';
        }
      });

      await Promise.all(promises);

      // Fill in gaps if some parallel requests failed
      if (items.length < randomCount) {
        const missingCount = randomCount - items.length;
        const fallbackItems = generateClientRandomResponses(questions, missingCount);
        const newPersonas: Persona[] = fallbackItems.map((item, idx) => ({
          id: `random-${Date.now()}-fallback-${idx}`,
          name: `Respondent (Offline) #${items.length + idx + 1}`,
          archetype: 'Uncorrelated Random',
          demographics: { age: 'N/A', gender: 'N/A', occupation: 'Survey Participant', country: 'Global' },
          behaviors: 'Uncorrelated independent random response',
          mindset: 'Neutral / Independent',
          painPoints: 'None',
          answers: item.answers
        }));

        setPersonas(prev => {
          const updated = [...prev, ...newPersonas];
          setSelectedPersonaIds(new Set(updated.map(p => p.id)));
          return updated;
        });

        if (items.length === 0) {
          if (lastErrorMsg.includes('NVIDIA_API_KEY') || lastErrorMsg.includes('Vercel Environment Variables')) {
            setError('Configuration Notice: NVIDIA_API_KEY is not configured in your environment variables. Generated offline random responses as fallback. Add NVIDIA_API_KEY to your .env file (or Vercel Environment Variables) to enable live NVIDIA AI generation.');
          } else if (lastErrorMsg) {
            setError(`Response generation notice: ${lastErrorMsg}. Generated offline random responses.`);
          }
        } else {
           setError(`Notice: Generated ${items.length} AI responses. The remaining ${missingCount} were generated offline to fulfill the request due to API rate limits or network issues.`);
        }
      }

    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error generating random responses');
    } finally {
      setIsGeneratingRandom(false);
    }
  };

  const togglePersona = (id: string) => {
    const newSet = new Set(selectedPersonaIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedPersonaIds(newSet);
  };

  const toggleAllPersonas = () => {
    if (selectedPersonaIds.size === personas.length) setSelectedPersonaIds(new Set());
    else setSelectedPersonaIds(new Set(personas.map(p => p.id)));
  };

  const ensureExpandedUrl = async (inputUrl: string): Promise<string> => {
    if (inputUrl.includes('forms.gle')) {
      try {
        const expandResp = await fetch(`/api/expand-url?url=${encodeURIComponent(inputUrl)}`);
        if (expandResp.ok) {
          const expandData = await expandResp.json();
          if (expandData.expandedUrl) {
            return expandData.expandedUrl;
          }
        }
      } catch (err) {
        console.warn('Failed to expand forms.gle URL:', err);
      }
    }
    return inputUrl;
  };

  const handleGenerateUrls = async () => {
    const resolvedUrl = await ensureExpandedUrl(url);
    if (resolvedUrl !== url) setUrl(resolvedUrl);
    let baseUrl = resolvedUrl.split('?')[0].replace(/\/(edit|formResponse)\/?$/i, '/viewform');
    if (!baseUrl.endsWith('/viewform')) {
      baseUrl = baseUrl.replace(/\/$/, '') + '/viewform';
    }
    const generated: string[] = [];
    const selectedPersonas = personas.filter(p => selectedPersonaIds.has(p.id));

    const flatQList = flattenQuestions(questions);
    selectedPersonas.forEach(persona => {
      const params = new URLSearchParams();
      params.append('usp', 'pp_url');

      if (persona.answers) {
        Object.entries(persona.answers).forEach(([rawEntryId, answer]) => {
          if (answer !== undefined && answer !== null && answer !== '') {
            const entryId = /^\d+$/.test(rawEntryId) ? `entry.${rawEntryId}` : rawEntryId;
            let finalAnswer = String(answer);
            const matchingQ = flatQList.find(q => {
              const qId = q.entryId || q.id || q.entry_id;
              const normQId = qId && /^\d+$/.test(String(qId)) ? `entry.${qId}` : qId;
              return normQId === entryId;
            });
            if (matchingQ) {
              if (isDateItem(matchingQ)) {
                finalAnswer = normalizeDateAnswer(finalAnswer);
                params.append(entryId, finalAnswer);
              } else if (isTimeItem(matchingQ)) {
                finalAnswer = normalizeTimeAnswer(finalAnswer);
                params.append(entryId, finalAnswer);
              } else {
                params.append(entryId, finalAnswer);
              }
            } else {
              params.append(entryId, finalAnswer);
            }
          }
        });
      }

      generated.push(`${baseUrl}?${params.toString()}`);
    });
    
    setGeneratedUrls(generated);
  };

  const displayedUrls = generatedUrls.map(u => 
    isAutoSubmitMode ? convertToAutoSubmissionUrl(u, questions, sections) : u
  );

  const copyToClipboard = async (text: string, index: number) => {
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
    }
  };

  const copyAll = async () => {
    const success = await copyTextToClipboard(displayedUrls.join('\n'));
    if (success) {
      setCopiedIndex(-1);
      setTimeout(() => setCopiedIndex(null), 2000);
    }
  };

  const handleSubmitAllResponses = async () => {
    if (generatedUrls.length === 0) return;

    if (!user) {
      setError('Please sign in to submit responses. Free accounts get 10 submissions per day.');
      setAuthMode('signin');
      setShowAuthModal(true);
      return;
    }

    // Daily quota check (server enforces it again per submission)
    const remaining = quota.remaining;
    if (remaining !== null) {
      if (remaining <= 0) {
        setError(`Daily limit reached: ${quota.used}/${quota.limit} submissions used on the ${planName(quota.plan)} plan. Upgrade for a higher limit, or try again after midnight.`);
        return;
      }
      if (generatedUrls.length > remaining) {
        setError(`You have ${remaining} of ${quota.limit} daily submissions left on the ${planName(quota.plan)} plan, but selected ${generatedUrls.length}. Reduce the batch or upgrade your plan.`);
        return;
      }
    }
    
    setIsSubmittingAll(true);
    setSubmitSuccess(null);
    setError(null);
    setSubmittingStatuses({});
    let quotaExhausted = false;

    // Ensure all target URLs are in auto-submission format using verified inclusive pageHistory
    const autoSubmitUrls = generatedUrls.map(u => 
      convertToAutoSubmissionUrl(u, questions, sections)
    );

    const total = autoSubmitUrls.length;
    let successCount = 0;
    let failCount = 0;
    let lastFailReason = '';

    for (let i = 0; i < total; i++) {
      const targetUrl = autoSubmitUrls[i];
      setSubmitProgress({
        current: i + 1,
        total,
        message: `Submitting response ${i + 1} of ${total}...`
      });
      setSubmittingStatuses(prev => ({ ...prev, [i]: 'loading' }));

      try {
        const res = await fetch('/api/submit-single-form', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl })
        });
        const data = await res.json().catch(() => null);

        if (res.ok && data?.success) {
          successCount++;
          setSubmittingStatuses(prev => ({ ...prev, [i]: 'success' }));
          // Consume one unit from today's server-side quota
          try {
            const { data: quotaResult, error: quotaError } = await profiles.consumeSubmission();
            if (!quotaError && quotaResult && !quotaResult.allowed) {
              quotaExhausted = true;
              lastFailReason = `Daily limit of ${quotaResult.limit} submissions reached on the ${planName(quotaResult.plan)} plan.`;
              break;
            }
          } catch (err) {
            console.warn('Failed to record submission against quota:', err);
          }
        } else {
          failCount++;
          lastFailReason = data?.error || `HTTP ${res.status}: Google Forms did not confirm recording the response.`;
          setSubmittingStatuses(prev => ({ ...prev, [i]: 'error' }));
        }
      } catch (err: any) {
        failCount++;
        lastFailReason = err?.message || 'Network error while reaching submission server.';
        setSubmittingStatuses(prev => ({ ...prev, [i]: 'error' }));
        console.error(`Failed to submit response ${i + 1}:`, err);
      }

      // Security delay between requests (~1.2s - 1.5s) to avoid triggering Google anti-spam rate limits
      if (i < total - 1) {
        setSubmitProgress({
          current: i + 1,
          total,
          message: `Pausing to respect Google anti-spam pacing... (${i + 1}/${total})`
        });
        const delay = 1200 + Math.floor(Math.random() * 400);
        await new Promise(r => setTimeout(r, delay));
      }
    }

    setIsSubmittingAll(false);
    setSubmitProgress(null);
    await refreshProfile();

    if (quotaExhausted) {
      setSubmitSuccess(`Submitted ${successCount} of ${total} responses before the daily limit was reached.`);
      setError(`${lastFailReason} Upgrade your plan or continue tomorrow.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (successCount === total) {
      setSubmitSuccess(`Successfully submitted all ${successCount} form responses to Google Forms!`);
      setPersonas([]);
      setGeneratedUrls([]);
      setSelectedPersonaIds(new Set());
      setIsAutoSubmitMode(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (successCount > 0) {
      setSubmitSuccess(`Partially submitted: ${successCount} of ${total} responses recorded.`);
      setError(`${failCount} of ${total} responses were rejected by Google Forms. ${lastFailReason}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setError(`Submission failed: 0 of ${total} responses were recorded by Google Forms. ${lastFailReason}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmitSingleResponse = async (index: number, originalUrl: string) => {
    if (!user) {
      setError('Please sign in to submit responses. Free accounts get 10 submissions per day.');
      setAuthMode('signin');
      setShowAuthModal(true);
      return;
    }

    if (quota.remaining !== null && quota.remaining <= 0) {
      setError(`Daily limit reached: ${quota.used}/${quota.limit} submissions used on the ${planName(quota.plan)} plan. Upgrade or try again after midnight.`);
      setSubmittingStatuses(prev => ({ ...prev, [index]: 'error' }));
      return;
    }

    setSubmittingStatuses(prev => ({ ...prev, [index]: 'loading' }));
    setError(null);
    const targetUrl = convertToAutoSubmissionUrl(originalUrl, questions, sections);
    try {
      const res = await fetch('/api/submit-single-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl })
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setSubmittingStatuses(prev => ({ ...prev, [index]: 'success' }));
        // Consume one unit from today's server-side quota
        try {
          const { data: quotaResult } = await profiles.consumeSubmission();
          if (quotaResult && !quotaResult.allowed) {
            setError(`Response recorded, but the daily limit of ${quotaResult.limit} is now reached on the ${planName(quotaResult.plan)} plan.`);
          }
          await refreshProfile();
        } catch (err) {
          console.warn('Failed to record submission against quota:', err);
        }
      } else {
        setSubmittingStatuses(prev => ({ ...prev, [index]: 'error' }));
        setError(data?.error || `Response #${index + 1} was rejected by Google Forms (HTTP ${res.status}).`);
      }
    } catch (err: any) {
      console.error(`Failed to submit single response:`, err);
      setSubmittingStatuses(prev => ({ ...prev, [index]: 'error' }));
      setError(err?.message || `Failed to submit Response #${index + 1}.`);
    }
  };

  return (
    <div className="min-h-screen bg-[#f2f2f0] text-[#111] font-sans selection:bg-[#2b3cff]/20">

      {isDifferenceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07071a]/70">
          <div className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] p-6 max-w-lg w-full relative shadow-2xl">
            <button 
              onClick={() => setIsDifferenceModalOpen(false)}
              className="absolute top-4 right-4 text-[#888] hover:text-[#111] transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 mb-4">
              <h2 className="text-xl font-medium text-[#111] tracking-[-0.02em]">Generator Modes Comparison</h2>
            </div>

            <div className="space-y-3.5 text-sm mb-6">
              <div className="p-4 bg-[#f7f7f5] border border-[#e3e3e3]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 font-semibold text-[#111]">
                    <Users className="w-4 h-4 text-[var(--blue)]" />
                    <span>Persona-Based Generator</span>
                  </div>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 bg-[#e8ebff] text-[var(--blue)] font-semibold">
                    Free
                  </span>
                </div>
                <p className="text-[#555] text-xs leading-relaxed mb-2.5">
                  Builds realistic, coherent respondent profiles (archetypes, demographics, behaviors, mindsets, pain points) and answers every question from that persona's perspective.
                </p>
                <ul className="text-xs text-[#666] space-y-1.5 list-disc list-inside">
                  <li>Consistent ratings across multiple-choice grid &amp; Likert matrices.</li>
                  <li>Natural open-ended answers tailored to background &amp; personality.</li>
                  <li>Ideal for user research, audience simulations, and prototype testing.</li>
                </ul>
              </div>

              <div className="p-4 bg-[#f7f7f5] border border-[#e3e3e3]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 font-semibold text-[#111]">
                    <Shuffle className="w-4 h-4 text-[var(--blue)]" />
                    <span>Direct Random Generator</span>
                  </div>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 bg-[#f7f7f5] text-[#555] border border-[#d8d8d4] font-semibold">
                    Free
                  </span>
                </div>
                <p className="text-[#555] text-xs leading-relaxed mb-2.5">
                  Generates uncorrelated, independent random answers for each question without underlying personality traits.
                </p>
                <ul className="text-xs text-[#666] space-y-1.5 list-disc list-inside">
                  <li>Zero correlation between questions or respondent identities.</li>
                  <li>Uniform distribution across categorical options and scales.</li>
                  <li>Ideal for stress-testing forms and quick synthetic sample data.</li>
                </ul>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setIsDifferenceModalOpen(false)}
                className="btn-cta px-5 py-2 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-2 pb-16">
        {/* Top Nav */}
        <nav className="bg-white border border-[#e3e3e3] h-[58px] flex items-center justify-between px-6 mb-2.5">
          <div className="flex items-center gap-2.5 font-medium text-[17px] text-[#111]">
            <svg width="22" height="20" viewBox="0 0 22 20" fill="#2b3cff" className="shrink-0">
              <path d="M0 4 5 0h17v7H9l-4 3H0zM22 16l-5 4H0v-7h13l4-3h5z"/>
            </svg>
            <span>Form Automator</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#pricing" className="text-[13px] text-[#555] hover:text-[#111] transition-colors hidden sm:inline">
              Pricing
            </a>
            <UserMenu 
              onProfileClick={() => setShowProfileModal(true)}
              onSignInClick={() => { setAuthMode('signin'); setShowAuthModal(true); }}
            />
          </div>
        </nav>

        {/* Hero Section */}
        <section className="relative bg-[#07071a] text-white overflow-hidden text-center py-20 sm:py-24 px-5 mb-10">
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />
          <div className="relative z-10">
            <div className="inline-block border border-[#3340c9] bg-[rgba(40,50,160,0.18)] px-3 py-1.5 text-[11px] text-[#c9cdf5] mb-8 font-normal">
              Survey automation
            </div>
            <h1 className="font-normal text-[clamp(42px,7.5vw,84px)] tracking-[-0.035em] leading-[1.05] text-white my-2">
              Google Form <span className="text-[#5d6dff]" style={{ textShadow: '0 0 36px rgba(93,109,255,0.65)' }}>Automator.</span>
            </h1>
            <p className="max-w-[500px] mx-auto mt-7 text-[#d3d4e4] text-[15.5px] leading-relaxed">
              Automate Google Form submissions with realistic survey personas, pre-filled links, and instant batch responses in seconds.
            </p>

            <form onSubmit={handleFetch} className="flex flex-col sm:flex-row gap-2.5 max-w-[660px] mx-auto mt-9">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Paste Google Form Link here..."
                aria-label="Google Form link"
                className="flex-1 min-w-0 bg-[rgba(10,10,24,0.85)] text-white border border-[#4a4b5c] px-4 py-3.5 text-sm focus:outline-none focus:border-[#8a8cff] placeholder-[#777] transition-colors"
                required
              />
              <button
                type="submit"
                disabled={loading}
                className="bg-white text-[#111] border border-white font-medium text-[13px] px-6 py-3.5 hover:bg-neutral-100 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#111]" />
                    <span>Extracting...</span>
                  </>
                ) : (
                  'Extract Data'
                )}
              </button>
            </form>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0, mt: 0 }}
                  animate={{ opacity: 1, height: 'auto', mt: 16 }}
                  exit={{ opacity: 0, height: 0, mt: 0 }}
                  className="overflow-hidden max-w-[660px] mx-auto text-left"
                >
                  <div className="flex items-start gap-3 p-3.5 bg-red-950/80 text-red-200 border border-red-500/50 text-xs leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <p>{error}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>

        {submitSuccess && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 p-4 bg-[#eef0ff] border border-[#c9cfff] text-[#111] flex items-center justify-between gap-3 text-xs leading-relaxed"
          >
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-[var(--blue)] shrink-0" />
              <div>
                <p className="font-semibold text-[#111]">{submitSuccess}</p>
                <p className="text-[#555]">Previously generated personas have been dismissed. You can now generate a new batch or analyze a new form.</p>
              </div>
            </div>
            <button 
              onClick={() => setSubmitSuccess(null)}
              className="p-1 hover:bg-[#c9cfff]/40 text-[#555] hover:text-[#111] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {/* Results */}
        <AnimatePresence mode="wait">
          {hasFetched && !loading && (
            <motion.div
              key="results"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-11"
            >
              {/* Sections Table */}
              <section className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <h2 className="font-normal text-[clamp(24px,3.4vw,32px)] tracking-[-0.03em] text-[#111] flex items-center gap-2.5">
                    Form Sections
                    <span className="font-mono text-[11px] bg-[#e8ebff] text-[var(--blue)] px-2 py-0.5 tracking-normal">
                      {sections.length}
                    </span>
                  </h2>
                </div>
                
                <div className="bg-white border border-[#cfcfcf]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px] border-collapse min-w-[560px]">
                      <thead>
                        <tr>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] sticky top-0 w-40">
                            Section ID
                          </th>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] sticky top-0 w-64">
                            Title
                          </th>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] sticky top-0">
                            Description
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sections.length > 0 ? (
                          sections.map((section, idx) => (
                            <tr key={idx} className="hover:bg-[#fcfcfb] transition-colors">
                              <td className="px-4 py-3.5 border-b border-[#eee] font-mono text-xs text-[#888]">
                                {getSectionId(section)}
                              </td>
                              <td className="px-4 py-3.5 border-b border-[#eee] font-medium text-[#111] whitespace-normal">
                                {getTitle(section)}
                              </td>
                              <td className="px-4 py-3.5 border-b border-[#eee] text-[#444] whitespace-normal min-w-[300px]">
                                {getDescription(section)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={3} className="px-4 py-8 text-center text-[#888] text-[13px]">
                              No sections found in this form.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* Questions Table */}
              <section className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h2 className="font-normal text-[clamp(24px,3.4vw,32px)] tracking-[-0.03em] text-[#111] flex items-center gap-2.5">
                      Form Questions
                      <span className="font-mono text-[11px] bg-[#e8ebff] text-[var(--blue)] px-2 py-0.5 tracking-normal">
                        {questions.length}
                      </span>
                      {!isQuestionsExpanded && questions.length > 4 && (
                        <small className="font-mono text-[10px] text-[#888] tracking-normal font-normal">
                          (Showing 4 of {questions.length})
                        </small>
                      )}
                    </h2>
                  </div>

                  {questions.length > 4 && (
                    <button
                      onClick={() => setIsQuestionsExpanded(!isQuestionsExpanded)}
                      className="btn-ghost text-xs px-3.5 py-2 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                    >
                      {isQuestionsExpanded ? (
                        <>
                          <span>Collapse List ⌃</span>
                        </>
                      ) : (
                        <>
                          <span>Expand All ({questions.length} Questions) ⌄</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="bg-white border border-[#cfcfcf]">
                  <div className={`overflow-x-auto transition-all ${!isQuestionsExpanded && questions.length > 4 ? 'max-h-[290px] overflow-y-auto' : ''}`}>
                    <table className="w-full text-left text-[13px] border-collapse min-w-[560px]">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] w-28">
                            Section
                          </th>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] w-72">
                            Title
                          </th>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5] w-32">
                            Type
                          </th>
                          <th className="font-mono text-[9px] tracking-[0.1em] uppercase text-[#888] px-4 py-3.5 border-b border-[#e3e3e3] bg-[#f7f7f5]">
                            Options
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {questions.length > 0 ? (
                          (isQuestionsExpanded ? questions : questions.slice(0, 4)).map((question, idx) => (
                            <tr key={idx} className="hover:bg-[#fcfcfb] transition-colors">
                              <td className="px-4 py-3.5 border-b border-[#eee] font-mono text-xs text-[#888]">
                                {getQuestionSection(question)}
                              </td>
                              <td className="px-4 py-3.5 border-b border-[#eee] font-medium text-[#111] whitespace-normal">
                                {getTitle(question)}
                              </td>
                              <td className="px-4 py-3.5 border-b border-[#eee]">
                                {isDateItem(question) ? (
                                  <span className="inline-block bg-[#e8ebff] text-[var(--blue)] font-mono text-[10px] px-2 py-0.5">
                                    DateItem
                                  </span>
                                ) : isTimeItem(question) ? (
                                  <span className="inline-block bg-[#e8ebff] text-[var(--blue)] font-mono text-[10px] px-2 py-0.5">
                                    TimeItem
                                  </span>
                                ) : (
                                  <span className="inline-block bg-[#e8ebff] text-[var(--blue)] font-mono text-[10px] px-2 py-0.5">
                                    {getType(question)}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 border-b border-[#eee] whitespace-normal min-w-[200px]">
                                <div className="flex flex-wrap gap-1">
                                  {getOptions(question).length > 0 ? (
                                    getOptions(question).map((opt: any, oIdx: number) => (
                                      <span 
                                        key={oIdx} 
                                        className="inline-block border border-[#d8d8d4] bg-[#f7f7f5] text-[#555] text-[11px] px-2 py-0.5 mr-1 mb-1"
                                      >
                                        {typeof opt === 'string' ? opt : opt.value || opt.label || JSON.stringify(opt)}
                                      </span>
                                    ))
                                  ) : isDateItem(question) ? (
                                    <span className="inline-flex items-center gap-1 text-[#2b3cff] font-mono text-[11px] bg-[#e8ebff] px-2 py-0.5">
                                      Format: Date (YYYY-MM-DD)
                                    </span>
                                  ) : isTimeItem(question) ? (
                                    <span className="inline-flex items-center gap-1 text-[#2b3cff] font-mono text-[11px] bg-[#e8ebff] px-2 py-0.5">
                                      Format: Time (HH:MM)
                                    </span>
                                  ) : (
                                    <span className="text-[#888] italic text-[11px]">No options</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-[#888] text-[13px]">
                              No questions found in this form.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  
                  {!isQuestionsExpanded && questions.length > 4 && (
                    <div className="flex justify-between items-center px-4 py-2.5 border-t border-[#e3e3e3] bg-[#f7f7f5] text-[11px] text-[#777]">
                      <span>Showing first 4 questions of {questions.length} total.</span>
                      <button
                        onClick={() => setIsQuestionsExpanded(true)}
                        className="bg-transparent border-0 text-[var(--blue)] font-semibold text-xs cursor-pointer hover:underline flex items-center gap-1"
                      >
                        Expand All ⌄
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Response Generator Section */}
              <section className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="font-normal text-[clamp(24px,3.4vw,32px)] tracking-[-0.03em] text-[#111] flex items-center gap-2">
                    {generationMode === 'persona' ? (
                      <>Persona-Based <em className="not-italic text-[var(--blue)]">Generator</em></>
                    ) : (
                      <>Direct Random <em className="not-italic text-[var(--blue)]">Responses</em></>
                    )}
                  </h2>

                  {/* Mode Selector Tabs & Info */}
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="flex border border-[#cfcfcf] bg-white p-[2px]">
                      <button
                        onClick={() => {
                          setGenerationMode('persona');
                          setGeneratedUrls([]);
                          setPersonas([]);
                        }}
                        className={`text-xs px-3.5 py-2 transition-colors cursor-pointer ${
                          generationMode === 'persona'
                            ? 'bg-[var(--blue)] text-white font-semibold'
                            : 'bg-transparent text-[#666] hover:text-[#111]'
                        }`}
                      >
                        Persona Generator
                      </button>
                      <button
                        onClick={() => {
                          setGenerationMode('direct');
                          setGeneratedUrls([]);
                          setPersonas([]);
                        }}
                        className={`text-xs px-3.5 py-2 transition-colors cursor-pointer ${
                          generationMode === 'direct'
                            ? 'bg-[var(--blue)] text-white font-semibold'
                            : 'bg-transparent text-[#666] hover:text-[#111]'
                        }`}
                      >
                        Direct Random Responses
                      </button>
                    </div>

                    <button
                      onClick={() => setIsDifferenceModalOpen(true)}
                      className="btn-ghost text-xs px-3.5 py-2 flex items-center gap-1.5 cursor-pointer"
                      title="Learn difference between Persona Generator and Direct Random Responses"
                    >
                      Compare Modes
                    </button>
                  </div>
                </div>
                
                <div className="bg-white border border-[#cfcfcf] p-6 text-[13px] text-[#555]">
                  {/* Language Selector */}
                  <div className="mb-5 pb-5 border-b border-[#eee]">
                    <label className="block text-xs font-medium text-[#111] mb-2">
                      Response Language &amp; Tone (For Open-Ended Texts)
                    </label>
                    <select
                      value={responseLanguage}
                      onChange={(e) => setResponseLanguage(e.target.value)}
                      className="w-full sm:w-64 px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors cursor-pointer"
                    >
                      <option value="English">English (Default)</option>
                      <option value="Spanish">Spanish</option>
                      <option value="French">French</option>
                      <option value="German">German</option>
                      <option value="Hindi / Hinglish">Hindi / Hinglish</option>
                      <option value="Nepali / Nepanglish">Nepali / Nepanglish</option>
                      <option value="Auto-detect based on form questions">Auto (Detect from questions)</option>
                    </select>
                  </div>

                  {generationMode === 'persona' ? (
                    <>
                      <div className="bg-[#eef0ff] border border-[#c9cfff] p-3 text-xs text-[#333] leading-relaxed mb-5">
                        <strong>Persona Generator:</strong> Uses advanced models to create realistic, coherent user profiles (archetypes, demographics) and answers survey questions consistently as that persona.
                      </div>
                      {/* Step 1: Generate Personas */}
                      <div className="flex flex-col sm:flex-row items-end gap-3 mb-6">
                        <div className="w-full sm:w-56 space-y-1.5">
                          <label className="block text-xs font-medium text-[#111]">
                            How many personas to create?
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="50"
                            value={personaCount}
                            onChange={(e) => setPersonaCount(parseInt(e.target.value) || 1)}
                            className="w-full px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                          />
                        </div>
                        <button
                          onClick={fetchPersonas}
                          disabled={isGeneratingPersonas}
                          className="btn-cta px-5 py-2.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto"
                        >
                          {isGeneratingPersonas ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Generating ({personas.length} / {personaCount})...</span>
                            </>
                          ) : 'Generate Personas'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Direct Random Response Generator */}
                      <div className="space-y-4">
                        <div className="bg-[#eef0ff] border border-[#c9cfff] p-3 text-xs text-[#333] leading-relaxed mb-5">
                          <strong>Direct Random Responses:</strong> Fills every question with a random valid option. Fast, and no persona is needed.
                        </div>
                        <div className="flex flex-col sm:flex-row items-end gap-3 mb-6">
                          <div className="w-full sm:w-56 space-y-1.5">
                            <label className="block text-xs font-medium text-[#111]">
                              How many responses to generate?
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="50"
                              value={randomCount}
                              onChange={(e) => setRandomCount(parseInt(e.target.value) || 1)}
                              className="w-full px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                            />
                          </div>
                          <button
                            onClick={fetchRandomResponses}
                            disabled={isGeneratingRandom}
                            className="btn-cta px-5 py-2.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto"
                          >
                            {isGeneratingRandom ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Generating ({personas.length} / {randomCount})...</span>
                              </>
                            ) : (
                              <>
                                <Shuffle className="w-3.5 h-3.5" />
                                <span>Generate {randomCount} Response{randomCount !== 1 && 's'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Step 2: Select Personas & Generate URLs */}
                  {personas.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="space-y-5 border-t border-[#eee] pt-5"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#111] uppercase font-mono tracking-wider">Personas</h3>
                        <button
                          onClick={toggleAllPersonas}
                          className="text-xs text-[var(--blue)] hover:underline font-medium transition-colors cursor-pointer"
                        >
                          {selectedPersonaIds.size === personas.length ? 'Deselect All' : 'Select All'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[400px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
                        {personas.map(p => (
                          <div
                            key={p.id}
                            onClick={() => togglePersona(p.id)}
                            className={`p-4 border cursor-pointer transition-all ${
                              selectedPersonaIds.has(p.id)
                                ? 'border-[var(--blue)] bg-[#eef0ff]/40 shadow-xs'
                                : 'border-[#cfcfcf] bg-white hover:border-[#888]'
                            }`}
                          >
                            <div className="flex items-start justify-between mb-2">
                              <div className="font-medium text-[#111] text-sm truncate pr-2">{p.name}</div>
                              <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTweakerPersona(p);
                                  }}
                                  className="text-[#888] hover:text-[var(--blue)] transition-colors p-0.5 cursor-pointer"
                                  title="Tweak responses"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {selectedPersonaIds.has(p.id) ? (
                                  <CheckSquare className="w-4 h-4 text-[var(--blue)]" />
                                ) : (
                                  <Square className="w-4 h-4 text-[#aaa]" />
                                )}
                              </div>
                            </div>
                            <div className="text-xs text-[#555] space-y-1.5">
                              <div className="inline-block bg-[#e8ebff] text-[var(--blue)] font-mono text-[10px] px-2 py-0.5">{p.archetype}</div>
                              <div className="text-[11px] text-[#777]">{p.demographics?.age} • {p.demographics?.occupation} • {p.demographics?.country}</div>
                              <div className="text-[11px] text-[#555] italic line-clamp-3 leading-relaxed">"{p.mindset}"</div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end pt-3 border-t border-[#eee]">
                        <button
                          onClick={handleGenerateUrls}
                          disabled={selectedPersonaIds.size === 0}
                          className="btn-cta px-5 py-2.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                        >
                          Generate Response{selectedPersonaIds.size !== 1 && 's'} for {selectedPersonaIds.size} Persona{selectedPersonaIds.size !== 1 && 's'}
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* Step 3: View URLs */}
                  {generatedUrls.length > 0 && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-6 space-y-4 pt-5 border-t border-[#eee]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-semibold text-[#111] uppercase font-mono tracking-wider">
                            {isAutoSubmitMode ? 'Auto-Submission Responses' : 'Pre-Filled Responses'} ({generatedUrls.length})
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={handleSubmitAllResponses}
                            disabled={isSubmittingAll || generatedUrls.length === 0}
                            className="btn-cta px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {isSubmittingAll ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                                Submitting ({submitProgress?.current}/{submitProgress?.total})
                              </>
                            ) : (
                              <>
                                <Send className="w-3.5 h-3.5 text-white" />
                                Submit All Responses
                              </>
                            )}
                          </button>
                          <button
                            onClick={copyAll}
                            className="btn-ghost px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedIndex === -1 ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedIndex === -1 ? 'Copied All!' : 'Copy All'}
                          </button>
                        </div>
                      </div>

                      {submitProgress && (
                        <div className="p-3.5 bg-[#eef0ff] border border-[#c9cfff] space-y-2 text-xs">
                          <div className="flex items-center justify-between text-[#111] font-medium">
                            <span className="flex items-center gap-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--blue)] shrink-0" />
                              {submitProgress.message}
                            </span>
                            <span className="font-mono text-[var(--blue)]">{Math.round((submitProgress.current / submitProgress.total) * 100)}%</span>
                          </div>
                          <div className="w-full bg-[#c9cfff]/50 h-1.5 overflow-hidden">
                            <div 
                              className="bg-[var(--blue)] h-1.5 transition-all duration-300" 
                              style={{ width: `${(submitProgress.current / submitProgress.total) * 100}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-[#666]">
                            * Including ~1.2s delay between submissions to respect Google anti-spam &amp; rate limiting guidelines.
                          </p>
                        </div>
                      )}

                      <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
                        {displayedUrls.map((gUrl, idx) => {
                          const persona = personas.filter(p => selectedPersonaIds.has(p.id))[idx];
                          return (
                            <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-white border border-[#cfcfcf] hover:border-[#888] transition-colors">
                              <div className="flex-1 overflow-hidden">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-[#111]">
                                    Response #{idx + 1}{persona ? ` • ${persona.name}` : ''}
                                  </span>
                                  {persona?.archetype && (
                                    <span className="text-[10px] font-mono text-[var(--blue)] bg-[#e8ebff] px-1.5 py-0.5">
                                      {persona.archetype}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  onClick={() => handleSubmitSingleResponse(idx, gUrl)}
                                  disabled={submittingStatuses[idx] === 'loading' || submittingStatuses[idx] === 'success' || isSubmittingAll}
                                  className="btn-ghost text-xs px-2.5 py-1 text-[#333] flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                  title="Submit response directly"
                                >
                                  {submittingStatuses[idx] === 'loading' ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--blue)]" />
                                      <span>Sending...</span>
                                    </>
                                  ) : submittingStatuses[idx] === 'success' ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                                      <span className="text-green-600 font-medium">Submitted</span>
                                    </>
                                  ) : submittingStatuses[idx] === 'error' ? (
                                    <>
                                      <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                                      <span className="text-red-600 font-medium">Failed</span>
                                    </>
                                  ) : (
                                    <>
                                      <Send className="w-3.5 h-3.5" />
                                      <span>Submit</span>
                                    </>
                                  )}
                                </button>
                                {/* Copy Link button hidden temporarily - change `false` to `true` to unhide */}
                                {false && (
                                  <button
                                    onClick={() => copyToClipboard(gUrl, idx)}
                                    className="btn-ghost text-xs px-2.5 py-1 flex items-center gap-1"
                                    title="Copy response link"
                                  >
                                    {copiedIndex === idx ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Copy Link</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </div>
              </section>

              {/* Fallback Raw Data View if both are empty */}
              {sections.length === 0 && questions.length === 0 && rawData && (
                <section className="space-y-3.5">
                  <div className="flex items-center gap-2">
                    <h2 className="font-normal text-[clamp(24px,3.4vw,32px)] tracking-[-0.03em] text-[#111] flex items-center gap-2">
                      Raw JSON Response
                      <span className="text-xs text-[#888] font-mono">
                        (Could not map to standard tables)
                      </span>
                    </h2>
                  </div>
                  <div className="bg-white border border-[#cfcfcf] p-6 overflow-auto max-h-[500px]">
                    <pre className="text-xs font-mono text-[#555] whitespace-pre-wrap">
                      {JSON.stringify(rawData, null, 2)}
                    </pre>
                  </div>
                </section>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Pricing */}
        <Pricing
          onRequireAuth={() => {
            setAuthMode('signin');
            setShowAuthModal(true);
          }}
        />

        {/* Footer */}
        <footer className="mt-14 pt-4 border-t border-[#ddd] text-center text-[11px] text-[#888]">
          <p>Google Form Automator</p>
          <p className="mt-1">
            Plans &amp; billing: <a href={`mailto:bishalbounce@gmail.com`} className="text-[#2b3cff] hover:underline">bishalbounce@gmail.com</a>
          </p>
        </footer>
      </div>
      
      {/* Tweaker Modal */}
      <AnimatePresence>
        {tweakerPersona && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#07071a]/70 p-4"
          >
            <motion.div
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between p-6 border-b border-[#e3e3e3] bg-[#f7f7f5]">
                <div>
                  <h3 className="text-xl font-medium text-[#111] mb-1 tracking-[-0.02em]">Tweak Responses: {tweakerPersona.name}</h3>
                  <span className="text-[11px] font-mono bg-[#e8ebff] text-[var(--blue)] px-2 py-0.5">{tweakerPersona.archetype}</span>
                </div>
                <button
                  onClick={() => setTweakerPersona(null)}
                  className="text-[#888] hover:text-[#111] transition-colors cursor-pointer"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6" style={{ scrollbarWidth: 'thin' }}>
                {questions.map((q, idx) => {
                  const entryId = getEntryId(q);
                  if (!entryId || entryId === '-') return null;
                  const type = getType(q);
                  const title = getTitle(q);
                  const options = getOptions(q);
                  
                  const currentValue = tweakerPersona.answers[entryId] || '';

                  return (
                    <div key={idx} className="space-y-2.5 bg-[#f7f7f5] p-4 border border-[#e3e3e3]">
                      <div className="flex items-start justify-between gap-4">
                        <label className="block text-xs font-medium text-[#111] leading-relaxed flex-1">
                          {title}
                        </label>
                        <span className="text-[10px] text-[var(--blue)] bg-[#e8ebff] font-mono px-2 py-0.5 shrink-0">
                          {type}
                        </span>
                      </div>
                      
                      {type === 'short_text' || type === 'paragraph' || type === 'text' ? (
                        <textarea
                          value={currentValue}
                          onChange={(e) => {
                            setTweakerPersona(prev => prev ? {
                              ...prev,
                              answers: { ...prev.answers, [entryId]: e.target.value }
                            } : prev);
                          }}
                          rows={type === 'paragraph' ? 3 : 1}
                          className="w-full px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                        />
                      ) : type === 'multiple_choice' || type === 'dropdown' || type === 'checkboxes' || type === 'linear_scale' || type === 'multiple_choice_grid' ? (
                        <select
                          value={currentValue}
                          onChange={(e) => {
                            setTweakerPersona(prev => prev ? {
                              ...prev,
                              answers: { ...prev.answers, [entryId]: e.target.value }
                            } : prev);
                          }}
                          className="w-full px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors cursor-pointer"
                        >
                          <option value="">-- Select Option --</option>
                          {options.map((opt, oIdx) => (
                            <option key={oIdx} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : type === 'DateItem' ? (
                        <input
                          type="date"
                          value={currentValue}
                          onChange={(e) => {
                            setTweakerPersona(prev => prev ? {
                              ...prev,
                              answers: { ...prev.answers, [entryId]: e.target.value }
                            } : prev);
                          }}
                          className="w-full sm:w-auto px-3.5 py-2 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                        />
                      ) : type === 'TimeItem' ? (
                        <input
                          type="time"
                          value={currentValue}
                          onChange={(e) => {
                            setTweakerPersona(prev => prev ? {
                              ...prev,
                              answers: { ...prev.answers, [entryId]: e.target.value }
                            } : prev);
                          }}
                          className="w-full sm:w-auto px-3.5 py-2 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                        />
                      ) : (
                        <input
                          type="text"
                          value={currentValue}
                          onChange={(e) => {
                            setTweakerPersona(prev => prev ? {
                              ...prev,
                              answers: { ...prev.answers, [entryId]: e.target.value }
                            } : prev);
                          }}
                          className="w-full px-3.5 py-2.5 bg-white border border-[#cfcfcf] text-[#111] text-xs focus:outline-none focus:border-[var(--blue)] transition-colors"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="p-4 sm:p-6 border-t border-[#e3e3e3] bg-[#f7f7f5] flex justify-end gap-3">
                <button
                  onClick={() => setTweakerPersona(null)}
                  className="btn-ghost px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (tweakerPersona) {
                      setPersonas(prev => prev.map(p => p.id === tweakerPersona.id ? tweakerPersona : p));
                    }
                    setTweakerPersona(null);
                  }}
                  className="btn-cta px-5 py-2 text-xs font-semibold cursor-pointer"
                >
                  Save Tweaks
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      {showProfileModal && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07071a]/70">
          <div className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] p-6 max-w-md w-full relative shadow-2xl max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowProfileModal(false)}
              className="absolute top-4 right-4 text-[#888] hover:text-[#111] transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-4 mb-6">
              <div className="w-20 h-20 bg-gradient-to-br from-[#2b3cff] to-[#6c5ce7] rounded-full flex items-center justify-center text-white font-bold text-2xl">
                {user.user_metadata?.full_name?.[0] || user.email?.[0]?.toUpperCase() || 'U'}
              </div>
              <div>
                <h2 className="text-xl font-medium text-[#111]">{user.user_metadata?.full_name || 'User'}</h2>
                <p className="text-sm text-[#888]">{user.email}</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-[#f7f7f5] border border-[#e3e3e3] rounded-lg">
                <h3 className="font-semibold text-[#111] mb-3 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#2b3cff]" />
                  Plan &amp; daily usage
                </h3>
                <div className="flex items-center justify-between">
                  <span className="text-[#555]">Current plan</span>
                  <span className={`px-3 py-1 text-sm font-semibold rounded-full ${
                    quota.plan === 'free' ? 'bg-[#f3f4f6] text-[#6b7280]' :
                    quota.plan === 'pro' ? 'bg-[#dbeafe] text-[#2563eb]' :
                    'bg-[#f3e8ff] text-[#9333ea]'
                  }`}>
                    {planName(quota.plan).toUpperCase()}
                  </span>
                </div>

                {quota.plan !== 'free' && quota.expiresAt && (
                  <p className="text-xs text-[#888] mt-2">
                    {quota.expired ? 'Expired' : 'Valid until'} {formatDate(quota.expiresAt)}
                  </p>
                )}

                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[#555]">Submitted today</span>
                    <span className="font-semibold text-[#111]">
                      {quota.used} / {quota.unlimited ? '∞' : quota.limit}
                    </span>
                  </div>
                  {!quota.unlimited && (
                    <div className="w-full h-2 bg-[#e3e3e3] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2b3cff] rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, ((quota.limit || 1) > 0 ? (quota.used / (quota.limit || 1)) * 100 : 0))}%`
                        }}
                      />
                    </div>
                  )}
                  <p className="text-xs text-[#888] mt-1">
                    {quota.unlimited ? 'Unlimited submissions on Pro' : `Resets at midnight · ${limitText(quota.limit)}`}
                  </p>
                </div>

                {quota.plan === 'free' && (
                  <button
                    onClick={() => {
                      setShowProfileModal(false);
                      setTimeout(() => document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }), 50);
                    }}
                    className="mt-3 w-full text-sm text-[#2b3cff] hover:underline"
                  >
                    Compare plans &amp; upgrade
                  </button>
                )}
              </div>

              <div className="p-4 bg-[#f7f7f5] border border-[#e3e3e3] rounded-lg">
                <h3 className="font-semibold text-[#111] mb-3 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#2b3cff]" />
                  Redeem access code
                </h3>
                <p className="text-xs text-[#666] mb-3">
                  Received a code by email? Activate Standard or Pro here.
                </p>
                <RedeemCodeForm
                  onRequireAuth={() => {
                    setShowProfileModal(false);
                    setAuthMode('signin');
                    setShowAuthModal(true);
                  }}
                />
              </div>

              <div className="p-4 bg-[#f7f7f5] border border-[#e3e3e3] rounded-lg">
                <h3 className="font-semibold text-[#111] mb-3 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#2b3cff]" />
                  Account Actions
                </h3>
                <div className="space-y-2">
                  <button
                    onClick={() => { setShowProfileModal(false); window.location.href = '/auth/reset-password'; }}
                    className="w-full px-4 py-2 text-left text-sm text-[#111] hover:bg-[#f0f0f0] rounded-lg transition-colors"
                  >
                    Change Password
                  </button>
                  <button
                    onClick={() => { setShowProfileModal(false); window.location.href = '/profile'; }}
                    className="w-full px-4 py-2 text-left text-sm text-[#111] hover:bg-[#f0f0f0] rounded-lg transition-colors"
                  >
                    View Full Profile
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal (Sign In / Sign Up / Reset Password) */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07071a]/70">
          <div className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] p-6 max-w-md w-full relative shadow-2xl max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-4 right-4 text-[#888] hover:text-[#111] transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
            <AuthForm 
              mode={authMode} 
              onSwitchMode={(mode) => setAuthMode(mode)} 
            />
          </div>
        </div>
      )}
    </div>
  );
}
