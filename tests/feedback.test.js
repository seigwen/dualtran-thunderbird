/**
 * Feedback-channel gate (FEEDBACK SPEC 1.0.0, rules F1–F4).
 *
 * `src/options/feedback.js` is a classic page script, so the gate evaluates the
 * shipped file in jsdom exactly like the options page does. The click wiring is
 * covered in `conformance.test.js`, which boots the real page.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPTIONS_DIR = path.join(ROOT, "src/options");
const KEYS = ["btnFeedback", "feedbackIntro", "feedbackOpenIssue", "feedbackSendEmail"];
const LOCALE_CODES = fs
  .readdirSync(path.join(ROOT, "_locales"))
  .filter((name) => fs.existsSync(path.join(ROOT, "_locales", name, "messages.json")));
const INFO = { version: pkg.version, platform: "Linux" };

function loadFeedback() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://options.test/settings.html",
    runScripts: "outside-only",
  });
  dom.window.eval(fs.readFileSync(path.join(OPTIONS_DIR, "feedback.js"), "utf8"));
  return dom.window.DualTranFeedback;
}

function localeMessages(code) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "_locales", code, "messages.json"), "utf8"));
}

describe("feedback destinations (F2)", () => {
  const feedback = loadFeedback();

  it("opens this repository's pre-filled issue form", () => {
    const url = new URL(feedback.buildIssueUrl(INFO));
    expect(`${url.origin}${url.pathname}`).toBe(`https://github.com/${feedback.REPO}/issues/new`);
    const body = url.searchParams.get("body") || "";
    expect(url.searchParams.get("title")).toContain("Thunderbird");
    expect(body).toContain("Thunderbird");
    expect(body).toContain(pkg.version);
    expect(body).toMatch(/platform/i);
    expect(feedback.buildIssueUrl(INFO).length).toBeLessThanOrEqual(1800);
  });

  it("offers the no-account fallback (mailto and Thunderbird compose share the draft)", () => {
    const url = new URL(feedback.buildMailtoUrl(INFO));
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe(feedback.EMAIL);
    expect(url.searchParams.get("subject")).toContain(pkg.version);
    expect(url.searchParams.get("body")).toContain("Thunderbird");
    expect(feedback.buildSubject(pkg.version)).toContain(pkg.version);
  });

  it("never carries a key or an endpoint", () => {
    for (const needle of ["apiKey", "api_key", "Bearer ", "sk-live-abcdef123456"]) {
      expect(feedback.buildIssueUrl(INFO)).not.toContain(needle);
      expect(feedback.buildMailtoUrl(INFO)).not.toContain(needle);
    }
    expect(feedback.formatDiagnostics({ ...INFO, platform: "Linux sk-live-abcdef123456" })).not.toMatch(/https?:\/\//);
  });
});

describe("feedback entry in the shipped options page (F1)", () => {
  const html = fs.readFileSync(path.join(OPTIONS_DIR, "settings.html"), "utf8");

  it("renders a labelled fieldset with both destinations", () => {
    const dom = new JSDOM(html);
    const fieldset = dom.window.document.getElementById("feedback");
    expect(fieldset).toBeTruthy();
    expect(fieldset.querySelector("legend[data-i18n='btnFeedback']")).toBeTruthy();
    expect(fieldset.querySelector("p[data-i18n='feedbackIntro']")).toBeTruthy();
    expect(fieldset.querySelector("button#feedbackIssue[data-i18n='feedbackOpenIssue']")).toBeTruthy();
    expect(fieldset.querySelector("button#feedbackEmail").textContent).toContain("seigwen@gmail.com");
  });

  it("loads the feedback script and wires both buttons", () => {
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g)).map((match) => match[1]);
    expect(scripts.some((src) => src.startsWith("feedback.js"))).toBe(true);
    expect(scripts.findIndex((src) => src.startsWith("feedback.js"))).toBeLessThan(
      scripts.findIndex((src) => src.startsWith("options.js"))
    );
    const options = fs.readFileSync(path.join(OPTIONS_DIR, "options.js"), "utf8");
    expect(options).toContain("feedbackIssue");
    expect(options).toContain("feedbackEmail");
    expect(options).toContain("buildIssueUrl");
    expect(options).toContain("compose.beginNew");
  });
});

describe("feedback i18n (F3)", () => {
  it("ships every key in all 38 languages, translated outside zh/ja", () => {
    expect(LOCALE_CODES).toHaveLength(38);
    for (const code of LOCALE_CODES) {
      const messages = localeMessages(code);
      for (const key of KEYS) expect(messages[key]?.message, `${code}:${key}`).toBeTruthy();
      if (!/^zh|^ja/.test(code)) {
        expect(KEYS.map((key) => messages[key].message).join(" "), code).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
    expect(localeMessages("zh_CN").btnFeedback.message).toBe("反馈问题");
  });
});

describe("feedback gate", () => {
  it("caught all negative controls before validating the payload", async () => {
    const kit = await import("../scripts/feedback/validate.mjs");
    const feedback = loadFeedback();
    expect(kit.feedbackSelfTest()).toBe(6);
    const en = localeMessages("en");
    const payload = {
      spec: kit.FEEDBACK_SPEC_VERSION,
      host: "dualtran-thunderbird",
      displayName: "Thunderbird",
      repo: feedback.REPO,
      email: feedback.EMAIL,
      version: pkg.version,
      entries: [{ kind: "settings", label: en.btnFeedback.message, labelKey: "btnFeedback", actions: 2 }],
      destinations: { issue: feedback.buildIssueUrl(INFO), mailto: feedback.buildMailtoUrl(INFO) },
      i18n: {
        localeCount: LOCALE_CODES.length,
        keys: KEYS,
        missing: LOCALE_CODES.filter((code) => KEYS.some((key) => !localeMessages(code)[key]?.message)),
      },
      platformLimits: [],
      silent: false,
    };
    expect(kit.validateFeedback(payload)).toMatchObject({ host: "dualtran-thunderbird", entries: 1, locales: 38 });
  });
});
