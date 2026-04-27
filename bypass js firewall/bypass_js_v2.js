#!/usr/bin/env node

/**
 * Nyx Bypass CLI – Universal Evasion with User-Agent Rotation
 * Modes: V1 (cloudscraper) | V2 (Puppeteer-Stealth) | V3 (optional TLS spoof + proxy)
 * Usage: node bypass.js <target_url> [user_agents.txt] [proxies.txt]
 * Dependencies: npm install cloudscraper puppeteer-extra puppeteer-extra-plugin-stealth chalk prompt-sync
 * Optional for V3: npm install tls-client uuid
 */

const cloudscraper = require('cloudscraper');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const chalk = require('chalk');
const prompt = require('prompt-sync')();
const fs = require('fs');

puppeteer.use(StealthPlugin());

// ---------- User-Agent Rotation ----------
let userAgents = [];

function loadUserAgents(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length > 0) {
    userAgents = lines;
    console.log(chalk.cyan(`Loaded ${userAgents.length} user agents from ${filePath}`));
  }
}

function getRandomUA() {
  if (userAgents.length === 0) {
    // Default fallback
    return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  }
  return userAgents[Math.floor(Math.random() * userAgents.length)];
}

// ---------- Proxy Support (optional) ----------
let proxyList = [];
function loadProxies(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
  proxyList = lines;
  console.log(chalk.cyan(`Loaded ${proxyList.length} proxies from ${filePath}`));
}
function getRandomProxy() {
  if (!proxyList.length) return null;
  return proxyList[Math.floor(Math.random() * proxyList.length)];
}

// ---------- Stealth Page Setup ----------
async function setupStealthPage(page) {
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
  });
}

// ---------- V1: cloudscraper ----------
async function bypassV1(targetUrl, proxy) {
  const ua = getRandomUA();
  const options = {
    headers: {
      'User-Agent': ua,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
    },
    cloudflareMaxTimeout: 45000,
    challengesToSolve: 3,
    followAllRedirects: true,
  };
  if (proxy) {
    options.proxy = proxy;
  }
  return cloudscraper.get(targetUrl, options);
}

// ---------- V2: Headless Browser ----------
async function bypassV2(targetUrl, proxy) {
  let browser;
  try {
    const args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-infobars',
      '--disable-blink-features=AutomationControlled',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process',
      '--ignore-certificate-errors',
    ];
    if (proxy) {
      args.push(`--proxy-server=${proxy}`);
    }
    browser = await puppeteer.launch({
      headless: 'new',
      args,
      ignoreDefaultArgs: ['--enable-automation'],
    });
    const page = await browser.newPage();
    await setupStealthPage(page);
    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent(getRandomUA());
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (['image', 'stylesheet', 'font', 'media'].includes(req.resourceType())) {
        req.abort();
      } else {
        req.continue();
      }
    });
    await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction(() => {
      return !document.querySelector('#challenge-form, #cf-challenge, div[class*="turnstile"]');
    }, { timeout: 30000 }).catch(() => {});
    const content = await page.content();
    await browser.close();
    return content;
  } catch (err) {
    if (browser) await browser.close();
    throw err;
  }
}

// ---------- V3: TLS Spoof (Optional) ----------
let tlsClient = null;
let uuid = null;
try {
  tlsClient = require('tls-client');
  uuid = require('uuid');
} catch (e) {
  console.log(chalk.yellow('TLS-Client module not found. V3 will be disabled. To enable, run: npm install tls-client uuid'));
}

async function bypassV3(targetUrl, proxy) {
  if (!tlsClient) throw new Error('tls-client not installed');
  const sessionId = uuid.v4();
  const ua = getRandomUA();
  const headers = {
    'User-Agent': ua,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
    'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1',
  };
  const requestOpts = {
    tlsClientIdentifier: 'chrome_124',
    followRedirects: true,
    timeout: 30000,
    method: 'GET',
    url: targetUrl,
    headers,
    sessionId,
    proxyUrl: proxy || undefined,
    withRandomTLSExtensionOrder: true,
    forceHttp1: false,
  };
  const resp = await tlsClient(requestOpts);
  if (resp.status === 200 && resp.body && resp.body.length > 100) {
    return { body: resp.body, status: resp.status, proxyUsed: proxy };
  }
  // Fallback chain
  console.log(chalk.yellow(`V3 TLS blocked (${resp.status}), falling back to V1...`));
  const v1Body = await bypassV1(targetUrl, proxy);
  return { body: v1Body, status: 200, proxyUsed: proxy, fallback: 'V1' };
}

// ---------- Main Loop ----------
async function runLoop(bypassFn, versionTag, targetUrl, proxy) {
  while (true) {
    const startTime = Date.now();
    try {
      let result;
      if (versionTag === 'V3') {
        result = await bypassFn(targetUrl, proxy);
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        const proxyInfo = result.proxyUsed ? `| Proxy: ${result.proxyUsed}` : '';
        const fallbackInfo = result.fallback ? `| Fallback: ${result.fallback}` : '';
        console.log(
          chalk.green(`✔ BYPASS SUCCESS [${versionTag}] | Status: ${result.status} | Size: ${result.body.length} | Time: ${elapsed}s ${proxyInfo} ${fallbackInfo}`)
        );
      } else {
        const content = await bypassFn(targetUrl, proxy);
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        if (content && typeof content === 'string' && content.length > 100) {
          console.log(
            chalk.green(`✔ BYPASS SUCCESS [${versionTag}] | Length: ${content.length} | Time: ${elapsed}s`)
          );
        } else {
          console.log(chalk.red(`✘ BYPASS FAILED [${versionTag}] | Empty response | Time: ${elapsed}s`));
        }
      }
    } catch (err) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(
        chalk.red(`✘ BYPASS FAILED [${versionTag}] | Error: ${err.message.slice(0, 80)} | Time: ${elapsed}s`)
      );
    }
    await new Promise(r => setTimeout(r, 1000));
  }
}

// ---------- CLI Entry ----------
(async () => {
  const target = process.argv[2];
  if (!target) {
    console.log(chalk.red('Usage: node bypass.js <target_url> [user_agents.txt] [proxies.txt]'));
    process.exit(1);
  }

  const uaFile = process.argv[3] || 'user-agent.txt';
  const proxyFile = process.argv[4];

  loadUserAgents(uaFile);
  if (proxyFile) loadProxies(proxyFile);

  console.log(chalk.cyan(`\n⚡ Nyx Bypass Engine – Full Spectrum ⚡`));
  console.log(chalk.white(`Target: ${target}\n`));
  console.log('Select bypass mode:');
  console.log('  [1] V1 – cloudscraper (fast, cookie/challenge)');
  console.log('  [2] V2 – Puppeteer-Stealth (browser simulation)');
  if (tlsClient) {
    console.log('  [3] V3 – TLS spoof + hybrid fallback');
  } else {
    console.log('  [3] V3 – DISABLED (install tls-client)');
  }
  const version = prompt('Choice (1/2/3): ');

  let bypassFn;
  let versionTag;
  if (version === '2') {
    bypassFn = bypassV2;
    versionTag = 'V2';
  } else if (version === '3') {
    if (!tlsClient) {
      console.log(chalk.red('V3 unavailable. Exiting.'));
      process.exit(1);
    }
    bypassFn = bypassV3;
    versionTag = 'V3';
  } else {
    bypassFn = bypassV1;
    versionTag = 'V1';
  }

  const proxy = getRandomProxy(); // static for the session; rotates each run if you restart script
  console.log(chalk.yellow(`\nStarting non-stop bypass loop (${versionTag})`));
  if (proxy) console.log(chalk.yellow(`Using proxy: ${proxy}`));
  console.log('');
  runLoop(bypassFn, versionTag, target, proxy);
})();