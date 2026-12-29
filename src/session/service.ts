import type { IRacingClient } from '../client';
import type { SessionRegDriversListParams, SessionRegDriversListResponse } from './types';
import * as z from 'zod/mini';
import { SessionRegDriversList } from './types';

const regDriversListParams = z.object({
  subsessionId: z.number(), // maps to: subsession_id
});

export class SessionService {
  constructor(private client: IRacingClient) {}

  /**
   * reg_drivers_list
   * @see https://members-ng.iracing.com/data/session/reg_drivers_list
   * @sample session.reg_drivers_list.json
   */
  async regDriversList(
    params: SessionRegDriversListParams,
  ): Promise<SessionRegDriversListResponse> {
    return this.client.get<SessionRegDriversListResponse>(
      'https://members-ng.iracing.com/data/session/reg_drivers_list',
      { params, paramsValidator: regDriversListParams, schema: SessionRegDriversList },
    );
  }
}
