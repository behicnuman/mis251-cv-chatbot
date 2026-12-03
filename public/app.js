(function () {
  'use strict';

  const SESSION_CV_KEY = 'active_custom_cv_v1';
  const SESSION_CHAT_KEY = 'active_cv_chat_history_v1';

  let defaultCvData = null;
  let activeCvData = null;
  let isCustomCv = false;
  let chatHistory = [];
  let isSendingChat = false;
  let sectionObserver = null;

  // DOM References
  const el = {
    topbarName: document.getElementById('topbar-name'),
    brandMonogram: document.getElementById('brand-monogram'),
    cvModeBadge: document.getElementById('cv-mode-badge'),
    btnUploadCv: document.getElementById('btn-upload-cv'),
    btnResetCv: document.getElementById('btn-reset-cv'),
    btnPrintCv: document.getElementById('btn-print-cv'),
    btnThemeToggle: document.getElementById('btn-theme-toggle'),

    cvName: document.getElementById('cv-name'),
    cvTitle: document.getElementById('cv-title'),
    cvContacts: document.getElementById('cv-contacts'),
    sectionNavList: document.getElementById('section-nav-list'),
    sidebarPrompts: document.getElementById('sidebar-prompts'),
    btnOpenChatInline: document.getElementById('btn-open-chat-inline'),
    cvHighlights: document.getElementById('cv-highlights'),

    sectionSummary: document.getElementById('section-summary'),
    cvSummary: document.getElementById('cv-summary'),
    sectionExperience: document.getElementById('section-experience'),
    cvExperience: document.getElementById('cv-experience'),
    sectionEducation: document.getElementById('section-education'),
    cvEducation: document.getElementById('cv-education'),
    sectionProjects: document.getElementById('section-projects'),
    cvProjects: document.getElementById('cv-projects'),
    sectionExtracurriculars: document.getElementById('section-extracurriculars'),
    cvExtracurriculars: document.getElementById('cv-extracurriculars'),
    sectionSkills: document.getElementById('section-skills'),
    cvSkills: document.getElementById('cv-skills'),

    uploadModal: document.getElementById('upload-modal'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    dropzone: document.getElementById('dropzone'),
    pdfFileInput: document.getElementById('pdf-file-input'),
    uploadLoading: document.getElementById('upload-loading'),
    uploadError: document.getElementById('upload-error'),

    chatToggleBtn: document.getElementById('chat-toggle-btn'),
    chatPanel: document.getElementById('chat-panel'),
    chatCloseBtn: document.getElementById('chat-close-btn'),
    chatResetBtn: document.getElementById('chat-reset-btn'),
    chatTitle: document.getElementById('chat-title'),
    chatSubtitleText: document.getElementById('chat-subtitle-text'),
    chatMessages: document.getElementById('chat-messages'),
    quickQuestions: document.getElementById('quick-questions'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    chatSendBtn: document.getElementById('chat-send-btn')
  };

  /* ========================================================================
     Utilities
     ======================================================================== */
  function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDisplayUrl(url) {
    return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
  }

  function ensureUrlProtocol(url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    return `https://${url}`;
  }

  function getInitials(name) {
    const parts = (name || 'CV').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function getFirstName(name) {
    const first = (name || 'Candidate').trim().split(/\s+/)[0];
    return first || 'Candidate';
  }

  function formatBotMessage(rawText) {
    const escaped = escapeHtml(rawText);
    const lines = escaped.split(/\r?\n/);
    let html = '';
    let inList = false;

    const applyInline = (text) =>
      text
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');

    for (const line of lines) {
      const trimmed = line.trim();
      const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);

      if (bulletMatch) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += `<li>${applyInline(bulletMatch[1])}</li>`;
      } else {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        if (trimmed) {
          html += `<p>${applyInline(trimmed)}</p>`;
        }
      }
    }

    if (inList) {
      html += '</ul>';
    }

    return html || `<p>${escaped}</p>`;
  }

  /* ========================================================================
     CV Rendering
     ======================================================================== */
  const ICONS = {
    pin: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>`,
    phone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>`,
    mail: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>`,
    linkedin: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect x="2" y="9" width="4" height="12"></rect><circle cx="4" cy="4" r="2"></circle></svg>`,
    github: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path></svg>`,
    globe: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>`
  };

  function renderContacts(cv) {
    const items = [];
    const c = cv.contact || {};

    if (cv.location) {
      items.push(`<span class="contact-item">${ICONS.pin}<span>${escapeHtml(cv.location)}</span></span>`);
    }
    if (c.phone) {
      items.push(`<a class="contact-item" href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}">${ICONS.phone}<span>${escapeHtml(c.phone)}</span></a>`);
    }
    if (c.email) {
      items.push(`<a class="contact-item" href="mailto:${escapeHtml(c.email)}">${ICONS.mail}<span>${escapeHtml(c.email)}</span></a>`);
    }
    if (c.linkedin) {
      const href = ensureUrlProtocol(c.linkedin);
      items.push(`<a class="contact-item" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${ICONS.linkedin}<span>${escapeHtml(formatDisplayUrl(href))}</span></a>`);
    }
    if (c.github) {
      const href = ensureUrlProtocol(c.github);
      items.push(`<a class="contact-item" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${ICONS.github}<span>${escapeHtml(formatDisplayUrl(href))}</span></a>`);
    }
    if (c.website) {
      const href = ensureUrlProtocol(c.website);
      items.push(`<a class="contact-item" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${ICONS.globe}<span>${escapeHtml(formatDisplayUrl(href))}</span></a>`);
    }

    el.cvContacts.innerHTML = items.join('');
  }

  function renderHighlights(cv) {
    const items = [];

    if (Array.isArray(cv.education) && cv.education.length > 0) {
      const edu = cv.education[0];
      items.push({
        kicker: 'Education',
        value: edu.institution || edu.degree
      });
    }

    if (Array.isArray(cv.experience) && cv.experience.length > 0) {
      const topCompanies = cv.experience
        .slice(0, 2)
        .map((e) => e.company)
        .filter(Boolean)
        .join(' & ');
      items.push({
        kicker: 'Recent Experience',
        value: topCompanies || cv.experience[0].role
      });
    }

    const techSkills = cv.skills?.programmingAndTools || [];
    const compSkills = cv.skills?.coreCompetencies || [];
    if (!isCustomCv && /xAI/i.test(JSON.stringify(cv.experience || []))) {
      items.push({
        kicker: 'AI Track Record',
        value: '1,200+ LLM Evaluations (RLHF)'
      });
    } else if (techSkills.length > 0) {
      items.push({
        kicker: 'Key Stack',
        value: techSkills.slice(0, 3).join(' · ')
      });
    } else if (compSkills.length > 0) {
      items.push({
        kicker: 'Core Focus',
        value: compSkills.slice(0, 2).join(' · ')
      });
    }

    if (items.length < 2) {
      el.cvHighlights.classList.add('hidden');
      el.cvHighlights.innerHTML = '';
      return;
    }

    el.cvHighlights.classList.remove('hidden');
    el.cvHighlights.innerHTML = items
      .slice(0, 3)
      .map(
        (item) => `
        <div class="highlight-item">
          <div class="highlight-kicker">${escapeHtml(item.kicker)}</div>
          <div class="highlight-value">${escapeHtml(item.value)}</div>
        </div>
      `
      )
      .join('');
  }

  function renderTimelineEntries(entries, config) {
    return entries
      .map((item) => {
        const primaryTitle = escapeHtml(item[config.titleKey] || '');
        const secondaryOrg = escapeHtml(item[config.orgKey] || '');
        const period = escapeHtml(item.period || '');
        const location = escapeHtml(item.location || '');
        const isCurrent = /present|current|ongoing|now/i.test(item.period || '');
        const bullets = Array.isArray(item[config.bulletsKey]) ? item[config.bulletsKey] : [];
        const description = item.description ? `<p class="entry-desc">${escapeHtml(item.description)}</p>` : '';
        const techTags =
          Array.isArray(item.technologies) && item.technologies.length
            ? `<div class="tag-row">${item.technologies.map((t) => `<span class="skill-pill">${escapeHtml(t)}</span>`).join('')}</div>`
            : '';

        const linkHtml =
          item.link
            ? ` <a href="${escapeHtml(ensureUrlProtocol(item.link))}" target="_blank" rel="noopener noreferrer" style="font-size:12.5px;font-weight:500;">(${escapeHtml(formatDisplayUrl(item.link))})</a>`
            : '';

        const bulletsHtml = bullets.length
          ? `<ul class="entry-bullets">${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
          : '';

        return `
          <article class="entry-item ${isCurrent ? 'is-current' : ''}">
            <div class="entry-header">
              <div class="entry-primary">
                <h3 class="entry-role">${primaryTitle}${linkHtml}</h3>
                ${secondaryOrg ? `<p class="entry-org">${secondaryOrg}</p>` : ''}
              </div>
              ${
                period || location
                  ? `<div class="entry-meta">
                      ${period ? `<div class="entry-period">${period}</div>` : ''}
                      ${location ? `<div class="entry-location">${location}</div>` : ''}
                    </div>`
                  : ''
              }
            </div>
            ${description}
            ${bulletsHtml}
            ${techTags}
          </article>
        `;
      })
      .join('');
  }

  function renderSkills(skills) {
    const s = skills || {};
    const groups = [
      { title: 'Programming & Tools', items: s.programmingAndTools || [] },
      { title: 'Core Competencies', items: s.coreCompetencies || [] },
      { title: 'Languages', items: s.languages || [] }
    ].filter((g) => g.items.length > 0);

    if (!groups.length) {
      el.sectionSkills.classList.add('hidden');
      el.cvSkills.innerHTML = '';
      return;
    }

    el.sectionSkills.classList.remove('hidden');
    el.cvSkills.innerHTML = groups
      .map(
        (group) => `
        <div class="skill-group">
          <h3 class="skill-group-title">${escapeHtml(group.title)}</h3>
          <div class="skill-pills">
            ${group.items.map((skill) => `<span class="skill-pill">${escapeHtml(skill)}</span>`).join('')}
          </div>
        </div>
      `
      )
      .join('');
  }

  function renderSectionNav() {
    const sections = [
      { id: 'section-summary', label: 'Summary', visible: !el.sectionSummary.classList.contains('hidden') },
      { id: 'section-experience', label: 'Experience', visible: !el.sectionExperience.classList.contains('hidden') },
      { id: 'section-education', label: 'Education', visible: !el.sectionEducation.classList.contains('hidden') },
      { id: 'section-projects', label: 'Projects', visible: !el.sectionProjects.classList.contains('hidden') },
      { id: 'section-extracurriculars', label: 'Volunteering', visible: !el.sectionExtracurriculars.classList.contains('hidden') },
      { id: 'section-skills', label: 'Skills & Languages', visible: !el.sectionSkills.classList.contains('hidden') }
    ].filter((s) => s.visible);

    el.sectionNavList.innerHTML = sections
      .map(
        (s, idx) => `
        <li>
          <a href="#${s.id}" class="section-nav-link ${idx === 0 ? 'is-active' : ''}" data-target="${s.id}">
            <span>${escapeHtml(s.label)}</span>
          </a>
        </li>
      `
      )
      .join('');

    setupScrollSpy(sections.map((s) => s.id));
  }

  function setupScrollSpy(sectionIds) {
    if (sectionObserver) {
      sectionObserver.disconnect();
    }
    if (!('IntersectionObserver' in window) || !sectionIds.length) return;

    const setActiveLink = (id) => {
      const links = el.sectionNavList.querySelectorAll('.section-nav-link');
      links.forEach((link) => {
        link.classList.toggle('is-active', link.getAttribute('data-target') === id);
      });
    };

    sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveLink(entry.target.id);
          }
        }
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: 0.05 }
    );

    sectionIds.forEach((id) => {
      const node = document.getElementById(id);
      if (node) sectionObserver.observe(node);
    });
  }

  function renderSidebarPrompts(questions) {
    const list = Array.isArray(questions) ? questions.slice(0, 3) : [];
    el.sidebarPrompts.innerHTML = list
      .map(
        (q) =>
          `<button type="button" class="sidebar-prompt-btn" data-question="${escapeHtml(q)}">${escapeHtml(q)}</button>`
      )
      .join('');
  }

  function renderCv(cv) {
    activeCvData = cv;

    document.title = `${cv.name} — Interactive CV & AI Assistant`;
    el.topbarName.textContent = cv.name;
    el.brandMonogram.textContent = getInitials(cv.name);

    if (isCustomCv) {
      el.cvModeBadge.textContent = 'Uploaded PDF CV';
      el.cvModeBadge.classList.add('is-custom');
      el.btnResetCv.classList.remove('hidden');
    } else {
      el.cvModeBadge.textContent = 'Default CV';
      el.cvModeBadge.classList.remove('is-custom');
      el.btnResetCv.classList.add('hidden');
    }

    el.cvName.textContent = cv.name || 'Candidate';
    el.cvTitle.textContent = cv.title || '';
    el.cvTitle.classList.toggle('hidden', !cv.title);
    renderContacts(cv);
    renderHighlights(cv);

    if (cv.summary) {
      el.sectionSummary.classList.remove('hidden');
      el.cvSummary.textContent = cv.summary;
    } else {
      el.sectionSummary.classList.add('hidden');
    }

    if (Array.isArray(cv.experience) && cv.experience.length > 0) {
      el.sectionExperience.classList.remove('hidden');
      el.cvExperience.innerHTML = renderTimelineEntries(cv.experience, {
        titleKey: 'role',
        orgKey: 'company',
        bulletsKey: 'highlights'
      });
    } else {
      el.sectionExperience.classList.add('hidden');
      el.cvExperience.innerHTML = '';
    }

    if (Array.isArray(cv.education) && cv.education.length > 0) {
      el.sectionEducation.classList.remove('hidden');
      el.cvEducation.innerHTML = renderTimelineEntries(cv.education, {
        titleKey: 'degree',
        orgKey: 'institution',
        bulletsKey: 'details'
      });
    } else {
      el.sectionEducation.classList.add('hidden');
      el.cvEducation.innerHTML = '';
    }

    if (Array.isArray(cv.projects) && cv.projects.length > 0) {
      el.sectionProjects.classList.remove('hidden');
      el.cvProjects.innerHTML = renderTimelineEntries(cv.projects, {
        titleKey: 'name',
        orgKey: '',
        bulletsKey: 'highlights'
      });
    } else {
      el.sectionProjects.classList.add('hidden');
      el.cvProjects.innerHTML = '';
    }

    if (Array.isArray(cv.extracurriculars) && cv.extracurriculars.length > 0) {
      el.sectionExtracurriculars.classList.remove('hidden');
      el.cvExtracurriculars.innerHTML = renderTimelineEntries(cv.extracurriculars, {
        titleKey: 'role',
        orgKey: 'organization',
        bulletsKey: 'highlights'
      });
    } else {
      el.sectionExtracurriculars.classList.add('hidden');
      el.cvExtracurriculars.innerHTML = '';
    }

    renderSkills(cv.skills);
    renderSectionNav();

    const firstName = getFirstName(cv.name);
    el.chatTitle.textContent = `${firstName}'s CV Assistant`;
    el.chatSubtitleText.textContent = isCustomCv ? 'Grounded in uploaded PDF' : 'Grounded in active CV';
    renderQuickQuestions(cv.suggestedQuestions || []);
    renderSidebarPrompts(cv.suggestedQuestions || []);
  }

  /* ========================================================================
     Chatbot Logic
     ======================================================================== */
  function renderQuickQuestions(questions) {
    if (!Array.isArray(questions) || !questions.length) {
      el.quickQuestions.classList.add('hidden');
      el.quickQuestions.innerHTML = '';
      return;
    }
    el.quickQuestions.classList.remove('hidden');
    el.quickQuestions.innerHTML = questions
      .map(
        (q) =>
          `<button type="button" class="quick-chip" data-question="${escapeHtml(q)}">${escapeHtml(q)}</button>`
      )
      .join('');
  }

  function appendMessageBubble(role, text) {
    const div = document.createElement('div');
    if (role === 'user') {
      div.className = 'msg msg-user';
      div.textContent = text;
    } else if (role === 'error') {
      div.className = 'msg msg-error';
      div.textContent = text;
    } else {
      div.className = 'msg msg-bot';
      div.innerHTML = formatBotMessage(text);
    }
    el.chatMessages.appendChild(div);
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    return div;
  }

  function showTypingIndicator() {
    const div = document.createElement('div');
    div.className = 'msg msg-bot';
    div.id = 'typing-indicator';
    div.innerHTML = `<div class="typing-dots" aria-label="AI is typing"><span></span><span></span><span></span></div>`;
    el.chatMessages.appendChild(div);
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  }

  function removeTypingIndicator() {
    const indicator = document.getElementById('typing-indicator');
    if (indicator) indicator.remove();
  }

  function saveChatHistory() {
    try {
      sessionStorage.setItem(SESSION_CHAT_KEY, JSON.stringify(chatHistory));
    } catch (e) {}
  }

  function initChatConversation(forceReset = false) {
    if (forceReset) {
      chatHistory = [];
      saveChatHistory();
    } else {
      try {
        const saved = sessionStorage.getItem(SESSION_CHAT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) chatHistory = parsed;
        }
      } catch (e) {
        chatHistory = [];
      }
    }

    el.chatMessages.innerHTML = '';
    const firstName = getFirstName(activeCvData?.name);
    const welcomeText = isCustomCv
      ? `Hi! I've reviewed the uploaded CV for **${activeCvData.name}**. Ask me anything about their experience, education, or skills!`
      : `Hi! I'm **${firstName}'s AI CV Assistant**. Feel free to ask about his experience at **xAI** & **Scale AI**, **Boğaziçi University** coursework, or technical skills.`;

    appendMessageBubble('model', welcomeText);

    for (const turn of chatHistory) {
      appendMessageBubble(turn.role, turn.text);
    }
  }

  async function sendChatMessage(rawText) {
    const message = (rawText || '').trim();
    if (!message || isSendingChat) return;

    isSendingChat = true;
    el.chatSendBtn.disabled = true;
    el.chatInput.value = '';
    el.chatInput.style.height = 'auto';

    appendMessageBubble('user', message);
    const historyForRequest = chatHistory.slice(-12);

    chatHistory.push({ role: 'user', text: message });
    saveChatHistory();

    showTypingIndicator();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          history: historyForRequest,
          cvData: activeCvData
        })
      });

      const data = await res.json();
      removeTypingIndicator();

      if (!res.ok) {
        appendMessageBubble('error', data.error || 'Could not get a response. Please try again.');
        chatHistory.pop();
        saveChatHistory();
      } else {
        appendMessageBubble('model', data.reply);
        chatHistory.push({ role: 'model', text: data.reply });
        saveChatHistory();
      }
    } catch (err) {
      removeTypingIndicator();
      appendMessageBubble('error', 'Network error. Please check your connection and try again.');
      chatHistory.pop();
      saveChatHistory();
    } finally {
      isSendingChat = false;
      el.chatSendBtn.disabled = false;
      el.chatInput.focus();
    }
  }

  function openChatPanel() {
    el.chatPanel.classList.remove('hidden');
    el.chatToggleBtn.setAttribute('aria-expanded', 'true');
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    setTimeout(() => el.chatInput.focus(), 50);
  }

  function closeChatPanel() {
    el.chatPanel.classList.add('hidden');
    el.chatToggleBtn.setAttribute('aria-expanded', 'false');
  }

  /* ========================================================================
     PDF Upload Modal & Handlers
     ======================================================================== */
  function openUploadModal() {
    el.uploadError.classList.add('hidden');
    el.uploadError.textContent = '';
    el.uploadLoading.classList.add('hidden');
    el.dropzone.classList.remove('hidden');
    el.pdfFileInput.value = '';
    el.uploadModal.classList.remove('hidden');
  }

  function closeUploadModal() {
    el.uploadModal.classList.add('hidden');
  }

  function showUploadError(msg) {
    el.uploadError.textContent = msg;
    el.uploadError.classList.remove('hidden');
  }

  async function handlePdfUpload(file) {
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      showUploadError('Please choose a valid PDF (.pdf) file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showUploadError('File size exceeds the 5 MB limit.');
      return;
    }

    el.uploadError.classList.add('hidden');
    el.dropzone.classList.add('hidden');
    el.uploadLoading.classList.remove('hidden');

    const formData = new FormData();
    formData.append('cv', file);

    try {
      const res = await fetch('/api/upload-cv', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to parse the uploaded PDF.');
      }

      isCustomCv = true;
      sessionStorage.setItem(SESSION_CV_KEY, JSON.stringify(data.cvData));
      renderCv(data.cvData);
      initChatConversation(true);
      closeUploadModal();
      openChatPanel();
    } catch (err) {
      el.uploadLoading.classList.add('hidden');
      el.dropzone.classList.remove('hidden');
      showUploadError(err.message || 'An error occurred while reading the PDF.');
    }
  }

  function resetToDefaultCv() {
    if (!defaultCvData) return;
    isCustomCv = false;
    sessionStorage.removeItem(SESSION_CV_KEY);
    renderCv(defaultCvData);
    initChatConversation(true);
  }

  /* ========================================================================
     Theme & Event Listeners
     ======================================================================== */
  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('cv-theme', next);
    } catch (e) {}
  }

  function bindEvents() {
    el.btnThemeToggle.addEventListener('click', toggleTheme);
    el.btnPrintCv.addEventListener('click', () => window.print());
    el.btnResetCv.addEventListener('click', resetToDefaultCv);

    // Inline sidebar AI callout controls
    el.btnOpenChatInline.addEventListener('click', openChatPanel);
    el.sidebarPrompts.addEventListener('click', (e) => {
      const btn = e.target.closest('.sidebar-prompt-btn');
      if (!btn) return;
      const question = btn.getAttribute('data-question');
      if (question) {
        openChatPanel();
        sendChatMessage(question);
      }
    });

    // Upload modal controls
    el.btnUploadCv.addEventListener('click', openUploadModal);
    el.btnCloseModal.addEventListener('click', closeUploadModal);
    el.uploadModal.addEventListener('click', (e) => {
      if (e.target === el.uploadModal) closeUploadModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.uploadModal.classList.contains('hidden')) {
        closeUploadModal();
      }
    });

    el.dropzone.addEventListener('click', () => el.pdfFileInput.click());
    el.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.pdfFileInput.click();
      }
    });

    el.pdfFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handlePdfUpload(file);
    });

    el.dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.dropzone.classList.add('is-dragover');
    });

    el.dropzone.addEventListener('dragleave', () => {
      el.dropzone.classList.remove('is-dragover');
    });

    el.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) handlePdfUpload(file);
    });

    // Chatbot controls
    el.chatToggleBtn.addEventListener('click', () => {
      const isHidden = el.chatPanel.classList.contains('hidden');
      if (isHidden) openChatPanel();
      else closeChatPanel();
    });

    el.chatCloseBtn.addEventListener('click', closeChatPanel);
    el.chatResetBtn.addEventListener('click', () => initChatConversation(true));

    el.quickQuestions.addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-chip');
      if (!chip) return;
      const question = chip.getAttribute('data-question');
      if (question) sendChatMessage(question);
    });

    el.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendChatMessage(el.chatInput.value);
    });

    el.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage(el.chatInput.value);
      }
    });

    el.chatInput.addEventListener('input', () => {
      el.chatInput.style.height = 'auto';
      el.chatInput.style.height = Math.min(el.chatInput.scrollHeight, 100) + 'px';
    });
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  async function init() {
    bindEvents();

    try {
      const res = await fetch('/api/default-cv');
      const data = await res.json();
      defaultCvData = data.cvData;
    } catch (err) {
      console.error('Failed to load default CV:', err);
      return;
    }

    let initialCv = defaultCvData;
    try {
      const savedCustom = sessionStorage.getItem(SESSION_CV_KEY);
      if (savedCustom) {
        const parsed = JSON.parse(savedCustom);
        if (parsed && parsed.name) {
          initialCv = parsed;
          isCustomCv = true;
        }
      }
    } catch (e) {}

    renderCv(initialCv);
    initChatConversation(false);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
