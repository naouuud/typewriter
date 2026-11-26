/**
 * TRANQUIL TYPEWRITER
 * Client Application Logic
 */

(function () {
  "use strict";

  // State
  let currentFilename = "Welcome to Typewriter.md";
  let isDirty = false;
  let saveTimer = null;
  let soundEnabled = false;
  let isZenMode = false;
  let isBlackLetterMode = false;
  let documentsCache = [];
  let audioCtx = null;

  // DOM Elements
  const editor = document.getElementById("editor");
  const docTitleInput = document.getElementById("docTitleInput");
  const fileExtBadge = document.getElementById("fileExtBadge");
  const saveStatus = document.getElementById("saveStatus");
  const saveStatusText = saveStatus.querySelector(".status-text");
  const writingArena = document.getElementById("writingArena");

  // Stats
  const wordCountEl = document.getElementById("wordCount");
  const charCountEl = document.getElementById("charCount");
  const readTimeEl = document.getElementById("readTime");
  const diskLocationHint = document.getElementById("diskLocationHint");
  const folderPathDisplay = document.getElementById("folderPathDisplay");

  // Drawer
  const docDrawer = document.getElementById("docDrawer");
  const drawerOverlay = document.getElementById("drawerOverlay");
  const btnToggleDrawer = document.getElementById("btnToggleDrawer");
  const btnCloseDrawer = document.getElementById("btnCloseDrawer");
  const docList = document.getElementById("docList");
  const drawerSearch = document.getElementById("drawerSearch");
  const drawerEmptyState = document.getElementById("drawerEmptyState");
  const btnDrawerNew = document.getElementById("btnDrawerNew");
  const btnNewDoc = document.getElementById("btnNewDoc");

  // Menus & Pickers
  const btnFontPicker = document.getElementById("btnFontPicker");
  const fontDropdown = document.getElementById("fontDropdown");
  const activeFontLabel = document.getElementById("activeFontLabel");
  const btnThemePicker = document.getElementById("btnThemePicker");
  const themeDropdown = document.getElementById("themeDropdown");
  const btnExportMenu = document.getElementById("btnExportMenu");
  const exportDropdown = document.getElementById("exportDropdown");

  // Toggles
  const btnSoundToggle = document.getElementById("btnSoundToggle");
  const btnZenMode = document.getElementById("btnZenMode");
  const zenExitBanner = document.getElementById("zenExitBanner");
  const btnBlackLetterMode = document.getElementById("btnBlackLetterMode");

  // Export buttons
  const btnDownloadMd = document.getElementById("btnDownloadMd");
  const btnDownloadTxt = document.getElementById("btnDownloadTxt");
  const btnCopyAll = document.getElementById("btnCopyAll");
  const btnPrint = document.getElementById("btnPrint");

  /* ==========================================================================
     Web Audio API - Gentle Mechanical Typewriter Sound Generator
     ========================================================================== */

  function initAudio() {
    if (!audioCtx) {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playKeyClick(type) {
    if (!soundEnabled) return;
    initAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;

    // Create noise burst for mechanical clack
    const bufferSize = audioCtx.sampleRate * 0.04;
    const noiseBuffer = audioCtx.createBuffer(
      1,
      bufferSize,
      audioCtx.sampleRate,
    );
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }

    const whiteNoise = audioCtx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(type === "space" ? 450 : 900, now);
    filter.Q.setValueAtTime(1.8, now);

    const noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(type === "space" ? 0.05 : 0.07, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    whiteNoise.start(now);

    // Warm body resonance thump
    const osc = audioCtx.createOscillator();
    const oscGain = audioCtx.createGain();
    const pitch =
      type === "space"
        ? 140
        : type === "backspace"
          ? 240
          : 200 + Math.random() * 30;

    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.04);

    oscGain.gain.setValueAtTime(0.06, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(oscGain);
    oscGain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.05);

    // Carriage Return Bell on Enter
    if (type === "enter") {
      playCarriageBell(now + 0.03);
    }
  }

  function playCarriageBell(startTime) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const bellGain = audioCtx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(1920, startTime);

    bellGain.gain.setValueAtTime(0.045, startTime);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.6);

    osc.connect(bellGain);
    bellGain.connect(audioCtx.destination);

    osc.start(startTime);
    osc.stop(startTime + 0.65);
  }

  /* ==========================================================================
     Auto-resize textarea so the paper-sheet grows naturally with content
     ========================================================================== */

  function autoResizeEditor() {
    // Temporarily shrink to auto so scrollHeight reflects actual content
    editor.style.height = "auto";
    // Grow to content, respecting the CSS min-height (e.g. 480px on desktop, 320px on mobile)
    const computedMinHeight =
      parseInt(window.getComputedStyle(editor).minHeight, 10) || 320;
    editor.style.height =
      Math.max(editor.scrollHeight, computedMinHeight) + "px";
  }

  /* ==========================================================================
     Statistics (Words, Chars, Read Time)
     ========================================================================== */

  function updateStats() {
    const text = editor.value.trim();
    const chars = text.length;
    const words = text
      ? text.split(/\s+/).filter((w) => w.length > 0).length
      : 0;
    const readMinutes = Math.ceil(words / 200);

    wordCountEl.textContent = `${words} ${words === 1 ? "word" : "words"}`;
    charCountEl.textContent = `${chars} ${chars === 1 ? "character" : "characters"}`;
    readTimeEl.textContent = `${readMinutes} min read`;
  }

  /* ==========================================================================
     Auto-Save & Storage
     ========================================================================== */

  function setStatus(state, msg) {
    saveStatus.className = "save-status " + state;
    if (msg) {
      saveStatusText.textContent = msg;
    } else if (state === "saving") {
      saveStatusText.textContent = "Saving to disk...";
    } else if (state === "saved") {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      saveStatusText.textContent = `All changes saved at ${timeStr}`;
    } else if (state === "error") {
      saveStatusText.textContent = "Failed to save to disk";
    }
  }

  function queueAutoSave() {
    isDirty = true;
    setStatus("saving");

    // Also save immediate snapshot to localStorage as instant offline recovery
    try {
      localStorage.setItem(`typewriter_draft_${currentFilename}`, editor.value);
    } catch (e) {}

    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveCurrentDocument();
    }, 1200);
  }

  async function saveCurrentDocument() {
    clearTimeout(saveTimer);
    const content = editor.value;

    try {
      setStatus("saving");
      const res = await fetch(
        `/api/documents/${encodeURIComponent(currentFilename)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        },
      );

      if (!res.ok) throw new Error("Save failed");

      const data = await res.json();
      currentFilename = data.filename;
      isDirty = false;
      setStatus("saved");

      // Clear local recovery key once confirmed on disk
      try {
        localStorage.removeItem(`typewriter_draft_${currentFilename}`);
      } catch (e) {}

      updateTitleDisplay();
    } catch (err) {
      console.warn("Could not save to server disk:", err);
      setStatus("error", "Saved locally (server offline)");
    }
  }

  async function renameCurrentDocument(newTitle) {
    const rawVal = (newTitle || "").trim();
    if (!rawVal) {
      updateTitleDisplay();
      return;
    }

    const ext = currentFilename.endsWith(".txt") ? ".txt" : ".md";
    let targetFilename = rawVal;
    if (!targetFilename.endsWith(".md") && !targetFilename.endsWith(".txt")) {
      targetFilename += ext;
    }

    if (targetFilename === currentFilename) {
      updateTitleDisplay();
      return;
    }

    // Save pending content before renaming
    if (isDirty) {
      await saveCurrentDocument();
    }

    const oldFilename = currentFilename;
    try {
      setStatus("saving", "Renaming on disk...");
      const res = await fetch(
        `/api/documents/${encodeURIComponent(oldFilename)}/rename`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newFilename: targetFilename }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to rename document");
      }

      currentFilename = data.newFilename;

      // Migrate local draft key
      const oldDraft = localStorage.getItem(`typewriter_draft_${oldFilename}`);
      if (oldDraft) {
        localStorage.setItem(`typewriter_draft_${currentFilename}`, oldDraft);
        localStorage.removeItem(`typewriter_draft_${oldFilename}`);
      }

      recordLastAccessed(currentFilename);
      updateTitleDisplay();
      setStatus("saved", `Renamed to ${currentFilename}`);
      await refreshDocumentsDrawer();
    } catch (err) {
      alert(err.message || "Could not rename file");
      updateTitleDisplay();
      setStatus("saved");
    }
  }

  function updateTitleDisplay() {
    const ext = currentFilename.endsWith(".txt") ? ".txt" : ".md";
    const baseName = currentFilename.replace(/\.(md|txt)$/, "");
    docTitleInput.value = baseName;
    fileExtBadge.textContent = ext;
    document.title = `${baseName} — Typewriter`;
  }

  /* ==========================================================================
     Document Loading & Switching
     ========================================================================== */

  async function loadDocument(filename) {
    if (isDirty) {
      await saveCurrentDocument();
    }

    try {
      setStatus("saving", "Opening document...");
      const res = await fetch(`/api/documents/${encodeURIComponent(filename)}`);
      if (!res.ok) throw new Error("Document not found");

      const doc = await res.json();
      currentFilename = doc.filename;
      recordLastAccessed(currentFilename);

      // Check if there is an uncommitted local draft
      const localDraft = localStorage.getItem(
        `typewriter_draft_${currentFilename}`,
      );
      if (localDraft && localDraft !== doc.content) {
        editor.value = localDraft;
        queueAutoSave();
      } else {
        editor.value = doc.content;
      }

      updateTitleDisplay();
      updateStats();
      autoResizeEditor();
      setStatus("saved");
      closeDrawer();
      editor.focus();
      editor.setSelectionRange(0, 0);
      writingArena.scrollTop = 0;
    } catch (err) {
      console.error("Failed to load document:", err);
      setStatus("error", "Could not open file");
    }
  }

  async function createNewDocument(preferredTitle) {
    if (isDirty) {
      await saveCurrentDocument();
    }

    const title = preferredTitle || "Untitled";
    try {
      setStatus("saving", "Creating new document...");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content: "",
          format: "md",
        }),
      });

      const data = await res.json();
      currentFilename = data.filename;
      recordLastAccessed(currentFilename);
      editor.value = "";
      autoResizeEditor();
      updateTitleDisplay();
      updateStats();
      setStatus("saved", "New document created");
      closeDrawer();
      editor.focus();
    } catch (err) {
      console.error("Failed to create new document:", err);
      // Fallback local
      currentFilename = `${title}-${Date.now()}.md`;
      recordLastAccessed(currentFilename);
      editor.value = "";
      autoResizeEditor();
      updateTitleDisplay();
      updateStats();
      setStatus("saved", "Created locally");
      closeDrawer();
    }
  }

  async function deleteDocument(filename, event) {
    if (event) event.stopPropagation();

    const confirmDelete = window.confirm(
      `Permanently delete "${filename}" from disk?`,
    );
    if (!confirmDelete) return;

    try {
      await fetch(`/api/documents/${encodeURIComponent(filename)}`, {
        method: "DELETE",
      });

      // Remove from cache immediately so the index math is correct
      const deletedIndex = documentsCache.findIndex(
        (d) => d.filename === filename,
      );
      documentsCache.splice(deletedIndex, 1);

      if (filename === currentFilename) {
        // Clear stale last-accessed pointer
        try {
          localStorage.removeItem("typewriter_last_accessed_file");
        } catch (e) {}

        if (documentsCache.length === 0) {
          // No documents left – create a fresh one
          renderDrawerList(documentsCache);
          await createNewDocument("Delve Deep");
        } else {
          // Pick the document that now occupies the same slot (or the new last)
          const nextIndex = Math.min(deletedIndex, documentsCache.length - 1);
          const nextDoc = documentsCache[nextIndex];
          renderDrawerList(documentsCache);
          await loadDocument(nextDoc.filename);
        }
      } else {
        renderDrawerList(documentsCache);
      }
    } catch (err) {
      alert("Could not delete document: " + err.message);
    }
  }

  async function refreshDocumentsDrawer() {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      documentsCache = data.documents || [];

      if (data.folder) {
        diskLocationHint.textContent = `Saved to: ${data.folder}`;
        folderPathDisplay.textContent = data.folder;
      }

      renderDrawerList(documentsCache);
    } catch (err) {
      console.warn("Could not fetch document list:", err);
    }
  }

  function renderDrawerList(docs) {
    const query = drawerSearch.value.toLowerCase().trim();
    const filtered = docs.filter(
      (d) =>
        d.filename.toLowerCase().includes(query) ||
        (d.title && d.title.toLowerCase().includes(query)) ||
        (d.preview && d.preview.toLowerCase().includes(query)),
    );

    docList.innerHTML = "";

    if (filtered.length === 0) {
      drawerEmptyState.style.display = "block";
      return;
    }

    drawerEmptyState.style.display = "none";

    filtered.forEach((doc) => {
      const li = document.createElement("li");
      li.className =
        "doc-item" + (doc.filename === currentFilename ? " active" : "");

      const date = new Date(doc.updatedAt);
      const timeAgo = formatTimeAgo(date);

      li.innerHTML = `
        <div class="doc-item-info">
          <span class="doc-item-title">${escapeHtml(doc.title || doc.filename)}</span>
          <span class="doc-item-meta">${escapeHtml(doc.filename)} · ${timeAgo}</span>
        </div>
        <button class="doc-item-delete" title="Delete document" aria-label="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      `;

      li.addEventListener("click", () => loadDocument(doc.filename));
      const delBtn = li.querySelector(".doc-item-delete");
      delBtn.addEventListener("click", (e) => deleteDocument(doc.filename, e));

      docList.appendChild(li);
    });
  }

  function formatTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  function escapeHtml(str) {
    return str.replace(
      /[&<>'"]/g,
      (tag) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          "'": "&#39;",
          '"': "&quot;",
        })[tag] || tag,
    );
  }

  /* ==========================================================================
     Drawer Controls
     ========================================================================== */

  function openDrawer() {
    docDrawer.classList.add("open");
    drawerOverlay.classList.add("open");
    refreshDocumentsDrawer();
    drawerSearch.value = "";
    setTimeout(() => drawerSearch.focus(), 100);
  }

  function closeDrawer() {
    docDrawer.classList.remove("open");
    drawerOverlay.classList.remove("open");
  }

  /* ==========================================================================
     Dropdown Menus & Click Outs
     ========================================================================== */

  function closeAllDropdowns() {
    fontDropdown.classList.remove("show");
    themeDropdown.classList.remove("show");
    exportDropdown.classList.remove("show");
  }

  function toggleDropdown(dropdown, triggerBtn) {
    const isOpen = dropdown.classList.contains("show");
    closeAllDropdowns();
    if (!isOpen) {
      dropdown.classList.add("show");
    }
  }

  /* ==========================================================================
     Theme & Font Switching
     ========================================================================== */

  function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("typewriter_theme", theme);
    applyInkColor(); // lacks transition

    themeDropdown.querySelectorAll(".theme-option").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-theme") === theme);
    });
  }

  function setFont(fontKey, fontLabel) {
    document.documentElement.setAttribute("data-font", fontKey);
    localStorage.setItem("typewriter_font", fontKey);
    if (fontLabel) {
      activeFontLabel.textContent = fontLabel;
      localStorage.setItem("typewriter_font_label", fontLabel);
    }

    fontDropdown.querySelectorAll(".dropdown-item").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-font") === fontKey);
    });

    autoResizeEditor();
  }

  /* ==========================================================================
     Zen Mode
     ========================================================================== */

  function enterZenMode() {
    if (isZenMode) return;
    isZenMode = true;
    document.body.classList.add("zen-active");
    btnZenMode.classList.add("active");

    // Flash the exit hint briefly
    document.body.classList.add("show-zen-hint");
    setTimeout(() => document.body.classList.remove("show-zen-hint"), 2500);

    // Request fullscreen if available and not already active
    if (
      document.documentElement.requestFullscreen &&
      !document.fullscreenElement
    ) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    editor.focus();
  }

  function exitZenMode() {
    if (!isZenMode && !document.fullscreenElement) return;
    isZenMode = false;
    document.body.classList.remove("zen-active", "show-zen-hint");
    btnZenMode.classList.remove("active");

    // Exit browser fullscreen if active
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    editor.focus();
  }

  function toggleZenMode() {
    if (isZenMode) {
      exitZenMode();
    } else {
      enterZenMode();
    }
  }

  /* ==========================================================================
     Black Letter Mode
     ========================================================================== */
  function toggleBlackLetterMode() {
    isBlackLetterMode = !isBlackLetterMode;
    if (isBlackLetterMode) {
      btnBlackLetterMode.classList.add("active");
    } else {
      btnBlackLetterMode.classList.remove("active");
    }
    localStorage.setItem("black_letter", isBlackLetterMode);
    applyInkColor();
  }

  function applyInkColor() {
    const rootStyles = getComputedStyle(document.documentElement);
    if (isBlackLetterMode) {
      const bgColor = rootStyles.getPropertyValue("--paper-bg").trim();
      editor.style.color = bgColor;
    } else {
      const textMainColor = rootStyles.getPropertyValue("--text-main").trim();
      editor.style.color = textMainColor;
    }
  }

  /* ==========================================================================
     Export & Downloads
     ========================================================================== */

  function downloadFile(extension) {
    const content = editor.value;
    const baseName = currentFilename.replace(/\.(md|txt)$/, "");
    const filename = `${baseName}.${extension}`;

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    closeAllDropdowns();
  }

  async function copyDocumentText() {
    try {
      await navigator.clipboard.writeText(editor.value);
      setStatus("saved", "Copied to clipboard!");
      setTimeout(() => setStatus("saved"), 2500);
    } catch (e) {
      alert("Could not copy to clipboard");
    }
    closeAllDropdowns();
  }

  /* ==========================================================================
     Event Listeners
     ========================================================================== */

  // Keystrokes & Sounds
  editor.addEventListener("keydown", (e) => {
    // Sound effects
    if (e.key === "Enter") {
      playKeyClick("enter");
    } else if (e.key === "Backspace" || e.key === "Delete") {
      playKeyClick("backspace");
    } else if (e.key === " ") {
      playKeyClick("space");
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      playKeyClick("normal");
    }

    // Tab key support
    if (e.key === "Tab") {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value =
        editor.value.substring(0, start) + "    " + editor.value.substring(end);
      editor.selectionStart = editor.selectionEnd = start + 4;
      queueAutoSave();
      updateStats();
    }

    // Ctrl+S / Cmd+S save immediately
    // if ((e.ctrlKey || e.metaKey) && e.key === "s") {
    //   e.preventDefault();
    //   saveCurrentDocument();
    // }

    // Ctrl+N new doc
    // if ((e.ctrlKey || e.metaKey) && e.key === "n") {
    //   e.preventDefault();
    //   createNewDocument();
    // }

    // Ctrl+O toggle drawer
    // if ((e.ctrlKey || e.metaKey) && e.key === "o") {
    //   e.preventDefault();
    //   openDrawer();
    // }
  });

  editor.addEventListener("input", () => {
    autoResizeEditor();
    queueAutoSave();
    updateStats();
  });

  // Title Rename
  let isRenaming = false;
  docTitleInput.addEventListener("blur", async () => {
    if (isRenaming) return;
    isRenaming = true;
    try {
      await renameCurrentDocument(docTitleInput.value);
    } finally {
      isRenaming = false;
    }
  });

  docTitleInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      docTitleInput.blur();
      editor.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      updateTitleDisplay();
      editor.focus();
    }
  });

  // Drawer
  btnToggleDrawer.addEventListener("click", openDrawer);
  btnCloseDrawer.addEventListener("click", closeDrawer);
  drawerOverlay.addEventListener("click", closeDrawer);
  drawerSearch.addEventListener("input", () =>
    renderDrawerList(documentsCache),
  );
  btnDrawerNew.addEventListener("click", () => createNewDocument());
  btnNewDoc.addEventListener("click", () => createNewDocument());

  // Dropdown toggles
  btnFontPicker.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown(fontDropdown, btnFontPicker);
  });

  btnThemePicker.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown(themeDropdown, btnThemePicker);
  });

  btnExportMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown(exportDropdown, btnExportMenu);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".control-group")) {
      closeAllDropdowns();
    }
  });

  // Font items
  fontDropdown.querySelectorAll(".dropdown-item").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const fontKey = btn.getAttribute("data-font");
      const fontTitle = btn.querySelector(".item-title").textContent;
      setFont(fontKey, fontTitle);
      closeAllDropdowns();
      editor.focus();
    });
  });

  // Theme items
  themeDropdown.querySelectorAll(".theme-option").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const themeKey = btn.getAttribute("data-theme");
      setTheme(themeKey);
      closeAllDropdowns();
      editor.focus();
    });
  });

  // Export buttons
  btnDownloadMd.addEventListener("click", () => downloadFile("md"));
  btnDownloadTxt.addEventListener("click", () => downloadFile("txt"));
  btnCopyAll.addEventListener("click", copyDocumentText);
  btnPrint.addEventListener("click", () => {
    closeAllDropdowns();
    window.print();
  });

  // Sound toggle
  btnSoundToggle.addEventListener("click", () => {
    initAudio();
    soundEnabled = !soundEnabled;
    btnSoundToggle.classList.toggle("active", soundEnabled);
    btnSoundToggle.setAttribute("aria-pressed", soundEnabled);
    btnSoundToggle.querySelector(".sound-icon-off").style.display = soundEnabled
      ? "none"
      : "block";
    btnSoundToggle.querySelector(".sound-icon-on").style.display = soundEnabled
      ? "block"
      : "none";
    btnSoundToggle.title = soundEnabled
      ? "Tactile Keystroke Sounds (Active)"
      : "Tactile Keystroke Sounds (Muted)";

    if (soundEnabled) {
      playKeyClick("enter");
    }
    localStorage.setItem("typewriter_sound", soundEnabled ? "true" : "false");
    editor.focus();
  });

  // Zen mode
  btnZenMode.addEventListener("click", toggleZenMode);
  zenExitBanner.addEventListener("click", exitZenMode);

  // Black Letter Mode
  btnBlackLetterMode.addEventListener("click", toggleBlackLetterMode);
  document.addEventListener("keydown", (event) => {
    const isAltL =
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === "l";

    if (!isAltL) return;

    event.preventDefault();
    toggleBlackLetterMode();
  });

  // Sync browser fullscreen exit (such as browser native Esc handling) with Zen mode
  const handleFullscreenChange = () => {
    if (!document.fullscreenElement && isZenMode) {
      exitZenMode();
    }
  };
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  document.addEventListener("mozfullscreenchange", handleFullscreenChange);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (isZenMode) {
        e.preventDefault();
        exitZenMode();
      } else if (docDrawer.classList.contains("open")) {
        closeDrawer();
      } else {
        closeAllDropdowns();
      }
    } else if (e.key === "F11") {
      e.preventDefault();
      toggleZenMode();
    }
  });

  // Save before unload
  window.addEventListener("beforeunload", () => {
    if (isDirty) {
      // Attempt immediate synchronous sendBeacon or fallback
      navigator.sendBeacon?.(
        `/api/documents/${encodeURIComponent(currentFilename)}`,
        JSON.stringify({ content: editor.value }),
      );
    }
  });

  /* ==========================================================================
     Initialization
     ========================================================================== */

  async function init() {
    // Restore preferences
    const savedTheme =
      localStorage.getItem("typewriter_theme") || "candlelight";
    setTheme(savedTheme);

    const savedFont = localStorage.getItem("typewriter_font") || "jetbrains";
    const savedFontLabel =
      localStorage.getItem("typewriter_font_label") || "Jetbrains Mono";
    setFont(savedFont, savedFontLabel);

    if (localStorage.getItem("typewriter_sound") === "true") {
      btnSoundToggle.click();
    }

    if (localStorage.getItem("black_letter") === "true") {
      toggleBlackLetterMode();
    }
    // Load last accessed file or fallback to README or Blank.md
    await loadInitialOrFallbackDocument();
    // Size the editor correctly for the initial content
    autoResizeEditor();
  }

  function recordLastAccessed(filename) {
    if (!filename) return;
    try {
      localStorage.setItem("typewriter_last_accessed_file", filename);
    } catch (e) {}

    // Persist to server state asynchronously
    fetch("/api/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastAccessedFile: filename }),
    }).catch(() => {});
  }

  async function loadInitialOrFallbackDocument() {
    await refreshDocumentsDrawer();

    let targetToLoad = null;
    const localLast = localStorage.getItem("typewriter_last_accessed_file");
    let serverLast = null;
    try {
      const stateRes = await fetch("/api/state");
      if (stateRes.ok) {
        const stateData = await stateRes.json();
        serverLast = stateData.lastAccessedFile;
      }
    } catch (e) {}

    const candidateLast = localLast || serverLast;

    // Try to find candidate last accessed file in existing documents
    if (
      candidateLast &&
      documentsCache.some(
        (d) => d.filename.toLowerCase() === candidateLast.toLowerCase(),
      )
    ) {
      targetToLoad = documentsCache.find(
        (d) => d.filename.toLowerCase() === candidateLast.toLowerCase(),
      ).filename;
    }

    if (targetToLoad) {
      await loadDocument(targetToLoad);
      return;
    }

    // Fallback to a new file called Delve Deep.md
    const freshDoc = documentsCache.find(
      (d) => d.filename.toLowerCase() === "Delve Deep.md",
    );
    if (freshDoc) {
      await loadDocument(freshDoc.filename);
    } else {
      await createNewDocument("Delve Deep");
    }
  }

  init();
})();
