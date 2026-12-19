import { test, expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { routes } from './helpers';

const decode = (value: string) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

async function fetchHtml(request: APIRequestContext, path: string): Promise<string> {
  const response = await request.get(path);
  expect(response.status(), `GET ${path}`).toBe(200);
  return response.text();
}

test.describe('SEO output and structured data', () => {
  test.beforeEach(({ }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'viewport-independent checks run once');
  });

  test('titles and descriptions fit display limits and hreflang is clean on every route', async ({
    request,
  }) => {
    for (const route of routes) {
      const html = await fetchHtml(request, route.path);
      const title = decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').trim();
      const description = decode(
        html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '',
      ).trim();
      expect(title.length, `${route.path} title length`).toBeLessThanOrEqual(60);
      expect(title.length, `${route.path} title length`).toBeGreaterThan(10);
      expect(description.length, `${route.path} description length`).toBeLessThanOrEqual(160);
      expect(description.length, `${route.path} description length`).toBeGreaterThan(70);

      const hreflang = [
        ...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="[^"]+">/g),
      ].map((match) => match[1]);
      expect(hreflang, `${route.path} hreflang values`).toEqual(['en', 'ar', 'x-default']);

      expect(html, `${route.path} og:image:alt`).toContain('property="og:image:alt"');
      expect(html, `${route.path} twitter:image:alt`).toContain('name="twitter:image:alt"');
      expect(html, `${route.path} canonical`).toContain(`rel="canonical" href="https://mouldexprecast.com${route.path}"`);
    }
  });

  test('JSON-LD graph is valid and page types match the page', async ({ request }) => {
    const expectedPageTypes: Record<string, string> = {
      home: 'WebPage',
      about: 'AboutPage',
      contact: 'ContactPage',
      services: 'CollectionPage',
      service: 'WebPage',
      projects: 'CollectionPage',
      project: 'WebPage',
    };

    for (const route of routes) {
      const html = await fetchHtml(request, route.path);
      const blocks = [
        ...html.matchAll(
          /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
        ),
      ].map((match) => JSON.parse(match[1]));

      const graph = blocks.find((block) => Array.isArray(block['@graph']))?.['@graph'] ?? [];
      const types = graph.map((node: { '@type': string }) => node['@type']);
      expect(types, `${route.path} core graph`).toEqual(
        expect.arrayContaining(['Organization', 'WebSite', expectedPageTypes[route.kind]]),
      );

      const organization = graph.find((node: { '@type': string }) => node['@type'] === 'Organization');
      expect(organization?.['@id']).toBe('https://mouldexprecast.com/#organization');
      expect(organization?.['alternateName']).toEqual(
        expect.arrayContaining(['Mouldex Precast', 'Mouldex', 'مولدكس بريكاست', 'مولدكس']),
      );

      const website = graph.find((node: { '@type': string }) => node['@type'] === 'WebSite');
      expect(website?.['@id']).toBe('https://mouldexprecast.com/#website');
      expect(website?.name).toBe('Mouldex Precast');
      expect(website?.['alternateName']).toEqual(
        expect.arrayContaining([
          'Mouldex Precast Contracting L.L.C',
          'Mouldex Precast Contracting',
          'مولدكس بريكاست',
          'مولدكس',
        ]),
      );

      const webPage = graph.find(
        (node: { '@type': string }) => node['@type'] === expectedPageTypes[route.kind],
      );
      expect(webPage?.url).toBe(`https://mouldexprecast.com${route.path}`);
      expect(webPage?.about?.['@id']).toBe('https://mouldexprecast.com/#organization');

      if (route.kind === 'service') {
        const service = graph.find((node: { '@type': string }) => node['@type'] === 'Service');
        expect(service, `${route.path} Service node`).toBeTruthy();
        expect(service.provider?.['@id']).toBe('https://mouldexprecast.com/#organization');
        expect(webPage?.mainEntity?.['@id']).toBe(service?.['@id']);
      }

      if (route.kind !== 'home') {
        const breadcrumb = blocks.find((block) => block['@type'] === 'BreadcrumbList');
        expect(breadcrumb, `${route.path} BreadcrumbList`).toBeTruthy();
        expect(breadcrumb.itemListElement.length).toBeGreaterThanOrEqual(2);
        expect(breadcrumb.itemListElement[0].item).toMatch(new RegExp(`https://mouldexprecast\\.com/${route.lang}/$`));
      }
    }
  });

  test('Arabic and English home pages expose the commercial H1 and Arabic keyword', async ({
    request,
  }) => {
    const en = await fetchHtml(request, '/en/');
    const ar = await fetchHtml(request, '/ar/');
    expect(decode(en.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '')).toContain(
      'Precast Contractor in Dubai',
    );
    expect(decode(ar.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '')).toContain('بريكاست');
    expect(ar).toContain('مقاول بريكاست وخرسانة مسبقة الصب في دبي');
  });

  test('services hub has an H2 before the card grid in both languages', async ({ request }) => {
    const en = await fetchHtml(request, '/en/services/');
    const ar = await fetchHtml(request, '/ar/services/');
    expect(en).toMatch(/<h2[^>]*id="services-list"[^>]*>Six precast service lines<\/h2>/);
    expect(ar).toMatch(/<h2[^>]*id="services-list"[^>]*>ستة خطوط خدمات في الخرسانة سابقة الصب<\/h2>/);
  });

  test('each service page has its own 1200x630 social card', async ({ request }) => {
    for (const route of routes.filter((item) => item.kind === 'service')) {
      const html = await fetchHtml(request, route.path);
      const slug = route.path.split('/').filter(Boolean).pop();
      expect(html, `${route.path} og:image`).toContain(
        `property="og:image" content="https://mouldexprecast.com/og/${slug}-${route.lang}.jpg"`,
      );
      const image = await request.get(`/og/${slug}-${route.lang}.jpg`);
      expect(image.status(), `${slug}-${route.lang} card`).toBe(200);
      expect(image.headers()['content-type']).toContain('image/jpeg');
    }
  });
});
