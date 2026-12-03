import { describe, it, expect } from "vitest";
import { createEngine } from "../src/engine.js";

function stubCore(overrides = {}) {
  return {
    translateGoogle: async ({ sourceArray }) => sourceArray.map((s) => `[${s}]`),
    streamChat: async ({ onChunk }) => {
      onChunk("Bon");
      onChunk("jour");
      return { totalChunks: 2, streamError: null };
    },
    buildTranslationMessages: ({ content, targetLanguageName }) => ({
      system: `translate to ${targetLanguageName}`,
      assistant: "ok",
    }),
    codeToLanguageNameInEnglish: (code) => ({ es: "Spanish", fr: "French" })[code] || code,
    formatAiError: (e) => ({ message: `formatted: ${e && e.message ? e.message : e}` }),
    ...overrides,
  };
}

const baseConfig = {
  defaultEngine: "google",
  defaultTargetLang: "en",
  ai: { provider: "openai", apiKey: "test-key", model: "gpt-4o-mini", baseURL: "" },
};

describe("createEngine", () => {
  it("translates a batch through Google and filters blanks", async () => {
    const engine = createEngine({ core: stubCore(), config: baseConfig });
    const res = await engine.translateBatch(["Hola", "  ", "Mundo"]);
    expect(res.translations).toEqual(["[Hola]", "[Mundo]"]);
    expect(res.engine).toBe("google");
    expect(res.targetLang).toBe("en");
  });

  it("returns an empty batch untouched", async () => {
    const engine = createEngine({ core: stubCore(), config: baseConfig });
    const res = await engine.translateBatch(["", "   "]);
    expect(res.translations).toEqual([]);
  });

  it("concatenates AI stream chunks", async () => {
    const engine = createEngine({ core: stubCore(), config: { ...baseConfig, defaultEngine: "ai" } });
    const res = await engine.translateBatch(["Hola"]);
    expect(res.translations).toEqual(["Bonjour"]);
    expect(res.engine).toBe("ai");
  });

  it("keeps the provider's HTTP status on the thrown error", async () => {
    // The classification layer needs the status to say "HTTP 401 — check your
    // API key" instead of echoing the SDK's null-ish message.
    const core = stubCore({
      streamChat: async () => ({ totalChunks: 0, streamError: { statusCode: 401, message: "null" } }),
    });
    const engine = createEngine({ core, config: { ...baseConfig, defaultEngine: "ai" } });
    await expect(engine.translateBatch(["Hola"])).rejects.toMatchObject({ statusCode: 401 });
  });

  it("throws a helpful error when the AI engine has no key", async () => {
    const engine = createEngine({
      core: stubCore(),
      config: { ...baseConfig, defaultEngine: "ai", ai: { ...baseConfig.ai, apiKey: "" } },
    });
    await expect(engine.translateBatch(["Hola"])).rejects.toThrow(/no API key/i);
  });

  it("refuses a plaintext custom endpoint before any request is made", async () => {
    // ATN review: the API key and message text must never travel over http/ws.
    // The refusal has to happen before streamChat, not after a failed fetch.
    let calls = 0;
    const core = stubCore({
      streamChat: async ({ onChunk }) => {
        calls += 1;
        onChunk("leak");
        return { totalChunks: 1, streamError: null };
      },
    });
    for (const baseURL of [
      "http://api.example.com/v1",
      "http://localhost:11434/v1",
      "http://127.0.0.1:11434/v1",
      "ws://api.example.com/v1",
      "ftp://api.example.com/v1",
      "api.example.com/v1",
    ]) {
      const engine = createEngine({
        core,
        config: { ...baseConfig, defaultEngine: "ai", ai: { ...baseConfig.ai, baseURL } },
      });
      await expect(engine.translateBatch(["Hola"])).rejects.toMatchObject({ code: "INSECURE_ENDPOINT" });
    }
    expect(calls).toBe(0);
  });

  it("still allows an https custom endpoint", async () => {
    let seen = "";
    const core = stubCore({
      streamChat: async ({ extra, onChunk }) => {
        seen = extra && extra.baseURL;
        onChunk("Bonjour");
        return { totalChunks: 1, streamError: null };
      },
    });
    const engine = createEngine({
      core,
      config: { ...baseConfig, defaultEngine: "ai", ai: { ...baseConfig.ai, baseURL: "https://api.example.com/v1" } },
    });
    const res = await engine.translateBatch(["Hola"]);
    expect(res.translations).toEqual(["Bonjour"]);
    expect(seen).toBe("https://api.example.com/v1");
  });

  it("surfaces a formatted error when the AI stream fails", async () => {
    const core = stubCore({
      streamChat: async () => ({ totalChunks: 0, streamError: new Error("boom") }),
    });
    const engine = createEngine({ core, config: { ...baseConfig, defaultEngine: "ai" } });
    await expect(engine.translateBatch(["Hola"])).rejects.toThrow(/formatted: boom/);
  });

  it("reports engine status without exposing the key", () => {
    const engine = createEngine({ core: stubCore(), config: baseConfig });
    const s = engine.status();
    expect(s.google.available).toBe(true);
    expect(s.ai.available).toBe(true);
    expect(JSON.stringify(s)).not.toContain("test-key");
  });
});

describe("createEngine — reasoning depth", () => {
  it("resolves the lowest sentinel against the model's declared levels", async () => {
    let seen;
    const core = stubCore({
      streamChat: async ({ reasoningDepth, onChunk }) => {
        seen = reasoningDepth;
        onChunk("x");
        return { totalChunks: 1, streamError: null };
      },
    });
    const engine = createEngine({
      core,
      config: {
        ...baseConfig,
        ai: { ...baseConfig.ai, reasoning: "lowest" },
        getCatalog: async () => ({ reasoning: { openai: { "gpt-4o-mini": ["minimal", "low"] } } }),
      },
    });
    await engine.translateBatch(["hola"], { engine: "ai" });
    expect(seen).toBe("minimal");
  });

  it("sends nothing when the model declares no levels or the setting is provider default", async () => {
    const seen = [];
    const core = stubCore({
      streamChat: async ({ reasoningDepth, onChunk }) => {
        seen.push(reasoningDepth);
        onChunk("x");
        return { totalChunks: 1, streamError: null };
      },
    });
    const engine = createEngine({
      core,
      config: {
        ...baseConfig,
        ai: { ...baseConfig.ai, reasoning: "lowest" },
        getCatalog: async () => ({ reasoning: { openai: { "gpt-4o-mini": [] } } }),
      },
    });
    await engine.translateBatch(["hola"], { engine: "ai" });
    expect(seen[0]).toBe("");

    const engine2 = createEngine({ core, config: { ...baseConfig, ai: { ...baseConfig.ai, reasoning: "default" } } });
    await engine2.translateBatch(["hola"], { engine: "ai" });
    expect(seen[1]).toBe("");
  });
});

describe("AI request shape (no stray prompt)", () => {
  // The core ships an assistant prefill "I understand. Please give me the text."
  // engine.js used to resend it as a *user* message, so the model sometimes
  // answered "I understand. Please give me the text." (or its Chinese twin
  // "我明白了。请把文本给我。") instead of translating.
  it("sends only the system prompt and the block to translate", async () => {
    const seen = [];
    const core = {
      buildTranslationMessages: () => ({ system: "sys", assistant: "I understand. Please give me the text." }),
      streamChat: async ({ messages, onChunk }) => {
        seen.push(messages);
        onChunk("<译泽>你好</译泽>");
        return { totalChunks: 1 };
      },
      formatAiError: (e) => ({ message: String(e) }),
      codeToLanguageNameInEnglish: () => "Chinese",
    };
    const engine = createEngine({
      core,
      config: {
        ...baseConfig,
        defaultEngine: "ai",
        ai: { provider: "ollama-cloud", apiKey: "k", model: "m", reasoning: "lowest", baseURL: "" },
      },
    });
    await engine.translateBatch(["Hello world"], { engine: "ai", targetLang: "zh-CN" });
    expect(seen).toHaveLength(1);
    const roles = seen[0].map((m) => m.role);
    expect(roles).toEqual(["system", "user"]);
    expect(seen[0][1].content).toBe("Hello world");
  });

  it("discards a reply that is the model talking about the task", async () => {
    const core = {
      buildTranslationMessages: () => ({ system: "sys", assistant: "I understand. Please give me the text." }),
      streamChat: async ({ onChunk }) => {
        onChunk("我明白了。请把文本给我。");
        return { totalChunks: 1 };
      },
      formatAiError: (e) => ({ message: String(e) }),
      codeToLanguageNameInEnglish: () => "Chinese",
    };
    const engine = createEngine({
      core,
      config: {
        ...baseConfig,
        defaultEngine: "ai",
        ai: { provider: "ollama-cloud", apiKey: "k", model: "m", reasoning: "lowest", baseURL: "" },
      },
    });
    const out = await engine.translateBatch(["Hello world"], { engine: "ai", targetLang: "zh-CN" });
    // An empty result makes the content script show "no translatable text"
    // rather than pasting the model's meta-reply into the message.
    expect(out.translations).toEqual([""]);
  });
});

describe("AI reply unwrapping", () => {
  // The core prompt talks about "<译泽>" tags while engine.js sends plain text, so
  // some models answer with their own wrapper. It must never reach the page.
  function engineReturning(chunks) {
    const core = {
      buildTranslationMessages: () => ({ system: "sys", assistant: "ok" }),
      streamChat: async ({ onChunk }) => {
        for (const c of chunks) onChunk(c);
        return { totalChunks: chunks.length };
      },
      formatAiError: (e) => ({ message: String(e) }),
      codeToLanguageNameInEnglish: () => "Chinese",
    };
    return createEngine({
      core,
      config: {
        ...baseConfig,
        defaultEngine: "ai",
        ai: { provider: "ollama-cloud", apiKey: "k", model: "m", reasoning: "lowest", baseURL: "" },
      },
    });
  }

  it("strips the <译译> wrapper the model invents", async () => {
    const engine = engineReturning(["<译译>", "你好世界", "</译译>"]);
    const out = await engine.translateBatch(["Hello world"]);
    expect(out.translations).toEqual(["你好世界"]);
  });

  it("strips the <译泽> spelling from the prompt as well", async () => {
    const engine = engineReturning(["<译泽>你好世界</译泽>"]);
    const out = await engine.translateBatch(["Hello world"]);
    expect(out.translations).toEqual(["你好世界"]);
  });

  it("strips a wrapper split across whitespace and newlines", async () => {
    const engine = engineReturning(["<译译>\n  你好世界\n</译译>"]);
    const out = await engine.translateBatch(["Hello world"]);
    expect(out.translations).toEqual(["你好世界"]);
  });

  it("leaves a plain reply untouched", async () => {
    const engine = engineReturning(["你好世界"]);
    const out = await engine.translateBatch(["Hello world"]);
    expect(out.translations).toEqual(["你好世界"]);
  });

  it("keeps angle brackets that belong to the prose", async () => {
    const engine = engineReturning(["在 HTML 里 <br> 表示换行"]);
    const out = await engine.translateBatch(["In HTML <br> means a line break"]);
    expect(out.translations).toEqual(["在 HTML 里 <br> 表示换行"]);
  });
});
