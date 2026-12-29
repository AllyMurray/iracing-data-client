import { describe, it, expect, mock, beforeEach, type Mock } from 'bun:test';
import { SessionService } from './service';
import { IRacingClient } from '../client';

// Import sample data
import sessionregdriverslistSample from '../../samples/session.reg_drivers_list.json';

describe('SessionService', () => {
  let mockFetch: Mock<any>;
  let client: IRacingClient;
  let sessionService: SessionService;

  beforeEach(() => {
    mockFetch = mock<any>();

    client = new IRacingClient({
      auth: {
        type: 'authorization-code',
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        tokens: {
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      fetchFn: mockFetch as any,
      validateParams: false,
      validateSemanticParams: false,
    });

    sessionService = new SessionService(client);
  });

  describe('regDriversList()', () => {
    it('should fetch and validate session regDriversList data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve(sessionregdriverslistSample),
      });

      const testParams = {
        subsessionId: 123,
      };
      const result = await sessionService.regDriversList(testParams);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('https://members-ng.iracing.com/data/session/reg_drivers_list'),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-access-token',
          }),
        }),
      );

      expect(result).toBeDefined();
      expect(typeof result).toBe('object');
    });
  });
});
