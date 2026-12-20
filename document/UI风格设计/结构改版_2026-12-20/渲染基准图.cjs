const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

function findBrowser() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [
    path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

// 渲染本目录下全部基准图：1280×720 画布，2 倍导出（2560×1440）
const targets = [
  ["基准图A_整备界面.html", "基准图A_整备界面.png"],
  ["基准图B_进入秘境.html", "基准图B_进入秘境.png"],
];

async function main() {
  const folder = __dirname;
  const executablePath = findBrowser();
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    for (const [source, output] of targets) {
      const inFile = path.join(folder, source);
      if (!fs.existsSync(inFile)) continue;
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
      await page.goto(pathToFileURL(inFile).href, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(folder, output), type: "png" });
      await page.close();
      console.log("rendered", output);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
