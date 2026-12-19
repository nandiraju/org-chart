import { describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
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
function bootstrapScript(): string {
  const scripts = [...indexHtml.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  return scripts[0][1];
}

const run = () => new Function(bootstrapScript())();

describe('index.html pre-paint theme bootstrap', () => {
  it('applies a saved light theme before React mounts, using the app\'s storage key', () => {
    localStorage.setItem(THEME_KEY, 'light');
    run();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    document.documentElement.removeAttribute('data-theme');
  });

  it('leaves the default dark theme alone for anything else', () => {
    localStorage.setItem(THEME_KEY, 'aura');
    run();
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    localStorage.clear();
    run();
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('does not throw when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(run).not.toThrow();
  });
});

describe('index.html viewport', () => {
  it('locks page zoom on mobile', () => {
    expect(indexHtml).toContain('width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
  });
});

describe('index.html fonts', () => {
  it('loads Poppins with a <link> and only the weights the UI uses', () => {
    expect(indexHtml).toMatch(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Poppins:wght@400;500;600;700&display=swap"/);
  });
});

describe('index.html SEO, Google Search Console, and AI search engine configuration', () => {
  const doc = new DOMParser().parseFromString(indexHtml, 'text/html');

  it('defines product-focused title, description, /app/ canonical URL, indexing directives, and discovery links', () => {
    expect(doc.title).toBe('Org Chart — Team structure, clearly visualized.');
    const description = doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    expect(description.length).toBeGreaterThan(50);
    expect(description).not.toMatch(/localStorage|browser storage|stored locally/i);

    expect(doc.querySelector('meta[name="keywords"]')?.getAttribute('content')).toContain('org chart');
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://chart.cend.in/app/');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('index, follow');
    expect(doc.querySelector('meta[name="googlebot"]')?.getAttribute('content')).toContain('max-image-preview:large');
    expect(doc.querySelector('meta[name="bingbot"]')?.getAttribute('content')).toContain('max-image-preview:large');

    expect(doc.querySelector('link[rel="sitemap"]')?.getAttribute('href')).toBe('https://chart.cend.in/app/sitemap.xml');
    expect(doc.querySelector('link[rel="alternate"][title="LLMs.txt"]')?.getAttribute('href')).toBe('https://chart.cend.in/app/llms.txt');
    expect(doc.querySelector('link[rel="alternate"][title="LLMs Full Reference"]')?.getAttribute('href')).toBe(
      'https://chart.cend.in/app/llms-full.txt',
    );
  });

  it('includes semantic noscript fallback copy for non-JS crawlers without technical jargon', () => {
    const noscriptHtml = doc.querySelector('noscript')?.innerHTML ?? '';
    expect(noscriptHtml).toContain('Org Chart — Team structure, clearly visualized.');
    expect(noscriptHtml).toContain('https://chart.cend.in/app/');
    expect(noscriptHtml).not.toMatch(/localStorage|browser storage|stored locally/i);
  });

  it('declares light and dark theme-color tags, Apple Web App metadata, icons, and manifest', () => {
    expect(doc.querySelector('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')?.getAttribute('content')).toBe('#1c1c1c');
    expect(doc.querySelector('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')?.getAttribute('content')).toBe('#f1f5f9');
    expect(doc.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content')).toBe('yes');
    expect(doc.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content')).toBe('Org Chart');

    expect(doc.querySelector('link[rel="icon"][href="/favicon.ico"]')).not.toBeNull();
    expect(doc.querySelector('link[rel="icon"][href="/icon.svg"]')).not.toBeNull();
    expect(doc.querySelector('link[rel="icon"][href="/icon.png"]')).not.toBeNull();
    expect(doc.querySelector('link[rel="apple-touch-icon"][href="/apple-icon.png"]')).not.toBeNull();
    expect(doc.querySelector('link[rel="manifest"][href="/manifest.webmanifest"]')).not.toBeNull();
  });

  it('declares complete Open Graph and Twitter summary_large_image cards under /app/', () => {
    expect(doc.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('website');
    expect(doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content')).toBe('Org Chart');
    expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://chart.cend.in/app/');
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://chart.cend.in/app/opengraph-image.png');
    expect(doc.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
    expect(doc.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');
    expect(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute('content')).toBe(ogAlt.trim());

    expect(doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
    expect(doc.querySelector('meta[name="twitter:url"]')?.getAttribute('content')).toBe('https://chart.cend.in/app/');
    expect(doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toBe('https://chart.cend.in/app/twitter-image.png');
    expect(doc.querySelector('meta[name="twitter:image:alt"]')?.getAttribute('content')).toBe(twitterAlt.trim());
  });

  it('embeds a valid Schema.org JSON-LD @graph linking WebSite, WebPage, SoftwareApplication, and BreadcrumbList', () => {
    const ldScript = doc.querySelector('script[type="application/ld+json"]');
    expect(ldScript).not.toBeNull();
    const ld = JSON.parse(ldScript!.textContent ?? '{}') as {
      '@context': string;
      '@graph': Record<string, unknown>[];
    };
    expect(ld['@context']).toBe('https://schema.org');
    expect(Array.isArray(ld['@graph'])).toBe(true);

    const types = ld['@graph'].map(node => node['@type']);
    expect(types).toEqual(['WebSite', 'WebPage', 'SoftwareApplication', 'BreadcrumbList']);

    const app = ld['@graph'].find(node => node['@type'] === 'SoftwareApplication')!;
    expect(app.name).toBe('Org Chart');
    expect(app.url).toBe('https://chart.cend.in/app/');
    expect(app.applicationCategory).toBe('BusinessApplication');
    expect(JSON.stringify(ld)).not.toMatch(/localStorage|browser storage|stored locally/i);
  });

  it('ships valid Web App Manifest, AI-ready robots.txt, Google Image sitemap.xml, and llms.txt guides', () => {
    const manifest = JSON.parse(manifestRaw) as {
      id: string;
      short_name: string;
      display: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(manifest.id).toBe('/app/');
    expect(manifest.short_name).toBe('Org Chart');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map(i => i.src)).toEqual(
      expect.arrayContaining(['./favicon.ico', './icon.svg', './icon-192.png', './icon-512.png', './icon-512-maskable.png']),
    );

    // robots.txt welcomes Google Search Console and major AI search/answer crawlers
    for (const bot of [
      'Googlebot',
      'Googlebot-Image',
      'Bingbot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'GPTBot',
      'Claude-SearchBot',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
      'Applebot-Extended',
    ]) {
      expect(robotsTxt).toContain(`User-agent: ${bot}`);
    }
    expect(robotsTxt).toContain('Sitemap: https://chart.cend.in/sitemap.xml');
    expect(robotsTxt).toContain('Sitemap: https://chart.cend.in/app/sitemap.xml');

    // sitemap.xml parses as strict XML and enforces sitemaps.org /app/ path scoping
    const xml = new DOMParser().parseFromString(sitemapXml, 'application/xml');
    expect(xml.querySelector('parsererror')).toBeNull();
    const locs = [...xml.getElementsByTagName('loc')].map(el => el.textContent ?? '');
    expect(locs).toEqual(['https://chart.cend.in/app/']);
    const imageLocs = [...xml.getElementsByTagName('image:loc')].map(el => el.textContent ?? '');
    expect(imageLocs).toEqual([
      'https://chart.cend.in/app/opengraph-image.png',
      'https://chart.cend.in/app/icon.png',
    ]);

    // llms.txt and llms-full.txt follow llmstxt.org and contain a genuinely valid CSV example
    expect(llmsTxt).toMatch(/^# Org Chart\n\n> Team structure, clearly visualized\./);
    expect(llmsTxt).toContain('https://chart.cend.in/app/');
    expect(llmsTxt).not.toMatch(/localStorage|browser storage|stored locally/i);

    const csvMatch = llmsFullTxt.match(/```csv\n([\s\S]*?)```/);
    expect(csvMatch).not.toBeNull();
    const parsed = parseMembersCSV(csvMatch![1]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.members.length).toBeGreaterThanOrEqual(5);
  });
});
