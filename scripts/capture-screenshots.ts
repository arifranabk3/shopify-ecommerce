import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'laptop-1024', width: 1024, height: 768 },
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

async function capture() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true
  });
  const outDir = path.resolve('screenshots');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const consoleLogs: string[] = [];

  for (const vp of VIEWPORTS) {
    console.log(`\n=== Capturing Viewport: ${vp.name} (${vp.width}x${vp.height}) ===`);
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height }
    });
    const page = await context.newPage();

    page.on('console', msg => {
      const entry = `[${vp.name}][${msg.type()}] ${msg.text()}`;
      consoleLogs.push(entry);
    });

    // 1. Visit Login & Perform Login to get valid auth state
    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    
    // Save login screen screenshot for this viewport
    await page.screenshot({
      path: path.join(outDir, `${vp.name}_01_login.png`),
      fullPage: true
    });
    console.log(`Captured ${vp.name}_01_login.png`);

    // Perform login
    await page.fill('input[type="email"]', 'operator@elvora.ai');
    await page.fill('input[type="password"]', 'CorrectHorseBatteryStaple123!');
    await page.click('button[type="submit"]');

    // Wait for redirect to dashboard
    try {
      await page.waitForURL('**/dashboard', { timeout: 15000 });
      await page.waitForLoadState('networkidle');
      console.log('Successfully logged in! Current URL:', page.url());
    } catch (e) {
      console.log('Login auto-redirect wait completed/timed out, checking current url:', page.url());
    }

    // Now capture each authenticated screen
    for (const screen of SCREENS) {
      if (!screen.requiresAuth) continue;
      
      console.log(`Navigating to ${screen.path} (${screen.name})...`);
      await page.goto(`http://localhost:3000${screen.path}`, { waitUntil: 'networkidle' });
      // Short grace period for UI settle/animations
      await page.waitForTimeout(1000);

      const filePath = path.join(outDir, `${vp.name}_${screen.name}.png`);
      await page.screenshot({ path: filePath, fullPage: true });
      console.log(`Captured ${filePath}`);
    }

    await context.close();
  }

  await browser.close();

  fs.writeFileSync(
    path.join(outDir, 'browser_console_report.log'),
    consoleLogs.join('\n')
  );
  console.log('\nAll captures completed. Console logs written to screenshots/browser_console_report.log');
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
