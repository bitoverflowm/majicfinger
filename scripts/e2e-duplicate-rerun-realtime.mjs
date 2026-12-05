/**
 * PASS proof: Duplicate → Rerun while Place-armed realtime mode is on must NOT
 * show the leave dialog / abort Kalshi vs Polymarket, and Place must land sheets
 * on the new tab.
 *
 *   node scripts/e2e-duplicate-rerun-realtime.mjs
 */
import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const BASE = process.env.E2E_BASE || "http://127.0.0.1:3000";
const MEDIA =
  process.env.E2E_MEDIA ||
  "/Users/rikeshthapa/Library/Application Support/Cursor/AgentStores/cursor_agent_stores/bc-769cd5f1-117b-4b78-8415-6495011e33aa/files/media/duplicate-rerun-pass";

fs.mkdirSync(MEDIA, { recursive: true });

const results = [];
const record = (n, p, d = "") => {
  results.push({ name: n, pass: !!p, detail: String(d) });
  console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? ` — ${d}` : ""}`);
};
const shot = async (page, name) => {
  const out = path.join(MEDIA, name);
  await page.screenshot({ path: out });
  console.log("shot", name, fs.statSync(out).size);
};

async function waitCards(page) {
  await page.waitForFunction(() => {
    const dlg = document.querySelector('[role="dialog"]');
    return (
      dlg &&
      [...dlg.querySelectorAll(".cursor-pointer")].some((el) =>
        /POLYMARKET|KALSHI/i.test(el.innerText || ""),
      )
    );
  }, null, { timeout: 120000 });
}

async function pickKalshiCard(page, idx = 0) {
  await waitCards(page);
  return page.evaluate((i) => {
    const dlg = document.querySelector('[role="dialog"]');
    const cards = [...dlg.querySelectorAll(".cursor-pointer")].filter(
      (el) => /KALSHI/i.test(el.innerText || "") && (el.innerText || "").trim() !== "KALSHI",
    );
    const card = cards[Math.min(i, cards.length - 1)] || cards[0];
    const title = (card?.innerText || "").split("\n")[0].slice(0, 100);
    card?.click();
    return { title, n: cards.length };
  }, idx);
}

async function waitMatchAndSelect(page) {
  for (let i = 0; i < 45; i++) {
    const st = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      if (!dlg) return { missing: true };
      const cont = [...dlg.querySelectorAll("button")].find((b) =>
        /^Continue$/i.test((b.innerText || "").trim()),
      );
      const place = [...dlg.querySelectorAll("button")].find((b) =>
        /Place on dashboard/i.test(b.innerText || ""),
      );
      const radios = [...dlg.querySelectorAll('input[type="radio"]')];
      return {
        continueDisabled: cont ? cont.disabled : true,
        hasPlace: !!place && !place.disabled,
        radioCount: radios.length,
      };
    });
    if (st.hasPlace) return "place";
    if (!st.continueDisabled) return "continue";
    if (st.radioCount > 0) {
      await page.evaluate(() =>
        document.querySelector('[role="dialog"] input[type="radio"]')?.click(),
      );
      await page.waitForTimeout(700);
      continue;
    }
    await page.waitForTimeout(900);
  }
  return "timeout";
}

async function advanceAndPlace(page, label) {
  for (let i = 0; i < 18; i++) {
    const st = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      if (!dlg) return { missing: true };
      const place = [...dlg.querySelectorAll("button")].find((b) =>
        /Place on dashboard/i.test(b.innerText || ""),
      );
      const cont = [...dlg.querySelectorAll("button")].find((b) =>
        /^Continue$/i.test((b.innerText || "").trim()),
      );
      return {
        hasPlace: !!place,
        placeDisabled: place ? place.disabled : true,
        hasContinue: !!cont,
        continueDisabled: cont ? cont.disabled : true,
      };
    });
    console.log(label, i, st);
    if (st.missing) throw new Error("dialog gone");
    if (st.hasPlace && !st.placeDisabled) {
      await page.getByRole("button", { name: /Place on dashboard/i }).click();
      return true;
    }
    if (st.hasContinue && st.continueDisabled) {
      const r = await waitMatchAndSelect(page);
      if (r === "timeout") return false;
    }
    if (st.hasContinue && !st.continueDisabled) {
      await page.getByRole("button", { name: /^Continue$/i }).click();
      await page.waitForTimeout(1500);
      continue;
    }
    await page.waitForTimeout(700);
  }
  return false;
}

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.setDefaultTimeout(90000);

let fatal = null;
try {
  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: "rikesh@bitoverflow.org",
      name: "Rikesh",
      devBypass: true,
      signupSource: "e2e-duplicate-rerun",
    },
  });
  record("login", login.ok(), `status=${login.status()}`);
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => !!document.querySelector('[role="tablist"]'), null, {
    timeout: 180000,
  });
  await page.waitForTimeout(1500);
  await page.locator('[role="tablist"] button').filter({ hasText: "+" }).click();
  await page.waitForTimeout(600);

  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track")),
  );
  await page.getByRole("heading", { name: /Kalshi vs Polymarket/i }).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: /^Sports$/i }).click().catch(() => {});
  await page.waitForTimeout(2000);
  const pick = await pickKalshiCard(page, 0);
  record("source_pick", !!pick?.title, JSON.stringify(pick));
  await page.waitForTimeout(800);
  if (await page.getByRole("button", { name: /^Continue$/i }).isEnabled().catch(() => false)) {
    await page.getByRole("button", { name: /^Continue$/i }).click();
    await page.waitForTimeout(1200);
  }
  let ok = await advanceAndPlace(page, "source");
  record("source_placed", ok);
  await shot(page, "pass-03-source-place.png");
  if (!ok) throw new Error("source place failed");
  await page.waitForTimeout(10000);
  await shot(page, "pass-04-source-live.png");

  await page.locator('[role="tablist"] button[role="tab"][aria-selected="true"]').first().hover();
  await page.waitForTimeout(200);
  await page.locator('[role="tablist"] button[aria-label^="Actions for"]').last().click({ force: true });
  await page.waitForTimeout(300);
  await page.getByRole("menuitem", { name: /Duplicate/i }).click({ timeout: 15000 });
  await page.waitForTimeout(400);
  const dupDlg = page.locator('[role="dialog"]').filter({ hasText: /Duplicate tab/i });
  await dupDlg.getByRole("radio", { name: /Rerun for other markets/i }).click();
  await page.waitForTimeout(200);
  await dupDlg.getByRole("button", { name: /^Continue$/i }).click();
  await page.waitForTimeout(1500);

  const leave = await page.locator("[data-realtime-leave-prompt]").count();
  const leaveText = await page.getByText(/Realtime mode is on/i).count();
  record("no_realtime_leave_dialog", leave === 0 && leaveText === 0, `leave=${leave} text=${leaveText}`);
  await shot(page, "pass-06-after-rerun.png");
  let kalshi = await page.getByRole("heading", { name: /Kalshi vs Polymarket/i }).count();
  if (!kalshi) {
    await page.waitForTimeout(2500);
    kalshi = await page.getByRole("heading", { name: /Kalshi vs Polymarket/i }).count();
  }
  record("kalshi_open_after_rerun", kalshi > 0, `count=${kalshi}`);
  if (leave || leaveText) throw new Error("leave dialog shown");
  if (!kalshi) throw new Error("kalshi missing after rerun");

  await page.getByRole("button", { name: /^Sports$/i }).click().catch(() => {});
  await page.waitForTimeout(1500);
  await pickKalshiCard(page, 3);
  await page.waitForTimeout(800);
  if (await page.getByRole("button", { name: /^Continue$/i }).isEnabled().catch(() => false)) {
    await page.getByRole("button", { name: /^Continue$/i }).click();
    await page.waitForTimeout(1200);
  }
  const ok2 = await advanceAndPlace(page, "rerun");
  record("rerun_placed", ok2);
  await shot(page, "pass-07-second-place.png");
  if (!ok2) throw new Error("rerun place failed");
  await page.waitForTimeout(12000);
  await shot(page, "pass-08-final.png");

  const final = await page.evaluate(() => ({
    leave: !!document.querySelector("[data-realtime-leave-prompt]"),
    leaveTitle: /Realtime mode is on/i.test(document.body.innerText || ""),
    sheets: document.querySelectorAll(
      "[data-sheet-grid],[data-sheet-chart],[data-visual-table],[data-realtime-toggle]",
    ).length,
  }));
  record("final_no_leave", !final.leave && !final.leaveTitle, JSON.stringify(final));
  record("final_tab_not_empty", final.sheets > 0, JSON.stringify(final));
} catch (e) {
  fatal = e;
  console.error(e);
  try {
    await shot(page, "pass-ZZ-error.png");
  } catch {
    /* ignore */
  }
  record("fatal", false, e.message);
} finally {
  const need = ["no_realtime_leave_dialog", "kalshi_open_after_rerun", "final_tab_not_empty"];
  const pass = !fatal && need.every((n) => results.some((r) => r.name === n && r.pass));
  const summary = { pass, results, media: MEDIA };
  fs.writeFileSync(path.join(MEDIA, "e2e-summary.json"), JSON.stringify(summary, null, 2));
  console.log("SUMMARY", JSON.stringify(summary, null, 2));
  await browser.close();
  process.exit(pass ? 0 : 1);
}
