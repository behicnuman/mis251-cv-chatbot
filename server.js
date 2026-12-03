require('dotenv').config();

const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pdfParse = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const PRIMARY_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

const DEFAULT_CV_PATH = path.join(__dirname, 'cv-data.json');
let defaultCvData;

try {
  defaultCvData = JSON.parse(fs.readFileSync(DEFAULT_CV_PATH, 'utf8'));
} catch (err) {
  console.error('Failed to load cv-data.json:', err);
  process.exit(1);
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Configure multer in memory for secure, ephemeral PDF uploads (5 MB max)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = path.extname(file.originalname || '').toLowerCase() === '.pdf';
    if (isPdfMime || isPdfExt) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files (.pdf) are supported.'));
    }
  }
});

/**
 * Calls Google Gemini REST API with automatic fallback across available Flash models
 * if a model hits transient high demand (429/503) or deprecation (404).
 */
async function callGemini(payload) {
  if (!GEMINI_API_KEY) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.status = 500;
    throw err;
  }

  const modelsToTry = Array.from(
    new Set([
      PRIMARY_MODEL,
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash',
      'gemini-flash-latest'
    ])
  );

  let lastError = null;

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (response.ok) {
        const parts = data?.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts
              .filter((part) => !part?.thought && typeof part?.text === 'string')
              .map((part) => part.text)
              .join('')
          : '';
        if (text.trim()) {
          return { text, model };
        }
        lastError = new Error(`Model ${model} returned an empty response.`);
        lastError.status = 502;
        continue;
      }

      const apiMsg = data?.error?.message || `Gemini API error (${response.status})`;
      lastError = new Error(apiMsg);
      lastError.status = response.status;

      // Retry next fallback model on transient load, quota, or model-not-found errors
      if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
        console.warn(`Gemini model "${model}" failed (${response.status}): ${apiMsg}. Trying fallback...`);
        continue;
      }

      throw lastError;
    } catch (networkErr) {
      lastError = networkErr;
      console.warn(`Request to model "${model}" threw error:`, networkErr.message);
    }
  }

  throw lastError || new Error('All Gemini model attempts failed.');
}

function normalizeCvData(raw) {
  const safeString = (val, fallback = '') => (typeof val === 'string' ? val.trim() : fallback);
  const safeArrayOfStrings = (arr) =>
    Array.isArray(arr) ? arr.map((item) => safeString(item)).filter(Boolean) : [];

  const contact = raw?.contact && typeof raw.contact === 'object' ? raw.contact : {};
  const skills = raw?.skills && typeof raw.skills === 'object' ? raw.skills : {};

  const normalizeEntries = (list, keys) => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const entry = {};
        for (const k of keys) {
          if (k === 'highlights' || k === 'details' || k === 'technologies') {
            entry[k] = safeArrayOfStrings(item[k]);
          } else {
            entry[k] = safeString(item[k]);
          }
        }
        return entry;
      });
  };

  const name = safeString(raw?.name, 'Candidate');
  const defaultQuestions = [
    `Summarize ${name.split(' ')[0]}'s background in 3 bullet points`,
    `What are ${name.split(' ')[0]}'s key technical skills?`,
    `Tell me about ${name.split(' ')[0]}'s work experience`,
    `What is ${name.split(' ')[0]}'s educational background?`
  ];

  const suggestedQuestions = safeArrayOfStrings(raw?.suggestedQuestions);

  return {
    name,
    title: safeString(raw?.title, 'Curriculum Vitae'),
    location: safeString(raw?.location),
    contact: {
      phone: safeString(contact.phone),
      email: safeString(contact.email),
      linkedin: safeString(contact.linkedin),
      github: safeString(contact.github),
      website: safeString(contact.website)
    },
    summary: safeString(raw?.summary),
    education: normalizeEntries(raw?.education, ['institution', 'location', 'degree', 'period', 'details']),
    experience: normalizeEntries(raw?.experience, ['company', 'location', 'role', 'period', 'highlights']),
    projects: normalizeEntries(raw?.projects, ['name', 'period', 'link', 'description', 'technologies', 'highlights']),
    extracurriculars: normalizeEntries(raw?.extracurriculars, ['organization', 'location', 'role', 'period', 'highlights']),
    skills: {
      programmingAndTools: safeArrayOfStrings(skills.programmingAndTools),
      coreCompetencies: safeArrayOfStrings(skills.coreCompetencies),
      languages: safeArrayOfStrings(skills.languages)
    },
    suggestedQuestions: suggestedQuestions.length >= 2 ? suggestedQuestions.slice(0, 4) : defaultQuestions
  };
}

// Health check for Render
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: Boolean(GEMINI_API_KEY),
    timestamp: new Date().toISOString()
  });
});

// Return default CV data
app.get('/api/default-cv', (req, res) => {
  res.json({ cvData: defaultCvData });
});

// Parse uploaded PDF CV using pdf-parse + Gemini structured extraction
app.post('/api/upload-cv', upload.single('cv'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PDF file to upload.' });
    }

    let parsedPdf;
    try {
      parsedPdf = await pdfParse(req.file.buffer);
    } catch (pdfErr) {
      console.error('PDF parse error:', pdfErr);
      return res.status(400).json({
        error: 'Unable to read this PDF file. Please ensure it is a valid, unencrypted PDF.'
      });
    }

    const rawText = (parsedPdf?.text || '').replace(/\u0000/g, '').trim();
    if (rawText.length < 40) {
      return res.status(422).json({
        error:
          'This PDF appears to contain little or no selectable text (it may be a scanned image). Please upload a text-based PDF.'
      });
    }

    const truncatedText = rawText.slice(0, 25000);

    const extractionPrompt = `You are a precise CV/Resume parser. Convert the following raw resume text into a clean, structured JSON object matching this exact schema.
Rules:
- Return ONLY valid JSON (no markdown code fences).
- Preserve all factual details accurately without inventing information.
- If a field is missing in the resume, use an empty string "" or empty array [].
- Ensure URLs like linkedin, github, or website include https:// if a domain/handle is present.
- Generate 4 helpful, specific "suggestedQuestions" in English that a recruiter or visitor might ask a chatbot about this candidate's CV.

Required JSON schema:
{
  "name": "Full Name",
  "title": "Current role, major, or concise professional headline",
  "location": "City, Country",
  "contact": {
    "phone": "",
    "email": "",
    "linkedin": "",
    "github": "",
    "website": ""
  },
  "summary": "Professional summary paragraph (synthesize concisely only if none exists)",
  "education": [
    {
      "institution": "",
      "location": "",
      "degree": "",
      "period": "",
      "details": ["Relevant coursework, GPA, honors, etc."]
    }
  ],
  "experience": [
    {
      "company": "",
      "location": "",
      "role": "",
      "period": "",
      "highlights": ["Action-oriented bullet points"]
    }
  ],
  "projects": [
    {
      "name": "",
      "period": "",
      "link": "",
      "description": "",
      "technologies": ["Tech 1", "Tech 2"],
      "highlights": ["Bullet points if any"]
    }
  ],
  "extracurriculars": [
    {
      "organization": "",
      "location": "",
      "role": "",
      "period": "",
      "highlights": ["Details"]
    }
  ],
  "skills": {
    "programmingAndTools": ["Technical tools, languages, software"],
    "coreCompetencies": ["Methodologies, domain skills, soft skills"],
    "languages": ["Spoken languages with proficiency"]
  },
  "suggestedQuestions": [
    "Question 1",
    "Question 2",
    "Question 3",
    "Question 4"
  ]
}

RAW CV TEXT:
"""
${truncatedText}
"""`;

    const { text } = await callGemini({
      contents: [{ role: 'user', parts: [{ text: extractionPrompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    });

    let parsedJson;
    try {
      const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsedJson = JSON.parse(cleaned);
    } catch (jsonErr) {
      console.error('Failed to parse Gemini CV JSON:', jsonErr, text);
      return res.status(502).json({
        error: 'The AI parser could not structure this CV cleanly. Please try again.'
      });
    }

    const cvData = normalizeCvData(parsedJson);
    if (!cvData.name || cvData.name === 'Candidate') {
      // If name wasn't found at all, still allow if there's meaningful content
      if (!cvData.summary && cvData.experience.length === 0 && cvData.education.length === 0) {
        return res.status(422).json({
          error: 'Could not identify CV sections from this PDF. Please try a clearer resume PDF.'
        });
      }
    }

    res.json({ cvData });
  } catch (err) {
    console.error('Upload CV error:', err);
    res.status(err.status || 500).json({
      error: err.message || 'An unexpected error occurred while processing the PDF.'
    });
  }
});

// Chat endpoint grounded strictly in the active CV
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history, cvData } = req.body || {};

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const trimmedMessage = message.trim().slice(0, 2000);
    const activeCv = cvData && typeof cvData === 'object' ? normalizeCvData(cvData) : defaultCvData;

    const systemPrompt = `You are a professional, friendly, and accurate AI CV Assistant representing ${activeCv.name}.
Your role is to answer visitor and recruiter questions based STRICTLY on the CV data provided below.

Guidelines:
1. Answer in clear, professional English (unless the user explicitly asks in another language, in which case you may reply in their language while remaining faithful to the CV facts).
2. Be concise, well-structured, and helpful. Use bullet points when listing multiple experiences, skills, or highlights.
3. NEVER invent, assume, or extrapolate facts, dates, metrics, or skills that are not present in the CV data.
4. If the user asks about something not covered in the CV (e.g., salary expectations, unrelated trivia, or missing details), politely explain that this information is not included in ${activeCv.name}'s CV and suggest relevant topics from the CV you can answer instead.
5. Refer to ${activeCv.name} naturally in the third person (or as "the candidate") unless answering directly about their background.

ACTIVE CV DATA (JSON):
${JSON.stringify(activeCv, null, 2)}`;

    const sanitizedHistory = [];
    if (Array.isArray(history)) {
      const recent = history.slice(-12);
      for (const turn of recent) {
        if (
          turn &&
          (turn.role === 'user' || turn.role === 'model') &&
          typeof turn.text === 'string' &&
          turn.text.trim()
        ) {
          sanitizedHistory.push({
            role: turn.role,
            parts: [{ text: turn.text.trim().slice(0, 2000) }]
          });
        }
      }
    }

    sanitizedHistory.push({
      role: 'user',
      parts: [{ text: trimmedMessage }]
    });

    const { text } = await callGemini({
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      contents: sanitizedHistory,
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 2048
      }
    });

    res.json({ reply: text.trim() });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(err.status || 500).json({
      error:
        err.status === 429 || err.status === 503
          ? 'The AI assistant is temporarily busy. Please wait a moment and try again.'
          : err.message || 'Failed to generate a response.'
    });
  }
});

// Multer & global error handler
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'PDF file exceeds the 5 MB size limit.' });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Invalid request.' });
  }
  next();
});

// Fallback to index.html
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`CV & Chatbot server running on http://localhost:${PORT}`);
});
