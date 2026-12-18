// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * Static build. Nothing here deploys anything: `npm run build` only writes to
 * `site/dist/`, and `npm run preview` serves that folder from localhost.
 */
export default defineConfig({
  site: 'https://mouldexprecast.com',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'always',
  },
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'ar'],
    routing: {
      prefixDefaultLocale: true,
      redirectToDefaultLocale: false,
    },
  },
  redirects: {
    '/': '/en/',
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: 'en',
        locales: { en: 'en', ar: 'ar' },
      },
      filter: (page) => !page.includes('/404'),
      serialize: (item) => {
        const links = item.links ?? [];
        const english = links.find((link) => link.lang === 'en');
        if (!english || links.some((link) => link.lang === 'x-default')) return item;
        return {
          ...item,
          links: [...links, { lang: 'x-default', url: english.url }],
        };
      },
    }),
  ],
});
