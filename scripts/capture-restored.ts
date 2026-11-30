import { chromium } from 'playwright';
import path from 'path';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 }
];

async function captureRestored() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true
  });

  const outDir = path.resolve('screenshots');

  for (const vp of VIEWPORTS) {
    console.log(`\n=== Verifying & Capturing Viewport: ${vp.name} (${vp.width}x${vp.height}) ===`);
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });

    // Check Login
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const loginImg = path.join(outDir, `restored_${vp.name}_login.png`);
    await page.screenshot({ path: loginImg, fullPage: true });
    console.log(`Captured ${loginImg}`);

    // Perform Login
    await page.fill('input[type="email"]', 'operator@elvora.ai');
    await page.fill('input[type="password"]', 'CorrectHorseBatteryStaple123!');
    await page.click('button[type="submit"]');

    try {
      await page.waitForURL('**/dashboard', { timeout: 10000 });
      await page.waitForLoadState('networkidle');
    } catch (e) {
      console.log('Redirect check:', page.url());
    }

    // Capture Dashboard
    await page.goto('http://localhost:3000/dashboard', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const dashImg = path.join(outDir, `restored_${vp.name}_dashboard.png`);
    await page.screenshot({ path: dashImg, fullPage: true });
    console.log(`Captured ${dashImg}`);

    // Verify computed background color and sidebar color in browser DOM
    const bodyBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
    const sidebarEl = await page.$('aside');
    const sidebarBg = sidebarEl ? await page.evaluate(el => window.getComputedStyle(el).backgroundColor, sidebarEl) : null;
    console.log(`[${vp.name}] Computed Body BG:`, bodyBg, 'Sidebar BG:', sidebarBg);

    await page.close();
  }

  await browser.close();
  console.log('\nAll restored verification screenshots captured cleanly!');
}

captureRestored().catch(console.error);
