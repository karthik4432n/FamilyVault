import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(path.resolve(process.cwd(), "package.json"));
const { chromium } = require("playwright-core");

const PORT = 3102;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    "Chrome/Chromium executable not found. Set CHROME_PATH to run E2E tests."
  );
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`E2E assertion failed: ${message}`);
  }
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Wait for Next.js production server boot
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function checkOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label}: horizontal overflow (scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth})`
  );
  return metrics;
}

async function main() {
  const chromePath = resolveChromeExecutable();
  const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
  });

  await waitForServer(BASE_URL);

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    // Verify HTTP health and security headers
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert(healthRes.status === 200, "Health endpoint must return 200");
    const healthJson = await healthRes.json();
    assert(healthJson.status === "ok", "Health status must be ok");

    const rootHeadersRes = await fetch(`${BASE_URL}/login`);
    assert(
      Boolean(rootHeadersRes.headers.get("content-security-policy")),
      "Content-Security-Policy header must be set"
    );
    assert(
      rootHeadersRes.headers.get("x-content-type-options") === "nosniff",
      "X-Content-Type-Options must be nosniff"
    );
    assert(
      rootHeadersRes.headers.get("x-frame-options") === "SAMEORIGIN",
      "X-Frame-Options must be SAMEORIGIN"
    );

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. Desktop Individual Homepage & Account Isolation
    await page.goto(`${BASE_URL}/?view=individual`, { waitUntil: "networkidle" });
    await page.getByText("Welcome back, Dad").waitFor();
    await checkOverflow(page, "Desktop Individual Home");

    await page
      .getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).waitFor();
    await page.keyboard.press("Escape");

    // 2. Desktop Common Family Homepage -> Member Shortcut Navigation
    await page.goto(`${BASE_URL}/?view=family`, { waitUntil: "networkidle" });
    await page.getByText("Welcome to Our Family Vault").waitFor();
    await checkOverflow(page, "Desktop Family Home");

    await page.getByRole("link", { name: /mom/i }).first().click();
    await page.waitForURL(/\/documents\?member=/);
    await page.getByText("Mom Health Insurance Card").waitFor();
    assert(
      (await page.getByText("Dad Passport Renewal 2026").count()) === 0,
      "Clicking Mom shortcut must pre-filter to Mom's documents"
    );

    // Clear member filter via "All Family"
    await page.getByRole("button", { name: "All Family" }).click();
    await page.getByText("Dad Passport Renewal 2026").waitFor();

    // Search by original filename, then member name, then reset
    const searchInput = page.getByLabel("Search documents");
    await searchInput.fill("Car_Registration_RC");
    await page.getByText("Family Car Registration").waitFor();
    assert(
      (await page.getByText("Karthik Degree Transcript").count()) === 0,
      "Filename search must filter results"
    );
    await searchInput.fill("Karthik");
    await page.getByText("Karthik Degree Transcript").waitFor();
    await searchInput.fill("");

    // Verify Common Family Account has Rename but NO Delete
    await page
      .getByRole("button", {
        name: /more options for dad passport renewal 2026/i,
      })
      .click();
    await page.getByRole("menuitem", { name: "Rename" }).waitFor();
    assert(
      (await page.getByRole("menuitem", { name: "Delete" }).count()) === 0,
      "Common family account must not show Delete"
    );
    await page.keyboard.press("Escape");

    // 3. Upload, Profile, Login, and Setup pages
    await page.goto(`${BASE_URL}/upload?view=family`, { waitUntil: "networkidle" });
    await page.getByText("Upload a Document").waitFor();
    await checkOverflow(page, "Desktop Upload");

    await page.goto(`${BASE_URL}/profile?view=family`, { waitUntil: "networkidle" });
    await page.getByText("Account Profile").waitFor();
    await page.getByText(/delete documents \(protected for family safety\)/i).waitFor();
    await checkOverflow(page, "Desktop Profile");

    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.getByText("Sign in to FamilyVault").waitFor();
    await checkOverflow(page, "Desktop Login");

    await page.goto(`${BASE_URL}/setup`, { waitUntil: "networkidle" });
    await page.getByText("Supabase Setup Required").waitFor();
    await checkOverflow(page, "Desktop Setup");

    // 4. Tablet (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    for (const route of [
      "/?view=family",
      "/documents?view=family",
      "/upload?view=family",
      "/profile?view=family",
      "/login",
    ]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await checkOverflow(page, `Tablet ${route}`);
    }

    // 5. Mobile (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of [
      "/?view=individual",
      "/?view=family",
      "/documents?view=family",
      "/upload?view=family",
      "/profile?view=family",
      "/login",
    ]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await checkOverflow(page, `Mobile ${route}`);
    }

    // Confirm mobile bottom nav appears on authenticated shell
    await page.goto(`${BASE_URL}/?view=family`, { waitUntil: "networkidle" });
    await page.getByRole("navigation", { name: "Mobile navigation" }).waitFor();

    assert(
      consoleErrors.length === 0,
      `Console errors: ${consoleErrors.join(" | ")}`
    );
    assert(
      pageErrors.length === 0,
      `Page errors: ${pageErrors.join(" | ")}`
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          checkedViewports: ["1440x900", "768x1024", "390x844"],
          consoleErrorsCount: 0,
          pageErrorsCount: 0,
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
