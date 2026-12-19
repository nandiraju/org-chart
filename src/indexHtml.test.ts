import { describe, expect, it, vi } from 'vitest';
import landingHtml from '../index.html?raw';
import appHtml from '../app/index.html?raw';
import manifestRaw from '../public/manifest.webmanifest?raw';
import robotsTxt from '../public/robots.txt?raw';
import sitemapXml from '../public/sitemap.xml?raw';
import llmsTxt from '../public/llms.txt?raw';
import llmsFullTxt from '../public/llms-full.txt?raw';
import ogAlt from '../public/opengraph-image.alt.txt?raw';
import twitterAlt from '../public/twitter-image.alt.txt?raw';
import { parseMembersCSV } from './lib/csv';
import { THEME_KEY } from './lib/storage';

/** The inline classic <script> that runs before first paint (excluding module scripts and JSON-LD blocks). */
function bootstrapScript(html: string): string {
  const scripts = [...html.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  return scripts[0][1];
}

const runBootstrap = (html: string) => new Function(bootstrapScript(html))();

describe.each([
  ['landing page (index.html)', landingHtml],
  ['app workspace (app/index.html)', appHtml],
])('%s pre-paint theme bootstrap & fonts', (_label, html) => {
  it('applies a saved light theme before paint, using the shared storage key', () => {
    localStorage.setItem(THEME_KEY, 'light');
    runBootstrap(html);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    document.documentElement.removeAttribute('data-theme');
  });

  it('leaves the default dark theme alone for anything else', () => {
    localStorage.setItem(THEME_KEY, 'aura');
    runBootstrap(html);
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    localStorage.clear();
    runBootstrap(html);
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('does not throw when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(() => runBootstrap(html)).not.toThrow();
  });

  it('loads Poppins with a <link> and only weights 400–700', () => {
    expect(html).toMatch(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Poppins:wght@400;500;600;700&display=swap"/);
  });
});

describe('viewport rules', () => {
  it('locks page zoom on mobile inside the app workspace, while keeping the landing page zoomable', () => {
    expect(appHtml).toContain('width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
    expect(landingHtml).toContain('<meta name="viewport" content="width=device-width, initial-scale=1" />');
  });
});

describe('Landing page (/) and App (/app/) SEO, structured data, and crawler configuration', () => {
  const landingDoc = new DOMParser().parseFromString(landingHtml, 'text/html');
  const appDoc = new DOMParser().parseFromString(appHtml, 'text/html');

  it('configures distinct canonical URLs and product-focused copy without storage jargon', () => {
    expect(landingDoc.title).toBe('Org Chart — Team structure, clearly visualized.');
    expect(appDoc.title).toBe('Org Chart — Team structure, clearly visualized.');

    expect(landingDoc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://chart.cend.in/');
    expect(appDoc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://chart.cend.in/app/');

    for (const doc of [landingDoc, appDoc]) {
      const description = doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
      expect(description.length).toBeGreaterThan(50);
      expect(description).not.toMatch(/localStorage|browser storage|stored locally/i);
      expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('index, follow');
      expect(doc.querySelector('meta[name="googlebot"]')?.getAttribute('content')).toContain('max-image-preview:large');
      expect(doc.querySelector('link[rel="sitemap"]')?.getAttribute('href')).toBe('https://chart.cend.in/sitemap.xml');
      expect(doc.querySelector('link[rel="alternate"][title="LLMs.txt"]')?.getAttribute('href')).toBe('https://chart.cend.in/llms.txt');
    }
  });

  it('renders rich landing page content and a valid importable CSV snippet', () => {
    expect(landingDoc.querySelector('h1')?.textContent).toBe('Team structure, clearly visualized.');
    const appLinks = [...landingDoc.querySelectorAll('a[href="/app/"]')];
    expect(appLinks.length).toBeGreaterThanOrEqual(4);

    const csvText = landingDoc.querySelector('#csv-template-code')?.textContent?.trim() ?? '';
    const parsed = parseMembersCSV(csvText);
    expect(parsed.errors).toEqual([]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.members).toHaveLength(5);
  });

  it('declares Open Graph, Twitter summary_large_image, icons, and manifest across both entry points', () => {
    for (const [doc, expectedUrl] of [
      [landingDoc, 'https://chart.cend.in/'],
      [appDoc, 'https://chart.cend.in/app/'],
    ] as const) {
      expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(expectedUrl);
      expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://chart.cend.in/opengraph-image.png');
      expect(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute('content')).toBe(ogAlt.trim());
      expect(doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
      expect(doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toBe('https://chart.cend.in/twitter-image.png');
      expect(doc.querySelector('meta[name="twitter:image:alt"]')?.getAttribute('content')).toBe(twitterAlt.trim());
      expect(doc.querySelector('link[rel="icon"][href="/favicon.ico"]')).not.toBeNull();
      expect(doc.querySelector('link[rel="icon"][href="/icon.svg"]')).not.toBeNull();
      expect(doc.querySelector('link[rel="apple-touch-icon"][href="/apple-icon.png"]')).not.toBeNull();
      expect(doc.querySelector('link[rel="manifest"][href="/manifest.webmanifest"]')).not.toBeNull();
    }
  });

  it('embeds valid Schema.org JSON-LD @graph blocks on both / and /app/', () => {
    const landingLd = JSON.parse(landingDoc.querySelector('script[type="application/ld+json"]')!.textContent ?? '{}') as {
      '@graph': Record<string, unknown>[];
    };
    expect(landingLd['@graph'].map(n => n['@type'])).toEqual(['WebSite', 'WebPage', 'SoftwareApplication', 'FAQPage']);

    const appLd = JSON.parse(appDoc.querySelector('script[type="application/ld+json"]')!.textContent ?? '{}') as {
      '@graph': Record<string, unknown>[];
    };
    expect(appLd['@graph'].map(n => n['@type'])).toEqual(['WebSite', 'WebPage', 'SoftwareApplication', 'BreadcrumbList']);
  });

  it('ships valid Web App Manifest, AI-ready robots.txt, root sitemap.xml covering / and /app/, and llms.txt guides', () => {
    const manifest = JSON.parse(manifestRaw) as {
      id: string;
      start_url: string;
      scope: string;
      short_name: string;
      icons: { src: string }[];
    };
    expect(manifest.id).toBe('/app/');
    expect(manifest.start_url).toBe('/app/');
    expect(manifest.scope).toBe('/app/');
    expect(manifest.short_name).toBe('Org Chart');
    expect(manifest.icons.map(i => i.src)).toEqual(
      expect.arrayContaining(['/favicon.ico', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-512-maskable.png']),
    );

    for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
      expect(robotsTxt).toContain(`User-agent: ${bot}`);
    }
    expect(robotsTxt).toContain('Sitemap: https://chart.cend.in/sitemap.xml');

    const xml = new DOMParser().parseFromString(sitemapXml, 'application/xml');
    expect(xml.querySelector('parsererror')).toBeNull();
    const locs = [...xml.getElementsByTagName('loc')].map(el => el.textContent ?? '');
    expect(locs).toEqual(['https://chart.cend.in/', 'https://chart.cend.in/app/']);

    expect(llmsTxt).toContain('https://chart.cend.in/');
    expect(llmsTxt).toContain('https://chart.cend.in/app/');
    const csvMatch = llmsFullTxt.match(/```csv\n([\s\S]*?)```/);
    expect(parseMembersCSV(csvMatch![1]).errors).toEqual([]);
  });
});
