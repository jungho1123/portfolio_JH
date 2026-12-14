import { chromium } from "@playwright/test";

const [origin, ...paths] = process.argv.slice(2);
const runs = Number(process.env.RUNS ?? 10);
if (!origin || !paths.length || !Number.isSafeInteger(runs) || runs < 1)
  throw new Error(
    "Usage: RUNS=10 node scripts/measure-public.mts <origin> / /blog/example",
  );

// Use a new browser context for every navigation. The first sample is
// separate because a server process or database may still be starting up.
const browser = await chromium.launch();
try {
  for (const path of paths) {
    const url = new URL(path, origin);
    const selector =
      url.pathname === "/"
        ? "#profile h1"
        : /^\/(blog|projects)\/?$/.test(url.pathname)
          ? "main .card-title"
          : "main .detail-body .prose > :first-child";
    const samples: Record<string, number>[] = [];
    for (let i = 0; i <= runs; i++) {
      const page = await browser.newPage();
      await page.addInitScript((target) => {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            performance.mark("lcp", { startTime: entry.startTime });
        });
        observer.observe({ type: "largest-contentful-paint", buffered: true });
        const watch = (selector: string, mark: string) => {
          const element = document.querySelector(selector);
          if (
            element?.checkVisibility({
              visibilityProperty: true,
              opacityProperty: true,
            })
          ) {
            performance.mark(mark);
          } else requestAnimationFrame(() => watch(selector, mark));
        };
        requestAnimationFrame(() => watch(target, "content"));
        document.addEventListener(
          "click",
          () => {
            performance.mark("start-click");
            requestAnimationFrame(() =>
              watch("main .detail-body .prose > :first-child", "body"),
            );
          },
          { once: true, capture: true },
        );
      }, selector);
      const response = await page.goto(url.href);
      if (!response?.ok())
        throw new Error(`${path} returned ${response?.status()}`);
      await page.waitForFunction(
        () => performance.getEntriesByName("content").length,
      );
      await page.evaluate(() => document.fonts.ready.then(() => true));
      // Let Chromium deliver buffered paint entries after the load event.
      await page.waitForTimeout(300);
      const sample: Record<string, number> = await page.evaluate(() => {
        const nav = performance.getEntriesByType(
          "navigation",
        )[0] as PerformanceNavigationTiming;
        const mark = (name: string) => {
          const entry = performance.getEntriesByName(name).at(-1);
          if (!entry) throw new Error(`Missing performance entry: ${name}`);
          return Math.round(entry.startTime);
        };
        return {
          ttfb: Math.round(nav.responseStart),
          htmlEnd: Math.round(nav.responseEnd),
          content: mark("content"),
          lcp: mark("lcp"),
          load: Math.round(nav.loadEventEnd),
        };
      });
      if (selector === "main .card-title") {
        await page.locator(selector).first().click();
        await page.waitForFunction(
          () => performance.getEntriesByName("body").length,
        );
        sample.clickToBody = await page.evaluate(() =>
          Math.round(
            performance.measure("click-to-body", "start-click", "body")
              .duration,
          ),
        );
      }
      await page.close();
      if (i === 0) console.log(path, "first (ms)", sample);
      else samples.push(sample);
    }
    const p75 = Object.fromEntries(
      Object.keys(samples[0]).map((key) => [
        key,
        samples.map((sample) => sample[key]).sort((a, b) => a - b)[
          Math.ceil(runs * 0.75) - 1
        ],
      ]),
    );
    console.log(path, `p75 of ${runs} (ms)`, p75);
  }
} finally {
  await browser.close();
}
