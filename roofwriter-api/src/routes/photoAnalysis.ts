import { Router, Request, Response } from "express";

export const photoAnalysisRouter = Router();

/**
 * This is the real thing — no more hardcoded placeholder "AI suggestions."
 * The mobile app sends a photo (base64) plus some context about what it's
 * looking at (e.g. roof material, what section of the report this photo
 * belongs to), and this calls Claude's vision API to get back an actual
 * analysis.
 *
 * Deliberately uses plain fetch() rather than installing @anthropic-ai/sdk
 * — one fewer dependency to hit a version mismatch on, and this is a
 * simple enough request that the SDK isn't buying us much. If this grows
 * more complex later (streaming, tool use, etc.) the SDK becomes worth it.
 */

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-5";

interface AnalyzePhotoRequestBody {
  imageBase64: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  /** e.g. "Roof area: main roof, material: Custom Orb metal. Looking for hail vs foot traffic damage." */
  context: string;
}

interface AnalyzePhotoResult {
  description: string;
  suggestedDefectType: string | null;
  confidence: "low" | "medium" | "high";
  raw?: string; // included on parse failure, for debugging
}

photoAnalysisRouter.post("/analyze-photo", async (req: Request, res: Response) => {
  if (!ANTHROPIC_API_KEY) {
    return res.status(500).json({
      error: "server_misconfigured",
      message: "ANTHROPIC_API_KEY is not set on the server. Add it as an environment variable.",
    });
  }

  const { imageBase64, mediaType, context } = req.body as Partial<AnalyzePhotoRequestBody>;

  if (!imageBase64 || !mediaType) {
    return res.status(400).json({ error: "imageBase64 and mediaType are required" });
  }

  const prompt = `You are assisting a roof inspector by drafting an observation from a photo. This is a DRAFT SUGGESTION ONLY — the human assessor will review and confirm or edit it before it appears in any report. Do not make a final determination of insurability or cause; describe only what is visible.

Context provided by the assessor: ${context || "No additional context provided."}

Look at the attached photo and respond with ONLY a JSON object (no markdown, no code fences, no other text) in exactly this shape:
{
  "description": "a factual, concise description of what's visible in the photo, in the plain trade language a roofer would use",
  "suggestedDefectType": "a short label for the defect type if any is visible (e.g. 'hail dimpling', 'cracked ridge capping', 'foot traffic denting'), or null if no defect is visible",
  "confidence": "low", "medium", or "high" — your confidence in the above, given photo quality/angle/lighting
}`;

  try {
    const response = await fetch(ANTHROPIC_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 500,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
              { type: "text", text: prompt },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({ error: "anthropic_api_error", status: response.status, detail: errText });
    }

    const data = await response.json();
    const textBlock = data.content?.find((block: any) => block.type === "text");
    const rawText: string = textBlock?.text ?? "";

    let parsed: AnalyzePhotoResult;
    try {
      // Model is instructed to return raw JSON, but strip markdown fences defensively in case it doesn't comply.
      const cleaned = rawText.replace(/```json|```/g, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = { description: rawText, suggestedDefectType: null, confidence: "low", raw: rawText };
    }

    return res.json(parsed);
  } catch (err) {
    return res.status(500).json({ error: "request_failed", message: (err as Error).message });
  }
});
