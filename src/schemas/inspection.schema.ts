import { z } from "zod";

/**
 * These schemas are the server-side enforcement of the spec's AI-trust
 * boundaries. A field marked [AI-NEVER] in the product spec is validated
 * here with a plain scalar schema — no "confirmed" wrapper, no way for a
 * client to submit an unconfirmed AI suggestion into it. A field marked
 * [AI-DRAFT] uses confirmableSchema(), which requires the client to send
 * an explicit `confirmed: true` before the API will accept it as final.
 *
 * This matters because the mobile app is not a trusted boundary — validation
 * has to live here too, not just in the UI, or a bug (or a malicious client)
 * could submit an unconfirmed AI guess straight into a field like
 * `outcome.canProceedWithRepairs`.
 */

export function confirmableSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  return z.object({
    value: valueSchema,
    source: z.enum(["ai-draft", "manual", "ocr-gauge", "ocr-handwriting", "computed"]),
    confirmed: z.boolean(),
    confirmedAt: z.string().datetime().optional(),
  });
}

/** Use for fields the API should refuse to accept unless a human has confirmed them. */
export function requireConfirmed<T extends z.ZodTypeAny>(schema: ReturnType<typeof confirmableSchema<T>>) {
  return schema.refine((v) => v.confirmed === true, {
    message: "This field must be human-confirmed before it can be saved.",
  });
}

// --- Section 2 — Insurability determination (all AI-NEVER, plain scalars) ---

export const insurableEventTypeSchema = z.enum([
  "hail", "heavy_rain_wind", "impact", "collision", "break_and_enter", "none",
]);

export const insurabilityOutcomeSchema = z.object({
  isSingleCauseEvent: z.boolean(),
  eventType: insurableEventTypeSchema,
  canProceedWithRepairs: z.boolean(),
  reasonsIfCannotProceed: z.string().optional(),
  isCompliantWithCurrentGuidelines: z.boolean(),
  complianceReasons: z.string().optional(),
  wasCompliantAtTimeOfBuild: z.boolean().optional(),
  buildComplianceExplanation: z.string().optional(),
}).refine(
  (o) => o.canProceedWithRepairs === true || !!o.reasonsIfCannotProceed,
  { message: "reasonsIfCannotProceed is required when canProceedWithRepairs is false", path: ["reasonsIfCannotProceed"] }
).refine(
  (o) => o.isCompliantWithCurrentGuidelines === true || !!o.complianceReasons,
  { message: "complianceReasons is required when isCompliantWithCurrentGuidelines is false", path: ["complianceReasons"] }
);

export const maintenanceDeterminationSchema = z.object({
  requiredToPreventFurtherDamage: z.boolean(),
  requiredDescription: z.string().optional(),
  recommendedForFutureDamage: z.boolean(),
  recommendedDescription: z.string().optional(),
}).refine(
  (m) => !m.requiredToPreventFurtherDamage || !!m.requiredDescription,
  { message: "requiredDescription is required when requiredToPreventFurtherDamage is true", path: ["requiredDescription"] }
);

// --- Section 3.1 — Job details ---

export const jobDetailsSchema = z.object({
  claimNumber: z.string().optional(),
  homeRepairReference: z.string().optional(),
  contractorReference: z.string().optional(),
  roofingBusinessName: z.string().min(1),
  abn: z.string().min(1),
  contactNumber: z.string().min(1),
  licenceNumber: z.string().optional(),
  assessorName: z.string().min(1),
  assessorLicenceNumber: z.string().optional(),
  homeownerRepName: z.string().optional(),
  homeownerRepPresentAtInspection: z.boolean(),
  whoWasPresent: z.enum(["insured", "agent", "tenant", "none", "other"]),
  reasonForInspection: z.enum(["insurance_claim", "pre_purchase", "routine_maintenance", "other"]),
  siteAddress: z.string().min(1),
  streetViewPhotoUrl: z.string().url(),
  aerialViewPhotoUrl: z.string().url().optional(),
  inspectionDate: z.string(),
  inspectionTime: z.string(),
  preparedBy: z.string().min(1),
  weather: confirmableSchema(z.enum(["sunny", "rain", "overcast", "snow"])),
});

// --- Section 3.2 — Roof access ---

export const roofAccessSchema = z.object({
  approxPropertyAge: z.enum(["1-5", "5-10", "10-20", "20-30", "30-40", "40+"]),
  buildingHeight: confirmableSchema(z.enum(["single_storey", "double_storey", "multi_storey", "other"])),
  enteringRoofSpace: z.boolean(),
  heightGreaterThan2m: z.boolean(),
  ladderAccessPhotoUrl: z.string().url().optional(),
  roofHarnessRequired: z.boolean(),
  overheadPowerPresent: confirmableSchema(z.boolean()),
  overheadPowerPhotoUrl: z.string().url().optional(),
  sarkingInstalled: z.enum(["anti_con", "sarking", "air_cell", "none"]),
  ceilingInsulationInstalled: z.enum(["yes", "no", "unable_to_determine"]),
  ceilingInsulationType: z.string().optional(),
  roofInsulationInstalled: z.enum(["yes", "no", "unable_to_determine"]),
  roofInsulationType: z.string().optional(),
  roofPenetrationsAndFixtures: z.string().optional(),
  electricalConnection: z.string().optional(),
  battenType: z.string().optional(),
  battensReusable: z.boolean().optional(),
  battensNotReusableReason: z.string().optional(),
  edgeProtectionOrScaffoldRequired: z.boolean(),
  edgeProtectionDetails: z.string().optional(),
  proximityToSaltWaterOrBAL: z.string().optional(),
}).refine(
  (r) => !r.heightGreaterThan2m || !!r.ladderAccessPhotoUrl,
  { message: "ladderAccessPhotoUrl is required when heightGreaterThan2m is true", path: ["ladderAccessPhotoUrl"] }
);

// --- Section 3.4 — Roof areas ---

export const materialPrimarySchema = z.enum(["metal", "tile", "polycarbonate"]);
export const metalProfileSchema = z.enum([
  "custom_orb", "trimdek", "klip_lok_700_hs", "klip_lok_406", "spandek", "longline_305", "other_metal",
]);
export const tileMaterialSchema = z.enum(["concrete", "terracotta", "slate", "other_tile"]);
export const polycarbonateProfileSchema = z.enum([
  "greca", "corrugated", "five_rib_trimclad", "twinwall_multiwall", "other_poly",
]);
export const materialSecondarySchema = z.union([metalProfileSchema, tileMaterialSchema, polycarbonateProfileSchema]);

const pitchComplianceResultSchema = z.object({
  tier: z.enum(["compliant", "enquiry_only", "non_compliant", "no_minimum"]),
  message: z.string(),
  minimumPitch: z.number().nullable(),
});

export const roofAreaSchema = z.object({
  id: z.string(),
  roofType: confirmableSchema(z.enum([
    "main", "garage", "shed", "upper", "lower", "patio",
    "alfresco", "awning", "granny_flat", "carport", "skillion", "other",
  ])),
  pitchDegrees: requireConfirmed(confirmableSchema(z.number().min(0).max(90))),
  pitchCaptureMethod: z.enum(["gauge_photo", "handwritten", "typed"]),
  materialPrimary: requireConfirmed(confirmableSchema(materialPrimarySchema)),
  materialSecondary: requireConfirmed(confirmableSchema(materialSecondarySchema)),
  materialPhotoUrl: z.string().url().optional(),
  tileProfile: confirmableSchema(z.string()).optional(),
  // pitchCompliance is [AI-COMPUTED] — the API recomputes this itself server-side
  // rather than trusting whatever the client sends; see routes/inspections.ts.
  pitchCompliance: pitchComplianceResultSchema,
  railOrScaffoldRequired: z.boolean(),
  eventType: insurableEventTypeSchema,
  hailDamagePercent: z.number().min(0).max(100).optional(),
  outcome: z.enum(["insurable", "not_insurable", "mixed"]),
  damagePhotoUrls: z.array(z.string().url()),
}).refine(
  (a) => a.materialPrimary.value !== "tile" || !!a.materialPhotoUrl,
  { message: "materialPhotoUrl is required when materialPrimary is tile", path: ["materialPhotoUrl"] }
).refine(
  (a) => a.eventType !== "hail" || a.hailDamagePercent !== undefined,
  { message: "hailDamagePercent is required when eventType is hail", path: ["hailDamagePercent"] }
);

// --- Section 3.5 — Make safe ---

export const makeSafeSchema = z.object({
  conducted: z.boolean(),
  worksCompletedDescription: confirmableSchema(z.string()).optional(),
  beforePhotoUrl: z.string().url().optional(),
  afterPhotoUrl: z.string().url().optional(),
  stillNeeded: z.boolean(),
});

// --- Root Inspection ---

export const inspectionCreateSchema = z.object({
  jobDetails: jobDetailsSchema,
  roofAccess: roofAccessSchema,
  roofAreas: z.array(roofAreaSchema).min(1, "At least one roof area is required"),
  outcome: insurabilityOutcomeSchema,
  maintenance: maintenanceDeterminationSchema,
  makeSafe: makeSafeSchema,
});

export type InspectionCreateInput = z.infer<typeof inspectionCreateSchema>;
