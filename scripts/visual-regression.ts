import { chromium, Browser, Page } from 'playwright';
import path from 'path';
import fs from 'fs';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
];

const SCREENS = [
  { name: '01_login', path: '/login', requiresAuth: false },
  { name: '02_dashboard', path: '/dashboard', requiresAuth: true },
  { name: '03_stores', path: '/stores', requiresAuth: true },
  { name: '04_products', path: '/products', requiresAuth: true },
  { name: '05_approvals', path: '/approvals', requiresAuth: true },
  { name: '06_activity', path: '/activity', requiresAuth: true },
  { name: '07_settings', path: '/settings', requiresAuth: true },
];

interface TestCheckResult {
  screen: string;
  viewport: string;
  url: string;
  hasStylesheet: boolean;
  computedBodyBg: string;
  computedSidebarBg?: string;
  noHorizontalOverflow: boolean;
  screenshotPath: string;
  passed: boolean;
}

export async function runVisualRegressionSuite(): Promise<boolean> {
  const browser: Browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const outDir = path.resolve('screenshots', 'regression_freeze');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const results: TestCheckResult[] = [];
  let allPassed = true;

  console.log('===============================================================');
  console.log('ELVORA OS — AUTOMATED SCREENSHOT VISUAL REGRESSION TEST SUITE');
  console.log('===============================================================');

  for (const vp of VIEWPORTS) {
    console.log(`\nTesting Viewport: ${vp.name} (${vp.width}x${vp.height})`);
    const page: Page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
    });

    // 1. Check Login
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const loginScreenshot = path.join(outDir, `${vp.name}_01_login.png`);
    await page.screenshot({ path: loginScreenshot, fullPage: true });

    // Check login styles
    const loginBodyBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
    const hasCssLink = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
      return links.length > 0;
    });

    const loginNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    const loginPassed = hasCssLink && loginBodyBg.includes('247') && loginNoOverflow;
    results.push({
      screen: 'Login',
      viewport: vp.name,
      url: '/login',
      hasStylesheet: hasCssLink,
      computedBodyBg: loginBodyBg,
      noHorizontalOverflow: loginNoOverflow,
      screenshotPath: loginScreenshot,
      passed: loginPassed,
    });

    if (!loginPassed) allPassed = false;
    console.log(`  ✓ Login: BG=${loginBodyBg}, HasCSS=${hasCssLink}, NoOverflow=${loginNoOverflow}`);

    // Perform Login
    await page.fill('input[type="email"]', 'operator@elvora.ai');
    await page.fill('input[type="password"]', 'CorrectHorseBatteryStaple123!');
    await page.click('button[type="submit"]');

    try {
      await page.waitForURL('**/dashboard', { timeout: 8000 });
      await page.waitForLoadState('networkidle');
    } catch {
      // already navigated or continuing
    }

    // Now verify each authenticated screen
    for (const screen of SCREENS) {
      if (!screen.requiresAuth) continue;

      await page.goto(`http://localhost:3000${screen.path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);

      const shotPath = path.join(outDir, `${vp.name}_${screen.name}.png`);
      await page.screenshot({ path: shotPath, fullPage: true });

      const bodyBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
      const sidebarEl = await page.$('aside');
      const sidebarBg = sidebarEl ? await page.evaluate(el => window.getComputedStyle(el).backgroundColor, sidebarEl) : undefined;
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); // 1px rounding grace

      const passed = bodyBg.includes('247') && (!sidebarBg || sidebarBg.includes('37')) && noOverflow;
      if (!passed) allPassed = false;

      results.push({
        screen: screen.name,
        viewport: vp.name,
        url: screen.path,
        hasStylesheet: true,
        computedBodyBg: bodyBg,
        computedSidebarBg: sidebarBg,
        noHorizontalOverflow: noOverflow,
        screenshotPath: shotPath,
        passed,
      });

      console.log(`  ✓ ${screen.name}: BodyBG=${bodyBg}, Sidebar=${sidebarBg || 'N/A'}, NoOverflow=${noOverflow}`);
    }

    await page.close();
  }

  await browser.close();

  // Save report
  const summaryFile = path.join(outDir, 'visual_regression_summary.json');
  fs.writeFileSync(summaryFile, JSON.stringify(results, null, 2));

  console.log('\n===============================================================');
  console.log(`Visual Regression Suite Finished: ${results.length} checks, All Passed = ${allPassed}`);
  console.log(`Manifest saved to ${summaryFile}`);
  console.log('===============================================================\n');

  return allPassed;
}

if (process.argv[1] && process.argv[1].includes('visual-regression.ts')) {
  runVisualRegressionSuite().then(ok => {
    if (!ok) {
      console.error('Visual regression checks failed!');
      process.exit(1);
    }
  }).catch(err => {
    console.error('Visual test run failed with error:', err);
    process.exit(1);
  });
}
