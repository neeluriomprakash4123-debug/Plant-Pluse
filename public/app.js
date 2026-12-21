import {
  DISEASE_DATABASE,
  PROJECT_METADATA,
  SAMPLE_LEAVES,
  UI_TRANSLATIONS,
  runAgroVisionFallback
} from "./agrovision-core.js";

const LOCAL_HISTORY_KEY = "plantpulse_offline_scans_v1";
const API_BASE = new URLSearchParams(window.location.search).get("api") || "";

const state = {
  lang: "en",
  activeTab: "detect",
  serverConnected: false,
  cloudAiConfigured: false,
  selectedFile: null,
  selectedImageDataUrl: null,
  selectedSampleId: null,
  extractedFeatures: null,
  lastReport: null,
  scans: [],
  speaking: false
};

const els = {};

function cacheDom() {
  const ids = [
    "modeBadge", "modeBadgeText", "heroTagline", "heroSubtitle",
    "tabDetect", "tabLibrary", "tabHistory", "tabResearch",
    "uploadTitle", "uploadHint", "cropSelectLabel", "cropAutoOpt", "cropSelect",
    "analyzeBtn", "analyzeBtnText", "sampleTitle", "sampleGrid",
    "dropZone", "leafFileInput", "dropPrompt", "previewContainer",
    "leafPreviewImg", "previewFileName", "changePhotoBtn",
    "simulateOutageToggle", "visualInspector", "telemetryBars",
    "reportPlaceholder", "reportContent", "resultTitle", "faoBadge",
    "resDiseaseName", "resCropName", "speakBtn", "speakBtnText",
    "fallbackAlert", "fallbackAlertText", "confidenceLabel", "resConfidence",
    "severityLabel", "resSeverity", "latencyLabel", "resLatency",
    "pathogenLabel", "resPathogen", "engineLabel", "resEngine",
    "causesTitle", "resCauses", "symptomsTitle", "resSymptoms",
    "preventiveTitle", "resPreventive", "pesticideTitle", "resPesticideName",
    "resPesticideDosage", "organicTitle", "resOrganic",
    "differentialBox", "differentialList", "disclaimerText",
    "libraryTitle", "librarySearchInput", "libraryGrid",
    "historyTitle", "clearHistoryBtn", "historyList",
    "researchContent", "analysisCanvas"
  ];
  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
}

async function init() {
  cacheDom();
  bindEvents();
  renderSamples();
  renderResearchTab();
  await detectBackendMode();
  await loadScanHistory();
  applyTranslations();
  renderLibrary();
}

async function detectBackendMode() {
  if (window.location.protocol === "file:") {
    setModeBadge(false);
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${API_BASE}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      state.serverConnected = Boolean(data?.ok);
      state.cloudAiConfigured = Boolean(data?.cloudAiConfigured);
      setModeBadge(true);
      return;
    }
  } catch {
    // Independent static mode (e.g., GitHub Pages or offline cache)
  }
  setModeBadge(false);
}

function setModeBadge(isFullstack) {
  state.serverConnected = isFullstack;
  els.modeBadge.classList.remove("mode-checking", "mode-fullstack", "mode-fallback");
  els.modeBadge.classList.add(isFullstack ? "mode-fullstack" : "mode-fallback");
  const t = UI_TRANSLATIONS[state.lang];
  els.modeBadgeText.textContent = isFullstack ? t.modeFullstack : t.modeFallback;
}

function bindEvents() {
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      stopSpeech();
      state.lang = btn.dataset.lang;
      document.querySelectorAll(".lang-btn").forEach((b) => b.classList.toggle("active", b === btn));
      applyTranslations();
      renderSamples();
      renderLibrary();
      renderHistory();
      if (state.lastReport) renderReport(state.lastReport);
    });
  });

  document.querySelectorAll(".nav-tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const target = tabBtn.dataset.tab;
      state.activeTab = target;
      document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tabBtn));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${target}`));
    });
  });

  els.dropZone.addEventListener("click", () => els.leafFileInput.click());
  els.dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      els.leafFileInput.click();
    }
  });
  els.changePhotoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.leafFileInput.click();
  });

  els.dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.dropZone.classList.add("dragover");
  });
  els.dropZone.addEventListener("dragleave", () => els.dropZone.classList.remove("dragover"));
  els.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleUploadedFile(file);
  });

  els.leafFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleUploadedFile(file);
  });

  els.analyzeBtn.addEventListener("click", runAnalysis);
  els.librarySearchInput.addEventListener("input", renderLibrary);
  els.clearHistoryBtn.addEventListener("click", handleClearHistory);
  els.speakBtn.addEventListener("click", toggleSpeech);
}

function applyTranslations() {
  const t = UI_TRANSLATIONS[state.lang];
  els.heroTagline.textContent = t.tagline;
  els.heroSubtitle.textContent = t.subtitle;
  els.tabDetect.textContent = `🔬 ${t.navDetect}`;
  els.tabLibrary.textContent = `📚 ${t.navLibrary}`;
  els.tabHistory.textContent = `🕒 ${t.navHistory}`;
  els.tabResearch.textContent = `📄 ${t.navResearch}`;
  els.modeBadgeText.textContent = state.serverConnected ? t.modeFullstack : t.modeFallback;

  els.uploadTitle.textContent = t.uploadTitle;
  els.uploadHint.textContent = t.uploadHint;
  els.cropSelectLabel.textContent = t.cropSelectLabel;
  els.cropAutoOpt.textContent = t.cropAuto;
  els.analyzeBtnText.textContent = t.analyzeBtn;
  els.sampleTitle.textContent = t.sampleTitle;

  els.resultTitle.textContent = t.resultTitle;
  els.confidenceLabel.textContent = t.confidenceLabel;
  els.severityLabel.textContent = t.severityLabel;
  els.latencyLabel.textContent = t.latencyLabel;
  els.pathogenLabel.textContent = t.pathogenLabel;
  els.engineLabel.textContent = t.engineLabel;
  els.causesTitle.textContent = t.causesTitle;
  els.symptomsTitle.textContent = t.symptomsTitle;
  els.preventiveTitle.textContent = t.preventiveTitle;
  els.pesticideTitle.textContent = t.pesticideTitle;
  els.organicTitle.textContent = t.organicTitle;
  els.disclaimerText.textContent = t.disclaimer;
  els.speakBtnText.textContent = state.speaking ? t.stopSpeakBtn : t.speakBtn;

  els.libraryTitle.textContent = t.libraryTitle;
  els.librarySearchInput.placeholder = t.librarySearch;
  els.historyTitle.textContent = t.historyTitle;
  els.clearHistoryBtn.textContent = t.clearHistory;
}

function handleUploadedFile(file) {
  const reader = new FileReader();
  reader.onload = async (ev) => {
    state.selectedFile = file;
    state.selectedImageDataUrl = ev.target.result;
    state.selectedSampleId = null;

    els.leafPreviewImg.src = state.selectedImageDataUrl;
    els.previewFileName.textContent = file.name;
    els.dropPrompt.classList.add("hidden");
    els.previewContainer.classList.remove("hidden");
    els.analyzeBtn.disabled = false;

    state.extractedFeatures = await extractLeafFeaturesFromDataUrl(state.selectedImageDataUrl);
    renderTelemetry(state.extractedFeatures);
  };
  reader.readAsDataURL(file);
}

async function extractLeafFeaturesFromDataUrl(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = els.analysisCanvas;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

      let green = 0;
      let yellow = 0;
      let brown = 0;
      let rust = 0;
      let white = 0;
      let counted = 0;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a < 80) continue;
        // Skip very bright uniform background pixels
        if (r > 240 && g > 240 && b > 240) continue;

        counted++;
        if (r > 195 && g > 195 && b > 185 && Math.abs(r - g) < 25) {
          white++;
        } else if (r > 145 && g > 70 && g < 150 && b < 75 && r - g > 30) {
          rust++;
        } else if (r > 145 && g > 130 && b < 110 && Math.abs(r - g) < 48) {
          yellow++;
        } else if (g > r + 10 && g > b + 12) {
          green++;
        } else if (r > g && r < 165 && g < 125 && b < 95) {
          brown++;
        } else {
          green += 0.4;
          brown += 0.6;
        }
      }

      const denom = Math.max(1, counted);
      const features = {
        green: Number((green / denom).toFixed(2)),
        yellow: Number((yellow / denom).toFixed(2)),
        brown: Number((brown / denom).toFixed(2)),
        rust: Number((rust / denom).toFixed(2)),
        white: Number((white / denom).toFixed(2)),
        lesionVariance: Number(Math.min(0.95, ((yellow + brown + rust + white) / denom) * 1.15).toFixed(2))
      };
      resolve(features);
    };
    img.onerror = () => {
      resolve({ green: 0.45, yellow: 0.2, brown: 0.2, rust: 0.08, white: 0.07, lesionVariance: 0.5 });
    };
    img.src = dataUrl;
  });
}

function renderTelemetry(features) {
  if (!features) return;
  els.visualInspector.classList.remove("hidden");
  const rows = [
    { label: "Healthy Green", val: features.green, color: "#16a34a" },
    { label: "Chlorosis Yellow", val: features.yellow, color: "#eab308" },
    { label: "Necrotic Brown", val: features.brown, color: "#78350f" },
    { label: "Rust Pustules", val: features.rust, color: "#ea580c" },
    { label: "Powdery White", val: features.white, color: "#64748b" }
  ];
  els.telemetryBars.innerHTML = rows
    .map(
      (r) => `
      <div class="telemetry-bar-row">
        <span>${r.label}</span>
        <div class="telemetry-track">
          <div class="telemetry-fill" style="width:${Math.round(r.val * 100)}%; background:${r.color};"></div>
        </div>
        <strong>${Math.round(r.val * 100)}%</strong>
      </div>`
    )
    .join("");
}

function renderSamples() {
  els.sampleGrid.innerHTML = SAMPLE_LEAVES.map((sample) => {
    const thumb = generateSampleLeafDataUrl(sample.id);
    return `
      <button type="button" class="sample-btn" data-sample-id="${sample.id}">
        <img src="${thumb}" alt="${sample.label[state.lang]}" />
        <span>${sample.label[state.lang]}</span>
      </button>`;
  }).join("");

  els.sampleGrid.querySelectorAll(".sample-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sample = SAMPLE_LEAVES.find((s) => s.id === btn.dataset.sampleId);
      if (!sample) return;
      state.selectedSampleId = sample.id;
      state.selectedFile = null;
      state.selectedImageDataUrl = generateSampleLeafDataUrl(sample.id);
      state.extractedFeatures = sample.features;

      els.leafPreviewImg.src = state.selectedImageDataUrl;
      els.previewFileName.textContent = `${sample.id}.svg`;
      els.dropPrompt.classList.add("hidden");
      els.previewContainer.classList.remove("hidden");
      els.cropSelect.value = sample.cropKey;
      els.analyzeBtn.disabled = false;
      renderTelemetry(sample.features);

      await runAnalysis();
    });
  });
}

function generateSampleLeafDataUrl(sampleId) {
  const configs = {
    "sample-tomato-early-blight": { bg: "#ecfdf5", leaf: "#3f7d3a", spots: "#5c3317", halo: "#eab308", type: "rings" },
    "sample-rice-blast": { bg: "#f0fdf4", leaf: "#4d7c0f", spots: "#7c2d12", halo: "#d4d4d8", type: "diamond" },
    "sample-maize-rust": { bg: "#fefce8", leaf: "#4b7f36", spots: "#c2410c", halo: "#fdba74", type: "rust" },
    "sample-chilli-mildew": { bg: "#f8fafc", leaf: "#3b7a3e", spots: "#f1f5f9", halo: "#cbd5e1", type: "powder" },
    "sample-healthy": { bg: "#ecfdf5", leaf: "#15803d", spots: "#22c55e", halo: "#86efac", type: "healthy" }
  };
  const c = configs[sampleId] || configs["sample-healthy"];
  let overlay = "";
  if (c.type === "rings") {
    overlay = `
      <circle cx="95" cy="70" r="14" fill="${c.halo}" opacity="0.8"/>
      <circle cx="95" cy="70" r="9" fill="${c.spots}"/>
      <circle cx="132" cy="98" r="12" fill="${c.halo}" opacity="0.8"/>
      <circle cx="132" cy="98" r="7" fill="${c.spots}"/>`;
  } else if (c.type === "diamond") {
    overlay = `
      <polygon points="85,68 106,58 124,68 106,78" fill="${c.spots}"/>
      <polygon points="94,68 106,63 116,68 106,73" fill="${c.halo}"/>
      <polygon points="102,102 126,93 145,102 126,111" fill="${c.spots}"/>`;
  } else if (c.type === "rust") {
    overlay = [70, 88, 106, 124, 140].map((x, idx) =>
      `<ellipse cx="${x}" cy="${65 + (idx % 2) * 28}" rx="6" ry="3.5" fill="${c.spots}"/>`
    ).join("");
  } else if (c.type === "powder") {
    overlay = `
      <ellipse cx="95" cy="76" rx="22" ry="14" fill="${c.spots}" opacity="0.88"/>
      <ellipse cx="132" cy="100" rx="18" ry="12" fill="${c.spots}" opacity="0.85"/>`;
  }
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 160">
      <rect width="220" height="160" fill="${c.bg}"/>
      <path d="M40 120 Q70 25 182 40 Q150 135 40 120 Z" fill="${c.leaf}" stroke="#14532d" stroke-width="2.5"/>
      <path d="M42 118 Q105 80 176 44" stroke="#bbf7d0" stroke-width="2" fill="none" opacity="0.65"/>
      ${overlay}
    </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

async function runAnalysis() {
  const t = UI_TRANSLATIONS[state.lang];
  els.analyzeBtn.disabled = true;
  els.analyzeBtnText.textContent = t.analyzingBtn;

  const simulateOutage = els.simulateOutageToggle.checked;
  const cropHint = els.cropSelect.value;
  const fileName = state.selectedFile?.name || (state.selectedSampleId ? `${state.selectedSampleId}.svg` : "leaf_capture.jpg");

  try {
    let report = null;

    if (state.serverConnected) {
      try {
        const res = await fetch(`${API_BASE}/api/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: state.selectedFile ? state.selectedImageDataUrl : null,
            mimeType: state.selectedFile?.type || "image/jpeg",
            fileName,
            cropHint,
            features: state.extractedFeatures,
            sampleId: state.selectedSampleId,
            simulateOutage
          })
        });
        if (res.ok) {
          const payload = await res.json();
          report = payload.report;
          if (payload.scanRecord) {
            state.scans = [payload.scanRecord, ...state.scans];
            renderHistory();
          }
        }
      } catch {
        // Network dropped mid-scan -> trigger seamless client fallback below
      }
    }

    if (!report) {
      report = runAgroVisionFallback({
        features: state.extractedFeatures,
        cropHint,
        fileName,
        sampleId: state.selectedSampleId
      });
      report.fallbackReason = simulateOutage
        ? t.fallbackBanner
        : "Independent client-side AgroVision-QAT Fallback executed locally with zero backend required.";

      const localScan = {
        id: `local-${Date.now()}`,
        timestamp: new Date().toISOString(),
        region: "Local Browser Session",
        fileName,
        diseaseId: report.diseaseId,
        crop: report.crop,
        disease: report.disease,
        confidence: report.confidence,
        severity: report.severity,
        engine: report.engine,
        fallbackUsed: true,
        latencyMs: report.latencyMs,
        agronomistConfirmed: false
      };
      state.scans = [localScan, ...state.scans].slice(0, 50);
      saveLocalHistory(state.scans);
      renderHistory();
    }

    state.lastReport = report;
    renderReport(report);
  } finally {
    els.analyzeBtn.disabled = false;
    els.analyzeBtnText.textContent = t.analyzeBtn;
  }
}

function renderReport(report) {
  const L = state.lang;
  els.reportPlaceholder.classList.add("hidden");
  els.reportContent.classList.remove("hidden");

  els.faoBadge.textContent = `FAO: ${report.faoCode}`;
  els.resDiseaseName.textContent = report.disease[L] || report.disease.en;
  els.resCropName.textContent = report.crop[L] || report.crop.en;
  els.resConfidence.textContent = `${report.confidence}%`;
  els.resSeverity.textContent = report.severity[L] || report.severity.en;
  els.resLatency.textContent = `${report.latencyMs} ms`;
  els.resPathogen.textContent = report.pathogenType[L] || report.pathogenType.en;
  els.resEngine.textContent = report.engine;

  if (report.fallbackUsed) {
    els.fallbackAlert.classList.remove("hidden");
    els.fallbackAlertText.textContent = report.fallbackReason || UI_TRANSLATIONS[L].fallbackBanner;
  } else {
    els.fallbackAlert.classList.add("hidden");
  }

  els.resCauses.textContent = report.causes[L] || report.causes.en;
  els.resSymptoms.textContent = report.symptoms[L] || report.symptoms.en;
  els.resPreventive.innerHTML = (report.preventiveMeasures[L] || report.preventiveMeasures.en)
    .map((step) => `<li>${step}</li>`)
    .join("");
  els.resPesticideName.textContent = report.pesticide.name[L] || report.pesticide.name.en;
  els.resPesticideDosage.textContent = report.pesticide.dosage[L] || report.pesticide.dosage.en;
  els.resOrganic.textContent = report.organic[L] || report.organic.en;

  if (report.differentialDiagnosis?.length) {
    els.differentialBox.classList.remove("hidden");
    els.differentialList.innerHTML = report.differentialDiagnosis
      .map((d) => `<span class="diff-chip">${d.crop[L]} — ${d.disease[L]} (${d.confidence}%)</span>`)
      .join("");
  } else {
    els.differentialBox.classList.add("hidden");
  }
}

function toggleSpeech() {
  if (!("speechSynthesis" in window) || !state.lastReport) return;
  if (state.speaking) {
    stopSpeech();
    return;
  }
  const L = state.lang;
  const r = state.lastReport;
  const text = `${r.crop[L]}. ${r.disease[L]}. ${UI_TRANSLATIONS[L].causesTitle}: ${r.causes[L]}. ${UI_TRANSLATIONS[L].pesticideTitle}: ${r.pesticide.name[L]}. ${r.pesticide.dosage[L]}`;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = L === "te" ? "te-IN" : L === "hi" ? "hi-IN" : "en-IN";
  utterance.onend = () => {
    state.speaking = false;
    els.speakBtnText.textContent = UI_TRANSLATIONS[state.lang].speakBtn;
  };
  state.speaking = true;
  els.speakBtnText.textContent = UI_TRANSLATIONS[state.lang].stopSpeakBtn;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  state.speaking = false;
  if (els.speakBtnText) {
    els.speakBtnText.textContent = UI_TRANSLATIONS[state.lang].speakBtn;
  }
}

function renderLibrary() {
  const L = state.lang;
  const q = (els.librarySearchInput.value || "").trim().toLowerCase();
  const filtered = DISEASE_DATABASE.filter((item) =>
    !q || JSON.stringify(item).toLowerCase().includes(q)
  );

  els.libraryGrid.innerHTML = filtered
    .map(
      (item) => `
      <article class="lib-card">
        <div class="lib-crop">${item.crop[L]} • ${item.faoCode}</div>
        <h3>${item.disease[L]}</h3>
        <p style="font-size:0.84rem;color:var(--muted);margin:4px 0 8px;">${item.pathogenType[L]}</p>
        <p style="font-size:0.86rem;margin:0;">${item.symptoms[L]}</p>
        <div class="lib-pesticide">
          <strong>${UI_TRANSLATIONS[L].pesticideTitle}:</strong><br/>
          ${item.pesticide.name[L]}
        </div>
      </article>`
    )
    .join("");
}

async function loadScanHistory() {
  if (state.serverConnected) {
    try {
      const res = await fetch(`${API_BASE}/api/scans`);
      if (res.ok) {
        const data = await res.json();
        state.scans = data.scans || [];
        renderHistory();
        return;
      }
    } catch {
      // Fallback to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    state.scans = raw ? JSON.parse(raw) : [];
  } catch {
    state.scans = [];
  }
  renderHistory();
}

function saveLocalHistory(scans) {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(scans));
  } catch {
    // Ignore storage quota errors
  }
}

function renderHistory() {
  const L = state.lang;
  if (!state.scans.length) {
    els.historyList.innerHTML = `<p style="color:var(--muted);">${UI_TRANSLATIONS[L].historyEmpty}</p>`;
    return;
  }
  els.historyList.innerHTML = state.scans
    .map(
      (scan) => `
      <div class="history-item">
        <div>
          <strong>${scan.crop?.[L] || scan.crop?.en} — ${scan.disease?.[L] || scan.disease?.en}</strong>
          <div style="font-size:0.8rem;color:var(--muted);">
            ${scan.fileName} • ${scan.confidence}% • ${scan.latencyMs} ms • ${new Date(scan.timestamp).toLocaleString()}
          </div>
          <div style="font-size:0.78rem;color:var(--primary);">${scan.engine}</div>
        </div>
        <button type="button" class="btn-confirm ${scan.agronomistConfirmed ? "confirmed" : ""}" data-confirm-id="${scan.id}">
          ${scan.agronomistConfirmed ? "✓ Agronomist Confirmed" : "Mark Agronomist Confirmed"}
        </button>
      </div>`
    )
    .join("");

  els.historyList.querySelectorAll("[data-confirm-id]").forEach((btn) => {
    btn.addEventListener("click", () => handleConfirmScan(btn.dataset.confirmId));
  });
}

async function handleConfirmScan(scanId) {
  if (state.serverConnected) {
    try {
      const res = await fetch(`${API_BASE}/api/scans/${encodeURIComponent(scanId)}/confirm`, {
        method: "PATCH"
      });
      if (res.ok) {
        const data = await res.json();
        state.scans = state.scans.map((s) => (s.id === scanId ? data.scan : s));
        renderHistory();
        return;
      }
    } catch {
      // Fallback below
    }
  }
  state.scans = state.scans.map((s) =>
    s.id === scanId ? { ...s, agronomistConfirmed: !s.agronomistConfirmed } : s
  );
  saveLocalHistory(state.scans);
  renderHistory();
}

async function handleClearHistory() {
  if (state.serverConnected) {
    try {
      await fetch(`${API_BASE}/api/scans`, { method: "DELETE" });
    } catch {
      // Ignore
    }
  }
  state.scans = [];
  saveLocalHistory([]);
  renderHistory();
}

function renderResearchTab() {
  const m = PROJECT_METADATA;
  const b = m.benchmarks;

  els.researchContent.innerHTML = `
    <div class="card">
      <h2 style="margin-top:0;">${m.name}: ${m.framework} — Research Overview</h2>
      <p style="color:var(--muted);margin-bottom:14px;">${m.institution} • ${m.program}</p>
      <div class="stats-row">
        <div class="stat-box"><span class="stat-label">Corpus Size</span><strong>${b.datasetTotalImages.toLocaleString()} Images</strong></div>
        <div class="stat-box"><span class="stat-label">Coverage</span><strong>${b.cropSpecies} Crops / ${b.diseaseClasses} Classes</strong></div>
        <div class="stat-box"><span class="stat-label">QAT Footprint</span><strong>${b.modelSizeMB} MB (${b.targetLatencyMs})</strong></div>
        <div class="stat-box"><span class="stat-label">Compute Savings</span><strong>${b.macReductionFactor} fewer MACs</strong></div>
      </div>
    </div>

    <div class="research-two-col">
      <div class="card">
        <h3 style="margin-top:0;">Multi-Source Dataset Curation (187,000 Images)</h3>
        ${b.corpusBreakdown
          .map(
            (row) => `
          <div class="corpus-row">
            <div class="corpus-row-head">
              <span>${row.source}</span>
              <strong>${row.images.toLocaleString()} (${row.percentage}%)</strong>
            </div>
            <div class="telemetry-track">
              <div class="telemetry-fill" style="width:${Math.max(5, row.percentage)}%;background:var(--primary);"></div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <div class="card">
        <h3 style="margin-top:0;">AgroVision Three-Stage Architecture</h3>
        <table class="data-table">
          <thead><tr><th>Stage</th><th>Specification</th><th>Details</th></tr></thead>
          <tbody>
            ${b.architectureStages
              .map((s) => `<tr><td><strong>${s.stage}</strong></td><td>${s.spec}</td><td>${s.detail}</td></tr>`)
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h3 style="margin-top:0;">Ablation Study on AV-Full Test Split</h3>
      <table class="data-table">
        <thead><tr><th>Design Component</th><th>Accuracy / Efficiency Impact</th><th>Contribution</th></tr></thead>
        <tbody>
          ${b.ablationStudy
            .map((a) => `<tr><td><strong>${a.component}</strong></td><td><span class="fao-badge">${a.gainPP}</span></td><td>${a.note}</td></tr>`)
            .join("")}
        </tbody>
      </table>
    </div>

    <div class="card">
      <h3 style="margin-top:0;">Project Team & Academic Mentorship</h3>
      <div class="team-grid" style="margin-bottom:14px;">
        ${m.team
          .map(
            (member) => `
          <div class="team-card">
            <strong>${member.name}</strong>
            <div style="font-size:0.82rem;color:var(--primary);font-weight:600;">${member.roll} • ${member.branch}</div>
            <div style="font-size:0.78rem;color:var(--muted);">${member.email}</div>
          </div>`
          )
          .join("")}
      </div>
      <div class="team-grid">
        ${m.mentors
          .map(
            (mentor) => `
          <div class="team-card" style="background:#f0f9ff;border-color:#bae6fd;">
            <div style="font-size:0.75rem;color:#0369a1;font-weight:700;">${mentor.role}</div>
            <strong>${mentor.name}</strong>
            <div style="font-size:0.8rem;color:var(--muted);">${mentor.title}</div>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

init();
