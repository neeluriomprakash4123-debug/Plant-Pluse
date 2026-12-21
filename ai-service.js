import {
  DISEASE_DATABASE,
  buildDiagnosticPayload,
  runAgroVisionFallback
} from "../public/js/agrovision-core.js";

/**
 * Hybrid AI + Reliable Fallback Inference Service
 * Attempts optional Cloud AI (Gemini Vision) when configured and reachable;
 * automatically falls back to AgroVision-QAT Local Fallback Engine on timeout,
 * missing API key, or simulated rural connectivity failure.
 */
export async function analyzeLeafServer({
  imageBuffer = null,
  mimeType = "image/jpeg",
  features = null,
  cropHint = "auto",
  fileName = "",
  sampleId = null,
  simulateOutage = false
}) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (!simulateOutage && geminiKey && imageBuffer && !sampleId) {
    try {
      const cloudResult = await callGeminiVision({
        apiKey: geminiKey,
        imageBuffer,
        mimeType,
        cropHint,
        features
      });
      if (cloudResult) {
        return {
          ...cloudResult,
          fallbackReason: null
        };
      }
    } catch (err) {
      // Fall through cleanly to local fallback engine per PlantPulse reliability design
      const fallback = runAgroVisionFallback({ features, cropHint, fileName, sampleId });
      return {
        ...fallback,
        fallbackReason: `Cloud AI unavailable (${err.message}); seamlessly switched to AgroVision-QAT Fallback.`
      };
    }
  }

  const fallback = runAgroVisionFallback({ features, cropHint, fileName, sampleId });
  const fallbackReason = simulateOutage
    ? "Simulated network/API outage active — AgroVision-QAT Fallback protected the scan."
    : geminiKey
      ? "Sample/feature fast-path executed locally via AgroVision-QAT Fallback."
      : "No external GEMINI_API_KEY set — running reliable on-server AgroVision-QAT Fallback.";

  return {
    ...fallback,
    fallbackReason
  };
}

async function callGeminiVision({ apiKey, imageBuffer, mimeType, cropHint, features }) {
  const start = Date.now();
  const knownIds = DISEASE_DATABASE.map((d) => `${d.id} (${d.crop.en} - ${d.disease.en})`).join(", ");
  const prompt = [
    "You are AgroVision, a plant pathology vision classifier.",
    `Crop hint from farmer: ${cropHint}.`,
    `Classify this leaf image into the closest matching ID from: ${knownIds}.`,
    'Respond ONLY with strict JSON: {"diseaseId":"<id>","confidence":<number 50-99>}.'
  ].join(" ");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType || "image/jpeg",
                    data: imageBuffer.toString("base64")
                  }
                }
              ]
            }
          ],
          generationConfig: { temperature: 0.1 }
        })
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Unstructured cloud response");

    const parsed = JSON.parse(jsonMatch[0]);
    const matched = DISEASE_DATABASE.find((d) => d.id === parsed.diseaseId);
    if (!matched) throw new Error("Unknown diseaseId from cloud");

    const confidence = Math.min(99.2, Math.max(60, Number(parsed.confidence || 92)));
    const latencyMs = Date.now() - start;
    return buildDiagnosticPayload(
      matched,
      Number(confidence.toFixed(1)),
      features || matched.visualTarget,
      "Hybrid Cloud AI (Gemini Vision) + AgroVision Advisory",
      latencyMs,
      []
    );
  } finally {
    clearTimeout(timeout);
  }
}
