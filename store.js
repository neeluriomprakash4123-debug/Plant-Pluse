import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "..", "data");
const SCANS_FILE = path.join(DATA_DIR, "scans.json");

const INITIAL_SEED_SCANS = [
  {
    id: "scan-seed-001",
    timestamp: "2026-12-17T09:15:00.000Z",
    region: "Telangana Field Campaign",
    fileName: "telangana_rice_leaf_04.jpg",
    diseaseId: "rice-blast",
    crop: { en: "Rice (Paddy)", te: "వరి (Paddy)", hi: "धान (चावल)" },
    disease: { en: "Rice Leaf Blast", te: "వరి అగ్గి తెగులు (Leaf Blast)", hi: "धान का झोंका रोग (Leaf Blast)" },
    confidence: 95.8,
    severity: { en: "Moderate Stage (18%–42% affected)", te: "మధ్యస్థ దశ (18%–42% ప్రభావితం)", hi: "मध्यम अवस्था (18%–42% प्रभावित)" },
    engine: "AgroVision-QAT Local Fallback Engine",
    fallbackUsed: true,
    latencyMs: 142,
    agronomistConfirmed: true
  },
  {
    id: "scan-seed-002",
    timestamp: "2026-12-17T11:40:00.000Z",
    region: "Woxsen Agri-Test Plot",
    fileName: "tomato_plot_b2.jpg",
    diseaseId: "tomato-early-blight",
    crop: { en: "Tomato", te: "టమాటా", hi: "टमाटर" },
    disease: { en: "Early Blight (Target Spot)", te: "ఆకు మచ్చ తెగులు (Early Blight)", hi: "अगेती झुलसा (Early Blight)" },
    confidence: 94.6,
    severity: { en: "Early Stage (< 18% leaf area)", te: "ప్రారంభ దశ (< 18% ఆకు భాగం)", hi: "प्रारंभिक अवस्था (< 18% पत्ती)" },
    engine: "AgroVision-QAT Local Fallback Engine",
    fallbackUsed: true,
    latencyMs: 158,
    agronomistConfirmed: false
  }
];

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SCANS_FILE)) {
    fs.writeFileSync(SCANS_FILE, JSON.stringify(INITIAL_SEED_SCANS, null, 2), "utf8");
  }
}

export function listScans() {
  ensureStore();
  try {
    const raw = fs.readFileSync(SCANS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addScan(scanRecord) {
  const scans = listScans();
  const next = [scanRecord, ...scans].slice(0, 100);
  fs.writeFileSync(SCANS_FILE, JSON.stringify(next, null, 2), "utf8");
  return scanRecord;
}

export function confirmScan(scanId) {
  const scans = listScans();
  let updated = null;
  const next = scans.map((item) => {
    if (item.id === scanId) {
      updated = { ...item, agronomistConfirmed: !item.agronomistConfirmed };
      return updated;
    }
    return item;
  });
  if (updated) {
    fs.writeFileSync(SCANS_FILE, JSON.stringify(next, null, 2), "utf8");
  }
  return updated;
}

export function clearScans() {
  ensureStore();
  fs.writeFileSync(SCANS_FILE, JSON.stringify([], null, 2), "utf8");
  return [];
}
