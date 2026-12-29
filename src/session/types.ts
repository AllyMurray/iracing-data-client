import * as z from 'zod/mini';

// ---- Response Schemas ----

const SessionRegDriversList = z.object({
  subscribed: z.boolean(),
  subsessionId: z.number(),
  entries: z.array(
    z.object({
      custId: z.number(),
      displayName: z.string(),
      carId: z.number(),
      carName: z.string(),
      carClassId: z.number(),
      carClassName: z.string(),
      helmet: z.object({
        pattern: z.number(),
        color1: z.string(),
        color2: z.string(),
        color3: z.string(),
        faceType: z.number(),
        helmetType: z.number(),
      }),
      crewAllowed: z.number(),
      crewPasswordProtected: z.boolean(),
      regStatus: z.string(),
      trustedSpotter: z.boolean(),
      livery: z.object({
        carId: z.number(),
        pattern: z.number(),
        color1: z.string(),
        color2: z.string(),
        color3: z.string(),
        numberFont: z.number(),
        numberColor1: z.string(),
        numberColor2: z.string(),
        numberColor3: z.string(),
        numberSlant: z.number(),
        sponsor1: z.number(),
        sponsor2: z.number(),
        carNumber: z.nullable(z.string()),
        wheelColor: z.nullable(z.string()),
        rimType: z.nullable(z.number()),
      }),
      license: z.object({
        categoryId: z.number(),
        category: z.string(),
        categoryName: z.string(),
        licenseLevel: z.number(),
        safetyRating: z.number(),
        cpi: z.number(),
        irating: z.number(),
        ttRating: z.number(),
        mprNumRaces: z.number(),
        color: z.string(),
        groupName: z.string(),
        groupId: z.number(),
        proPromotable: z.boolean(),
        seq: z.number(),
        mprNumTts: z.number(),
      }),
      sessionId: z.number(),
      subsessionId: z.number(),
      eventType: z.number(),
      eventTypeName: z.string(),
      licenseOrder: z.number(),
      flairId: z.number(),
      flairName: z.string(),
      flairShortname: z.optional(z.string()),
      countryCode: z.string(),
      farmDisplayName: z.string(),
      elig: z.object({
        sessionFull: z.optional(z.boolean()),
        canSpot: z.boolean(),
        canWatch: z.boolean(),
        canDrive: z.boolean(),
        trustedSpotter: z.boolean(),
        hasSessPassword: z.boolean(),
        hasCrewPassword: z.boolean(),
        needsPurchase: z.boolean(),
        purchaseSkus: z.array(z.number()),
        registered: z.boolean(),
      }),
      teamId: z.optional(z.number()),
      teamName: z.optional(z.string()),
    }),
  ),
  success: z.boolean(),
});

// ---- Response Types (inferred from schemas) ----

export type SessionRegDriversListResponse = z.infer<typeof SessionRegDriversList>;

// ---- Parameter Validators ----

const sessionRegDriversListParams = z.object({
  subsessionId: z.number(), // maps to: subsession_id
});

// ---- Exported Parameter Types ----

export type SessionRegDriversListParams = z.infer<typeof sessionRegDriversListParams>;

// ---- Exported Schemas ----

export { SessionRegDriversList };
