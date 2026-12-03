# Interactive CV Webpage with AI Chatbot

Built for **MIS 251** — An interactive, modern CV webpage for **Behiç Numan Oruç** featuring a floating **Google Gemini AI Chatbot** and **Dynamic PDF CV Upload** so visitors can also upload any PDF resume and chat with an AI assistant grounded in that CV.

## Features

- **Modern & Minimalist UI**: Clean typography (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`), responsive design, Light / Dark theme toggle, and print-ready layout (`Print / PDF`).
- **AI CV Chatbot (Floating Widget)**: Powered by Google Gemini (`gemini-3.5-flash-lite` with automatic fallback), supporting multi-turn conversations, quick-question chips, and strict CV-grounded answers.
- **Dynamic PDF CV Upload**: Visitors can upload any text-based PDF CV (max 5 MB). The backend extracts text via `pdf-parse`, structures it into JSON using Gemini AI, updates the CV view immediately, and re-grounds the chatbot for the current browser session (`sessionStorage`).
- **One-Click Reset**: Instantly restore the default CV at any time.

## Tech Stack

- **Frontend**: Semantic HTML5, Vanilla CSS3 (HSL design tokens, Light/Dark mode, Print CSS), Vanilla JavaScript
- **Backend**: Node.js, Express, Multer, `pdf-parse`
- **AI**: Google Gemini API (Google AI Studio)
- **Hosting**: Render Web Service

## Local Development

1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```
2. Create a `.env` file based on `.env.example`:
   ```env
   PORT=3000
   GEMINI_API_KEY=your_google_ai_studio_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Visit `http://localhost:3000`.
