// Local test-only HTTP gateway joining GoTrue (:9999) and PostgREST (:3333) on 127.0.0.1:54321.
// Not started on Vercel or hosted Supabase. Same upstream APIs, transparent HTTP proxying.
import http from 'node:http';

const listenHost = '127.0.0.1';
const listenPort = Number(process.env.LOCAL_GATEWAY_PORT || 54321);
const authUpstream = Number(process.env.LOCAL_GOTRUE_PORT || 9999);
const restUpstream = Number(process.env.LOCAL_POSTGREST_PORT || 3333);

function proxy(req, res, port, targetPath) {
  const headers = { ...req.headers, host: `127.0.0.1:${port}` };
  delete headers['accept-encoding']; // keep upstream JSON readable for our proxy and callers
  const upstream = http.request(
    { hostname: '127.0.0.1', port, path: targetPath, method: req.method, headers, timeout: 60000 },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', (_err) => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'Local test upstream unavailable', code: 'LOCAL_UPSTREAM_UNAVAILABLE' }));
  });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/gateway-health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, mode: 'local-test-supabase-harness' }));
    return;
  }
  if (url.pathname.startsWith('/auth/v1')) {
    proxy(req, res, authUpstream, (url.pathname.slice('/auth/v1'.length) || '/') + url.search);
    return;
  }
  if (url.pathname.startsWith('/rest/v1')) {
    proxy(req, res, restUpstream, (url.pathname.slice('/rest/v1'.length) || '/') + url.search);
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ message: 'Route not found in local test gateway' }));
});
server.listen(listenPort, listenHost, () => {
  console.log(`Local test Supabase gateway listening on http://${listenHost}:${listenPort}`);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
