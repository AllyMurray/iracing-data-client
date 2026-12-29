// Preload for the catalogue and keepalive CLIs. Never forward requests.
import { readFileSync } from 'node:fs';

const token = 'private-token';
let keepalives = 0;
globalThis.fetch = async (input, init) => {
  const { pathname } = new URL(input);
  console.log(`Mock request ${pathname}`);
  if (pathname === '/oauth2/token') {
    if (process.env.REPLY === 'auth') {
      return Response.json(
        { error: 'invalid_grant', error_description: 'private-body' },
        { status: 401 },
      );
    }
    return Response.json({ access_token: token, token_type: 'Bearer', expires_in: 3600 });
  }
  if (new Headers(init.headers).get('Authorization') !== `Bearer ${token}`) {
    throw new Error('Missing test token');
  }
  if (pathname === '/data/member/info') {
    if (++keepalives === 1 && process.env.REPLY === 'first-failed') {
      return new Response('private-body', { status: 503 });
    }
    return Response.json({});
  }
  if (pathname !== '/data/doc' || init.redirect !== 'error') throw new Error('Unexpected request');
  if (process.env.REPLY === 'http') return new Response('private-body', { status: 503 });
  if (process.env.REPLY === 'malformed') return new Response('private-body');

  const data = JSON.parse(
    readFileSync(new URL('../../docs/api/index.json', import.meta.url), 'utf8'),
  );
  if (process.env.REPLY === 'changed') {
    data.synthetic = {
      new_endpoint: {
        link: 'https://example.invalid/data/synthetic/new_endpoint',
        note: 'private-body',
      },
    };
  }
  return Response.json(data);
};
