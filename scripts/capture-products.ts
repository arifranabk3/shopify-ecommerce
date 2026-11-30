import { chromium } from 'playwright';
import path from 'path';

async function captureSingle() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true
  });
  
  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900 },
    { name: 'mobile-390', width: 390, height: 844 }
  ];

  for (const vp of viewports) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await page.goto('http://localhost:3000/products', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const file = path.resolve('screenshots', `${vp.name}_04_products.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`Saved ${file}`);
    await page.close();
  }

  await browser.close();
  console.log('Product screenshots captured successfully!');
}

captureSingle().catch(console.error);
