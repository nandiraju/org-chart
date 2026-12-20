import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SAMPLE_CSV = fileURLToPath(new URL('../actual.csv', import.meta.url));
const SAMPLE_COUNT = readFileSync(SAMPLE_CSV, 'utf8').trim().split(/\r?\n/).length - 1;

const chart = (page: Page) => page.getByTestId('org-chart-container');
const nodes = (page: Page) => chart(page).locator('.org-node');
const node = (page: Page, id: string) => chart(page).locator(`.org-node[data-node-id="${id}"]`);

async function nodeBox(page: Page, id: string) {
  const box = await node(page, id).boundingBox();
  if (!box) throw new Error(`node ${id} not visible`);
  return box;
}

/** Imports the bundled actual.csv as a new chart. */
async function importSample(page: Page) {
  await page.getByTestId('csv-input').setInputFiles(SAMPLE_CSV);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`Found ${SAMPLE_COUNT} members`);
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
}

/** Opens the Add Member modal and returns a locator scoped to it. */
async function openAddForm(page: Page) {
  await page.getByRole('button', { name: 'Add Member' }).click();
  const form = page.getByRole('dialog', { name: 'Add New Member' });
  await expect(form).toBeVisible();
  return form;
}

const consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors.length = 0;
  page.on('pageerror', err => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    // Ignore failed third-party avatar loads (network-dependent).
    if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) consoleErrors.push(msg.text());
  });
  await page.goto('./');
  await expect(node(page, '1')).toBeVisible();
});

test.afterEach(() => {
  expect(consoleErrors, 'no uncaught errors in the browser console').toEqual([]);
});

test('has a proper document title and renders the default chart', async ({ page }) => {
  await expect(page).toHaveTitle('Org Chart — Team structure, clearly visualized.');
  await expect(nodes(page)).toHaveCount(1);
  await expect(node(page, '1')).toContainText('John Doe');
  // Default avatar is a self-contained initials SVG, not a network image.
  await expect(node(page, '1').locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
});

test('serves icons, social preview cards, manifest, robots.txt, sitemap.xml, and llms.txt files', async ({ request }) => {
  for (const asset of [
    '/favicon.ico',
    '/icon.svg',
    '/icon.png',
    '/apple-icon.png',
    '/icon-192.png',
    '/icon-512.png',
    '/icon-512-maskable.png',
    '/opengraph-image.png',
    '/opengraph-image.alt.txt',
    '/twitter-image.png',
    '/twitter-image.alt.txt',
    '/manifest.webmanifest',
    '/robots.txt',
    '/sitemap.xml',
    '/llms.txt',
    '/llms-full.txt',
  ]) {
    const res = await request.get(asset);
    expect(res.status(), `${asset} should return HTTP 200`).toBe(200);
  }
});

test('landing page at / previews layouts, syncs theme, and launches the sample team in /app/', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Team structure, clearly visualized.' })).toBeVisible();

  // Interactive preview controls on the landing page
  const previewTree = page.locator('[data-preview-tree]');
  await expect(previewTree).toHaveAttribute('data-preview-layout', 'top');
  await page.getByRole('button', { name: 'Left → Right' }).click();
  await expect(previewTree).toHaveAttribute('data-preview-layout', 'left');

  await page.getByRole('button', { name: /Priya Nair/ }).click();
  await expect(page.locator('[data-manager-status]')).toContainText('Priya Nair (Head of Product)');

  // Toggle to light theme on landing page and verify it carries into /app/
  await page.getByRole('button', { name: 'Toggle light and dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // Launch the pre-built sample organization into /app/
  await page.getByRole('button', { name: 'Try with Sample Team' }).click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page).toHaveTitle('Northstar Org (Sample) — Org Chart');
  await expect(nodes(page)).toHaveCount(10);
});

test.describe('landing page mascot', () => {
  const figure = (page: Page) => page.locator('.lp-mascot .sm-figure');
  const sitting = (page: Page) => page.locator('.lp-mascot[data-state="sitting"]');

  test('sits on the page and leaps to stay in view as the reader scrolls', async ({ page }) => {
    await page.goto('/');
    await expect(sitting(page)).toBeAttached();
    await expect(figure(page)).toBeInViewport();
    const size = () => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    const before = await size();

    for (const top of [1500, 3000]) {
      await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), top);
      await expect(figure(page)).not.toBeInViewport();
      await expect(figure(page)).toBeInViewport();
      await expect(sitting(page)).toBeAttached();
    }
    expect(await size(), 'the figure must not stretch the page').toEqual(before);
  });

  test('walks along wide things and hangs from small ones', async ({ page }) => {
    await page.goto('/');
    const styles = new Set<string>();
    await expect(sitting(page)).toBeAttached();
    for (let top = 0; top < 4500 && styles.size < 3; top += 370) {
      await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), top);
      await page.waitForTimeout(400);
      await expect(sitting(page)).toBeAttached();
      styles.add((await page.locator('.lp-mascot').getAttribute('data-style')) ?? '');
    }
    expect(styles).toContain('walk');
    expect(styles.size, 'more than one way of perching').toBeGreaterThan(1);
  });

  test('stays away when the reader asks for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.lp-mascot')).toHaveCount(0);
  });
});

test('imports the sample CSV and draws every member as a connected tree', async ({ page }) => {
  await importSample(page);
  await expect(page).toHaveTitle('actual — Org Chart');
  // d3-org-chart draws one link per non-root node.
  await expect(chart(page).locator('path.link')).toHaveCount(SAMPLE_COUNT - 1);
  await expect(page.getByRole('combobox', { name: /select active chart/i })).toHaveValue(/.+/);
  // Persisted across reloads.
  await page.reload();
  await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
});

test('adds members, places children below their manager, and supports deep trees', async ({ page }) => {
  for (const [name, role] of [['Grace Hopper', 'CTO'], ['Alan Turing', 'Engineer']]) {
    const form = await openAddForm(page);
    await form.getByLabel('Full Name').fill(name);
    await form.getByLabel('Role / Position').fill(role);
    if (name === 'Alan Turing') {
      await form.getByLabel('Reports to').selectOption({ label: 'Grace Hopper (CTO)' });
    }
    await form.getByRole('button', { name: /add to chart/i }).click();
    await expect(form).toHaveCount(0);
    await expect(chart(page)).toContainText(name);
  }
  await expect(nodes(page)).toHaveCount(3);

  const graceId = await chart(page).locator('.org-node', { hasText: 'Grace Hopper' }).getAttribute('data-node-id');
  const alanId = await chart(page).locator('.org-node', { hasText: 'Alan Turing' }).getAttribute('data-node-id');
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  await page.waitForTimeout(600);
  const root = await nodeBox(page, '1');
  const grace = await nodeBox(page, graceId!);
  const alan = await nodeBox(page, alanId!);
  expect(grace.y).toBeGreaterThan(root.y);
  expect(alan.y).toBeGreaterThan(grace.y);
});

test('clicking a node pre-selects it as manager', async ({ page }) => {
  await importSample(page);
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  await page.waitForTimeout(700); // fit() animates the zoom
  await node(page, '2').locator('.org-node__name').click();
  await expect(page.getByTestId('add-parent-hint')).toContainText('Ajitprasad Dixit');
  const form = await openAddForm(page);
  await expect(form.getByLabel('Reports to')).toHaveValue('2');
  await expect(form.getByLabel('Full Name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});

test('edit and delete buttons inside nodes work and do not toggle the node', async ({ page }) => {
  await importSample(page);
  await page.getByRole('combobox', { name: /search members/i }).fill('Ajitprasad');
  await page.getByRole('listbox').getByRole('option', { name: /Ajitprasad Dixit/ }).click();
  await page.waitForTimeout(600);

  await node(page, '2').locator('[data-action="edit"]').click();
  const edit = page.getByRole('dialog', { name: 'Edit Member' });
  await expect(edit.getByLabel('Full Name')).toHaveValue('Ajitprasad Dixit');
  await edit.getByLabel('Role / Position').fill('VP Engineering');
  await edit.getByRole('button', { name: /update member/i }).click();
  await expect(edit).toHaveCount(0);
  await expect(node(page, '2')).toContainText('VP Engineering');
  const countBefore = await nodes(page).count();

  await node(page, '2').locator('[data-action="delete"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Ajitprasad Dixit');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(node(page, '2')).toHaveCount(0);
  expect(await nodes(page).count()).toBeLessThan(countBefore);
});

test('layout orientation changes node arrangement', async ({ page }) => {
  await importSample(page);
  const verticalSpread = async () => {
    await page.waitForTimeout(700);
    const root = await nodeBox(page, '1');
    const child = await nodeBox(page, '2');
    return { dx: child.x - root.x, dy: child.y - root.y };
  };

  const top = await verticalSpread();
  expect(top.dy).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Left', exact: true }).click();
  const left = await verticalSpread();
  expect(left.dx).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Bottom', exact: true }).click();
  const bottom = await verticalSpread();
  expect(bottom.dy).toBeLessThan(0);

  await page.getByRole('button', { name: 'Right', exact: true }).click();
  const right = await verticalSpread();
  expect(right.dx).toBeLessThan(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Right', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('collapse all / expand all', async ({ page }) => {
  await importSample(page);
  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(nodes(page)).toHaveCount(1, { timeout: 5000 });
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
});

test('collapse state survives unrelated edits', async ({ page }) => {
  await importSample(page);
  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(nodes(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Light' }).click();
  // Rename the root via the edit button; tree should stay collapsed.
  await node(page, '1').locator('[data-action="edit"]').click();
  await page.getByTestId('edit-member-form').getByLabel('Role / Position').fill('Chief Technology Officer');
  await page.getByTestId('edit-member-form').getByRole('button', { name: /update member/i }).click();
  await expect(node(page, '1')).toContainText('Chief Technology Officer');
  await expect(nodes(page)).toHaveCount(1);
});

test('search reveals and highlights a node hidden inside a collapsed branch', async ({ page }) => {
  await importSample(page);
  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(nodes(page)).toHaveCount(1);
  const search = page.getByRole('combobox', { name: /search members/i });
  await search.fill('Anand Tiwari');
  await search.press('Enter');
  await expect(node(page, '3')).toBeVisible();
  await expect(node(page, '3')).toHaveClass(/org-node--highlighted/);
  await expect(page.getByRole('listbox')).toHaveCount(0);

  // Highlighted node is brought into the visible chart area (below the toolbar).
  await page.waitForTimeout(700);
  const box = await nodeBox(page, '3');
  const area = (await chart(page).boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  expect(cx).toBeGreaterThan(area.x);
  expect(cx).toBeLessThan(area.x + area.width);
  expect(cy).toBeGreaterThan(area.y);
  expect(cy).toBeLessThan(area.y + area.height);

  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(chart(page).locator('.org-node--highlighted')).toHaveCount(0);
});

test('stored XSS payloads are rendered as text', async ({ page }) => {
  const form = await openAddForm(page);
  await form.getByLabel('Full Name').fill('<img src=x onerror="window.__xss=1">');
  await form.getByLabel('Role / Position').fill('"><script>window.__xss=2</script>');
  await form.getByLabel(/responsibilities/i).fill('<b>bold</b><img src=x onerror="window.__xss=3"><a href="javascript:window.__xss=4">x</a>');
  await form.getByRole('button', { name: /add to chart/i }).click();
  const added = chart(page).locator('.org-node').nth(1);
  await expect(added.locator('.org-node__name')).toHaveText('<img src=x onerror="window.__xss=1">');
  await expect(added.locator('.org-node__details b')).toHaveText('bold');
  await added.locator('.org-node__details a').click({ force: true });
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test('broken avatar URLs fall back to initials', async ({ page }) => {
  await page.route('https://broken.example.com/**', route => route.abort());
  const form = await openAddForm(page);
  await form.getByLabel('Full Name').fill('Broken Image');
  await form.getByLabel('Role / Position').fill('QA');
  await form.getByLabel(/image url/i).fill('https://broken.example.com/me.png');
  await form.getByRole('button', { name: /add to chart/i }).click();
  const img = chart(page).locator('.org-node', { hasText: 'Broken Image' }).locator('img');
  await expect(img).toHaveAttribute('src', /^data:image\/svg\+xml/);
});

test('exports the chart as a CSV that re-imports identically', async ({ page }) => {
  await importSample(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const path = await download.path();
  await page.getByTestId('csv-input').setInputFiles(path);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`Found ${SAMPLE_COUNT} members`);
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
});

test('recovers from corrupted localStorage', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('org_viz_charts_v2', '{oops'));
  await page.reload();
  await expect(node(page, '1')).toContainText('John Doe');
  consoleErrors.length = 0; // the corruption is logged intentionally
});

test('resizing the window keeps the chart sized to its container', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(300);
  const svg = chart(page).locator('svg.svg-chart-container');
  const [containerWidth, svgWidth] = await Promise.all([
    chart(page).evaluate(el => el.getBoundingClientRect().width),
    svg.evaluate(el => el.getBoundingClientRect().width),
  ]);
  expect(Math.abs(containerWidth - svgWidth)).toBeLessThan(2);
});

test('keyboard: modal escape, tooltip on focus', async ({ page }) => {
  await page.getByRole('button', { name: 'New chart' }).focus();
  await expect(page.getByRole('tooltip')).toContainText('New chart');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('top navigation bar holds every control on one row, with no sidebar', async ({ page }) => {
  const bar = page.getByRole('banner');
  await expect(page.locator('aside')).toHaveCount(0);
  const barBox = (await bar.boundingBox())!;
  expect(barBox.x).toBe(0);
  expect(barBox.y).toBe(0);
  expect(barBox.height).toBeLessThan(80); // a single, compact row at 1440px
  // Nothing overflows horizontally.
  expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);

  const controls = [
    'New chart', 'Rename chart', 'Delete chart', 'Expand all', 'Collapse all', 'Fit to screen', 'Full screen',
    'Top', 'Left', 'Right', 'Bottom', 'Export CSV', 'Save changes', 'Dark', 'Light', 'Add Member',
  ];
  for (const name of controls) {
    const box = (await bar.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(box.y + box.height, name).toBeLessThanOrEqual(barBox.y + barBox.height);
  }
  await expect(bar.getByLabel('Import CSV')).toBeAttached();
  await expect(bar.getByRole('combobox', { name: /search members/i })).toBeVisible();

  // The chart fills everything below the bar.
  const area = (await chart(page).boundingBox())!;
  expect(Math.abs(area.y - (barBox.y + barBox.height))).toBeLessThan(2);
  expect(area.width).toBeGreaterThan(1430);
});

test('renames the chart and keeps the name after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Rename chart' }).click();
  await page.getByRole('textbox', { name: 'Rename Chart' }).fill('Platform Team');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const picker = page.getByRole('combobox', { name: 'Select Active Chart' });
  await expect(picker).toContainText('Platform Team');
  await page.reload();
  await expect(picker).toContainText('Platform Team');
});

test('fits a saved chart into the view when it is loaded', async ({ page }) => {
  // A lone card is centred at its natural size, not blown up to fill the window.
  const card = page.locator('[data-node-id="1"]');
  await expect.poll(async () => Math.round((await card.boundingBox())?.width ?? 0)).toBe(300);

  await page.getByTestId('csv-input').setInputFiles('actual.csv');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.reload();
  const cards = page.locator('.org-node');
  await expect(cards).toHaveCount(48);
  await expect
    .poll(async () => {
      const area = (await chart(page).boundingBox())!;
      const boxes = await cards.evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON() as DOMRect));
      return boxes.filter(b => b.left < area.x || b.right > area.x + area.width || b.top < area.y || b.bottom > area.y + area.height).length;
    })
    .toBe(0);
});

test('uploads an image, shows it on the card and keeps it after a reload', async ({ page }) => {
  const photo = await page.screenshot(); // any real, large PNG
  await page.getByRole('button', { name: 'Edit John Doe' }).click();
  const form = page.getByTestId('edit-member-form');
  await form.getByLabel('Upload image').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: photo });
  await expect(form.getByAltText('Uploaded image preview')).toBeVisible();
  await form.getByRole('button', { name: 'Update Member' }).click();

  await page.reload();
  const avatar = page.locator('[data-node-id="1"] .org-node__avatar');
  await expect(avatar).toHaveAttribute('src', /^data:image\/jpeg/);
  // Shrunk to a thumbnail so it fits in localStorage.
  expect(await avatar.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([128, 128]);
  expect((await avatar.getAttribute('src'))!.length).toBeLessThan(20_000);
});

test('the toolbar is see-through glass with the chart passing underneath', async ({ page }) => {
  const bar = page.getByRole('banner');
  const style = await bar.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backdropFilter]);
  expect(style[0]).toContain('0.45');
  expect(style[1]).toContain('blur');

  // Drag the chart up until the card sits behind the toolbar.
  const card = page.locator('[data-node-id="1"]');
  const box = (await card.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  await page.mouse.move(100, 500);
  await page.mouse.down();
  await page.mouse.move(100, 500 - (box.y - barBox.y), { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(barBox.height);
  // It is painted there, but the toolbar stays on top and takes the clicks.
  const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.topbar'), [box.x + box.width / 2, barBox.height / 2]);
  expect(hit).toBe(true);
});

test('the app icon loads in the top left and clicking it returns to the landing page', async ({ page }) => {
  const link = page.getByRole('banner').getByRole('link', { name: 'Org Chart home' });
  const icon = link.locator('img.brand__mark');
  await expect.poll(() => icon.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  expect((await icon.boundingBox())!.x).toBeLessThan(40);
  await link.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Team structure, clearly visualized.' })).toBeVisible();
});

test('toolbar never overflows at common desktop and tablet widths', async ({ page }) => {
  const bar = page.getByRole('banner');
  // A long name is the worst case for the chart picker.
  await page.getByRole('button', { name: 'Rename chart' }).click();
  await page.getByRole('textbox', { name: 'Rename Chart' }).fill('Global Platform Engineering and Infrastructure Organisation');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  // Both sides of every breakpoint.
  for (const width of [1440, 1421, 1420, 1366, 1280, 1241, 1240, 1024, 1001, 1000, 768, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth), `${width}px`).toBe(true);
  }
});

test('toolbar tooltips appear on hover and stay inside the window', async ({ page }) => {
  await page.getByRole('button', { name: 'Add Member' }).hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText('New members will report to John Doe');
  await page.waitForTimeout(250); // let the entrance animation settle
  const box = (await tip.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  await page.getByRole('button', { name: 'Fit to screen' }).hover();
  await expect(page.getByRole('tooltip')).toContainText('Fit to screen');
});

test('full screen hides the toolbar and the exit button restores it', async ({ page }) => {
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect(page.getByRole('banner')).toBeHidden();
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(page.getByRole('banner')).toBeVisible();
});

/** WCAG contrast ratio between two CSS rgb()/rgba() colours (alpha ignored; backgrounds here are opaque). */
function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const [r, g, bl] = c.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number).map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Flattens a CSS rgb/rgba colour onto an opaque one. */
function over(top: string, bottom: string): string {
  const [r, g, b, a = 1] = top.match(/[\d.]+/g)!.map(Number);
  const under = bottom.match(/[\d.]+/g)!.map(Number);
  return `rgb(${[r, g, b].map((v, i) => Math.round(v * a + under[i] * (1 - a))).join(', ')})`;
}

for (const theme of ['Dark', 'Light'] as const) {
  test(`${theme} theme: chart text, links and expand buttons are clearly visible`, async ({ page }) => {
    await importSample(page);
    await page.getByRole('button', { name: theme, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    await page.waitForTimeout(300);

    const colors = await page.evaluate(() => {
      const css = (el: Element | null, prop: string) => (el ? getComputedStyle(el).getPropertyValue(prop) : '');
      const nodeEl = document.querySelector('.org-node[data-node-id="1"]');
      const btn = document.querySelector('.org-expand-btn');
      const link = document.querySelector('path.link');
      return {
        page: css(document.querySelector('.org-chart-container'), 'background-color'),
        glows: css(document.querySelector('.org-chart-container'), 'background-image'),
        nodeBg: css(nodeEl, 'background-color'),
        sheen: css(nodeEl, 'background-image'),
        name: css(nodeEl?.querySelector('.org-node__name') ?? null, 'color'),
        role: css(nodeEl?.querySelector('.org-node__role') ?? null, 'color'),
        details: css(nodeEl?.querySelector('.org-node__details') ?? null, 'color'),
        border: css(nodeEl, 'border-top-color'),
        link: css(link, 'stroke'),
        btnBg: css(btn, 'background-color'),
        btnText: css(btn, 'color'),
      };
    });

    // Cards are translucent and the canvas has colour glows: check the plain canvas and the centre of every glow,
    // with each stop of the card's sheen on top.
    const rgbaIn = (value: string) => value.match(/rgba?\([^)]*\)/g) ?? [];
    const canvases = [colors.page, ...rgbaIn(colors.glows).filter(c => !/, 0\)$/.test(c)).map(c => over(c, colors.page))];
    expect(canvases.length, 'canvas glows').toBeGreaterThan(1);
    for (const canvas of canvases) {
      const glass = over(colors.nodeBg, canvas);
      for (const card of rgbaIn(colors.sheen).map(stop => over(stop, glass))) {
        expect(contrast(colors.name, card), 'name text').toBeGreaterThanOrEqual(7);
        expect(contrast(colors.role, card), 'role text').toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.details, card), 'details text').toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(colors.link, canvas), 'connector lines (WCAG 1.4.11 non-text)').toBeGreaterThanOrEqual(3);
      expect(contrast(over(colors.border, canvas), canvas), 'node border vs canvas').toBeGreaterThanOrEqual(1.3);
    }
    expect(contrast(colors.btnText, colors.btnBg), 'expand button text').toBeGreaterThanOrEqual(4.5);
    await expect(chart(page).locator('.org-expand-btn').first()).toBeVisible();
  });
}

test('the retired Aura theme falls back to Dark', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('theme', 'aura'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Aura' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a saved light theme is applied before the app script runs (no dark flash)', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('theme', 'light'));
  // Without the bundle there is no React and no effect to set the theme: only the inline bootstrap can.
  await page.route('**/assets/*.js', route => route.abort());
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(chart(page)).toHaveCount(0);
});

test.describe('switching between charts', () => {
  const chartSelect = (page: Page) => page.getByRole('combobox', { name: /select active chart/i });

  test('frames the newly shown chart instead of inheriting the previous pan and zoom', async ({ page }) => {
    await importSample(page);
    await page.getByRole('button', { name: 'Fit to screen' }).click(); // a wide tree, zoomed far out
    await page.waitForTimeout(700);
    await chartSelect(page).selectOption({ label: 'Default Chart' });
    await expect(nodes(page)).toHaveCount(1);

    // One card should fill a good part of the canvas, fully inside it (it was a ~40px speck before).
    const box = await nodeBox(page, '1');
    const area = (await chart(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(250);
    expect(box.x).toBeGreaterThanOrEqual(area.x);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
    expect(box.y).toBeGreaterThanOrEqual(area.y);
    expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
    // (the afterEach hook also fails this test on any console error, e.g. d3's translate(NaN,NaN) on exit)
  });

  test('does not carry collapsed branches over to a chart that reuses the same ids', async ({ page }) => {
    await importSample(page);
    await page.getByRole('button', { name: 'Collapse all' }).click();
    await expect(nodes(page)).toHaveCount(1);

    // Re-import the same file: a second chart whose members have exactly the same ids.
    await importSample(page);
    await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
  });
});

test('the search results close when clicking elsewhere, keeping the query', async ({ page }) => {
  await importSample(page);
  const search = page.getByRole('combobox', { name: /search members/i });
  await search.fill('a');
  await expect(page.getByRole('listbox')).toBeVisible();
  await chart(page).click({ position: { x: 5, y: 5 } });
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(search).toHaveValue('a');

  // Arrow keys + Enter work from the keyboard alone.
  await search.focus();
  await expect(page.getByRole('listbox')).toBeVisible();
  await search.press('ArrowDown');
  await search.press('ArrowDown');
  const active = page.getByRole('listbox').getByRole('option', { selected: true }); // not the chart picker's native <option>
  await expect(active).toHaveCount(1);
  await expect(search).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!);
  await search.press('Enter');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(chart(page).locator('.org-node--highlighted')).toHaveCount(1);
});

test('resizing the window does not rebuild every card in the chart', async ({ page }) => {
  await importSample(page);
  await page.waitForTimeout(600); // let the import's own transitions settle
  await page.evaluate(() => {
    const w = window as unknown as { __cardResets: number };
    w.__cardResets = 0;
    new MutationObserver(records => {
      for (const r of records) if ((r.target as Element).classList?.contains('node-foreign-object-div')) w.__cardResets++;
    }).observe(document.querySelector('.org-chart-container')!, { childList: true, subtree: true });
  });
  for (const width of [1380, 1300, 1200, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
  }
  const container = (await chart(page).boundingBox())!;
  await expect.poll(async () => Number(await chart(page).locator('svg.svg-chart-container').getAttribute('width'))).toBeCloseTo(container.width, 0);
  expect(await page.evaluate(() => (window as unknown as { __cardResets: number }).__cardResets)).toBe(0);
});
