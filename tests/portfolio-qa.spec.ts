import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/* ============================================================================
 * PORTFOLIO CAPSTONE — END-TO-END QA GATE
 *
 * Runs every capstone QA check against the deployed (or local) portfolio,
 * writes a pass/fail markdown report to tests/qa-report.md, and FAILS LOUDLY.
 *
 * ┌────────────────────────────────────────────────────────────────────────┐
 * │  NON-NEGOTIABLE CAPSTONE RULES (marked `blocking: true` below):          │
 * │    • Rule 1 — NO personal contact details (mailto / tel / social).      │
 * │    • Rule 2 — Arca attribution footer, last in body, links to arca.ph.  │
 * │    • Rule 3 — Résumé downloadable as a real PDF.                         │
 * │  If ANY of these three fail, the portfolio CANNOT SHIP and this test     │
 * │  throws with the offending details listed.                              │
 * └────────────────────────────────────────────────────────────────────────┘
 *
 * Target URL: process.env.PORTFOLIO_URL, else the local dev server.
 * ========================================================================== */

const TARGET = process.env.PORTFOLIO_URL || "http://localhost:5599/";

type Status = "PASS" | "WARN" | "FAIL";
interface Result {
  name: string;
  blocking: boolean;
  status: Status;
  detail: string;
}

test("portfolio capstone QA", async ({ page, request, browserName }) => {
  // Single source of truth for the report/screenshots; pin to one browser so
  // the report file and screenshots aren't written by 3 projects at once.
  test.skip(browserName !== "chromium", "Capstone QA runs on Chromium only");
  test.setTimeout(120_000);

  // config.rootDir resolves to the testDir (tests/), so derive the *project*
  // root from the config file location instead — the report lives in tests/.
  const cfg = test.info().config;
  const projectRoot = cfg.configFile ? path.dirname(cfg.configFile) : process.cwd();
  const reportDir = path.join(projectRoot, "tests");
  const shotsDir = path.join(reportDir, "screenshots");
  fs.mkdirSync(shotsDir, { recursive: true });

  const results: Result[] = [];
  const shotPaths: Record<string, string> = {};

  /** Run one check; never throws — records PASS/WARN/FAIL so the report is
   *  always produced even when an individual check blows up. */
  async function check(
    name: string,
    blocking: boolean,
    fn: () => Promise<{ status?: Status; detail: string }>
  ) {
    try {
      const r = await fn();
      results.push({ name, blocking, status: r.status ?? "PASS", detail: r.detail });
    } catch (e: any) {
      results.push({ name, blocking, status: "FAIL", detail: e?.message ?? String(e) });
    }
  }

  // ── 1. Open the portfolio & dismiss the intro overlay ──────────────────────
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(TARGET, { waitUntil: "domcontentloaded" });
  const proceed = page.locator("#introProceed");
  if (await proceed.count()) {
    await proceed.click().catch(() => {});
    await page.locator("#introScreen").waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  }

  // ── 2. Page title ──────────────────────────────────────────────────────────
  await check("Page title is set", false, async () => {
    const title = await page.title();
    if (!title || title.trim().length < 3) throw new Error(`title missing/too short: "${title}"`);
    return { detail: `title = "${title}"` };
  });

  // ── 2b. Meta description ────────────────────────────────────────────────────
  await check("Meta description is set", false, async () => {
    const desc = await page.locator('meta[name="description"]').getAttribute("content");
    if (!desc || desc.trim().length < 15)
      throw new Error(`meta description missing/too short: "${desc ?? "(none)"}"`);
    return { detail: `description = "${desc}"` };
  });

  // ── 3. Profile / hero photo loads ───────────────────────────────────────────
  await check("Profile photo (hero asset) loads", false, async () => {
    const slot = page.locator("#profile-pic");
    if ((await slot.count()) === 0) throw new Error("#profile-pic element not found");
    // <image-slot> renders an <img> into its shadow root and only sets
    // naturalWidth once the file actually decodes — poll on that.
    await expect
      .poll(
        async () =>
          slot.evaluate((el: any) => {
            const img = el.shadowRoot && el.shadowRoot.querySelector("img");
            return img ? img.naturalWidth : 0;
          }),
        { timeout: 8000 }
      )
      .toBeGreaterThan(0);
    const info = await slot.evaluate((el: any) => {
      const img = el.shadowRoot && el.shadowRoot.querySelector("img");
      return {
        filled: el.hasAttribute("data-filled"),
        src: (img && img.getAttribute("src")) || "",
        natW: (img && img.naturalWidth) || 0,
        natH: (img && img.naturalHeight) || 0,
      };
    });
    if (!info.filled) throw new Error(`image-slot not filled: ${JSON.stringify(info)}`);
    const src = info.src.length > 70 ? info.src.slice(0, 67) + "..." : info.src;
    return { detail: `loaded ${info.natW}×${info.natH}px — src="${src}"` };
  });

  // ── 4. CAPSTONE RULE 1 — no personal contact details / social links ─────────
  await check(
    'Rule 1 — No contact details (zero mailto/tel/social)',
    true,
    async () => {
      const scan = await page.evaluate(() => {
        const social =
          /(linkedin\.com|github\.com|github\.io|twitter\.com|x\.com|instagram\.com|facebook\.com|fb\.com|tiktok\.com|youtube\.com|youtu\.be|threads\.net|t\.me|telegram\.|wa\.me|whatsapp\.com|snapchat\.com|pinterest\.|dribbble\.com|behance\.net|medium\.com|mastodon|bsky\.app|reddit\.com)/i;
        const anchors = Array.from(document.querySelectorAll("a[href]"));
        const offenders: any[] = [];
        for (const a of anchors) {
          const href = a.getAttribute("href") || "";
          const text = (a.textContent || "").trim();
          const cs = getComputedStyle(a);
          const r = a.getBoundingClientRect();
          const visible =
            cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
          let type = "";
          if (/^mailto:/i.test(href)) type = "mailto";
          else if (/^tel:/i.test(href)) type = "tel";
          else if (social.test(href) || social.test(text)) type = "social";
          if (type)
            offenders.push({ type, href, text: text.slice(0, 40), visible, html: a.outerHTML.slice(0, 180) });
        }
        return { total: anchors.length, offenders };
      });

      // mailto/tel are forbidden outright; social links are forbidden when visible.
      const blocking = scan.offenders.filter((o: any) => o.type !== "social" || o.visible);
      if (blocking.length) {
        const lines = blocking
          .map(
            (o: any) =>
              `  ✗ [${o.type}${o.visible ? "" : " (hidden)"}] href="${o.href}" text="${o.text}"\n      ${o.html}`
          )
          .join("\n");
        throw new Error(
          `FOUND ${blocking.length} forbidden contact/social link(s) — capstone Rule 1 violated:\n${lines}`
        );
      }
      const hiddenSocial = scan.offenders.length - blocking.length;
      return {
        detail:
          `scanned ${scan.total} anchors — 0 mailto, 0 tel, 0 visible social links` +
          (hiddenSocial ? ` (${hiddenSocial} hidden social link(s) ignored)` : ""),
      };
    }
  );

  // ── 5. CAPSTONE RULE 2 — Arca attribution footer, last in body, → arca.ph ───
  await check(
    'Rule 2 — Arca footer (logo + "Made for Arca.ph", last in body, → arca.ph)',
    true,
    async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const r = await page.evaluate(() => {
        const arcaLink = Array.from(document.querySelectorAll("a[href]")).find((a) =>
          /^https?:\/\/(www\.)?arca\.ph\/?$/i.test(a.getAttribute("href") || "")
        ) as HTMLAnchorElement | undefined;
        if (!arcaLink) return { ok: false, reason: "no anchor links to https://arca.ph" };

        const footer = arcaLink.closest("footer") || document.body;
        const madeFor = Array.from(footer.querySelectorAll("*")).find(
          (el) => /made for/i.test(el.textContent || "") && !!el.querySelector('a[href*="arca.ph"]')
        );
        const logo = footer.querySelector(
          '#arca-logo, img[src*="arca" i], image-slot[id*="arca" i]'
        );

        // Climb from the "Made for" node until the block also contains the logo.
        let block: Element | null = (madeFor as Element) || arcaLink;
        let guard = 0;
        while (block && logo && !block.contains(logo) && guard++ < 6) block = block.parentElement;
        const blockEl = (block as Element) || footer;

        const arcaBottom = blockEl.getBoundingClientRect().bottom + window.scrollY;

        // "Last element in body": geometrically the lowest piece of page CONTENT.
        // Exclude the Arca block itself, non-visual tags, hidden nodes, and
        // fixed-position overlays (theme toggle, dismissed intro screen).
        let maxBottom = 0;
        let lowest = "";
        for (const el of Array.from(document.body.querySelectorAll("*"))) {
          if (blockEl.contains(el) || el.contains(blockEl)) continue;
          const tag = el.tagName.toLowerCase();
          if (["script", "style", "template", "link", "meta", "noscript"].includes(tag)) continue;
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          const bottom = b.bottom + window.scrollY;
          if (bottom > maxBottom) {
            maxBottom = bottom;
            lowest = el.id ? "#" + el.id : tag;
          }
        }

        return {
          ok: true,
          hasLogo: !!logo,
          hasMadeFor: !!madeFor,
          inFooter: !!arcaLink.closest("footer"),
          arcaBottom: Math.round(arcaBottom),
          maxBottom: Math.round(maxBottom),
          lowest,
          isLast: arcaBottom >= maxBottom - 2,
        };
      });

      if (!("ok" in r) || !r.ok) throw new Error(`Arca block invalid: ${(r as any).reason}`);
      const problems: string[] = [];
      if (!r.hasMadeFor) problems.push('"Made for Arca.ph" text not found in footer');
      if (!r.hasLogo) problems.push("Arca logo (image-slot/img) not found in footer");
      if (!r.isLast)
        problems.push(
          `block is NOT last in body — "${r.lowest}" renders below it ` +
            `(arcaBottom=${r.arcaBottom}px < lowestContent=${r.maxBottom}px)`
        );
      if (problems.length)
        throw new Error("Arca footer rule violated:\n  ✗ " + problems.join("\n  ✗ "));

      return {
        detail: `logo ✓ · "Made for Arca.ph" ✓ · links https://arca.ph ✓ · last element in body ✓ (bottom ${r.arcaBottom}px)`,
      };
    }
  );

  // ── 6. CAPSTONE RULE 3 — résumé downloadable as a real PDF ──────────────────
  await check("Rule 3 — Résumé downloadable as a real PDF", true, async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    // Look broadly: a PDF link, a download link, or a button/link labelled CV/Résumé.
    let target = page
      .locator("a, button")
      .filter({ hasText: /download cv|r[eé]sum[eé]|\bcv\b/i })
      .first();
    if ((await target.count()) === 0) target = page.locator('a[href$=".pdf" i], a[download]').first();
    if ((await target.count()) === 0) throw new Error("no résumé/CV/PDF link or button found anywhere on the page");

    await target.scrollIntoViewIfNeeded().catch(() => {});
    const label = (await target.innerText().catch(() => ""))?.trim() || "(no text)";
    const href = await target.getAttribute("href");

    try {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 10_000 }),
        target.click(),
      ]);
      const fname = download.suggestedFilename();
      const fp = await download.path();
      if (!fp) throw new Error("download produced no file path");
      const buf = fs.readFileSync(fp);
      const magic = buf.subarray(0, 5).toString("latin1");
      if (!/\.pdf$/i.test(fname)) throw new Error(`downloaded file is not a .pdf: "${fname}"`);
      if (magic !== "%PDF-")
        throw new Error(`downloaded file is not a valid PDF (header="${magic}", file="${fname}")`);
      return {
        detail: `clicked "${label}" → downloaded ${fname} (${buf.length} bytes, valid %PDF- header)`,
      };
    } catch (e: any) {
      // Fallback: no download event (e.g. opened in a tab) — confirm the linked
      // file is actually served as a valid PDF before deciding it failed.
      if (!href) throw e;
      const url = new URL(href, page.url()).toString();
      const resp = await request.get(url);
      const body = await resp.body();
      if (resp.status() !== 200 || body.subarray(0, 5).toString("latin1") !== "%PDF-")
        throw new Error(
          `clicking "${label}" produced no download AND ${url} is not a valid served PDF (status ${resp.status()})`
        );
      return {
        status: "WARN",
        detail: `no download event captured, but "${label}" → ${url} serves a valid PDF (200, %PDF- header)`,
      };
    }
  });

  // ── 7. Every "View live" / project link returns 200 ─────────────────────────
  await check('"View live" / project links return 200 (no 404s)', false, async () => {
    const hrefs: string[] = await page.evaluate(() => {
      const set = new Set<string>();
      const collect = (a: Element) => {
        const h = a.getAttribute("href") || "";
        if (!h || h.startsWith("#") || /^(mailto|tel|javascript):/i.test(h)) return;
        set.add(h);
      };
      // All links inside the Work/Projects section …
      document.querySelectorAll("#projects a[href]").forEach(collect);
      // … plus anything labelled like a live/project/case-study link anywhere.
      Array.from(document.querySelectorAll("a[href]")).forEach((a) => {
        if (/view\s+(live|project)|live\s+(site|demo|preview)|case\s+study/i.test(a.textContent || ""))
          collect(a);
      });
      return Array.from(set);
    });

    if (hrefs.length === 0)
      return { status: "WARN", detail: 'no "View live"/project links found to verify' };

    const rows: string[] = [];
    let bad = 0;
    for (const h of hrefs) {
      const url = new URL(h, page.url()).toString();
      const resp = await request.get(url);
      const st = resp.status();
      if (st !== 200) bad++;
      rows.push(`${st === 200 ? "✓" : "✗"} ${st}  ${h}`);
    }
    const body = rows.map((r) => "  " + r).join("\n");
    if (bad) throw new Error(`${bad}/${hrefs.length} project link(s) did not return 200:\n${body}`);
    return { detail: `${hrefs.length} link(s), all 200:\n${body}` };
  });

  // ── 8. Responsive screenshots (desktop / tablet / mobile) ───────────────────
  const shots = [
    { name: "desktop", w: 1440, h: 900 },
    { name: "tablet", w: 768, h: 1024 },
    { name: "mobile", w: 375, h: 667 },
  ];
  await check("Responsive screenshots (1440×900 / 768×1024 / 375×667)", false, async () => {
    for (const s of shots) {
      await page.setViewportSize({ width: s.w, height: s.h });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(350); // let layout/animation settle
      const fp = path.join(shotsDir, `${s.name}.png`);
      await page.screenshot({ path: fp, fullPage: true });
      shotPaths[s.name] = fp;
    }
    return {
      detail: shots
        .map((s) => `${s.name} (${s.w}×${s.h}): ${path.relative(projectRoot, shotPaths[s.name]).replace(/\\/g, "/")}`)
        .join("\n  "),
    };
  });

  // ── 9. No horizontal scroll on mobile ───────────────────────────────────────
  await check("No horizontal scroll on mobile (375×667)", false, async () => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const m = await page.evaluate(() => {
      window.scrollTo(99999, 0);
      const sx = window.scrollX;
      window.scrollTo(0, 0);
      const el = (document.scrollingElement || document.documentElement) as HTMLElement;
      const overflow = el.scrollWidth - el.clientWidth;
      let worst = "";
      let worstRight = el.clientWidth;
      if (overflow > 1) {
        for (const e of Array.from(document.body.querySelectorAll("*"))) {
          const r = e.getBoundingClientRect();
          if (r.right > worstRight + 1) {
            worstRight = r.right;
            worst = e.id ? "#" + e.id : e.tagName.toLowerCase();
          }
        }
      }
      return { sx, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflow, worst };
    });
    if (m.sx > 1 || m.overflow > 1)
      throw new Error(
        `horizontal scroll detected: scrollX=${m.sx}, scrollWidth=${m.scrollWidth} > clientWidth=${m.clientWidth}` +
          (m.worst ? `, widest offender: ${m.worst} (right=${Math.round(m.scrollWidth)}px)` : "")
      );
    return { detail: `scrollX=${m.sx}, scrollWidth=${m.scrollWidth} ≤ clientWidth ${m.clientWidth}` };
  });

  // ── 10. Write the markdown report ───────────────────────────────────────────
  const pass = results.filter((r) => r.status === "PASS").length;
  const warn = results.filter((r) => r.status === "WARN").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const blockingFails = results.filter((r) => r.blocking && r.status === "FAIL");
  const otherFails = results.filter((r) => !r.blocking && r.status === "FAIL");
  const canShip = blockingFails.length === 0;

  const icon = (s: Status) => (s === "PASS" ? "✅" : s === "WARN" ? "⚠️" : "❌");
  const stamp = new Date().toISOString();

  const banner = canShip
    ? "> ## ✅ SHIP — all 3 non-negotiable capstone rules pass"
    : `> ## ⛔ DO NOT SHIP — ${blockingFails.length} non-negotiable capstone rule(s) FAILED\n>\n` +
      blockingFails.map((f) => `> - 🔒 **${f.name}**`).join("\n");

  const tableRows = results
    .map((r) => {
      const firstLine = (r.detail.split("\n")[0] || "").slice(0, 88).replace(/\|/g, "\\|");
      return `| ${r.blocking ? "🔒 " : ""}${r.name} | ${icon(r.status)} ${r.status} | ${firstLine} |`;
    })
    .join("\n");

  const shotSection =
    Object.keys(shotPaths).length > 0
      ? shots
          .filter((s) => shotPaths[s.name])
          .map((s) => {
            const rel = path.relative(reportDir, shotPaths[s.name]).replace(/\\/g, "/");
            return `**${s.name}** (${s.w}×${s.h})\n\n![${s.name}](${rel})`;
          })
          .join("\n\n")
      : "_No screenshots were captured (see screenshot check above)._";

  const details = results
    .map(
      (r) =>
        `### ${icon(r.status)} ${r.name}${r.blocking ? "  _(🔒 ship-blocking)_" : ""}\n\n` +
        "```\n" +
        r.detail +
        "\n```"
    )
    .join("\n\n");

  const md = `# Portfolio Capstone — QA Report

- **Target:** ${TARGET}
- **Generated:** ${stamp}
- **Checks:** ${results.length} — ✅ ${pass} passed · ⚠️ ${warn} warnings · ❌ ${fail} failed

${banner}

## Summary

| Check | Result | Detail |
| --- | --- | --- |
${tableRows}

> 🔒 = non-negotiable capstone rule. If any 🔒 row fails, the portfolio **cannot ship**.

## Screenshots

${shotSection}

## Details

${details}
`;

  fs.writeFileSync(path.join(reportDir, "qa-report.md"), md, "utf8");
  console.log("\n" + md);

  // ── 11. Fail loudly — ship-blocking rules first ─────────────────────────────
  if (blockingFails.length) {
    throw new Error(
      `⛔ PORTFOLIO CANNOT SHIP — ${blockingFails.length} non-negotiable capstone rule(s) failed:\n` +
        blockingFails.map((f) => `\n  🔒 ${f.name}\n     ${f.detail.replace(/\n/g, "\n     ")}`).join("\n") +
        `\n\nFull report: tests/qa-report.md`
    );
  }
  if (otherFails.length) {
    throw new Error(
      `${otherFails.length} non-blocking QA check(s) failed (portfolio may still ship, but fix these):\n` +
        otherFails.map((f) => `\n  ❌ ${f.name}\n     ${f.detail.replace(/\n/g, "\n     ")}`).join("\n") +
        `\n\nFull report: tests/qa-report.md`
    );
  }
});
