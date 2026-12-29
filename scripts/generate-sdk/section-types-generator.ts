import * as fs from 'node:fs';
import * as path from 'node:path';
import { toPascal, toCamelCase } from './utils';
import { type Flat } from './types';
import { generateZodSchemaFromSample } from './schema-generator';
import { sampleEndpoint } from '../sample-data';

/** ---- Generate section types file ---- */
export async function generateSectionTypes(
  sectionName: string,
  endpoints: Flat[],
): Promise<string> {
  const lines: string[] = [];

  lines.push(`import * as z from "zod/mini";`);
  lines.push(``);

  // Generate schemas from samples (primary source of truth)
  const responseSchemas: string[] = [];
  for (const ep of endpoints) {
    if (ep.samplePath) {
      try {
        // Try to load multiple sample variations if they exist
        const sampleFiles = findSampleVariations(ep.samplePath);
        let mergedSampleData = null;

        for (const sampleFile of sampleFiles) {
          try {
            const sampleData = JSON.parse(fs.readFileSync(sampleFile, 'utf8'));
            if (mergedSampleData === null) {
              mergedSampleData = sampleData;
            } else {
              // Merge sample data to get richer type information
              mergedSampleData = mergeSampleData(mergedSampleData, sampleData);
            }
          } catch (fileError) {
            console.warn(`Failed to load sample ${sampleFile}:`, fileError);
          }
        }

        if (mergedSampleData !== null) {
          const schemaName = `${toPascal(ep.method)}`;
          const zodSchema = applyResponseSchemaOverrides(
            ep,
            generateZodSchemaFromSample(mergedSampleData, schemaName),
          );
          responseSchemas.push(zodSchema);
        } else {
          throw new Error('No valid sample data found');
        }
      } catch (error) {
        console.warn(`Failed to generate schema from ${ep.samplePath}:`, error);
        // Fallback to generic schema
        const schemaName = `${toPascal(ep.method)}`;
        responseSchemas.push(`const ${schemaName} = z.unknown();`);
      }
    }
  }

  lines.push(`// ---- Response Schemas ----`);
  lines.push(``);
  lines.push(...responseSchemas);
  lines.push(``);

  // Generate TypeScript types from schemas
  lines.push(`// ---- Response Types (inferred from schemas) ----`);
  lines.push(``);
  for (const ep of endpoints) {
    if (!ep.samplePath) {
      throw new Error(`Missing sample for endpoint ${sectionName}.${ep.name}`);
    }
    const schemaName = `${toPascal(ep.method)}`;
    const typeName = `${toPascal(ep.method)}Response`;
    lines.push(`export type ${typeName} = z.infer<typeof ${schemaName}>;`);
  }
  lines.push(``);

  lines.push(`// ---- Parameter Validators ----`);
  lines.push(``);

  // Generate private parameter validators for type inference.
  for (const ep of endpoints) {
    const validatorName = `${ep.method}Params`;
    lines.push(`const ${validatorName} = z.object({`);

    for (const [paramName, paramDef] of Object.entries(ep.params)) {
      let zodType = 'z.unknown()';

      switch (paramDef.type) {
        case 'string':
          zodType = 'z.string()';
          break;
        case 'number':
          zodType = 'z.number()';
          break;
        case 'boolean':
          zodType = 'z.boolean()';
          break;
        case 'numbers':
          zodType = 'z.array(z.number())';
          break;
      }

      if (!paramDef.required) {
        zodType = `z.optional(${zodType})`;
      }

      // Convert param name to camelCase for the schema
      const camelParamName = toCamelCase(paramName);
      const comment = paramDef.note ? ` // ${paramDef.note}` : '';

      // If the param name differs from original, we need to map it
      if (camelParamName !== paramName) {
        lines.push(`  ${camelParamName}: ${zodType},${comment} // maps to: ${paramName}`);
      } else {
        lines.push(`  ${paramName}: ${zodType},${comment}`);
      }
    }

    lines.push(`});`);
    lines.push(``);
  }

  lines.push(`// ---- Exported Parameter Types ----`);
  lines.push(``);

  // Export parameter types
  for (const ep of endpoints) {
    const typeName = `${toPascal(ep.method)}Params`;
    const validatorName = `${ep.method}Params`;
    lines.push(`export type ${typeName} = z.infer<typeof ${validatorName}>;`);
  }

  lines.push(``);
  lines.push(`// ---- Exported Schemas ----`);
  lines.push(``);
  lines.push(`export {`);

  // Export response schemas
  for (const ep of endpoints) {
    if (ep.samplePath && ep.responseType) {
      const schemaName = `${ep.responseType.replace('Response', '')}`;
      lines.push(`  ${schemaName},`);
    }
  }

  lines.push(`};`);

  return lines.join('\n');
}

function applyResponseSchemaOverrides(endpoint: Flat, schema: string): string {
  const endpointName = `${endpoint.section}.${endpoint.name}`;

  if (endpointName === 'results.search_hosted') {
    return schema
      .replace('      custId: z.number(),', '      custId: z.optional(z.number()),')
      .replace('      teamId: z.number(),', '      teamId: z.optional(z.number()),')
      .replace(
        '      startRangeBegin: z.string(),',
        '      startRangeBegin: z.optional(z.string()),',
      )
      .replace(
        '      categoryIds: z.array(z.number()),',
        '      categoryIds: z.optional(z.array(z.number())),',
      );
  }

  if (endpointName !== 'results.search_series') {
    return schema;
  }

  // The endpoint can be queried by season or time range without participant filters.
  // The response echoes only supplied query params, so cust_id/team_id may be absent
  // even though our current account-bound samples include both fields.
  const optionalParticipantFilters = [
    '      // Omitted when search_series is called without participant filters.',
    '      custId: z.optional(z.number()),',
    '      teamId: z.optional(z.number()),',
  ].join('\n');

  const requiredParticipantFilters = '      custId: z.number(),\n      teamId: z.number(),';
  let updatedSchema = schema;
  if (schema.includes(requiredParticipantFilters)) {
    updatedSchema = schema.replace(requiredParticipantFilters, optionalParticipantFilters);
  } else {
    const undocumentedOptionalParticipantFilters =
      '      custId: z.optional(z.number()),\n      teamId: z.optional(z.number()),';
    updatedSchema = schema.replace(
      undocumentedOptionalParticipantFilters,
      optionalParticipantFilters,
    );
  }

  return updatedSchema
    .replace(
      '      categoryIds: z.array(z.number()),',
      '      categoryIds: z.optional(z.array(z.number())),',
    )
    .replace('      raceWeekNum: z.number(),', '      raceWeekNum: z.optional(z.number()),')
    .replace('      officialOnly: z.boolean(),', '      officialOnly: z.optional(z.boolean()),')
    .replace(
      '      eventTypes: z.array(z.number()),',
      '      eventTypes: z.optional(z.array(z.number())),',
    )
    .replace(
      '      seasonLicenseGroups: z.array(z.number())',
      '      seasonLicenseGroups: z.optional(z.array(z.number()))',
    );
}

/** ---- Helper to find sample variation files ---- */
function findSampleVariations(baseSamplePath: string): string[] {
  const sampleFiles: string[] = [];

  // Always include the base sample if it exists
  if (fs.existsSync(baseSamplePath)) {
    sampleFiles.push(baseSamplePath);
  }

  // If the base request failed, the selected file is already a variant.
  // Look up its siblings using the endpoint name and include each file once.
  const baseDir = path.dirname(baseSamplePath);
  const selected = path.basename(baseSamplePath);
  const baseName = sampleEndpoint(selected);

  try {
    const files = fs.readdirSync(baseDir);
    for (const file of files.sort()) {
      if (file !== selected && file.endsWith('.json') && sampleEndpoint(file) === baseName) {
        sampleFiles.push(path.join(baseDir, file));
      }
    }
  } catch {
    // Directory doesn't exist or can't be read
  }

  return sampleFiles;
}

/** ---- Helper to merge sample data for richer schemas ---- */
function hasObjectStructureMatch(existing: unknown, candidate: unknown): boolean {
  const existingIsObject =
    typeof existing === 'object' && existing !== null && !Array.isArray(existing);
  const candidateIsObject =
    typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate);

  if (!existingIsObject || !candidateIsObject) {
    return existing === candidate;
  }

  const existingKeys = Object.keys(existing as Record<string, unknown>);
  const candidateKeys = Object.keys(candidate as Record<string, unknown>);

  return (
    existingKeys.length === candidateKeys.length &&
    existingKeys.every((key) => key in (candidate as Record<string, unknown>))
  );
}

function mergeSampleData(base: any, additional: any): any {
  if (Array.isArray(base) && Array.isArray(additional)) {
    // For arrays, merge matching object shapes so nested optional fields are not lost.
    const merged = [...base];
    for (const item of additional) {
      const matchingIndex = merged.findIndex((existing) => hasObjectStructureMatch(existing, item));
      if (matchingIndex >= 0) {
        merged[matchingIndex] = mergeSampleData(merged[matchingIndex], item);
      } else {
        merged.push(item);
      }
    }
    return merged;
  } else if (
    typeof base === 'object' &&
    base !== null &&
    typeof additional === 'object' &&
    additional !== null
  ) {
    // For objects, merge all properties and track type variations
    const merged = { ...base };

    // First, mark fields that exist in additional but not in base as optional
    for (const key of Object.keys(additional)) {
      if (!(key in base)) {
        merged[`__optional_${key}`] = true;
        merged[key] = additional[key];
      }
    }

    // Then mark fields that exist in base but not in additional as optional
    for (const key of Object.keys(base)) {
      if (!(key in additional)) {
        merged[`__optional_${key}`] = true;
      }
    }

    // Process fields that exist in both
    for (const [key, value] of Object.entries(additional)) {
      if (key in base) {
        if (
          typeof merged[key] === 'object' &&
          typeof value === 'object' &&
          merged[key] !== null &&
          value !== null
        ) {
          merged[key] = mergeSampleData(merged[key], value);
        } else if (merged[key] !== value) {
          // Different values for same key - this field can vary!
          // Create a marker to indicate this field can be multiple types
          if (merged[key] === null || value === null) {
            // One is null, mark this field as nullable
            merged[`__nullable_${key}`] = true;
          }
          // Keep non-null value as example
          merged[key] = merged[key] !== null ? merged[key] : value;
        }
      }
    }
    return merged;
  }

  // For primitives, return the base value
  return base;
}
