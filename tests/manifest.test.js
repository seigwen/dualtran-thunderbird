import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

describe("manifest guards", () => {
  it("is a Thunderbird MV2 mail extension", () => {
    // MV3 is not viable here: an installed event page is never evaluated again
    // after a browser restart, so nothing re-registers the message scripts.
    expect(manifest.manifest_version).toBe(2);
    expect(manifest.browser_specific_settings.gecko.id).toBe("dualtran@seigwen.dev");
    expect(manifest.browser_specific_settings.gecko.strict_min_version).toBe("128.0");
  });

  it("uses an exact, reviewed permission set", () => {
    // ATN review (0.3.12): messagesRead was never used, and <all_urls> was a
    // broad install-time grant. Static grants are now only the hosts every
    // install talks to; BYOK providers are optional and requested on demand.
    expect([...manifest.permissions].sort()).toEqual([
      "compose",
      "https://models.dev/*",
      "https://translate.googleapis.com/*",
      "messagesModify",
      "storage",
    ]);
    // MV2 has no host_permissions key: host grants live in permissions.
    expect(manifest.host_permissions).toBeUndefined();
    // scripting.* only exists in MV3; the MV2 host registers via
    // messageDisplayScripts / composeScripts instead.
    expect(manifest.permissions).not.toContain("scripting");
    expect(manifest.permissions).not.toContain("messagesRead");
    expect(manifest.permissions).not.toContain("<all_urls>");
  });

  it("asks for AI provider hosts on demand, not at install", () => {
    // The reviewer's rule: broad access needed only because BYOK endpoints are
    // arbitrary must live in optional permissions. The options page requests
    // the grant inside a user gesture when a provider is chosen.
    expect(manifest.optional_permissions).toEqual(["https://*/*"]);
    const options = fs.readFileSync(path.join(ROOT, "src/options/options.js"), "utf8");
    expect(options).toContain("permissions.request");
    expect(options).toContain("https://*/*");
  });

  it("runs a persistent background page", () => {
    // An MV3 event page is never re-evaluated after a browser restart in
    // Thunderbird 160, so no message script ever gets registered again and the
    // floating button disappears on a cold start. MV2 keeps the page alive.
    expect(manifest.background.scripts).toEqual(["background.js"]);
    expect(manifest.background.persistent).toBe(true);
  });

  it("ships locales, options and icons", () => {
    expect(manifest.default_locale).toBe("en");
    expect(manifest.options_ui.page).toBe("options/settings.html");
    for (const size of ["16", "32", "64", "128"]) {
      expect(manifest.icons[size]).toBeTruthy();
    }
  });
});
