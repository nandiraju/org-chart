import { describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
import { THEME_KEY } from './lib/storage';

/** The inline classic <script> that runs before first paint (not the module entry point). */
function bootstrapScript(): string {
  const scripts = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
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

describe('index.html fonts', () => {
  it('loads Poppins with a <link> and only the weights the UI uses', () => {
    expect(indexHtml).toMatch(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Poppins:wght@400;500;600;700&display=swap"/);
  });
});
