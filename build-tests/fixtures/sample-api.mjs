// Offline preload for the sample CLIs. Unexpected requests never reach the network.
// The scraper's pacing delays serve no purpose with an in-memory API.
const setTimer = globalThis.setTimeout;
globalThis.setTimeout = (callback, delay, ...args) =>
  setTimer(callback, delay === 300 || delay === 500 ? 0 : delay, ...args);

let recentRacesRequests = 0;
globalThis.fetch = async (input) => {
  const { pathname, searchParams } = new URL(input);
  switch (pathname) {
    case '/oauth2/token':
      return Response.json({ access_token: 'test', token_type: 'Bearer', expires_in: 3600 });
    case '/data/member/info':
      return Response.json(process.env.OMIT_MEMBER_ID ? {} : { cust_id: 812345 });
    case '/data/member/get':
      return Response.json({ expanded: searchParams.get('include_licenses') === 'true' });
    case '/data/lookup/current_season':
      return Response.json(
        ['year', 'quarter'].map((tag) => ({
          tag,
          lookups: [{ lookup_values: [{ value: tag === 'year' ? '2030' : '1' }] }],
        })),
      );
    case '/data/league/seasons':
      if (searchParams.get('league_id') !== '7058') break;
      if (process.env.NO_LEAGUE_SEASONS) return Response.json({ seasons: [] });
      return Response.json({
        seasons: [
          { season_id: 7001, active: false },
          { season_id: 7002, active: true },
        ],
      });
    case '/data/league/season_sessions':
      if (searchParams.get('season_id') !== '7002') break;
      return Response.json({ sessions: [{ winner: { id: 812345, name: 'Hidden Name' } }] });
    case '/data/league/season_standings':
    case '/data/league/get_points_systems':
      return Response.json(Object.fromEntries(searchParams));
    case '/data/member/profile':
      if (searchParams.has('cust_id')) break;
      return Response.json({ success: true });
    case '/data/driver_stats_by_category/road':
      return Response.json({ link: 'https://example.invalid/secret-link', expires: 'later' });
    case '/secret-link':
      return new Response('Hidden Name,923456', { headers: { 'content-type': 'text/csv' } });
    case '/data/season/spectator_subsessionids':
      if (process.env.ACTIVE_SESSIONS) return Response.json({ subsession_ids: [34567891] });
      return new Response('private-error', { status: 403, statusText: 'private-error' });
    case '/data/season/spectator_subsessionids_detail':
      return Response.json({
        subsessions: process.env.ACTIVE_SESSIONS
          ? [34567891, 34567892, 34567893].map((subsession_id) => ({ subsession_id }))
          : [],
      });
    case '/data/session/reg_drivers_list': {
      const id = Number(searchParams.get('subsession_id'));
      if (![34567891, 34567892, 34567893, 98765432].includes(id)) break;
      return Response.json({
        subsession_id: id,
        entries:
          id === 34567891
            ? []
            : [
                {
                  cust_id: 923456,
                  display_name: 'Hidden Name',
                  team_id: -40,
                  team_name: 'Team Hidden Owner',
                },
              ],
        success: true,
      });
    }
    case '/data/team/membership':
      return Response.json([]);
    case '/data/stats/member_recent_races':
      if (++recentRacesRequests > 1) return Response.json({ races: [] });
      return Response.json({ races: [{ subsession_id: 23456789 }] });
    case '/data/season/list':
    case '/data/series/seasons':
      if (process.env.SEASON_VARIANTS || pathname === '/data/series/seasons') {
        if (pathname === '/data/season/list')
          return Response.json(Object.fromEntries(searchParams));
        const season = (season_id, carClass, count, extra) => ({
          season_id,
          car_class_ids: [carClass],
          active: true,
          official: true,
          reg_user_count: count,
          ...extra,
        });
        if (process.env.SEASON_VARIANTS === 'solo' || process.env.SEASON_VARIANTS === 'previous') {
          if (searchParams.has('season_year')) {
            if (
              searchParams.get('season_year') !== '2029' ||
              searchParams.get('season_quarter') !== '4'
            )
              break;
            if (process.env.SEASON_VARIANTS === 'solo') return Response.json([]);
            return Response.json([
              season(5001, 123, 0, { active: false, max_team_drivers: 8 }),
              season(5002, 234, 0, { active: false, has_supersessions: true }),
              season(6000, 456, 200, { active: false }),
            ]);
          }
          return Response.json([
            season(5003, 345, 18),
            season(5004, 456, 200, { official: false, has_supersessions: true }),
          ]);
        }
        if (searchParams.has('season_year') || searchParams.has('include_series')) {
          return Response.json(Object.fromEntries(searchParams));
        }
        return Response.json([
          season(5001, 123, 10, { max_team_drivers: 8 }),
          season(5002, 234, 0, { has_supersessions: true }),
          season(5003, 345, 18),
          season(8000, 223, 300, { active: false }),
        ]);
      }
      return Response.json([
        { season_id: 8000, car_class_id: 223 },
        { season_id: 5001, car_class_id: 123 },
        { season_id: 5002, car_class_id: 234 },
        { season_id: 5003, car_class_id: 345 },
      ]);
    case '/data/series/season_schedule': {
      const season = Number(searchParams.get('season_id'));
      if (![8000, 5001, 5002, 5003].includes(season)) break;
      if (process.env.MISSING_FIRST_SCHEDULE && season === 5003) {
        return new Response('private-error', { status: 403 });
      }
      return Response.json({
        season_id: season,
        schedules: [{ car_restrictions: season === 8000 ? [{ car_id: 22 }] : [] }],
      });
    }
    case '/data/results/get': {
      const session = Number(searchParams.get('subsession_id'));
      if (process.env.NO_PARTICIPANTS) return new Response('private-error', { status: 403 });
      if (session !== 23456789 && session !== 98765432) break;
      const results = process.env.IRACING_TEAM_ID ? [{ team_id: -32100 }] : [{ cust_id: 923456 }];
      // More than the 12-variation limit for a different team or session.
      if (
        process.env.IRACING_TEAM_ID ||
        (process.env.IRACING_SUBSESSION_ID && session === 23456789)
      ) {
        for (let i = 0; i < 13; i++) results.push({ team_id: -40000 - i });
      }
      return Response.json({
        subsession_id: session,
        session_results: [{ simsession_number: -1, results }],
      });
    }
    case '/data/results/lap_data':
      if (
        searchParams.get('subsession_id') !== (process.env.IRACING_SUBSESSION_ID ?? '23456789') ||
        searchParams.get('simsession_number') !== (process.env.NO_PARTICIPANTS ? '0' : '-1')
      )
        break;
      if (process.env.IRACING_TEAM_ID) {
        if (searchParams.get('team_id') !== '-32100' || searchParams.has('cust_id')) break;
        return Response.json({ team_id: -32100 });
      }
      if (searchParams.get('cust_id') !== '923456' || searchParams.has('team_id')) break;
      return Response.json({ cust_id: 923456, name: 'Hidden Name' });
    case '/data/stats/season_driver_standings':
    case '/data/stats/season_supersession_standings':
    case '/data/stats/season_tt_results':
    case '/data/stats/world_records':
      return Response.json(Object.fromEntries(searchParams));
    case '/data/stats/season_team_standings':
      if (searchParams.get('season_id') !== '5001' || searchParams.get('car_class_id') !== '123')
        break;
      return Response.json({
        owner_id: 923456,
        csv_url: 'https://example.invalid/secret-link?X-Amz-Signature=test',
      });
  }
  throw new Error('Unexpected sample request');
};
