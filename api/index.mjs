import { Readable } from 'node:stream';
import configuration from '../server/conversions/routes/academy-config.cjs';
import context from '../server/conversions/routes/academy-context.cjs';
import webhook from '../server/conversions/routes/stripe-webhook.cjs';
import delivery from '../server/conversions/routes/academy-deliver.cjs';
import studio from '../server/studio/orders.cjs';
const routes = new Map([
  ['/api/academy-config', configuration], ['/api/academy-context', context],
  ['/api/stripe-webhook', webhook], ['/api/academy-deliver', delivery],
]);
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname === '/api/index' ? '/api/' + url.searchParams.get('endpoint') : url.pathname;
    if (pathname === '/api/studio-orders') return studio.handle(request);
    if (pathname === '/api/studio-brief') return studio.lookup(request);
    const handler = routes.get(pathname);
    if (!handler) return new Response('Not found', { status: 404 });
    // Standard Request preserves the signature bytes; no JSON body parser runs here.
    const req = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
    req.method = request.method;
    req.headers = Object.fromEntries(request.headers);
    const headers = new Headers();
    let response;
    const res = {
      statusCode: 200,
      setHeader(key, value) { headers.set(key, value); },
      end(body) { response = new Response(body, { status: this.statusCode, headers }); },
    };
    await handler(req, res);
    return response;
  },
};
