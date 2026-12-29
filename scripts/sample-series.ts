export type OfficialSeries = {
  seasonId: number;
  classIds: number[];
  registrations: number;
  active: boolean;
  team: boolean;
  supersession: boolean;
};

function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// series.seasons returns an array. series.season_list wraps the same records.
// A season and class found together elsewhere can belong to a private league.
export function officialSeries(response: unknown): OfficialSeries[] {
  const rows =
    response && typeof response === 'object' && 'seasons' in response ? response.seasons : response;
  if (!Array.isArray(rows)) return [];
  const candidates: OfficialSeries[] = [];
  for (const row of rows) {
    if (row?.official !== true || !positiveId(row.season_id) || !Array.isArray(row.car_class_ids))
      continue;
    const classIds = row.car_class_ids.filter(positiveId);
    if (!classIds.length) continue;
    candidates.push({
      seasonId: row.season_id,
      classIds,
      registrations: row.reg_user_count ?? 0,
      active: row.active === true,
      team: row.max_team_drivers > 1 || row.driver_changes === true,
      supersession: row.has_supersessions === true,
    });
  }
  return candidates;
}

export function preferActiveSeries(a: OfficialSeries, b: OfficialSeries): number {
  return (
    Number(b.active) - Number(a.active) ||
    b.registrations - a.registrations ||
    b.seasonId - a.seasonId
  );
}
