import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { PUBLIC_CATALOGUES, type PublicSitemapPage } from '@tuktuk/shared';
import type { SiteRuntime } from './app/core/public-api';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();
app.disable('x-powered-by');

function absoluteUrl(value: string, productionOnly = false) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (productionOnly ? url.protocol !== 'https:' : !['http:', 'https:'].includes(url.protocol))
  )
    throw new Error('Invalid public website URL configuration.');
  return url;
}

const siteOrigin = process.env['PUBLIC_SITE_ORIGIN'];
const browserApi = process.env['PUBLIC_BROWSER_API_BASE'] || '/api/v1/public';
const runtime: SiteRuntime = {
  serverApi: absoluteUrl(
    process.env['PUBLIC_SERVER_API_BASE'] || 'http://127.0.0.1:3000/api/v1/public',
  ).href.replace(/\/$/, ''),
  browserApi: (browserApi === '/api/v1/public'
    ? browserApi
    : absoluteUrl(browserApi, true).href
  ).replace(/\/$/, ''),
  canonicalOrigin: siteOrigin ? absoluteUrl(siteOrigin, true).origin : null,
  indexing:
    process.env['NODE_ENV'] === 'production' &&
    process.env['PUBLIC_INDEXING'] === 'true' &&
    !!siteOrigin,
};

app.use((_req, res, next) => {
  if (!runtime.indexing) res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

app.get('/robots.txt', (_req, res) => {
  res
    .set('Cache-Control', 'no-store')
    .type('text/plain')
    .send(
      runtime.indexing
        ? 'User-agent: *\nAllow: /\nSitemap: ' + runtime.canonicalOrigin + '/sitemap.xml\n'
        : 'User-agent: *\nDisallow: /\n',
    );
});

app.get('/sitemap.xml', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!runtime.indexing || !runtime.canonicalOrigin) {
    res.status(404).type('text/plain').send('Sitemap unavailable.');
    return;
  }
  const paths = ['/', ...PUBLIC_CATALOGUES.map((kind) => '/' + kind), '/about', '/contact'];
  const signal = AbortSignal.timeout(12000);
  const escape = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  try {
    for (const kind of PUBLIC_CATALOGUES) {
      let after: string | undefined;
      do {
        const query = new URLSearchParams({ kind, ...(after && { after }) });
        const response = await fetch(runtime.serverApi + '/sitemap?' + query, {
          signal,
          redirect: 'error',
        });
        if (!response.ok) throw new Error('Catalogue sitemap unavailable.');
        const page = (await response.json()) as PublicSitemapPage;
        const validPath = new RegExp('^/' + kind + '/[a-z0-9]+(?:-[a-z0-9]+)*$');
        paths.push(...page.paths.filter((path) => validPath.test(path)));
        if (paths.length > 50000 || (after && page.next && page.next <= after))
          throw new Error('Catalogue sitemap exceeds supported limits.');
        after = page.next;
      } while (after);
    }
    const entries = paths.map(
      (path) => '<url><loc>' + escape(runtime.canonicalOrigin + path) + '</loc></url>',
    );
    res
      .type('application/xml')
      .send(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          entries.join('') +
          '</urlset>',
      );
  } catch {
    res.status(503).type('text/plain').send('Catalogue sitemap is temporarily unavailable.');
  }
});

const submissionPaths: Record<string, string> = {
  '/api/v1/public/bookings': '/bookings',
  '/api/v1/public/bookings/track': '/bookings/track',
  '/api/v1/public/inquiries': '/inquiries',
};
app.post(Object.keys(submissionPaths), (req, res, next) => {
  res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');
  if (!req.is('application/json')) {
    res.status(415).json({ error: { message: 'Use a JSON request.' } });
    return;
  }
  express.text({ type: 'application/json', limit: '8kb', inflate: false })(req, res, (error) => {
    if (!error) return next();
    res.status(error.status === 413 ? 413 : 400).json({ error: { message: 'Invalid request body.' } });
  });
}, async (req, res) => {
  try {
    const origin = req.get('Origin');
    const path = submissionPaths[req.path.toLowerCase().replace(/\/$/, '')];
    const response = await fetch(runtime.serverApi + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': req.get('Idempotency-Key') ?? '',
        ...(origin ? { Origin: origin } : {}) },
      body: req.body,
      signal: AbortSignal.timeout(25000),
      redirect: 'error',
    });
    const retry = response.headers.get('Retry-After');
    if (retry) res.set('Retry-After', retry);
    res.status(response.status).json(await response.json());
  } catch {
    res.status(503).json({ error: { message: 'Could not verify the submission response.' } });
  }
});

app.use('/api/v1/public', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res
      .set('Allow', 'GET')
      .status(405)
      .json({ error: { message: 'Method not allowed.' } });
    return;
  }
  const relative = req.url;
  if (
    !/^\/(?:home|settings|destinations|packages|hotels|cars)(?:\/[a-z0-9-]+)?(?:\?[^#]*)?$/.test(
      relative,
    ) ||
    relative.length > 2048
  ) {
    res.status(404).json({ error: { message: 'Catalogue endpoint unavailable.' } });
    return;
  }
  try {
    const response = await fetch(runtime.serverApi + relative, {
      signal: AbortSignal.timeout(5500),
      redirect: 'error',
    });
    res.status(response.status).json(await response.json());
  } catch {
    res.status(503).json({ error: { message: 'Catalogue is temporarily unavailable.' } });
  }
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  angularApp
    .handle(req, runtime)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server uses the PORT environment variable when present.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] || 4200);
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by Angular CLI.
 */
export const reqHandler = createNodeRequestHandler(app);
