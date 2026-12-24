import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Real pointer capture, double clicks, focus and Save As against the shipped bundle.
export async function verifyDirect(url, chrome, playwright) {
  const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 850 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const node = (id) => page.locator('[data-node-id="' + id + '"]');
    const drag = async (target, x, y) => {
      const r = await target.boundingBox();
      const a = r.x + r.width / 2,
        b = r.y + r.height / 2;
      await page.mouse.move(a, b);
      await page.mouse.down();
      await page.mouse.move(a + x, b + y, { steps: 5 });
      await page.mouse.up();
    };
    const waitFor = (selector, attr, value) =>
      page.waitForFunction(
        ([s, k, v]) => document.querySelector(s)?.getAttribute(k) === v,
        [selector, attr, value],
      );
    await button('编辑节点').click();
    const contents = async (selector = '.node-canvas image') =>
      page
        .locator(selector)
        .evaluate(async (element) =>
          (await fetch(element.getAttribute('href') || element.src)).text(),
        );
    const initial = await contents();
    await button('插入节点').click();
    await page.getByLabel('新节点标题').fill('整合');
    await page.getByLabel('插入位置').selectOption('out');
    await page.getByLabel('样式来源').selectOption('decoder');
    await button('预览插入').click();
    await button('应用插入').click();
    await node('step-1').waitFor();
    assert.ok((await contents()).includes('>整合</text>'));
    await button('撤销').click();
    assert.equal(await contents(), initial);
    await button('美化预览').click();
    await button('夜蓝').click();
    const night = await contents('img.node-canvas');
    assert.ok(night.includes('#101B30') && night.includes('#73E2C4'));
    await button('查看美化前').click();
    assert.equal(await contents('img.node-canvas'), initial);
    assert.ok(await button('应用美化').isDisabled());
    await button('查看效果').click();
    assert.equal(await contents('img.node-canvas'), night);
    if (process.env.DSH_STYLE_SCREENSHOT)
      await page.locator('.dsh-edge-editor').screenshot({ path: process.env.DSH_STYLE_SCREENSHOT });
    await button('应用美化').click();
    assert.equal(await contents(), night);
    await button('另存 SVG').click();
    await page.getByRole('status').filter({ hasText: '副本已保存' }).waitFor();
    assert.equal(await page.evaluate(() => window.previewTest.saved), night);
    await button('撤销').click();
    assert.equal(await contents(), initial);
    await button('重做').click();
    assert.equal(await contents(), night);
    await button('撤销').click();
    await node('cross').click();
    await button('美化预览').click();
    await button('松石').click();
    await page.getByLabel('仅选中节点').check();
    const one = await contents('img.node-canvas');
    assert.ok(one.includes('#086B5C') && !one.includes('#F6F7F1'));
    await button('取消').click();
    assert.equal(await contents(), initial);
    await node('context').dblclick();
    const title = page.getByLabel('节点标题');
    assert.equal(await title.evaluate((e) => e === document.activeElement), true);
    await title.fill('待修改的文字');
    await node('cross').click();
    assert.equal(await title.inputValue(), '待修改的文字');
    await title.press('Escape');
    assert.equal(await title.inputValue(), '上下文表示');
    await title.fill('上下文 & 输出');
    await title.press('Enter');
    await waitFor('[data-node-id="context"]', 'aria-label', '上下文 & 输出 · context');
    await page.getByLabel('节点填色').fill('#ffffff');
    await page.getByRole('status').filter({ hasText: '对比度' }).waitFor();
    await button('美化预览').click();
    await page.getByLabel('仅选中节点').check();
    await page.getByRole('status').filter({ hasText: '改善 1 处' }).waitFor();
    await button('应用美化').click();
    await button('撤销').click();
    await button('撤销').click();
    await page.getByLabel('节点填色').fill('#14796a');
    await button('另存 SVG').click();
    await page.waitForFunction(() => window.previewTest.saved?.includes('#14796a'));
    await drag(node('context'), 10, 12);
    await waitFor('[data-node-id="context"]', 'x', '446');
    await drag(page.locator('[data-resize]'), 10, 10);
    await waitFor('[data-node-id="context"]', 'width', '146');
    await button('撤销').click();
    await waitFor('[data-node-id="context"]', 'width', '136');
    await button('重做').click();
    await waitFor('[data-node-id="context"]', 'width', '146');
    await drag(node('context'), -135, 0);
    await page.getByRole('status').filter({ hasText: '重叠' }).waitFor();
    assert.equal(await node('context').getAttribute('x'), '446');
    await button('另存 SVG').click();
    await page.getByRole('status').filter({ hasText: '副本已保存' }).waitFor();
    const report = await page.evaluate(async () => {
      const raw = await (
        await fetch(document.querySelector('svg image').getAttribute('href'))
      ).text();
      return [
        raw === window.previewTest.saved,
        raw.includes('上下文 &amp; 输出'),
        raw.includes('#14796a'),
        window.previewTest.draft,
      ];
    });
    assert.deepEqual(report, [true, true, true, '保留这段草稿 🖋 ']);
    if (process.env.DSH_SCREENSHOT)
      await page.locator('.dsh-edge-editor').screenshot({ path: process.env.DSH_SCREENSHOT });
    await page.evaluate(() => window.previewTest.showArtwork());
    await button('编辑节点').click();
    await page.locator('.node-canvas[aria-busy="false"]').waitFor();
    await button('插入节点').click();
    await page.getByLabel('新节点标题').fill('质检');
    await button('预览插入').click();
    await button('应用插入').click();
    await node('step-1').waitFor();
    await button('撤销').click();
    await drag(node('node-in-a'), 8, 0);
    await waitFor('[data-node-id="node-in-a"]', 'x', '18');
    await page.getByRole('button', { name: '撤销', exact: true, disabled: false }).waitFor();
    assert.equal(
      await page.evaluate(
        () => document.activeElement.getAttribute('data-node-id') || document.activeElement.tagName,
      ),
      'node-in-a',
    );
    await page.keyboard.press('Shift+ArrowRight');
    await waitFor('[data-node-id="node-in-a"]', 'x', '28');
    await page.locator('.node-canvas[aria-busy="false"]').waitFor();
    await page.keyboard.press('Control+z');
    await waitFor('[data-node-id="node-in-a"]', 'x', '18');
    await button('返回点选').click();
    await button('放弃并返回').click();
    await waitFor('[data-node-id="node-in-a"]', 'x', '10');
    await page.evaluate(() => window.previewTest.showReview());
    await button('编辑节点').click();
    await node('node-review').waitFor();
    const problem = await contents();
    await button('视觉检查').click();
    assert.equal(await page.locator('.visual-findings button').count(), 3);
    await page.getByRole('button', { name: /文字对比度/ }).click();
    await button('修复选中项').click();
    await page.getByRole('status').filter({ hasText: '剩余 2 处' }).waitFor();
    await button('返回调整').click();
    await button('一键修复').click();
    await page.getByRole('status').filter({ hasText: '剩余 0 处' }).waitFor();
    const fixed = await contents();
    await button('查看修改前').click();
    assert.equal(await contents(), problem);
    await button('查看效果').click();
    await button('应用修复').click();
    await waitFor('[data-node-id="node-review"]', 'y', '183');
    assert.equal(await contents(), fixed);
    await button('另存 SVG').click();
    await page.getByRole('status').filter({ hasText: '副本已保存' }).waitFor();
    assert.equal(await page.evaluate(() => window.previewTest.saved), fixed);
    await button('撤销').click();
    assert.equal(await contents(), problem);
    const target = node('node-review'),
      r = await target.boundingBox();
    const unit = r.width / 146;
    await page.mouse.move(r.x + 20, r.y + 20);
    await page.mouse.down();
    await page.mouse.move(r.x + 20, r.y + 20 - unit * 2, { steps: 3 });
    const guide = page.locator('[data-guide="align"]').first();
    await guide.waitFor({ state: 'attached' });
    assert.ok(
      await guide.evaluate((e) => e.getTotalLength() > 0 && getComputedStyle(e).stroke !== 'none'),
    );
    await page.mouse.up();
    await waitFor('[data-node-id="node-review"]', 'y', '183');
    await page.keyboard.down('Alt');
    await drag(target, 0, unit * 3);
    await page.keyboard.up('Alt');
    await waitFor('[data-node-id="node-review"]', 'y', '186');
    await page.setViewportSize({ width: 820, height: 770 });
    await button('视觉检查').click();
    await page.getByRole('button', { name: /文字对比度/ }).click();
    if (process.env.DSH_REVIEW_SCREENSHOT)
      await page
        .locator('.dsh-edge-editor')
        .screenshot({ path: process.env.DSH_REVIEW_SCREENSHOT });
    assert.deepEqual(errors, []);
    console.log(
      'Native and artwork pointer editing, history, save, discard and draft preservation passed.',
    );
  } finally {
    await browser.close();
  }
}
