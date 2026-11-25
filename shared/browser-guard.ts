/**
 * Pure ES5 inline <head> guard script that detects unsupported browsers before
 * Vue / Nuxt / Tailwind CSS v4 boot, prevents runtime crashes, hides #__nuxt,
 * and renders a clean, dependency-free guidance screen listing minimum supported
 * browser versions and a copy-link action.
 *
 * Minimum supported browser floor (aligned with Tailwind CSS v4 `@layer`,
 * WebCrypto / ES2020 modules, and DropNote's camera & vision stack):
 * - Safari / iOS (all iOS browsers use WebKit): 15.4+
 * - Google Chrome / Android Chrome: 100+
 * - Microsoft Edge: 100+
 * - Mozilla Firefox: 100+
 * - Samsung Internet: 18+
 * - Opera: 86+
 */

export const SUPPORTED_BROWSERS_SUMMARY = [
  { name: "Safari / iOS", version: "15.4+" },
  { name: "Google Chrome", version: "100+" },
  { name: "Microsoft Edge", version: "100+" },
  { name: "Mozilla Firefox", version: "100+" },
  { name: "Samsung Internet", version: "18+" },
] as const;

export const UNSUPPORTED_BROWSER_GUARD_SCRIPT = `(function () {
  try {
    var w = window;
    var d = document;
    if (!w || !d) return;

    var ua = (w.navigator && w.navigator.userAgent) ? String(w.navigator.userAgent) : "";

    // Never block search engines or social link-preview crawlers
    if (/googlebot|bingbot|duckduckbot|yandex|baiduspider|facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|applebot|petalbot|semrushbot|ahrefsbot/i.test(ua)) {
      return;
    }

    function parseNum(v) {
      var n = parseInt(v, 10);
      return isNaN(n) ? 0 : n;
    }

    var unsupported = false;
    var detected = "";
    var isIos = false;
    var m;

    // 1. Internet Explorer & Legacy EdgeHTML
    if (/MSIE |Trident\\/|Edge\\//i.test(ua)) {
      unsupported = true;
      detected = /Edge\\//i.test(ua) ? "Legacy Microsoft Edge" : "Internet Explorer";
    }

    // 2. iOS / iPadOS WebKit (all iOS browsers share the OS WebKit engine)
    if (!unsupported && /iPhone|iPad|iPod/i.test(ua)) {
      m = ua.match(/OS (\\d+)[_.](\\d+)/i);
      if (m) {
        var iosMaj = parseNum(m[1]);
        var iosMin = parseNum(m[2]);
        if (iosMaj < 15 || (iosMaj === 15 && iosMin < 4)) {
          unsupported = true;
          isIos = true;
          var iosBrowser = /CriOS\\//i.test(ua)
            ? "Chrome"
            : /FxiOS\\//i.test(ua)
              ? "Firefox"
              : /EdgiOS\\//i.test(ua)
                ? "Edge"
                : "Safari";
          detected = iosBrowser + " on iOS " + iosMaj + "." + iosMin;
        }
      }
    }

    // 3. Desktop Safari & iPadOS desktop-mode Safari
    if (!unsupported && /Safari\\//i.test(ua) && !/Chrome\\/|Chromium\\/|CriOS\\/|Edg\\/|EdgA\\/|EdgiOS\\/|OPR\\/|FxiOS\\/|Android/i.test(ua)) {
      m = ua.match(/Version\\/(\\d+)(?:\\.(\\d+))?/i);
      if (m) {
        var safMaj = parseNum(m[1]);
        var safMin = parseNum(m[2] || "0");
        if (safMaj < 15 || (safMaj === 15 && safMin < 4)) {
          unsupported = true;
          detected = "Safari " + safMaj + "." + safMin;
        }
      }
    }

    // 4. Samsung Internet
    if (!unsupported && /SamsungBrowser\\//i.test(ua)) {
      m = ua.match(/SamsungBrowser\\/(\\d+)/i);
      if (m && parseNum(m[1]) < 18) {
        unsupported = true;
        detected = "Samsung Internet " + m[1];
      }
    }

    // 5. Chromium Microsoft Edge
    if (!unsupported && /Edg(?:A)?\\//i.test(ua)) {
      m = ua.match(/Edg(?:A)?\\/(\\d+)/i);
      if (m && parseNum(m[1]) < 100) {
        unsupported = true;
        detected = "Microsoft Edge " + m[1];
      }
    }

    // 6. Opera
    if (!unsupported && /OPR\\//i.test(ua)) {
      m = ua.match(/OPR\\/(\\d+)/i);
      if (m && parseNum(m[1]) < 86) {
        unsupported = true;
        detected = "Opera " + m[1];
      }
    }

    // 7. Firefox
    if (!unsupported && /Firefox\\//i.test(ua) && !/Seamonkey\\//i.test(ua)) {
      m = ua.match(/Firefox\\/(\\d+)/i);
      if (m && parseNum(m[1]) < 100) {
        unsupported = true;
        detected = "Firefox " + m[1];
      }
    }

    // 8. Chrome / Chromium
    if (!unsupported && /(?:Chrome|Chromium)\\//i.test(ua) && !/Edg\\/|EdgA\\/|OPR\\/|SamsungBrowser\\//i.test(ua)) {
      m = ua.match(/(?:Chrome|Chromium)\\/(\\d+)/i);
      if (m && parseNum(m[1]) < 100) {
        unsupported = true;
        detected = "Chrome " + m[1];
      }
    }

    // 9. Core feature fallback check for unknown/embedded WebViews
    if (!unsupported) {
      var missingCore =
        typeof w.Promise !== "function" ||
        typeof w.fetch !== "function" ||
        typeof w.Map !== "function" ||
        typeof w.Set !== "function" ||
        typeof w.Symbol !== "function" ||
        typeof w.URL !== "function" ||
        typeof Object.fromEntries !== "function" ||
        !Array.prototype ||
        typeof Array.prototype.flat !== "function";
      var missingCss = false;
      try {
        missingCss = !w.CSS || typeof w.CSS.supports !== "function" || !w.CSS.supports("selector(:is(*))");
      } catch (eCss) {
        missingCss = true;
      }
      if (missingCore || missingCss) {
        unsupported = true;
        detected = "Outdated browser";
      }
    }

    if (!unsupported) return;

    // Flag app bootstrap and suppress downstream bundle/module errors on legacy engines
    w.__dnUnsupportedBrowser = true;
    w.onerror = function () { return true; };
    try {
      if (w.addEventListener) {
        w.addEventListener("unhandledrejection", function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
        });
      }
    } catch (eRej) {}

    // Inject self-contained CSS 2/3 stylesheet so the page never depends on Tailwind v4
    var css =
      "#__nuxt{display:none!important;}" +
      "html,body{margin:0!important;padding:0!important;background:#fff7ed!important;color:#1c1917!important;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif!important;-webkit-font-smoothing:antialiased;}" +
      "#dn-unsupported-root{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;overflow:auto;-webkit-overflow-scrolling:touch;background:#fff7ed;color:#1c1917;box-sizing:border-box;padding:24px 16px;display:flex;}" +
      ".dn-ub-card{width:100%;max-width:460px;margin:auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:20px;padding:24px;box-sizing:border-box;box-shadow:0 10px 30px rgba(28,25,23,0.08);}" +
      ".dn-ub-brand{font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#ea580c;margin:0 0 8px 0;}" +
      ".dn-ub-title{font-size:22px;line-height:1.25;font-weight:700;margin:0 0 10px 0;color:#1c1917;}" +
      ".dn-ub-copy{font-size:14px;line-height:1.55;color:#57534e;margin:0 0 14px 0;}" +
      ".dn-ub-detected{display:inline-block;font-size:12px;font-weight:600;color:#9a3412;background:#ffedd5;border:1px solid #fed7aa;border-radius:10px;padding:5px 10px;margin:0 0 16px 0;}" +
      ".dn-ub-box{background:#fafaf9;border:1px solid #e7e5e4;border-radius:14px;padding:14px;margin:0 0 16px 0;}" +
      ".dn-ub-box-title{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#44403c;margin:0 0 10px 0;}" +
      ".dn-ub-list{list-style:none;margin:0;padding:0;}" +
      ".dn-ub-item{display:flex;justify-content:space-between;align-items:center;font-size:13px;padding:6px 0;border-top:1px solid #e7e5e4;color:#292524;}" +
      ".dn-ub-item:first-child{border-top:none;padding-top:0;}" +
      ".dn-ub-ver{font-weight:700;color:#0f766e;}" +
      ".dn-ub-tip{font-size:13px;line-height:1.5;color:#44403c;background:#f5f5f4;border-radius:12px;padding:12px;margin:0 0 16px 0;}" +
      ".dn-ub-url-label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#78716c;margin:0 0 6px 0;}" +
      ".dn-ub-url{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;color:#1c1917;background:#fafaf9;border:1px solid #e7e5e4;border-radius:10px;padding:9px 10px;word-break:break-all;margin:0 0 10px 0;}" +
      ".dn-ub-btn{display:block;width:100%;border:none;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;padding:12px 16px;cursor:pointer;text-align:center;}" +
      ".dn-ub-btn:active{opacity:0.9;}" +
      ".dn-ub-status{font-size:12px;color:#0f766e;font-weight:600;text-align:center;min-height:18px;margin:8px 0 0 0;}";

    var styleEl = d.createElement("style");
    styleEl.type = "text/css";
    styleEl.appendChild(d.createTextNode(css));
    var head = d.head || d.getElementsByTagName("head")[0] || d.documentElement;
    if (head) head.appendChild(styleEl);

    function el(tag, className, text) {
      var node = d.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined && text !== null) {
        node.appendChild(d.createTextNode(String(text)));
      }
      return node;
    }

    function renderNotice() {
      if (d.getElementById("dn-unsupported-root")) return;
      var body = d.body;
      if (!body) return;

      var root = el("div");
      root.id = "dn-unsupported-root";
      root.setAttribute("role", "main");

      var card = el("div", "dn-ub-card");
      card.appendChild(el("p", "dn-ub-brand", "DropNote · dropnote.ch"));
      card.appendChild(el("h1", "dn-ub-title", "Please use a newer browser"));

      if (detected) {
        card.appendChild(el("p", "dn-ub-detected", "Detected: " + detected));
      }

      card.appendChild(
        el(
          "p",
          "dn-ub-copy",
          "Your current browser version is too old to run DropNote safely. To prevent crashes and support camera scanning and on-device privacy, please update your browser or open this link on another modern browser or device."
        )
      );

      var box = el("div", "dn-ub-box");
      box.appendChild(el("p", "dn-ub-box-title", "Supported versions & above"));
      var list = el("ul", "dn-ub-list");
      var browsers = [
        ["Safari / iOS", "15.4 or newer"],
        ["Google Chrome", "100 or newer"],
        ["Microsoft Edge", "100 or newer"],
        ["Mozilla Firefox", "100 or newer"],
        ["Samsung Internet", "18 or newer"]
      ];
      for (var i = 0; i < browsers.length; i++) {
        var li = el("li", "dn-ub-item");
        li.appendChild(el("span", "", browsers[i][0]));
        li.appendChild(el("span", "dn-ub-ver", browsers[i][1]));
        list.appendChild(li);
      }
      box.appendChild(list);
      card.appendChild(box);

      card.appendChild(
        el(
          "p",
          "dn-ub-tip",
          isIos
            ? "Tip for iPhone & iPad: All browsers on iOS use Apple's system WebKit engine. Update iOS to 15.4 or newer in Settings, or copy the link below and open it on another device."
            : "Tip: Update your browser to the latest release, or copy the link below and open it in Chrome, Safari, Edge, or Firefox on a modern device."
        )
      );

      var currentUrl = String(w.location && w.location.href ? w.location.href : "https://dropnote.ch");
      card.appendChild(el("p", "dn-ub-url-label", "Page link"));
      card.appendChild(el("div", "dn-ub-url", currentUrl));

      var btn = el("button", "dn-ub-btn", "Copy link to open elsewhere");
      btn.type = "button";
      var status = el("p", "dn-ub-status", "");

      function setStatus(msg) {
        while (status.firstChild) status.removeChild(status.firstChild);
        status.appendChild(d.createTextNode(msg));
      }

      btn.onclick = function () {
        try {
          if (w.navigator && w.navigator.clipboard && w.navigator.clipboard.writeText) {
            w.navigator.clipboard.writeText(currentUrl).then(
              function () { setStatus("Link copied — paste it into a modern browser."); },
              function () { fallbackCopy(); }
            );
            return;
          }
        } catch (eClip) {}
        fallbackCopy();
      };

      function fallbackCopy() {
        try {
          var ta = d.createElement("textarea");
          ta.value = currentUrl;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "-9999px";
          body.appendChild(ta);
          ta.focus();
          ta.select();
          var ok = d.execCommand && d.execCommand("copy");
          body.removeChild(ta);
          setStatus(ok ? "Link copied — paste it into a modern browser." : "Select and copy the link above.");
        } catch (eFallback) {
          setStatus("Select and copy the link above.");
        }
      }

      card.appendChild(btn);
      card.appendChild(status);
      root.appendChild(card);
      body.insertBefore(root, body.firstChild);
    }

    if (d.body) {
      renderNotice();
    } else if (d.addEventListener) {
      d.addEventListener("DOMContentLoaded", renderNotice);
    } else if (w.attachEvent) {
      w.attachEvent("onload", renderNotice);
    }
  } catch (e) {}
})();`;
