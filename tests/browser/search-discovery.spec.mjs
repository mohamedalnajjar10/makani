import {expect, test} from '@playwright/test';

const WEB = process.env.WEB_URL || 'http://127.0.0.1:3100';

test.describe('Phase 3 Search, Browse, Map, Details & SEO', () => {
  test('Arabic search, hierarchical browse SEO tags, canonical, hreflang, and thin-page noindex', async ({page}) => {
    await page.goto(`${WEB}/ar/search?q=${encodeURIComponent('شقة إيجار التجمع')}`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByText('EG-10492')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);

    await page.goto(`${WEB}/ar/rent/apartments/cairo/new-cairo/fifth-settlement?priceMin=5000`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/ar\/rent\/apartments\/cairo\/new-cairo\/fifth-settlement$/,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="ar-EG"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
    await expect(page.getByText('EG-10492')).toBeVisible();
    await expect(page.getByText('EG-10493')).toHaveCount(0);
  });

  test('Property details page renders JSON-LD, approximate ~300m map, and similar listings', async ({page}) => {
    await page.goto(`${WEB}/ar/property/EG-10492/furnished-3br-apartment-fifth-settlement`);
    await expect(page.getByText('EG-10492')).toBeVisible();
    await expect(page.getByTestId('privacy-circle-map')).toBeVisible();

    const jsonLdScripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    const parsed = jsonLdScripts.map(text => JSON.parse(text));
    expect(parsed.some(doc => doc['@type'] === 'RealEstateListing')).toBeTruthy();
    expect(parsed.some(doc => doc['@type'] === 'BreadcrumbList')).toBeTruthy();
  });

  test('Map search page loads MapLibre canvas and respects mobile 390px viewport', async ({page, request}) => {
    const workerRes = await request.get(`${WEB}/maplibre-gl-worker.mjs`);
    expect(workerRes.status()).toBe(200);
    expect(workerRes.headers()['content-type']).toContain('javascript');

    const consoleErrors = /** @type {string[]} */ ([]);
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({width: 390, height: 844});
    await page.goto(`${WEB}/en/map`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByTestId('maplibre-canvas')).toBeVisible();
    await expect(page.getByRole('button', {name: /Search this area/i})).toBeVisible();
    expect(consoleErrors.filter(e => /Worker failed to load|FORMATTING_ERROR/i.test(e))).toEqual([]);
  });

  test('robots.txt and XML sitemaps are valid', async ({request}) => {
    const robotsRes = await request.get(`${WEB}/robots.txt`);
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Sitemap:');

    const sitemapRes = await request.get(`${WEB}/sitemap.xml`);
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('<urlset');

    const locSitemap = await request.get(`${WEB}/sitemap-locations.xml`);
    expect(locSitemap.status()).toBe(200);
    expect(await locSitemap.text()).toContain('<urlset');

    const propSitemap = await request.get(`${WEB}/sitemap-properties/1`);
    expect(propSitemap.status()).toBe(200);
    expect(await propSitemap.text()).toContain('EG-10492');
  });
});
