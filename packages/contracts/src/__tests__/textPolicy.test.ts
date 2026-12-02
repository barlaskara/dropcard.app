import { describe, expect, it } from "vitest";
import { containsDisallowedLink, validateTextNoLinks } from "../safety/textPolicy";

describe("textPolicy link detection", () => {
  it("blocks explicit URLs, shortlinks, domains, IPs, Markdown links, and obfuscated links", () => {
    const disallowed = [
      "Check https://example.com right now",
      "Visit http://dropnote.ch/test",
      "Go to www.example.org/hello",
      "Find me at example.com",
      "Telegram: t.me/my_user",
      "Message me on wa.me/41790000000",
      "Open bit.ly/3xYz",
      "Join discord.gg/abc123",
      "Look at [my page](https://evil.test)",
      "Ping me on example[.]com",
      "Visit example(.)org",
      "Try example[dot]io",
      "Server at 192.168.1.50/admin",
      "Check 1.2.3.4:8080",
      "Email test@foo.ch via mailto:foo@bar.ch",
      "Check portal.uni.at",
    ];

    for (const sample of disallowed) {
      expect(containsDisallowedLink(sample), `Expected link rejection for: ${sample}`).toBe(true);
      expect(validateTextNoLinks(sample).ok).toBe(false);
    }
  });

  it("allows plain @handles, decimals, abbreviations, and normal punctuation", () => {
    const allowed = [
      "Hi! Meet by the red tram stop?",
      "Ping @sarah_k when you arrive",
      "About 3.5 km away from here",
      "Prices are around 12.50 CHF",
      "Bring snacks, e.g. pretzels or fruit.",
      "I like tea, i.e. green tea.",
      "Sorry I meant Mrs. Doubtfire!",
      "I went home.It was raining",
      "Wait...really?!",
      "Good morning! Are you near Lindenhof today?",
    ];

    for (const sample of allowed) {
      expect(containsDisallowedLink(sample), `Expected text-only allowance for: ${sample}`).toBe(false);
      expect(validateTextNoLinks(sample).ok).toBe(true);
    }
  });
});
