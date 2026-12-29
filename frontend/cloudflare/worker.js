/**
 * Cloudflare serves the built files itself; this runs only for addresses that have no file:
 *  - pages of records newer than the build, or private ones: the page built with SHELL_ID gets the real id;
 *  - /api, which goes to the API server;
 *  - files of the previous website, which pages saved in visitors' browsers still ask for; it runs on that server too.
 *    shortcut: works while the previous website runs there, drop _next/static when it is removed;
 *  - anything else is a 404.
 */
const SHELL_ID = '__id__'; // same as lib/staticPages.ts

// The page's address, then what the site's own link navigation asks for (<page>.txt or <page>/__next.….txt).
const RECORD_PAGE = new RegExp(
  '^(/(?:tours|destinations|categories|agencies|blog|enquiry|profile|booking|partners/[a-z]+' +
    '|dashboard/(?:bookings|earnings|users/edit|tours/edit|posts/edit))/)' +
    '([A-Za-z0-9_-]{1,200})(/invoice)?(\\.txt|/__next\\.[^/]+\\.txt)?/?$',
);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (/^\/(api|api-docs|_next\/static)(\/|$)/.test(url.pathname)) {
      return fetch(new Request(env.API_ORIGIN + url.pathname + url.search, request));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const file = (path) => env.ASSETS.fetch(new URL(path, url.origin));
    const record = url.pathname.match(RECORD_PAGE);
    if (record) {
      const [, folder, id, invoice = '', navigation = ''] = record;
      const page = await file(folder + SHELL_ID + invoice + navigation);
      if (page.ok) {
        const headers = new Headers(page.headers);
        headers.delete('ETag');
        headers.delete('Content-Length');
        return new Response((await page.text()).replaceAll(SHELL_ID, id), { headers });
      }
    }
    const missing = await file(url.pathname.startsWith('/dashboard/') ? '/dashboard/not-found' : '/404');
    return new Response(missing.body, { status: 404, headers: missing.headers });
  },
};
