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
  await expect(page).toHaveTitle('Org Chart Builder');
  await expect(nodes(page)).toHaveCount(1);
  await expect(node(page, '1')).toContainText('John Doe');
  // Default avatar is a self-contained initials SVG, not a network image.
  await expect(node(page, '1').locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
});

test('imports the sample CSV and draws every member as a connected tree', async ({ page }) => {
  await importSample(page);
  // d3-org-chart draws one link per non-root node.
  await expect(chart(page).locator('path.link')).toHaveCount(SAMPLE_COUNT - 1);
  await expect(page.getByRole('combobox', { name: /select active chart/i })).toHaveValue(/.+/);
  // Persisted across reloads.
  await page.reload();
  await expect(nodes(page)).toHaveCount(SAMPLE_COUNT);
});

test('adds members, places children below their manager, and supports deep trees', async ({ page }) => {
  const form = page.getByTestId('add-member-form');
  for (const [name, role] of [['Grace Hopper', 'CTO'], ['Alan Turing', 'Engineer']]) {
    await form.getByLabel('Full Name').fill(name);
    await form.getByLabel('Role / Position').fill(role);
    if (name === 'Alan Turing') {
      await form.getByLabel('Reports to').selectOption({ label: 'Grace Hopper (CTO)' });
    }
    await form.getByRole('button', { name: /add to chart/i }).click();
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
  await expect(page.getByTestId('add-member-form').getByLabel('Reports to')).toHaveValue('2');
});

test('edit and delete buttons inside nodes work and do not toggle the node', async ({ page }) => {
  await importSample(page);
  await page.getByRole('combobox', { name: /search members/i }).fill('Ajitprasad');
  await page.getByRole('listbox').getByRole('option', { name: /Ajitprasad Dixit/ }).click();
  await page.waitForTimeout(600);

  await node(page, '2').locator('[data-action="edit"]').click();
  const edit = page.getByTestId('edit-member-form');
  await expect(edit.getByLabel('Full Name')).toHaveValue('Ajitprasad Dixit');
  await edit.getByLabel('Role / Position').fill('VP Engineering');
  await edit.getByRole('button', { name: /update member/i }).click();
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

  await page.getByRole('button', { name: 'left', exact: true }).click();
  const left = await verticalSpread();
  expect(left.dx).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'bottom', exact: true }).click();
  const bottom = await verticalSpread();
  expect(bottom.dy).toBeLessThan(0);

  await page.getByRole('button', { name: 'right', exact: true }).click();
  const right = await verticalSpread();
  expect(right.dx).toBeLessThan(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'right', exact: true })).toHaveAttribute('aria-pressed', 'true');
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

  // Highlighted node is brought into the viewport.
  await page.waitForTimeout(700);
  const box = await nodeBox(page, '3');
  const viewport = page.viewportSize()!;
  expect(box.x + box.width / 2).toBeGreaterThan(350);
  expect(box.x + box.width / 2).toBeLessThan(viewport.width);
  expect(box.y + box.height / 2).toBeGreaterThan(0);
  expect(box.y + box.height / 2).toBeLessThan(viewport.height);

  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(chart(page).locator('.org-node--highlighted')).toHaveCount(0);
});

test('stored XSS payloads are rendered as text', async ({ page }) => {
  const form = page.getByTestId('add-member-form');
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
  const form = page.getByTestId('add-member-form');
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
  await expect(page.getByRole('tooltip')).toContainText('New Chart');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
        nodeBg: css(nodeEl, 'background-color'),
        name: css(nodeEl?.querySelector('.org-node__name') ?? null, 'color'),
        role: css(nodeEl?.querySelector('.org-node__role') ?? null, 'color'),
        details: css(nodeEl?.querySelector('.org-node__details') ?? null, 'color'),
        border: css(nodeEl, 'border-top-color'),
        link: css(link, 'stroke'),
        btnBg: css(btn, 'background-color'),
        btnText: css(btn, 'color'),
      };
    });

    expect(contrast(colors.name, colors.nodeBg), 'name text').toBeGreaterThanOrEqual(7);
    expect(contrast(colors.role, colors.nodeBg), 'role text').toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.details, colors.nodeBg), 'details text').toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.btnText, colors.btnBg), 'expand button text').toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.link, colors.page), 'connector lines (WCAG 1.4.11 non-text)').toBeGreaterThanOrEqual(3);
    expect(contrast(colors.border, colors.page), 'node border vs canvas').toBeGreaterThanOrEqual(1.3);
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
