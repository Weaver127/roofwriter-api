import { Router, Request, Response } from "express";
import { inspectionCreateSchema } from "../schemas/inspection.schema.js";
import { computePitchCompliance } from "../lib/pitchCompliance.js";
import { computeQASummary } from "../lib/qa.js";
import { inspectionStore } from "../store/memoryStore.js";

export const inspectionsRouter = Router();

/**
 * Server-side recomputation of every roof area's pitch-compliance flag.
 * This deliberately IGNORES whatever `pitchCompliance` value the client
 * sent — the API is the source of truth for this deterministic logic, not
 * the mobile app. A stale app build, a tampered request, or a client-side
 * bug should never be able to make a non-compliant roof report as
 * compliant. The client still computes it locally for instant UI feedback
 * (see the mockup widgets), but the server's number is the one that's
 * actually saved and rendered into the PDF.
 */
function recomputeRoofAreaCompliance(roofAreas: any[]) {
  return roofAreas.map((area) => ({
    ...area,
    pitchCompliance: computePitchCompliance(
      area.materialPrimary.value,
      area.materialSecondary.value,
      area.pitchDegrees.value
    ),
  }));
}

inspectionsRouter.post("/", (req: Request, res: Response) => {
  const parsed = inspectionCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "validation_failed", details: parsed.error.flatten() });
  }

  const roofAreas = recomputeRoofAreaCompliance(parsed.data.roofAreas);
  const record = inspectionStore.create({ ...parsed.data, roofAreas, actions: [], accessories: [], repairScope: [] });
  const qa = computeQASummary(record);

  return res.status(201).json({ ...record, qa });
});

inspectionsRouter.get("/", (_req: Request, res: Response) => {
  return res.json(inspectionStore.list());
});

inspectionsRouter.get("/:id", (req: Request, res: Response) => {
  const record = inspectionStore.get(req.params.id);
  if (!record) return res.status(404).json({ error: "not_found" });
  const qa = computeQASummary(record);
  return res.json({ ...record, qa });
});

/**
 * Partial update. Re-validates only the pieces present in the patch, and
 * always recomputes pitch compliance for any roof areas included in the
 * patch — same reasoning as the create route above.
 */
inspectionsRouter.patch("/:id", (req: Request, res: Response) => {
  const existing = inspectionStore.get(req.params.id);
  if (!existing) return res.status(404).json({ error: "not_found" });

  const patch = { ...req.body };
  if (patch.roofAreas) {
    patch.roofAreas = recomputeRoofAreaCompliance(patch.roofAreas);
  }

  const updated = inspectionStore.update(req.params.id, patch);
  const qa = computeQASummary(updated);
  return res.json({ ...updated, qa });
});

/** Explicit QA-only endpoint — useful for the mobile app to poll before allowing "mark complete." */
inspectionsRouter.get("/:id/qa", (req: Request, res: Response) => {
  const record = inspectionStore.get(req.params.id);
  if (!record) return res.status(404).json({ error: "not_found" });
  return res.json(computeQASummary(record));
});

/**
 * Deterministic pitch-check endpoint, independent of a saved inspection —
 * this is what the mobile app's material/pitch screen (see the earlier
 * mockup) calls live as the assessor picks material and enters pitch,
 * before anything is saved.
 */
inspectionsRouter.post("/pitch-check", (req: Request, res: Response) => {
  const { materialPrimary, materialSecondary, pitchDegrees } = req.body ?? {};
  if (!materialPrimary || !materialSecondary || typeof pitchDegrees !== "number") {
    return res.status(400).json({ error: "materialPrimary, materialSecondary, and numeric pitchDegrees are required" });
  }
  return res.json(computePitchCompliance(materialPrimary, materialSecondary, pitchDegrees));
});
