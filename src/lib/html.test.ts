import { describe, expect, it, vi } from 'vitest';
import DOMPurify from 'dompurify';
import { avatarFor, escapeHtml, getInitials, initialsAvatar, memoizeBounded, renderDetails, safeImageUrl } from './html';
import { placeholderBullets, renderExpandButton, renderNodeContent } from './nodeTemplate';

describe('escapeHtml', () => {
  it('escapes all HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&\`</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&#96;&lt;/a&gt;');
  });
  it('handles nullish', () => {
    expect(escapeHtml(undefined)).toBe('');
  });
});

describe('renderDetails', () => {
  it('strips scripts, event handlers and javascript: URLs', () => {
    const out = renderDetails('<b>ok</b><script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a><iframe></iframe>');
    expect(out).toContain('<b>ok</b>');
    expect(out).not.toMatch(/script|onerror|javascript:|iframe/i);
  });

  it('keeps plain-text line breaks and escapes text', () => {
    const out = renderDetails('• one\n• two & <three');
    expect(out).toContain('white-space: pre-line');
    expect(out).toContain('two &amp; &lt;three');
  });
});

describe('memoizeBounded', () => {
  it('computes each key once, including falsy results', () => {
    const fn = vi.fn((n: number) => (n === 0 ? '' : String(n)));
    const memo = memoizeBounded(fn);
    expect([memo(0), memo(0), memo(1), memo(1)]).toEqual(['', '', '1', '1']);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('empties itself when full so memory stays bounded', () => {
    const fn = vi.fn((n: number) => n);
    const memo = memoizeBounded(fn, 2);
    memo(1);
    memo(2);
    memo(3); // cache was full: cleared, then holds only 3
    memo(3);
    expect(fn).toHaveBeenCalledTimes(3);
    memo(1); // evicted, recomputed
    expect(fn).toHaveBeenCalledTimes(4);
  });
});

describe('render caching', () => {
  it('sanitises identical details only once', () => {
    const sanitize = vi.spyOn(DOMPurify, 'sanitize');
    const html = '<b>cache-me</b><script>x</script>';
    const first = renderDetails(html);
    const second = renderDetails(html);
    expect(second).toBe(first);
    expect(sanitize).toHaveBeenCalledTimes(1);
  });
});

describe('safeImageUrl', () => {
  it('allows http(s) and inline images', () => {
    expect(safeImageUrl('https://a.com/x.png')).toBe('https://a.com/x.png');
    expect(safeImageUrl('http://a.com/x.png')).toBe('http://a.com/x.png');
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
  });

  it('rejects dangerous or malformed URLs', () => {
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
    expect(safeImageUrl('data:text/html,<script>')).toBeNull();
    expect(safeImageUrl('not a url')).toBeNull();
    expect(safeImageUrl('')).toBeNull();
    expect(safeImageUrl(undefined)).toBeNull();
  });
});

describe('avatars', () => {
  it('computes initials', () => {
    expect(getInitials('Ada Lovelace')).toBe('AL');
    expect(getInitials('  cher  ')).toBe('C');
    expect(getInitials('Jean Claude Van Damme')).toBe('JD');
    expect(getInitials('')).toBe('?');
  });

  it('generates a deterministic SVG data URI', () => {
    const a = initialsAvatar('Ada Lovelace');
    expect(a).toMatch(/^data:image\/svg\+xml/);
    expect(a).toBe(initialsAvatar('Ada Lovelace'));
    expect(decodeURIComponent(a)).toContain('>AL<');
  });

  it('falls back to initials for missing/unsafe URLs', () => {
    expect(avatarFor({ name: 'X', imageUrl: 'https://a/b.png' })).toBe('https://a/b.png');
    expect(avatarFor({ name: 'X', imageUrl: 'javascript:1' })).toMatch(/^data:image\/svg/);
    expect(avatarFor({ name: 'X' })).toMatch(/^data:image\/svg/);
  });
});

describe('placeholderBullets', () => {
  it('is deterministic and returns 3–5 unique bullets', () => {
    for (const id of ['1', 'abc', 'IND-EMP-0001', '']) {
      const bullets = placeholderBullets(id);
      expect(bullets).toEqual(placeholderBullets(id));
      expect(bullets.length).toBeGreaterThanOrEqual(3);
      expect(bullets.length).toBeLessThanOrEqual(5);
      expect(new Set(bullets).size).toBe(bullets.length);
    }
  });
});

describe('renderNodeContent', () => {
  const parse = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host;
  };

  it('renders name, role, actions and avatar', () => {
    const host = parse(renderNodeContent({ id: '7', parentId: '1', name: 'Ada', role: 'CTO' }, 300, 250));
    expect(host.querySelector('.org-node__name')?.textContent).toBe('Ada');
    expect(host.querySelector('.org-node__role')?.textContent).toBe('CTO');
    expect(host.querySelector('[data-action="edit"]')?.getAttribute('data-id')).toBe('7');
    expect(host.querySelector('[data-action="delete"]')?.getAttribute('data-id')).toBe('7');
    expect(host.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg/);
    expect((host.querySelector('.org-node') as HTMLElement).style.width).toBe('300px');
  });

  it('is immune to XSS through every field', () => {
    const evil = `"><img src=x onerror=alert(1)>`;
    const host = parse(
      renderNodeContent({ id: `x');alert(1);//`, parentId: '', name: evil, role: evil, imageUrl: `x" onerror="alert(1)`, details: `<img src=x onerror=alert(1)>` }, 300, 250),
    );
    host.querySelectorAll('*').forEach(el => {
      for (const attr of el.getAttributeNames()) expect(attr.startsWith('on')).toBe(false);
    });
    expect(host.querySelector('.org-node__name')?.textContent).toBe(evil);
    expect(host.querySelector('[data-action="edit"]')?.getAttribute('data-id')).toBe(`x');alert(1);//`);
  });

  it('uses placeholder bullets when no details are provided and real details otherwise', () => {
    const withoutDetails = parse(renderNodeContent({ id: '1', parentId: '', name: 'A', role: 'B' }, 300, 250));
    expect(withoutDetails.querySelectorAll('.node-placeholder-list li').length).toBeGreaterThanOrEqual(3);
    const withDetails = parse(renderNodeContent({ id: '1', parentId: '', name: 'A', role: 'B', details: '<b>Real</b>' }, 300, 250));
    expect(withDetails.querySelector('.node-placeholder-list')).toBeNull();
    expect(withDetails.querySelector('.org-node__details b')?.textContent).toBe('Real');
  });

  it('marks highlighted nodes', () => {
    const host = parse(renderNodeContent({ id: '1', parentId: '', name: 'A', role: 'B' }, 300, 250, true));
    expect(host.querySelector('.org-node--highlighted')).not.toBeNull();
  });
});

describe('renderExpandButton', () => {
  it('shows the count and an accessible label', () => {
    const host = document.createElement('div');
    host.innerHTML = renderExpandButton('top', false, 3);
    expect(host.textContent?.trim()).toBe('3');
    expect(host.querySelector('.org-expand-btn')?.getAttribute('aria-label')).toBe('Expand 3 direct reports');
    host.innerHTML = renderExpandButton('top', true, 1);
    expect(host.querySelector('.org-expand-btn')?.getAttribute('aria-label')).toBe('Collapse 1 direct report');
  });

  it('points the chevron according to layout and state', () => {
    const rot = (l: 'top' | 'left' | 'right' | 'bottom', e: boolean) => renderExpandButton(l, e, 2).match(/transform="rotate\((-?\d+) 12 12\)"/)![1];
    expect([rot('top', false), rot('top', true)]).toEqual(['0', '180']);
    expect([rot('bottom', false), rot('bottom', true)]).toEqual(['180', '0']);
    expect([rot('left', false), rot('left', true)]).toEqual(['-90', '90']);
    expect([rot('right', false), rot('right', true)]).toEqual(['90', '-90']);
  });
});

describe('renderDetails data attributes', () => {
  it('strips them so details cannot forge chart actions', () => {
    const html = renderDetails('<div data-action="delete" data-id="1">hi</div>');
    expect(html).toBe('<div>hi</div>');
  });
});
