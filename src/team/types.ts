import * as z from 'zod/mini';

// ---- Response Schemas ----

const TeamGet = z.object({
  teamId: z.number(),
  ownerId: z.number(),
  teamName: z.string(),
  created: z.string(),
  hidden: z.boolean(),
  about: z.nullable(z.string()),
  url: z.nullable(z.string()),
  rosterCount: z.number(),
  recruiting: z.boolean(),
  privateWall: z.boolean(),
  isDefault: z.boolean(),
  isOwner: z.boolean(),
  isAdmin: z.boolean(),
  suit: z.object({
    pattern: z.number(),
    color1: z.string(),
    color2: z.string(),
    color3: z.string(),
  }),
  owner: z.object({
    custId: z.number(),
    displayName: z.string(),
    helmet: z.object({
      pattern: z.number(),
      color1: z.string(),
      color2: z.string(),
      color3: z.string(),
      faceType: z.number(),
      helmetType: z.number(),
    }),
    owner: z.boolean(),
    admin: z.boolean(),
  }),
  tags: z.object({
    categorized: z.array(z.unknown()),
    notCategorized: z.array(z.unknown()),
  }),
  teamApplications: z.array(z.unknown()),
  pendingRequests: z.array(z.unknown()),
  isMember: z.boolean(),
  isApplicant: z.boolean(),
  isInvite: z.boolean(),
  isIgnored: z.boolean(),
  roster: z.array(
    z.object({
      custId: z.number(),
      displayName: z.string(),
      helmet: z.object({
        pattern: z.number(),
        color1: z.string(),
        color2: z.string(),
        color3: z.string(),
        faceType: z.number(),
        helmetType: z.number(),
      }),
      owner: z.boolean(),
      admin: z.boolean(),
      licenses: z.optional(
        z.array(
          z.object({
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
        ),
      ),
    }),
  ),
  message: z.optional(z.string()),
});
const TeamMembership = z.array(
  z.object({
    teamId: z.number(),
    teamName: z.string(),
    owner: z.boolean(),
    admin: z.boolean(),
    defaultTeam: z.boolean(),
  }),
);

// ---- Response Types (inferred from schemas) ----

export type TeamGetResponse = z.infer<typeof TeamGet>;
export type TeamMembershipResponse = z.infer<typeof TeamMembership>;

// ---- Parameter Validators ----

const teamGetParams = z.object({
  teamId: z.number(), // maps to: team_id
  includeLicenses: z.optional(z.boolean()), // For faster responses, only request when necessary. // maps to: include_licenses
});

const teamMembershipParams = z.object({});

// ---- Exported Parameter Types ----

export type TeamGetParams = z.infer<typeof teamGetParams>;
export type TeamMembershipParams = z.infer<typeof teamMembershipParams>;

// ---- Exported Schemas ----

export { TeamGet, TeamMembership };
