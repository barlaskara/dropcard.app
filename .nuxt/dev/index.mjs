import process from 'node:process';globalThis._importMeta_={url:import.meta.url,env:process.env};import os, { tmpdir } from 'node:os';
import { defineEventHandler, handleCacheHeaders, splitCookiesString, createEvent, fetchWithEvent, isEvent, eventHandler, setHeaders, createError, sendRedirect, proxyRequest, getRequestProtocol, getRequestHost, getRequestURL, readRawBody, getRequestHeader, isError, setResponseHeaders, setResponseStatus, send, setResponseHeader, appendResponseHeader, getResponseHeader, getRequestHeaders, removeResponseHeader, writeEarlyHints, getQuery as getQuery$1, getRequestWebStream, createApp, createRouter as createRouter$1, toNodeListener, lazyEventHandler, getResponseStatus, getRouterParam, readBody, getHeader, getCookie, setCookie, getRequestIP, toWebRequest } from 'file:///app/applet/node_modules/h3/dist/index.mjs';
import { Server } from 'node:http';
import path, { resolve, dirname, join } from 'node:path';
import nodeCrypto from 'node:crypto';
import { isMainThread, parentPort, threadId } from 'node:worker_threads';
import { escapeHtml } from 'file:///app/applet/node_modules/@vue/shared/dist/shared.cjs.js';
import viteNodeEntry_mjs from 'file:///app/applet/node_modules/@nuxt/vite-builder/dist/vite-node-entry.mjs';
import { viteNodeFetch } from 'file:///app/applet/node_modules/@nuxt/vite-builder/dist/vite-node.mjs';
import { z } from 'file:///app/applet/node_modules/zod/index.js';
import { createClient } from 'file:///app/applet/node_modules/@supabase/supabase-js/dist/index.mjs';
import fs$1, { existsSync, readFileSync, promises } from 'node:fs';
import process$1 from 'node:process';
import fs, { readFile } from 'node:fs/promises';
import { stringify, uneval } from 'file:///app/applet/node_modules/devalue/src/index.js';
import { parseURL, withQuery, getQuery, withoutBase, joinURL, withTrailingSlash, decodePath, withLeadingSlash, withoutTrailingSlash, joinRelativeURL } from 'file:///app/applet/node_modules/ufo/dist/index.mjs';
import { createRenderer, getRequestDependencies, getPreloadLinks, getPrefetchLinks } from 'file:///app/applet/node_modules/vue-bundle-renderer/dist/runtime.mjs';
import destr, { destr as destr$1 } from 'file:///app/applet/node_modules/destr/dist/index.mjs';
import { createHead as createHead$1, propsToString, renderSSRHead } from 'file:///app/applet/node_modules/unhead/dist/server.mjs';
import { createHooks } from 'file:///app/applet/node_modules/nitropack/node_modules/hookable/dist/index.mjs';
import { createFetch, Headers as Headers$1 } from 'file:///app/applet/node_modules/ofetch/dist/node.mjs';
import { fetchNodeRequestHandler, callNodeRequestHandler } from 'file:///app/applet/node_modules/node-mock-http/dist/index.mjs';
import { createStorage, prefixStorage } from 'file:///app/applet/node_modules/unstorage/dist/index.mjs';
import unstorage_47drivers_47fs from 'file:///app/applet/node_modules/unstorage/drivers/fs.mjs';
import { digest } from 'file:///app/applet/node_modules/ohash/dist/index.mjs';
import { klona } from 'file:///app/applet/node_modules/klona/dist/index.mjs';
import defu, { defuFn, defu as defu$1 } from 'file:///app/applet/node_modules/defu/dist/defu.mjs';
import { snakeCase } from 'file:///app/applet/node_modules/scule/dist/index.mjs';
import { getContext } from 'file:///app/applet/node_modules/nitropack/node_modules/unctx/dist/index.mjs';
import { toRouteMatcher, createRouter } from 'file:///app/applet/node_modules/radix3/dist/index.mjs';
import consola, { consola as consola$1 } from 'file:///app/applet/node_modules/consola/dist/index.mjs';
import { ErrorParser } from 'file:///app/applet/node_modules/youch-core/build/index.js';
import { Youch } from 'file:///app/applet/node_modules/youch/build/index.js';
import { SourceMapConsumer } from 'file:///app/applet/node_modules/source-map/source-map.js';
import { defineDiagnostics, createConsoleReporter } from 'file:///app/applet/node_modules/nostics/dist/index.mjs';
import { ansiFormatter } from 'file:///app/applet/node_modules/nostics/dist/formatters/ansi.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getContext as getContext$1 } from 'file:///app/applet/node_modules/unctx/dist/index.mjs';
import { captureRawStackTrace, parseRawStackTrace } from 'file:///app/applet/node_modules/errx/dist/index.mjs';
import { isRef, toValue, isVNode } from 'file:///app/applet/node_modules/vue/index.mjs';
import _peROSDYHOW5y5BQcYFPpbXZwQTVyV2YS0QOg1QGx5aU from 'file:///app/applet/node_modules/@nuxt/cli/runtime/dev-close-sockets.mjs';
import { formatWithOptions } from 'node:util';
import _Z4Vm0BJMJeyU_KFYzGBgSOBoZ4JOQn4jYmko_KtDwU from 'file:///app/applet/node_modules/@nuxt/vite-builder/dist/ssr-sourcemap.mjs';
import _LB91z6Ht2T49ncvhFWMKIA26eT4mdBc7tIFl06yLKKs from 'file:///app/applet/node_modules/@nuxt/vite-builder/dist/vite-node-warmup.mjs';
import { fileURLToPath } from 'node:url';
import { dirname as dirname$1, resolve as resolve$1 } from 'file:///app/applet/node_modules/pathe/dist/index.mjs';
import { resolveTags, walkResolver } from 'file:///app/applet/node_modules/unhead/dist/utils.mjs';
import { PromisesPlugin, TemplateParamsPlugin, AliasSortingPlugin, SafeInputPlugin } from 'file:///app/applet/node_modules/unhead/dist/plugins.mjs';
import { renderToString } from 'file:///app/applet/node_modules/vue/server-renderer/index.mjs';
import { DeprecationsPlugin } from 'file:///app/applet/node_modules/unhead/dist/legacy.mjs';

const serverAssets = [{"baseName":"server","dir":"/app/applet/server/assets"}];

const assets$1 = createStorage();

for (const asset of serverAssets) {
  assets$1.mount(asset.baseName, unstorage_47drivers_47fs({ base: asset.dir, ignore: (asset?.ignore || []) }));
}

const storage = createStorage({});

storage.mount('/assets', assets$1);

storage.mount('root', unstorage_47drivers_47fs({"driver":"fs","readOnly":true,"base":"/app/applet","ignore":["**/node_modules","**/*.stories.js","**/*.stories.cts","**/*.stories.mts","**/*.stories.ts","**/*.stories.jsx","**/*.stories.tsx","**/*.spec.js","**/*.spec.cts","**/*.spec.mts","**/*.spec.ts","**/*.spec.jsx","**/*.spec.tsx","**/*.test.js","**/*.test.cts","**/*.test.mts","**/*.test.ts","**/*.test.jsx","**/*.test.tsx","**/*.d.cts","**/*.d.mts","**/*.d.ts","**/*.d.vue.cts","**/*.d.vue.mts","**/*.d.vue.ts","**/.pnpm-store","**/.vercel","**/.netlify","**/.wrangler","**/.output","**/.git","**/.cache","**/.data","**/.direnv","/app/applet/vendor","**/node-compile-cache","**/test-results","**/*.sock","/app/applet/.nuxt/analyze","**/.nuxt","**/-*.*"]}));
storage.mount('src', unstorage_47drivers_47fs({"driver":"fs","readOnly":true,"base":"/app/applet/server","ignore":["**/node_modules","**/*.stories.js","**/*.stories.cts","**/*.stories.mts","**/*.stories.ts","**/*.stories.jsx","**/*.stories.tsx","**/*.spec.js","**/*.spec.cts","**/*.spec.mts","**/*.spec.ts","**/*.spec.jsx","**/*.spec.tsx","**/*.test.js","**/*.test.cts","**/*.test.mts","**/*.test.ts","**/*.test.jsx","**/*.test.tsx","**/*.d.cts","**/*.d.mts","**/*.d.ts","**/*.d.vue.cts","**/*.d.vue.mts","**/*.d.vue.ts","**/.pnpm-store","**/.vercel","**/.netlify","**/.wrangler","**/.output","**/.git","**/.cache","**/.data","**/.direnv","**/node-compile-cache","**/test-results","**/*.sock","**/-*.*"]}));
storage.mount('build', unstorage_47drivers_47fs({"driver":"fs","readOnly":false,"base":"/app/applet/.nuxt"}));
storage.mount('cache', unstorage_47drivers_47fs({"driver":"fs","readOnly":false,"base":"/app/applet/.nuxt/cache"}));
storage.mount('data', unstorage_47drivers_47fs({"driver":"fs","base":"/app/applet/.data/kv"}));

function useStorage(base = "") {
  return base ? prefixStorage(storage, base) : storage;
}

const Hasher = /* @__PURE__ */ (() => {
  class Hasher2 {
    buff = "";
    #context = /* @__PURE__ */ new Map();
    write(str) {
      this.buff += str;
    }
    dispatch(value) {
      const type = value === null ? "null" : typeof value;
      return this[type](value);
    }
    object(object) {
      if (object && typeof object.toJSON === "function") {
        return this.object(object.toJSON());
      }
      const objString = Object.prototype.toString.call(object);
      let objType = "";
      const objectLength = objString.length;
      objType = objectLength < 10 ? "unknown:[" + objString + "]" : objString.slice(8, objectLength - 1);
      objType = objType.toLowerCase();
      let objectNumber = null;
      if ((objectNumber = this.#context.get(object)) === void 0) {
        this.#context.set(object, this.#context.size);
      } else {
        return this.dispatch("[CIRCULAR:" + objectNumber + "]");
      }
      if (typeof Buffer !== "undefined" && Buffer.isBuffer && Buffer.isBuffer(object)) {
        this.write("buffer:");
        return this.write(object.toString("utf8"));
      }
      if (objType !== "object" && objType !== "function" && objType !== "asyncfunction") {
        if (this[objType]) {
          this[objType](object);
        } else {
          this.unknown(object, objType);
        }
      } else {
        const keys = Object.keys(object).sort();
        const extraKeys = [];
        this.write("object:" + (keys.length + extraKeys.length) + ":");
        const dispatchForKey = (key) => {
          this.dispatch(key);
          this.write(":");
          this.dispatch(object[key]);
          this.write(",");
        };
        for (const key of keys) {
          dispatchForKey(key);
        }
        for (const key of extraKeys) {
          dispatchForKey(key);
        }
      }
    }
    array(arr, unordered) {
      unordered = unordered === void 0 ? false : unordered;
      this.write("array:" + arr.length + ":");
      if (!unordered || arr.length <= 1) {
        for (const entry of arr) {
          this.dispatch(entry);
        }
        return;
      }
      const contextAdditions = /* @__PURE__ */ new Map();
      const entries = arr.map((entry) => {
        const hasher = new Hasher2();
        hasher.dispatch(entry);
        for (const [key, value] of hasher.#context) {
          contextAdditions.set(key, value);
        }
        return hasher.toString();
      });
      this.#context = contextAdditions;
      entries.sort();
      return this.array(entries, false);
    }
    date(date) {
      return this.write("date:" + date.toJSON());
    }
    symbol(sym) {
      return this.write("symbol:" + sym.toString());
    }
    unknown(value, type) {
      this.write(type);
      if (!value) {
        return;
      }
      this.write(":");
      if (value && typeof value.entries === "function") {
        return this.array(
          [...value.entries()],
          true
          /* ordered */
        );
      }
    }
    error(err) {
      return this.write("error:" + err.toString());
    }
    boolean(bool) {
      return this.write("bool:" + bool);
    }
    string(string) {
      this.write("string:" + string.length + ":");
      this.write(string);
    }
    function(fn) {
      this.write("fn:");
      if (isNativeFunction(fn)) {
        this.dispatch("[native]");
      } else {
        this.dispatch(fn.toString());
      }
    }
    number(number) {
      return this.write("number:" + number);
    }
    null() {
      return this.write("Null");
    }
    undefined() {
      return this.write("Undefined");
    }
    regexp(regex) {
      return this.write("regex:" + regex.toString());
    }
    arraybuffer(arr) {
      this.write("arraybuffer:");
      return this.dispatch(new Uint8Array(arr));
    }
    url(url) {
      return this.write("url:" + url.toString());
    }
    map(map) {
      this.write("map:");
      const arr = [...map];
      return this.array(arr, false);
    }
    set(set) {
      this.write("set:");
      const arr = [...set];
      return this.array(arr, false);
    }
    bigint(number) {
      return this.write("bigint:" + number.toString());
    }
  }
  for (const type of [
    "uint8array",
    "uint8clampedarray",
    "unt8array",
    "uint16array",
    "unt16array",
    "uint32array",
    "unt32array",
    "float32array",
    "float64array"
  ]) {
    Hasher2.prototype[type] = function(arr) {
      this.write(type + ":");
      return this.array([...arr], false);
    };
  }
  function isNativeFunction(f) {
    if (typeof f !== "function") {
      return false;
    }
    return Function.prototype.toString.call(f).slice(
      -15
      /* "[native code] }".length */
    ) === "[native code] }";
  }
  return Hasher2;
})();
function serialize(object) {
  const hasher = new Hasher();
  hasher.dispatch(object);
  return hasher.buff;
}
function hash(value) {
  return digest(typeof value === "string" ? value : serialize(value)).replace(/[-_]/g, "").slice(0, 10);
}

function defaultCacheOptions() {
  return {
    name: "_",
    base: "/cache",
    swr: true,
    maxAge: 1
  };
}
function defineCachedFunction(fn, opts = {}) {
  opts = { ...defaultCacheOptions(), ...opts };
  const pending = {};
  const group = opts.group || "nitro/functions";
  const name = opts.name || fn.name || "_";
  const integrity = opts.integrity || hash([fn, opts]);
  const validate = opts.validate || ((entry) => entry.value !== void 0);
  async function get(key, resolver, shouldInvalidateCache, event) {
    const cacheKey = [opts.base, group, name, key + ".json"].filter(Boolean).join(":").replace(/:\/$/, ":index");
    let entry = await useStorage().getItem(cacheKey).catch((error) => {
      console.error(`[cache] Cache read error.`, error);
      useNitroApp().captureError(error, { event, tags: ["cache"] });
    }) || {};
    if (typeof entry !== "object") {
      entry = {};
      const error = new Error("Malformed data read from cache.");
      console.error("[cache]", error);
      useNitroApp().captureError(error, { event, tags: ["cache"] });
    }
    const ttl = (opts.maxAge ?? 0) * 1e3;
    if (ttl) {
      entry.expires = Date.now() + ttl;
    }
    const expired = shouldInvalidateCache || entry.integrity !== integrity || ttl && Date.now() - (entry.mtime || 0) > ttl || validate(entry) === false;
    const _resolve = async () => {
      const isPending = pending[key];
      if (!isPending) {
        if (entry.value !== void 0 && (opts.staleMaxAge || 0) >= 0 && opts.swr === false) {
          entry.value = void 0;
          entry.integrity = void 0;
          entry.mtime = void 0;
          entry.expires = void 0;
        }
        pending[key] = Promise.resolve(resolver());
      }
      try {
        entry.value = await pending[key];
      } catch (error) {
        if (!isPending) {
          delete pending[key];
        }
        throw error;
      }
      if (!isPending) {
        entry.mtime = Date.now();
        entry.integrity = integrity;
        delete pending[key];
        if (validate(entry) !== false) {
          let setOpts;
          if (opts.maxAge && !opts.swr) {
            setOpts = { ttl: opts.maxAge };
          }
          const promise = useStorage().setItem(cacheKey, entry, setOpts).catch((error) => {
            console.error(`[cache] Cache write error.`, error);
            useNitroApp().captureError(error, { event, tags: ["cache"] });
          });
          if (event?.waitUntil) {
            event.waitUntil(promise);
          }
        } else if (opts._removeStaleOnInvalid?.(entry)) {
          const promise = useStorage().removeItem(cacheKey).catch((error) => {
            console.error(`[cache] Cache remove error.`, error);
            useNitroApp().captureError(error, { event, tags: ["cache"] });
          });
          if (event?.waitUntil) {
            event.waitUntil(promise);
          }
        }
      }
    };
    const _resolvePromise = expired ? _resolve() : Promise.resolve();
    if (entry.value === void 0) {
      await _resolvePromise;
    } else if (expired && event && event.waitUntil) {
      event.waitUntil(_resolvePromise);
    }
    if (opts.swr && validate(entry) !== false) {
      _resolvePromise.catch((error) => {
        console.error(`[cache] SWR handler error.`, error);
        useNitroApp().captureError(error, { event, tags: ["cache"] });
      });
      return entry;
    }
    return _resolvePromise.then(() => entry);
  }
  return async (...args) => {
    const shouldBypassCache = await opts.shouldBypassCache?.(...args);
    if (shouldBypassCache) {
      return fn(...args);
    }
    const key = await (opts.getKey || getKey)(...args);
    const shouldInvalidateCache = await opts.shouldInvalidateCache?.(...args);
    const entry = await get(
      key,
      () => fn(...args),
      shouldInvalidateCache,
      args[0] && isEvent(args[0]) ? args[0] : void 0
    );
    let value = entry.value;
    if (opts.transform) {
      value = await opts.transform(entry, ...args) || value;
    }
    return value;
  };
}
function cachedFunction(fn, opts = {}) {
  return defineCachedFunction(fn, opts);
}
function getKey(...args) {
  return args.length > 0 ? hash(args) : "";
}
function escapeKey(key) {
  return String(key).replace(/\W/g, "");
}
function defineCachedEventHandler(handler, opts = defaultCacheOptions()) {
  const variableHeaderNames = (opts.varies || []).filter(Boolean).map((h) => h.toLowerCase()).sort();
  const _opts = {
    ...opts,
    getKey: async (event) => {
      const _methodSuffix = event.method === "HEAD" ? ":HEAD" : "";
      const customKey = await opts.getKey?.(event);
      if (customKey) {
        return escapeKey(customKey) + _methodSuffix;
      }
      const _path = event.node.req.originalUrl || event.node.req.url || event.path;
      let _pathname;
      try {
        _pathname = escapeKey(decodeURI(parseURL(_path).pathname)).slice(0, 16) || "index";
      } catch {
        _pathname = "-";
      }
      const _hashedPath = `${_pathname}.${hash(_path)}`;
      const _headers = variableHeaderNames.map((header) => [header, event.node.req.headers[header]]).map(([name, value]) => `${escapeKey(name)}.${hash(value)}`);
      return [_hashedPath, ..._headers].join(":") + _methodSuffix;
    },
    validate: (entry) => {
      if (!entry.value) {
        return false;
      }
      if (entry.value.code >= 400) {
        return false;
      }
      if (entry.value.body === void 0) {
        return false;
      }
      if (entry.value.headers.etag === "undefined" || entry.value.headers["last-modified"] === "undefined") {
        return false;
      }
      if (!isCacheableResponse(entry.value.headers, variableHeaderNames)) {
        return false;
      }
      return true;
    },
    _removeStaleOnInvalid: (entry) => !!entry.value && !isCacheableResponse(entry.value.headers, variableHeaderNames),
    group: opts.group || "nitro/handlers",
    integrity: opts.integrity || hash([handler, opts])
  };
  const _resolveResponse = async (incomingEvent) => {
    const variableHeaders = {};
    for (const header of variableHeaderNames) {
      const value = incomingEvent.node.req.headers[header];
      if (value !== void 0) {
        variableHeaders[header] = value;
      }
    }
    const reqProxy = cloneWithProxy(incomingEvent.node.req, {
      headers: variableHeaders
    });
    const resHeaders = {};
    let _resSendBody;
    const resProxy = cloneWithProxy(incomingEvent.node.res, {
      statusCode: 200,
      writableEnded: false,
      writableFinished: false,
      headersSent: false,
      closed: false,
      getHeader(name) {
        return resHeaders[name];
      },
      setHeader(name, value) {
        resHeaders[name] = value;
        return this;
      },
      getHeaderNames() {
        return Object.keys(resHeaders);
      },
      hasHeader(name) {
        return name in resHeaders;
      },
      removeHeader(name) {
        delete resHeaders[name];
      },
      appendHeader(name, value) {
        const values = [resHeaders[name], value].flat().filter((v) => v !== void 0).map(String);
        resHeaders[name] = values.length === 1 ? values[0] : values;
        return this;
      },
      getHeaders() {
        return resHeaders;
      },
      end(chunk, arg2, arg3) {
        if (typeof chunk === "string") {
          _resSendBody = chunk;
        }
        if (typeof arg2 === "function") {
          arg2();
        }
        if (typeof arg3 === "function") {
          arg3();
        }
        return this;
      },
      write(chunk, arg2, arg3) {
        if (typeof chunk === "string") {
          _resSendBody = chunk;
        }
        if (typeof arg2 === "function") {
          arg2(void 0);
        }
        if (typeof arg3 === "function") {
          arg3();
        }
        return true;
      },
      writeHead(statusCode, headers2) {
        this.statusCode = statusCode;
        if (headers2) {
          if (Array.isArray(headers2) || typeof headers2 === "string") {
            throw new TypeError("Raw headers  is not supported.");
          }
          for (const header in headers2) {
            const value = headers2[header];
            if (value !== void 0) {
              this.setHeader(header, value);
            }
          }
        }
        return this;
      }
    });
    const event = createEvent(reqProxy, resProxy);
    event._path = incomingEvent._path;
    event.fetch = (url, fetchOptions) => fetchWithEvent(event, url, fetchOptions, {
      fetch: useNitroApp().localFetch
    });
    event.$fetch = (url, fetchOptions) => fetchWithEvent(event, url, fetchOptions, {
      fetch: globalThis.$fetch
    });
    event.waitUntil = incomingEvent.waitUntil;
    event.context = incomingEvent.context;
    event.context.cache = {
      options: _opts
    };
    const body = await handler(event) || _resSendBody;
    const headers = event.node.res.getHeaders();
    headers.etag = String(headers.Etag || headers.etag || `W/"${hash(body)}"`);
    headers["last-modified"] = String(
      headers["Last-Modified"] || headers["last-modified"] || (/* @__PURE__ */ new Date()).toUTCString()
    );
    const cacheControl = [];
    if (!isCacheableResponse(headers, variableHeaderNames)) ; else if (opts.swr) {
      if (opts.maxAge) {
        cacheControl.push(`s-maxage=${opts.maxAge}`);
      }
      if (opts.staleMaxAge) {
        cacheControl.push(`stale-while-revalidate=${opts.staleMaxAge}`);
      } else {
        cacheControl.push("stale-while-revalidate");
      }
    } else if (opts.maxAge) {
      cacheControl.push(`max-age=${opts.maxAge}`);
    }
    if (cacheControl.length > 0) {
      headers["cache-control"] = cacheControl.join(", ");
    }
    const cacheEntry = {
      code: event.node.res.statusCode,
      headers,
      body
    };
    responseOrigins.set(cacheEntry, incomingEvent);
    return cacheEntry;
  };
  const _cachedHandler = cachedFunction(
    // Anonymous wrapper keeps the default cache name (`fn.name` fallback) unchanged
    (event) => _resolveResponse(event),
    _opts
  );
  return defineEventHandler(async (event) => {
    if (event.method !== "GET" && event.method !== "HEAD" || event.node.req.headers.range !== void 0) {
      return handler(event);
    }
    if (opts.headersOnly) {
      if (handleCacheHeaders(event, { maxAge: opts.maxAge })) {
        return;
      }
      return handler(event);
    }
    let response = await _cachedHandler(
      event
    );
    let isCacheable = isCacheableResponse(
      response.headers,
      variableHeaderNames
    );
    if (!isCacheable && responseOrigins.get(response) !== event) {
      response = await _resolveResponse(event);
      isCacheable = isCacheableResponse(response.headers, variableHeaderNames);
    }
    if (event.node.res.headersSent || event.node.res.writableEnded) {
      return response.body;
    }
    const isOrigin = responseOrigins.get(response) === event;
    if (isCacheable && handleCacheHeaders(event, {
      modifiedTime: new Date(response.headers["last-modified"]),
      etag: response.headers.etag,
      maxAge: opts.maxAge
    })) {
      return;
    }
    event.node.res.statusCode = response.code;
    for (const name in response.headers) {
      const value = response.headers[name];
      if (name.toLowerCase() === "set-cookie") {
        if (isOrigin && value !== void 0) {
          event.node.res.appendHeader(
            name,
            splitCookiesString(value)
          );
        }
      } else {
        if (value !== void 0) {
          event.node.res.setHeader(name, value);
        }
      }
    }
    return response.body;
  });
}
const responseOrigins = /* @__PURE__ */ new WeakMap();
function getHeaderValue(headers, name) {
  const values = [];
  for (const key in headers) {
    if (key.toLowerCase() === name) {
      const value = headers[key];
      if (value !== void 0) {
        values.push(Array.isArray(value) ? value.join(", ") : String(value));
      }
    }
  }
  return values.length > 0 ? values.join(", ") : void 0;
}
const VARY_IGNORED_HEADERS = /* @__PURE__ */ new Set(["accept-encoding"]);
function isCacheableResponse(headers, variableHeaderNames) {
  if (getHeaderValue(headers, "set-cookie") !== void 0) {
    return false;
  }
  const cacheControl = getHeaderValue(headers, "cache-control");
  if (cacheControl && /(?:^|[\s,])(?:private|no-store|no-cache)(?:$|[\s,=])/i.test(cacheControl)) {
    return false;
  }
  const vary = getHeaderValue(headers, "vary");
  if (vary) {
    for (const _name of vary.split(",")) {
      const name = _name.trim().toLowerCase();
      if (!name || VARY_IGNORED_HEADERS.has(name)) {
        continue;
      }
      if (name === "*" || !variableHeaderNames.includes(name)) {
        return false;
      }
    }
  }
  return true;
}
function cloneWithProxy(obj, overrides) {
  return new Proxy(obj, {
    get(target, property, receiver) {
      if (property in overrides) {
        return overrides[property];
      }
      return Reflect.get(target, property, receiver);
    },
    set(target, property, value, receiver) {
      if (property in overrides) {
        overrides[property] = value;
        return true;
      }
      return Reflect.set(target, property, value, receiver);
    }
  });
}
const cachedEventHandler = defineCachedEventHandler;

const inlineAppConfig = {};



const appConfig = defuFn(inlineAppConfig);

function getEnv(key, opts) {
  const envKey = snakeCase(key).toUpperCase();
  return destr(
    process.env[opts.prefix + envKey] ?? process.env[opts.altPrefix + envKey]
  );
}
function _isObject(input) {
  return typeof input === "object" && !Array.isArray(input);
}
function applyEnv(obj, opts, parentKey = "") {
  for (const key in obj) {
    const subKey = parentKey ? `${parentKey}_${key}` : key;
    const envValue = getEnv(subKey, opts);
    if (_isObject(obj[key])) {
      if (_isObject(envValue)) {
        obj[key] = { ...obj[key], ...envValue };
        applyEnv(obj[key], opts, subKey);
      } else if (envValue === void 0) {
        applyEnv(obj[key], opts, subKey);
      } else {
        obj[key] = envValue ?? obj[key];
      }
    } else {
      obj[key] = envValue ?? obj[key];
    }
    if (opts.envExpansion && typeof obj[key] === "string") {
      obj[key] = _expandFromEnv(obj[key]);
    }
  }
  return obj;
}
const envExpandRx = /\{\{([^{}]*)\}\}/g;
function _expandFromEnv(value) {
  return value.replace(envExpandRx, (match, key) => {
    return process.env[key] || match;
  });
}

const _inlineRuntimeConfig = {
  "app": {
    "baseURL": "/",
    "buildId": "dev",
    "buildAssetsDir": "/_nuxt/",
    "cdnURL": ""
  },
  "nitro": {
    "envPrefix": "NUXT_",
    "routeRules": {
      "/__nuxt_error": {
        "cache": false
      },
      "/_nuxt/builds/meta/**": {
        "headers": {
          "cache-control": "public, max-age=31536000, immutable"
        }
      },
      "/_nuxt/builds/**": {
        "headers": {
          "cache-control": "public, max-age=1, immutable"
        }
      }
    }
  },
  "appSecret": "a54ed4d5a140e4a6312c27ce240e5d89366eb3ad6950e32169e74ed44fba8d81",
  "public": {
    "supabaseUrl": "https://bidtbrmsjowcfjonvnms.supabase.co",
    "supabasePublishableKey": "sb_publishable_OcFfR2g4am0qKNFSt3bN_A_MeeaWp28"
  },
  "supabaseUrl": "https://bidtbrmsjowcfjonvnms.supabase.co",
  "supabaseServiceRoleKey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpZHRicm1zam93Y2Zqb252bm1zIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5NDc0NzQzMCwiZXhwIjoyMTEwMzIzNDMwfQ.kNcUOnqKAOTdOf1uUYBa1894ROo0dJ7C5tRm7OvhLOo",
  "supabasePublishableKey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZoa2JqaG1oa2RsZWJtdW1pbGl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NTk0NTUsImV4cCI6MjA5NjQzNTQ1NX0.u32wm9ptclIma-ddSas_pywOvNg_LrrZXy2ohS0AzJw"
};
const envOptions = {
  prefix: "NITRO_",
  altPrefix: _inlineRuntimeConfig.nitro.envPrefix ?? process.env.NITRO_ENV_PREFIX ?? "_",
  envExpansion: _inlineRuntimeConfig.nitro.envExpansion ?? process.env.NITRO_ENV_EXPANSION ?? false
};
const _sharedRuntimeConfig = _deepFreeze(
  applyEnv(klona(_inlineRuntimeConfig), envOptions)
);
function useRuntimeConfig(event) {
  if (!event) {
    return _sharedRuntimeConfig;
  }
  if (event.context.nitro.runtimeConfig) {
    return event.context.nitro.runtimeConfig;
  }
  const runtimeConfig = klona(_inlineRuntimeConfig);
  applyEnv(runtimeConfig, envOptions);
  event.context.nitro.runtimeConfig = runtimeConfig;
  return runtimeConfig;
}
_deepFreeze(klona(appConfig));
function _deepFreeze(object) {
  const propNames = Object.getOwnPropertyNames(object);
  for (const name of propNames) {
    const value = object[name];
    if (value && typeof value === "object") {
      _deepFreeze(value);
    }
  }
  return Object.freeze(object);
}
new Proxy(/* @__PURE__ */ Object.create(null), {
  get: (_, prop) => {
    console.warn(
      "Please use `useRuntimeConfig()` instead of accessing config directly."
    );
    const runtimeConfig = useRuntimeConfig();
    if (prop in runtimeConfig) {
      return runtimeConfig[prop];
    }
    return void 0;
  }
});

getContext("nitro-app", {
  asyncContext: false,
  AsyncLocalStorage: void 0
});

const MAX_DECODE_PASSES = 8;
const PERCENT_ESCAPE_RE = /%([\da-f]{2})/gi;
const HAS_PERCENT_ESCAPE_RE = /%[\da-f]{2}/i;
function canonicalizePath(pathname) {
  let path = pathname;
  for (let pass = 0; HAS_PERCENT_ESCAPE_RE.test(path); pass++) {
    if (pass >= MAX_DECODE_PASSES) {
      return void 0;
    }
    path = path.replace(
      PERCENT_ESCAPE_RE,
      (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))
    );
  }
  const segments = [];
  for (const segment of path.replace(/\\/g, "/").split("/")) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return "/" + segments.join("/");
}
function whatwgPathname(pathname) {
  try {
    return new URL(pathname, "http://_").pathname;
  } catch {
    return void 0;
  }
}
const READINGS = [
  (p) => canonicalizePath(p),
  (p) => {
    const whatwg = whatwgPathname(p);
    return whatwg === void 0 ? void 0 : canonicalizePath(whatwg);
  }
];
function isPathInScope(pathname, base) {
  if (!base || base === "/") {
    return true;
  }
  for (const read of READINGS) {
    const canonicalBase = read(base);
    const canonical = read(pathname);
    if (canonicalBase === void 0 || canonical === void 0) {
      return false;
    }
    if (canonicalBase === "/") {
      continue;
    }
    if (canonical !== canonicalBase && !canonical.startsWith(canonicalBase + "/")) {
      return false;
    }
  }
  return true;
}
function isTargetInScope(target, targetBase) {
  return isPathInScope(
    parseURL(target).pathname || "/",
    parseURL(targetBase).pathname || ""
  );
}
const LEADING_SEPARATORS_RE = (
  // eslint-disable-next-line no-control-regex
  /^(?:[\u0000-\u0020/\\]|%(?:2f|5c|[01][\da-f]|20))+/i
);
function normalizeRedirectPath(path) {
  return path.replace(LEADING_SEPARATORS_RE, "/");
}
function resolveRedirectTarget(path, to, stripBase) {
  if (!to.endsWith("/**")) {
    return path.includes("?") ? withQuery(to, getQuery(path)) : to;
  }
  let targetPath = path;
  if (stripBase) {
    if (!isPathInScope(path.split("?")[0], stripBase)) {
      return void 0;
    }
    targetPath = withoutBase(targetPath, stripBase);
  }
  targetPath = normalizeRedirectPath(targetPath);
  const targetBase = to.slice(0, -3);
  if (targetBase && targetBase !== "/" && !isPathInScope(joinURL("/_", targetPath.split("?")[0]), "/_")) {
    return void 0;
  }
  let target = joinURL(targetBase, targetPath);
  if (!targetBase || targetBase === "/") {
    target = normalizeRedirectPath(target);
    if (!target.startsWith("/")) {
      target = "/" + target;
    }
  }
  if (!isTargetInScope(target, targetBase)) {
    return void 0;
  }
  return target;
}

const config = useRuntimeConfig();
const _routeRulesMatcher = toRouteMatcher(
  createRouter({ routes: config.nitro.routeRules })
);
function createRouteRulesHandler(ctx) {
  return eventHandler((event) => {
    const routeRules = getRouteRules$1(event);
    if (routeRules.headers) {
      setHeaders(event, routeRules.headers);
    }
    if (routeRules.redirect) {
      const target = resolveRedirectTarget(
        event.path,
        routeRules.redirect.to,
        routeRules.redirect._redirectStripBase
      );
      if (target === void 0) {
        throw createError({ statusCode: 400 });
      }
      return sendRedirect(event, target, routeRules.redirect.statusCode);
    }
    if (routeRules.proxy) {
      const target = resolveRuleTarget(
        event,
        routeRules.proxy.to,
        routeRules.proxy._proxyStripBase
      );
      return proxyRequest(event, target, {
        fetch: ctx.localFetch,
        ...routeRules.proxy
      });
    }
  });
}
function resolveRuleTarget(event, to, stripBase) {
  if (!to.endsWith("/**")) {
    if (event.path.includes("?")) {
      return withQuery(to, getQuery(event.path));
    }
    return to;
  }
  const targetBase = to.slice(0, -3);
  let targetPath = event.path;
  if (stripBase) {
    if (!isPathInScope(event.path.split("?")[0], stripBase)) {
      throw createError({ statusCode: 400 });
    }
    targetPath = withoutBase(targetPath, stripBase);
  } else if (targetPath.startsWith("//")) {
    targetPath = targetPath.replace(/^\/+/, "/");
  }
  const target = joinURL(targetBase, targetPath);
  if (!isTargetInScope(target, targetBase)) {
    throw createError({ statusCode: 400 });
  }
  return target;
}
function getRouteRules$1(event) {
  event.context._nitro = event.context._nitro || {};
  if (!event.context._nitro.routeRules) {
    event.context._nitro.routeRules = getRouteRulesForPath(
      withoutBase(event.path.split("?")[0], useRuntimeConfig().app.baseURL)
    );
  }
  return event.context._nitro.routeRules;
}
function getRouteRulesForPath(path) {
  return defu({}, ..._routeRulesMatcher.matchAll(path).reverse());
}

function _captureError(error, type) {
  console.error(`[${type}]`, error);
  useNitroApp().captureError(error, { tags: [type] });
}
function trapUnhandledNodeErrors() {
  process.on(
    "unhandledRejection",
    (error) => _captureError(error, "unhandledRejection")
  );
  process.on(
    "uncaughtException",
    (error) => _captureError(error, "uncaughtException")
  );
}
function joinHeaders(value) {
  return Array.isArray(value) ? value.join(", ") : String(value);
}
function normalizeFetchResponse(response) {
  if (!response.headers.has("set-cookie")) {
    return response;
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: normalizeCookieHeaders(response.headers)
  });
}
function normalizeCookieHeader(header = "") {
  return splitCookiesString(joinHeaders(header));
}
function normalizeCookieHeaders(headers) {
  const outgoingHeaders = new Headers();
  for (const [name, header] of headers) {
    if (name === "set-cookie") {
      for (const cookie of normalizeCookieHeader(header)) {
        outgoingHeaders.append("set-cookie", cookie);
      }
    } else {
      outgoingHeaders.set(name, joinHeaders(header));
    }
  }
  return outgoingHeaders;
}

// src/runtime/utils/event.ts
const ENC_PIPE_RE = /%7C/g;
const ENC_BRACKET_OPEN_RE = /%5B/g;
const ENC_BRACKET_CLOSE_RE = /%5D/g;
const ENC_ENC_SLASH_RE = /%252F/gi;
const HASH_RE = /#/g;
const QUESTION_MARK_RE = /\?/g;
const DOT_SEGMENT_RE = /(?:^|\/)\.{1,2}(?:\/|$)/;
function encodeEventPath(path) {
	const queryIndex = path.indexOf("?");
	if (queryIndex === -1) return encodeVueRouterPath(path);
	return encodeVueRouterPath(path.slice(0, queryIndex)) + path.slice(queryIndex);
}
function encodeVueRouterPath(path) {
	return encodeURI(path).replace(ENC_PIPE_RE, "|").replace(ENC_BRACKET_OPEN_RE, "[").replace(ENC_BRACKET_CLOSE_RE, "]").replace(HASH_RE, "%23").replace(QUESTION_MARK_RE, "%3F").replace(ENC_ENC_SLASH_RE, "%2F");
}
/**
* The response headers of an h3 v1 event, in the shape the renderer writes them in.
*
* Backed by the node response rather than a copy of it, so a header the app sets through
* h3 and a header the renderer sets are the same header, and both are sent.
*/
var NodeResponseHeaders = class {
	res;
	constructor(res) {
		this.res = res;
	}
	get(name) {
		const value = this.res.getHeader(name);
		if (value === void 0) return null;
		return Array.isArray(value) ? value.join(", ") : String(value);
	}
	has(name) {
		return this.res.hasHeader(name);
	}
	set(name, value) {
		this.res.setHeader(name, value);
	}
	append(name, value) {
		const existing = this.res.getHeader(name);
		if (existing === void 0) {
			this.res.setHeader(name, value);
			return;
		}
		this.res.setHeader(name, Array.isArray(existing) ? [...existing, value] : [String(existing), value]);
	}
	delete(name) {
		this.res.removeHeader(name);
	}
	getSetCookie() {
		const value = this.res.getHeader("set-cookie");
		if (value === void 0) return [];
		return Array.isArray(value) ? value.map(String) : [String(value)];
	}
	*entries() {
		const headers = this.res.getHeaders();
		for (const name of Object.keys(headers).sort()) {
			const value = headers[name];
			if (value === void 0) continue;
			if (name === "set-cookie" && Array.isArray(value)) for (const entry of value) yield [name, entry];
			else yield [name, Array.isArray(value) ? value.join(", ") : String(value)];
		}
	}
	*keys() {
		for (const [name] of this.entries()) yield name;
	}
	*values() {
		for (const [, value] of this.entries()) yield value;
	}
	forEach(callback, thisArg) {
		for (const [name, value] of this.entries()) callback.call(thisArg, value, name, this);
	}
	[Symbol.iterator]() {
		return this.entries();
	}
};
const PAYLOAD_METHODS = /* @__PURE__ */ new Set([
	"PATCH",
	"POST",
	"PUT",
	"DELETE"
]);
const BODY_READ_METHODS = /* @__PURE__ */ new Set([
	"arrayBuffer",
	"blob",
	"bytes",
	"formData",
	"json",
	"text"
]);
const RAW_BODY = Symbol.for("h3RawBody");
const requestBodies = /* @__PURE__ */ new WeakMap();
/**
* The request in the web-standard shape, with every read of its body served from the bytes
* h3 v1 caches on the node request.
*
* A body read here and a `readBody(event)` elsewhere in the same request therefore resolve
* to the same bytes whichever happens first, and reading the request twice - directly, from
* a clone, or as a stream - resolves the same bytes each time rather than the second read
* finding a stream the first has drained.
*/
function toWebRequest$1(event) {
	const existing = event.web?.request;
	if (existing) return existing;
	const method = event.method;
	const url = getRequestURL(event, { xForwardedProto: false });
	if (!PAYLOAD_METHODS.has(method)) return new Request(url, {
		method,
		headers: event.headers,
		signal: toRequestSignal(event)
	});
	const request = new Request(url, {
		method,
		headers: event.headers,
		body: getRequestBody(event).stream(),
		signal: toRequestSignal(event),
		duplex: "half"
	});
	const copy = () => getRequestBody(event).read().then((body) => new Response(body, { headers: request.headers }));
	const buffered = new Proxy(request, { get(target, property) {
		if (property === "bodyUsed") return false;
		if (property === "body") return getRequestBody(event).stream();
		if (property === "clone") return () => buffered;
		if (typeof property === "string" && BODY_READ_METHODS.has(property)) return () => copy().then((response) => response[property]());
		const value = Reflect.get(target, property, target);
		return typeof value === "function" ? value.bind(target) : value;
	} });
	return buffered;
}
/**
* Aborts when the client disconnects before the response is finished, the same moment an h3 v1
* handler would catch with `event.node.req.on('close')`.
*/
function toRequestSignal(event) {
	const controller = new AbortController();
	const res = event.node?.res;
	if (typeof res?.once === "function") res.once("close", () => {
		if (!res.writableFinished) controller.abort();
	});
	return controller.signal;
}
/**
* The body of the request, shared by every view of it and by h3's own body helpers.
*
* An unread node request is read incrementally, only as far as a read of the body has
* requested, and the chunks are kept so that later reads resolve the same bytes. A body h3
* has already read, or one the request carries in memory, is served from h3.
*/
function getRequestBody(event) {
	const req = event.node.req;
	let body = requestBodies.get(req);
	if (!body) {
		const hasBody = Number.parseInt(req.headers["content-length"] || "") || /\bchunked\b/i.test(String(req.headers["transfer-encoding"] ?? ""));
		const readByH3 = event._requestBody || req[RAW_BODY] || req.rawBody || req.body;
		body = hasBody && !readByH3 ? toIncrementalBody(req) : toRawBody(event);
		requestBodies.set(req, body);
	}
	return body;
}
function toRawBody(event) {
	const read = () => readRawBody(event, false).then((body) => body ? new Uint8Array(body) : /* @__PURE__ */ new Uint8Array());
	return {
		read,
		stream: () => new ReadableStream({ async pull(controller) {
			const body = await read();
			if (body.byteLength) controller.enqueue(body);
			controller.close();
		} }, { highWaterMark: 0 })
	};
}
function toIncrementalBody(req) {
	const chunks = [];
	let source;
	let done = false;
	let pending;
	const readChunk = () => pending ??= (source ??= req[Symbol.asyncIterator]()).next().then((result) => {
		if (result.done) done = true;
		else chunks.push(result.value);
	}).finally(() => {
		pending = void 0;
	});
	const readAll = async () => {
		while (!done) await readChunk();
		return Buffer.concat(chunks);
	};
	Object.defineProperty(req, RAW_BODY, {
		configurable: true,
		get: readAll
	});
	return {
		read: () => readAll().then((body) => new Uint8Array(body)),
		stream: () => {
			let index = 0;
			return new ReadableStream({ async pull(controller) {
				while (index >= chunks.length && !done) await readChunk();
				if (index < chunks.length) controller.enqueue(new Uint8Array(chunks[index++]));
				else controller.close();
			} }, { highWaterMark: 0 });
		}
	};
}
/**
* The Nuxt context a request nitro made to itself was fetched with: `node-mock-http` carries
* it on the mock request rather than in the h3 event's own context. A request that arrives
* over the network has none, whoever sent it.
*/
function getFetchedRequestContext(event) {
	return event.node.req.__unenv__?.nuxt;
}
/**
* The event the SSR renderer reads, which reaches the h3 v1 event itself through `~app`.
* Of the Nuxt context a request nitro made to itself was fetched with, only the error render
* flag carries over.
*
* Paths with `.` or `..` segments 404, as `url` would resolve them to a page other than the
* one `event.path` names.
*/
function toRequestEvent(event) {
	const queryIndex = event.path.indexOf("?");
	if (DOT_SEGMENT_RE.test(queryIndex === -1 ? event.path : event.path.slice(0, queryIndex))) throw createError({
		statusCode: 404,
		statusMessage: "Page Not Found"
	});
	const requestEvent = toWebView(event);
	if (getFetchedRequestContext(event)?.["~rendering-error"]) event.context.nuxt = {
		"~rendering-error": true,
		...event.context.nuxt
	};
	return requestEvent;
}
function resolveEventURL(event) {
	const url = new URL(`${getRequestProtocol(event, { xForwardedProto: false })}://${getRequestHost(event)}`);
	const path = encodeEventPath(event.path);
	const queryIndex = path.indexOf("?");
	url.pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
	url.search = queryIndex === -1 ? "" : path.slice(queryIndex);
	url.hash = "";
	return url;
}
/**
* Describe an h3 v1 event in the web-standard shape, rather than adapting it in place:
* `event.req` and `event.res` already name the node request and response, and that is the
* shape `useRequestEvent()` and the render hooks must keep seeing.
*
* Everything is resolved on access, and the response is backed by the node response rather
* than a copy of it, so a header the application sets through h3 and a header the renderer
* sets are the same header.
*/
function toWebView(event, resolveURL = () => resolveEventURL(event)) {
	const node = event.node;
	let request;
	let url;
	const res = {
		get status() {
			return node.res.statusCode;
		},
		set status(status) {
			node.res.statusCode = status;
		},
		get statusText() {
			return node.res.statusMessage;
		},
		set statusText(statusText) {
			node.res.statusMessage = statusText;
		},
		headers: new NodeResponseHeaders(node.res)
	};
	const requestEvent = {
		context: event.context,
		res,
		get req() {
			return request ??= toWebRequest$1(event);
		},
		get url() {
			return url ??= resolveURL();
		},
		set url(value) {
			url = value;
			event._path = node.req.url = value.pathname + value.search;
		}
	};
	requestEvent["~app"] = event;
	return requestEvent;
}

// src/runtime/utils/error.ts
/**
* Nitro internal functions extracted from https://github.com/nitrojs/nitro/blob/v2/src/runtime/internal/utils.ts
*/
function isJsonRequest(event) {
	if (hasReqHeader(event, "accept", "text/html")) return false;
	return hasReqHeader(event, "accept", "application/json") || hasReqHeader(event, "user-agent", "curl/") || hasReqHeader(event, "user-agent", "httpie/") || hasReqHeader(event, "sec-fetch-mode", "cors") || event.path.startsWith("/api/") || event.path.endsWith(".json");
}
function hasReqHeader(event, name, includes) {
	const value = getRequestHeader(event, name);
	return !!(value && typeof value === "string" && value.toLowerCase().includes(includes));
}

const appId$1 = "nuxt-app";

const headSymbol = "usehead";
// @__NO_SIDE_EFFECTS__
function vueInstall(head) {
  const plugin = {
    install(app) {
      app.config.globalProperties.$unhead = head;
      app.config.globalProperties.$head = head;
      app.provide(headSymbol, head);
    }
  };
  return plugin.install;
}

const VueResolver = /* @__PURE__ */ Object.assign(
  (_, value) => isRef(value) ? toValue(value) : value,
  // identity for plain non-reactive values, so the SSR default init entry
  // keeps its precomputed fast path (see unhead/server createHead)
  { _static: true }
);

// @__NO_SIDE_EFFECTS__
function createHead(options = {}) {
  const head = createHead$1({
    ...options,
    propResolvers: [VueResolver]
  });
  head.install = vueInstall(head);
  return head;
}

const legacyPlugins = [DeprecationsPlugin, PromisesPlugin, TemplateParamsPlugin, AliasSortingPlugin];

const unheadOptions = {
  disableDefaults: true,
  plugins: legacyPlugins,
};

const renderSSRHeadOptions = {"omitLineBreaks":true};

const NUXT_PRERENDER_NO_SSR_ROUTES = ["/index.html","/200.html","/404.html"];
const NUXT_NO_SCRIPTS_PATTERNS = [];
const NUXT_PAGE_PATTERNS = ["/chat/:chatId","/join/:poolId","/n/:shortId","/pair/:code","/auth","/chats","/debug","/pair","/profile","/radar","/scan","/settings","/spaces","/"];
const NUXT_SSR_STREAMING = false;
const appHead = {"meta":[{"charset":"utf-8"},{"name":"viewport","content":"width=device-width, initial-scale=1, viewport-fit=cover"},{"name":"theme-color","content":"#09090b"},{"name":"description","content":"Drop a digital note. Scan, chat, meet. Zero account, ephemeral by design — sparks fade in 48 hours."},{"property":"og:site_name","content":"Matchbox"},{"property":"og:type","content":"website"},{"property":"og:title","content":"Matchbox — Spark a connection"},{"property":"og:description","content":"Drop a digital note. Scan, chat, meet. Zero account, ephemeral by design — sparks fade in 48 hours."},{"name":"twitter:card","content":"summary_large_image"},{"name":"apple-mobile-web-app-capable","content":"yes"},{"name":"apple-mobile-web-app-status-bar-style","content":"black-translucent"},{"name":"apple-mobile-web-app-title","content":"Matchbox"}],"link":[{"rel":"icon","type":"image/svg+xml","href":"/favicon.svg"},{"rel":"manifest","href":"/manifest.webmanifest"},{"rel":"apple-touch-icon","href":"/icon-192.png"},{"rel":"preconnect","href":"https://fonts.googleapis.com"},{"rel":"preconnect","href":"https://fonts.gstatic.com","crossorigin":""},{"rel":"stylesheet","href":"https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"}],"style":[],"script":[{"innerHTML":"(function(){try{var k='matchbox_theme';var t=localStorage.getItem(k)||'night';var map={night:'dark',ember:'theme-ember dark',paper:'theme-paper light',light:'theme-paper light',mint:'theme-mint light',brutal:'theme-brutal dark',playful:'theme-playful light',editorial:'theme-editorial light'};var cls=map[t]||map.night;var r=document.documentElement;r.classList.remove('dark','light','theme-ember','theme-paper','theme-mint','theme-brutal','theme-playful','theme-editorial');cls.split(' ').forEach(function(c){r.classList.add(c);});r.dataset.theme=t==='light'?'paper':t;}catch(e){}})();","tagPosition":"head"}],"noscript":[],"htmlAttrs":{"lang":"en","class":"dark"},"title":"Matchbox — Spark a connection"};
const appRootTag = "div";
const appRootAttrs = {"id":"__nuxt"};
const appTeleportTag = "div";
const appTeleportAttrs = {"id":"teleports"};
const appSpaLoaderTag = "div";
const appSpaLoaderAttrs = {"id":"__nuxt-loader"};
const appId = "nuxt-app";

// src/runtime/handlers/error.ts
var error_default = async function errorhandler(error, event, { defaultHandler }) {
	if (event.handled) return;
	const isRenderingError = !!(event.context.nuxt?.["~rendering-error"] || getFetchedRequestContext(event)?.["~rendering-error"]);
	let devError;
	let errorCause;
	{
		const errorChannel = await Promise.resolve().then(function () { return errorChannel$1; });
		const isHTTPError = isError(error);
		const isExpected = !error.unhandled && isHTTPError && (error.statusCode || 500) < 500 && !(THROWN_VALUE in error);
		devError = await errorChannel.observeDevError(error, event, {
			expected: isExpected,
			publish: !isRenderingError && true,
			print: !isRenderingError && (error.unhandled ?? !isHTTPError)
		});
		errorCause = errorChannel.serializeErrorCause(error.cause);
	}
	const stacks = snapshotStacks(error) ;
	if (isJsonRequest(event)) {
		if (!devError && true) return;
		const { headers, status, statusText, body } = await defaultHandler(error, event, {
			json: true,
			silent: !!devError
		});
		stacks?.restore();
		setResponseHeaders(event, headers);
		appendVary(event, "accept, sec-fetch-mode");
		setResponseStatus(event, status, statusText);
		return send(event, typeof body === "string" ? body : JSON.stringify(body, null, 2));
	}
	const defaultRes = await defaultHandler(error, event, {
		json: true,
		silent: !!devError
	});
	stacks?.restore();
	if ((error.status || error.statusCode || 500) === 404 && defaultRes.status === 302) {
		setResponseHeaders(event, defaultRes.headers);
		appendVary(event, "accept, sec-fetch-mode");
		setResponseStatus(event, defaultRes.status, defaultRes.statusText);
		return send(event, JSON.stringify(defaultRes.body, null, 2));
	}
	if (typeof defaultRes.body !== "string" && Array.isArray(defaultRes.body.stack)) defaultRes.body.stack = defaultRes.body.stack.join("\n");
	const errorObject = defaultRes.body;
	const url = new URL(errorObject.url);
	errorObject.url = withoutBase(url.pathname, useRuntimeConfig(event).app.baseURL) + url.search + url.hash;
	errorObject.message = error.unhandled ? errorObject.message || "Server Error" : error.message || errorObject.message || "Server Error";
	if (!error.unhandled) errorObject.data ||= error.data;
	errorObject.statusText ||= error.statusText || error.statusMessage;
	delete defaultRes.headers["content-type"];
	delete defaultRes.headers["content-security-policy"];
	setResponseHeaders(event, defaultRes.headers);
	appendVary(event, "accept, sec-fetch-mode");
	if (!isRenderingError) event.context.nuxt = {
		...event.context.nuxt,
		"~rendering-error": true
	};
	const res = isRenderingError ? null : await useNitroApp().localFetch(withQuery(joinURL(useRuntimeConfig(event).app.baseURL, "/__nuxt_error"), {
		...errorObject,
		...errorCause !== void 0 && { cause: JSON.stringify(errorCause) }
	}), {
		headers: event.headers,
		redirect: "manual",
		context: { nuxt: { "~rendering-error": true } }
	}).catch(() => null);
	if (event.handled) return;
	if (!res) {
		setResponseHeader(event, "Content-Type", "text/html;charset=UTF-8");
		if (isRenderingError) setResponseHeader(event, ERROR_PAGE_HEADER, "1");
		else if (devError) {
			const body = await devError.page().catch(() => void 0);
			if (body) return send(event, body);
		}
		const { template } = await Promise.resolve().then(function () { return errorTemplate; });
		errorObject.description = errorObject.message;
		return send(event, template(errorObject));
	}
	let html = await res.text();
	for (const [header, value] of res.headers.entries()) {
		if (header === ERROR_PAGE_HEADER) continue;
		if (header === "set-cookie" || header === "x-nitro-prerender") {
			appendResponseHeader(event, header, value);
			continue;
		}
		setResponseHeader(event, header, value);
	}
	setResponseStatus(event, res.status && res.status !== 200 ? res.status : defaultRes.status, res.statusText || defaultRes.statusText);
	if (devError && typeof html === "string") try {
		html = res.headers.has(ERROR_PAGE_HEADER) ? await devError.page() : await devError.overlay(html);
	} catch {}
	return send(event, html);
};
/** The stacks of an error and its causes as raised, before Nitro rewrites them. */
function snapshotStacks(error) {
	const stacks = [];
	const seen = /* @__PURE__ */ new Set();
	for (let current = error; current instanceof Error && !seen.has(current); current = current.cause) {
		seen.add(current);
		stacks.push([current, current.stack]);
	}
	return { restore() {
		for (const [target, stack] of stacks) if (target.stack !== stack) try {
			Object.defineProperty(target, "stack", {
				value: stack,
				writable: true,
				configurable: true
			});
		} catch {}
	} };
}
/** Set on an error created from a thrown value that was not an `Error`. */
const THROWN_VALUE = Symbol.for("nuxt:dev:thrown");
/** Set when the app's own error page could not render. */
const ERROR_PAGE_HEADER = "x-nuxt-error-page";
/**
* Add `value`'s tokens to the response `vary` header, keeping any already
* present. `*` absorbs everything else, since it means the response varies on
* all headers.
*/
function appendVary(event, value) {
	const incoming = parseVary(value);
	if (!incoming.length) return;
	const existing = parseVary(getResponseHeader(event, "vary"));
	if (existing.includes("*")) return;
	if (incoming.includes("*")) {
		setResponseHeader(event, "vary", "*");
		return;
	}
	const merged = existing.slice();
	for (const token of incoming) if (!merged.includes(token)) merged.push(token);
	setResponseHeader(event, "vary", merged.join(", "));
}
function parseVary(value) {
	return (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []).map((token) => token.trim().toLowerCase()).filter(Boolean);
}

function defineNitroErrorHandler(handler) {
  return handler;
}

const errorHandler$1 = defineNitroErrorHandler(
  async function defaultNitroErrorHandler(error, event) {
    const res = await defaultHandler(error, event);
    if (!event.node?.res.headersSent) {
      setResponseHeaders(event, res.headers);
    }
    setResponseStatus(event, res.status, res.statusText);
    return send(
      event,
      typeof res.body === "string" ? res.body : JSON.stringify(res.body, null, 2)
    );
  }
);
async function defaultHandler(error, event, opts) {
  const isSensitive = error.unhandled || error.fatal;
  const statusCode = error.statusCode || 500;
  const statusMessage = error.statusMessage || "Server Error";
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true });
  if (statusCode === 404) {
    const baseURL = "/";
    if (/^\/[^/]/.test(baseURL) && !url.pathname.startsWith(baseURL)) {
      const redirectTo = `${baseURL}${url.pathname.slice(1)}${url.search}`;
      return {
        status: 302,
        statusText: "Found",
        headers: { location: redirectTo },
        body: `Redirecting...`
      };
    }
  }
  await loadStackTrace(error).catch(consola.error);
  const youch = new Youch();
  if (isSensitive && !opts?.silent) {
    const tags = [error.unhandled && "[unhandled]", error.fatal && "[fatal]"].filter(Boolean).join(" ");
    const ansiError = await (await youch.toANSI(error)).replaceAll(process.cwd(), ".");
    consola.error(
      `[request error] ${tags} [${event.method}] ${url}

`,
      ansiError
    );
  }
  const useJSON = opts?.json ?? !getRequestHeader(event, "accept")?.includes("text/html");
  const headers = {
    "content-type": useJSON ? "application/json" : "text/html",
    // Prevent browser from guessing the MIME types of resources.
    "x-content-type-options": "nosniff",
    // Prevent error page from being embedded in an iframe
    "x-frame-options": "DENY",
    // Prevent browsers from sending the Referer header
    "referrer-policy": "no-referrer",
    // Disable the execution of any js
    "content-security-policy": "script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self';"
  };
  if (statusCode === 404 || !getResponseHeader(event, "cache-control")) {
    headers["cache-control"] = "no-cache";
  }
  const body = useJSON ? {
    error: true,
    url,
    statusCode,
    statusMessage,
    message: error.message,
    data: error.data,
    stack: error.stack?.split("\n").map((line) => line.trim())
  } : await youch.toHTML(error, {
    request: {
      url: url.href,
      method: event.method,
      headers: getRequestHeaders(event)
    }
  });
  return {
    status: statusCode,
    statusText: statusMessage,
    headers,
    body
  };
}
async function loadStackTrace(error) {
  if (!(error instanceof Error)) {
    return;
  }
  const consumerCache = /* @__PURE__ */ new Map();
  let parsed;
  try {
    parsed = await new ErrorParser().defineSourceLoader((frame) => sourceLoader(frame, consumerCache)).parse(error);
  } finally {
    for (const consumer of consumerCache.values()) {
      await consumer.then((c) => c?.destroy()).catch(() => {
      });
    }
  }
  const stack = error.message + "\n" + parsed.frames.map((frame) => fmtFrame(frame)).join("\n");
  Object.defineProperty(error, "stack", { value: stack });
  if (error.cause) {
    await loadStackTrace(error.cause).catch(consola.error);
  }
}
function loadConsumer(fileName, cache) {
  const cached = cache.get(fileName);
  if (cached) {
    return cached;
  }
  const promise = (async () => {
    const rawSourceMap = await readFile(`${fileName}.map`, "utf8").catch(
      () => {
      }
    );
    if (!rawSourceMap) {
      return void 0;
    }
    return await new SourceMapConsumer(rawSourceMap);
  })().catch(() => void 0);
  cache.set(fileName, promise);
  return promise;
}
async function sourceLoader(frame, consumerCache) {
  if (!frame.fileName || frame.fileType !== "fs" || frame.type === "native") {
    return;
  }
  if (frame.type === "app") {
    const bundleFileName = frame.fileName;
    try {
      const consumer = await loadConsumer(bundleFileName, consumerCache);
      if (consumer) {
        const originalPosition = consumer.originalPositionFor({ line: frame.lineNumber, column: frame.columnNumber });
        if (originalPosition.source && originalPosition.line) {
          frame.fileName = resolve(dirname(bundleFileName), originalPosition.source);
          frame.lineNumber = originalPosition.line;
          frame.columnNumber = originalPosition.column || 0;
        }
      }
    } catch {
    }
  }
  const contents = await readFile(frame.fileName, "utf8").catch(() => {
  });
  return contents ? { contents } : void 0;
}
function fmtFrame(frame) {
  if (frame.type === "native") {
    return frame.raw;
  }
  const src = `${frame.fileName || ""}:${frame.lineNumber}:${frame.columnNumber})`;
  return frame.functionName ? `at ${frame.functionName} (${src}` : `at ${src}`;
}

const errorHandlers = [error_default, errorHandler$1];

async function errorHandler(error, event) {
  for (const handler of errorHandlers) {
    try {
      await handler(error, event, { defaultHandler });
      if (event.handled) {
        return; // Response handled
      }
    } catch(error) {
      // Handler itself thrown, log and continue
      console.error(error);
    }
  }
  // H3 will handle fallback
}

const decodeRoutePath = function decodeRoutePath(path) {
	if (!path.includes("%")) return path;
	const queryIndex = path.indexOf("?");
	const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
	try {
		return queryIndex === -1 ? decodeURI(pathname) : decodeURI(pathname) + path.slice(queryIndex);
	} catch {
		return path;
	}
};
const resolveRoutePathDotSegments = function resolveRoutePathDotSegments(path) {
	const queryIndex = path.indexOf("?");
	const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
	if (!/(?:^|\/)(?:\.|%2e)/i.test(pathname)) return path;
	const input = pathname.split("/");
	const output = [];
	const root = pathname.startsWith("/") ? 1 : 0;
	for (const [i, segment] of input.entries()) {
		const dots = /^(?:\.|%2e)(\.|%2e)?$/i.exec(segment);
		if (!dots) {
			output.push(segment);
			continue;
		}
		if (dots[1] && output.length > root) output.pop();
		if (i === input.length - 1) output.push("");
	}
	const resolved = output.join("/");
	return queryIndex === -1 ? resolved : resolved + path.slice(queryIndex);
};
const foldRouteCase = function foldRouteCase(path) {
	return path.replace(/[A-Z]+|[^\0-\x7F]/g, (char) => {
		if (char.charCodeAt(0) < 128) return char.toLowerCase();
		const upper = char.toUpperCase();
		if (upper.length !== 1 || upper.charCodeAt(0) < 128) return char;
		const lower = upper.toLowerCase();
		return lower.length === 1 && lower.toUpperCase() === upper ? lower : upper;
	});
};
const matchAllRouteRules = function matchAllRouteRules(match, path) {
	const matches = match(path);
	if (typeof path !== "string") return matches;
	const split = path.replace(/^[^?]*/, (pathname) => pathname.replace(/%2f/gi, "/"));
	if (split === path) return matches;
	for (const rules of match(split)) if (!matches.includes(rules)) matches.push(rules);
	return matches;
};
const normalizePath = (path, fold) => {
  if (typeof path !== 'string') { return path }
  const decoded = decodeRoutePath(resolveRoutePathDotSegments(path));
  return foldRouteCase(decoded) 
};
const normalizeRouteRulePath = path => normalizePath(path);

// src/runtime/utils/route-rules.ts
let matcher;
function getMatcher() {
	if (!matcher) {
		const routes = {};
		for (const [route, rules] of Object.entries(useRuntimeConfig().nitro?.routeRules || {})) routes[normalizeRouteRulePath(route)] = rules;
		matcher = toRouteMatcher(createRouter({ routes }));
	}
	return matcher;
}
/**
* Resolve the route rules for a path without the base URL. Keys and path are decoded,
* and case-folded unless routing is `sensitive`.
*/
function matchRouteRules(path) {
	return defu$1({}, ...matchAllRouteRules((path) => getMatcher().matchAll(normalizeRouteRulePath(path)), path).reverse());
}
const STRIP_BASE_KEYS = {
	redirect: "_redirectStripBase",
	proxy: "_proxyStripBase"
};
function withRequestStripBases(rules, path, baseURL) {
	for (const [name, key] of Object.entries(STRIP_BASE_KEYS)) {
		const options = rules[name];
		const stripBase = options?.[key];
		if (typeof stripBase !== "string") continue;
		const base = baseURL.replace(/\/$/, "") + stripBase;
		const prefix = path.split("/").slice(0, base.split("/").length).join("/");
		if (prefix !== stripBase && normalizeRouteRulePath(prefix) === normalizeRouteRulePath(base)) rules[name] = {
			...options,
			[key]: prefix
		};
	}
	return rules;
}
/**
* Resolve the route rules for a request, as {@link matchRouteRules} does for its path. The
* strip base of a wildcard `redirect` or `proxy` rule is taken from the request path.
*/
function resolveRequestRouteRules(event) {
	const path = event.path.split("?")[0];
	const baseURL = useRuntimeConfig().app.baseURL;
	return withRequestStripBases(matchRouteRules(withoutBase(path, baseURL)), path, baseURL);
}
/** The route rules for a request, reusing those already resolved for it. */
function getRouteRules(event) {
	const context = event.context._nitro ||= {};
	return context.routeRules ||= resolveRequestRouteRules(event);
}

// src/runtime/plugins/route-rules.ts
var route_rules_default = (nitroApp) => {
	nitroApp.hooks.hook("request", (event) => {
		event.context._nitro ||= {};
		event.context._nitro.routeRules = resolveRequestRouteRules(event);
	});
};

// src/runtime/diagnostics.ts
const ansi$1 = (open, close) => (s) => `\x1B[${open}m${s}\x1B[${close}m`;
const colors$1 = {
	red: ansi$1(31, 39),
	yellow: ansi$1(33, 39),
	cyan: ansi$1(36, 39),
	gray: ansi$1(90, 39),
	bold: ansi$1(1, 22),
	dim: ansi$1(2, 22)
};
/**
* E8xxx
* Nitro server runtime (dev server) diagnostics, sharing the range with the
* SSR renderer.
*/
const docsBase$1 = (code) => `https://nuxt.com/docs/4.x/errors/${code.replace("NUXT_", "").toLowerCase()}`;
const serverDiagnostics = /* #__PURE__ */ defineDiagnostics({
	docsBase: docsBase$1,
	reporters: [/* @__PURE__ */ createConsoleReporter({ formatter: ansiFormatter(colors$1) } )],
	codes: {
		NUXT_E8003: {
			why: (p) => `Failed to stringify dev server logs.${p.error ? ` Received \`${p.error}\`.` : ""}`,
			fix: "You can define your own reducer/reviver for rich types following the instructions in `https://nuxt.com/docs/4.x/api/composables/use-nuxt-app#payload`.",
			docs: false
		},
		NUXT_E8005: {
			why: "Island props cannot contain a `template` key, which the Vue runtime compiler would compile and execute.",
			fix: "Rename the prop (e.g. `templateName`), or disable `vue.runtimeCompiler` if you do not need runtime template compilation.",
			docs: false
		},
		NUXT_E8012: {
			why: (p) => `\`${p.helper}\` from \`nuxt/server\` was called with an h3 event. The handler was defined with h3's \`defineEventHandler\` (auto-imported), which passes a different event.`,
			fix: "Import `defineEventHandler` from `nuxt/server` alongside the helpers. See `https://nuxt.com/docs/4.x/getting-started/upgrade#moving-to-nuxtserver`.",
			docs: false
		}
	}
});

const rootDir = "/app/applet";
const srcDir = "/app/applet/app";

// src/runtime/plugins/dev-server-logs.ts
const devReducers = {
	VNode: (data) => isVNode(data) ? {
		type: data.type,
		props: data.props
	} : void 0,
	URL: (data) => data instanceof URL ? data.toString() : void 0,
	Symbol: (data) => typeof data === "symbol" ? data.description ?? "" : void 0
};
const asyncContext = getContext$1("nuxt-dev", {
	asyncContext: true,
	AsyncLocalStorage
});
var dev_server_logs_default = (nitroApp) => {
	const handler = nitroApp.h3App.handler;
	nitroApp.h3App.handler = (event) => {
		return asyncContext.callAsync({
			logs: [],
			event
		}, () => handler(event));
	};
	onConsoleLog((_log) => {
		const ctx = asyncContext.tryUse();
		if (!ctx) return;
		const rawStack = captureRawStackTrace();
		if (!rawStack || rawStack.includes("runtime/vite-node.mjs")) return;
		const trace = [];
		let filename = "";
		for (const entry of parseRawStackTrace(rawStack)) {
			if (entry.source === globalThis._importMeta_.url) continue;
			if (EXCLUDE_TRACE_RE.test(entry.source)) continue;
			filename ||= entry.source.replace(withTrailingSlash(rootDir), "");
			trace.push({
				...entry,
				source: entry.source.startsWith("file://") ? entry.source.replace("file://", "") : entry.source
			});
		}
		const log = {
			..._log,
			filename,
			stack: trace
		};
		ctx.logs.push(log);
	});
	nitroApp.hooks.hook("afterResponse", () => {
		const ctx = asyncContext.tryUse();
		if (!ctx) return;
		return nitroApp.hooks.callHook("dev:ssr-logs", {
			logs: ctx.logs,
			path: ctx.event.path
		});
	});
	nitroApp.hooks.hook("render:html", (htmlContext) => {
		const ctx = asyncContext.tryUse();
		if (!ctx) return;
		try {
			const reducers = Object.assign(Object.create(null), devReducers, ctx.event.context["~payloadReducers"]);
			htmlContext.bodyAppend.unshift(`<script type="application/json" data-nuxt-logs="${appId$1}">${stringify(ctx.logs, reducers)}<\/script>`);
		} catch (e) {
			serverDiagnostics.NUXT_E8003({
				error: e instanceof Error ? e.toString() : void 0,
				cause: e
			});
		}
	});
};
const EXCLUDE_TRACE_RE = /\/node_modules\/(?:.*\/)?(?:nuxt|nuxt-nightly|nuxt-edge|nuxt3|consola|@vue)\/|core\/runtime\/nitro/;
function onConsoleLog(callback) {
	consola$1.addReporter({ log(logObj) {
		callback(logObj);
	} });
	consola$1.wrapConsole();
}

// src/runtime/server/dev-error/index.ts
/** Base path the dev server owning the channel serves it at. */
const ERROR_CHANNEL_ENV$1 = "NUXT_DEV_ERROR_CHANNEL";
/** `BroadcastChannel` name reports are forwarded on. */
const ERROR_CHANNEL_BROADCAST$1 = "nuxt:dev:error";
const CHANNEL_KEY = Symbol.for("nuxt:dev:error-channel");
let isForwarding = () => false;
/**
* Whether reports are forwarded to a dev server in front rather than served from here.
* Read when the channel is first used, not when this module loads.
*/
function setErrorChannelForwarding(forward) {
	isForwarding = forward;
}
/** The live error channel, forwarding to the dev server in front when there is one. */
function useErrorChannel$1() {
	const store = globalThis;
	store[CHANNEL_KEY] ||= isForwarding() ? Promise.resolve(createForwardingChannel()) : import('file:///app/applet/node_modules/my-bad/dist/channel/index.mjs').then(({ createChannel }) => createOwnedChannel(createChannel({ open: true })));
	return store[CHANNEL_KEY];
}
/** The `BroadcastChannel` reports travel between threads on, which must not hold the process open. It drops every message where none can be opened. */
function openErrorBroadcast() {
	try {
		const broadcast = new BroadcastChannel(ERROR_CHANNEL_BROADCAST$1);
		broadcast.unref?.();
		return broadcast;
	} catch {
		return {
			onmessage: null,
			postMessage() {},
			close() {}
		};
	}
}
function openBroadcast() {
	const broadcast = openErrorBroadcast();
	return {
		broadcast,
		post: (message) => broadcast.postMessage(message)
	};
}
/** A channel of this process, which also relays reports to and from other threads. */
function createOwnedChannel(channel) {
	const { broadcast, post } = openBroadcast();
	broadcast.onmessage = (event) => {
		const message = event.data;
		switch (message?.type) {
			case "nuxt:dev:error:report": return channel.setError(message.report);
			case "nuxt:dev:error:clear": return channel.clearError(message.id);
			case "nuxt:dev:error:log": return channel.log(message.entry);
			case "nuxt:dev:error:warning": return channel.warn(message.report);
			case "nuxt:dev:error:progress": return channel.progress(message.progress);
		}
	};
	post({ type: "nuxt:dev:error:sync" });
	return {
		...channel,
		setError(report, requestId, request) {
			channel.setError(report, requestId, request);
			post({
				type: "nuxt:dev:error:report",
				report,
				requestId,
				request
			});
		},
		clearError(id) {
			channel.clearError(id);
			post({
				type: "nuxt:dev:error:clear",
				id
			});
		},
		get current() {
			return channel.current;
		},
		get clients() {
			return channel.clients;
		},
		get history() {
			return channel.history;
		}
	};
}
function createForwardingChannel() {
	const { broadcast, post } = openBroadcast();
	let current;
	return {
		handler: () => Promise.resolve(false),
		fetchHandler: () => Promise.resolve(void 0),
		setError(report, requestId, request) {
			current = report;
			post({
				type: "nuxt:dev:error:report",
				report,
				requestId,
				request
			});
		},
		clearError(id) {
			current = void 0;
			post({
				type: "nuxt:dev:error:clear",
				id
			});
		},
		warn(report) {
			post({
				type: "nuxt:dev:error:warning",
				report
			});
		},
		log(entry) {
			post({
				type: "nuxt:dev:error:log",
				entry: {
					timestamp: Date.now(),
					...entry
				}
			});
		},
		progress(progress) {
			post({
				type: "nuxt:dev:error:progress",
				progress
			});
		},
		get current() {
			return current;
		},
		history: [],
		getReport: () => void 0,
		clients: 0,
		close() {
			broadcast.close();
		}
	};
}
/** Publish a report as the current error, paired with the request it came from. */
async function publishErrorReport$1(report, request) {
	const channel = await useErrorChannel$1();
	const description = request && `${request.method} ${request.url.pathname}${request.url.search}`;
	channel.setError(report, requestIdOf(request), description);
}
/** The id a dev server in front gave the request. */
function requestIdOf(request) {
	return request?.headers.get("x-nuxt-dev-request-id") ?? void 0;
}
/** Retire the current report, dismissing overlays showing it. */
async function clearErrorReport() {
	const channel = await useErrorChannel$1();
	if (channel.current) channel.clearError();
}
/** Stream a log entry to connected error pages and overlays. */
async function publishDevLog(entry) {
	(await useErrorChannel$1()).log(entry);
}
/** Report build progress. A `percent` of 100 retires the progress bar. */
async function publishDevProgress(progress) {
	(await useErrorChannel$1()).progress(progress);
}
const THROWN_CONTEXT = Symbol.for("nuxt:dev:context");
/** The component instance and route the app recorded on `error` when it threw. */
function thrownContext(error) {
	return (typeof error === "object" && error !== null && THROWN_CONTEXT in error ? error[THROWN_CONTEXT] : void 0) ?? {};
}
/**
* Build a report for an error raised while rendering. Must run before anything rewrites
* `error.stack`, as frames are mapped by the loaders rather than read off the stack.
*/
async function createErrorReport$1(error, options) {
	const [{ createReport, fsLoader }, { nuxtPreset }] = await Promise.all([import('file:///app/applet/node_modules/my-bad/dist/index.mjs'), import('file:///app/applet/node_modules/my-bad/dist/presets/index.mjs')]);
	return withoutEchoingCauses(await createReport(error, {
		cwd: options.cwd,
		loaders: [...options.loaders ?? [], fsLoader()],
		presets: [nuxtPreset()],
		context: {
			...thrownContext(error),
			...options.context
		}
	}));
}
/** Add the error overlay to an already-rendered page. */
async function withErrorOverlay(html, report, options) {
	const [{ injectOverlay }, { nuxtTheme }] = await Promise.all([import('file:///app/applet/node_modules/my-bad/dist/index.mjs'), import('file:///app/applet/node_modules/my-bad/dist/presets/index.mjs')]);
	return injectOverlay(html, report, {
		cwd: options.cwd,
		channel: options.channel,
		requestId: options.requestId,
		theme: nuxtTheme,
		tag: "nuxt-error-overlay",
		startMinimized: options.startMinimized
	});
}
/** Render a standalone error page, for when the app itself cannot render one. */
async function renderErrorPage(report, options) {
	const [{ renderPage }, { nuxtTheme }] = await Promise.all([import('file:///app/applet/node_modules/my-bad/dist/index.mjs'), import('file:///app/applet/node_modules/my-bad/dist/presets/index.mjs')]);
	return renderPage(report, {
		cwd: options.cwd,
		channel: options.channel,
		requestId: options.requestId,
		theme: nuxtTheme
	});
}
/** Render a report for the terminal. It carries its own icon and colours. */
async function renderErrorAnsi(report, options) {
	const { renderAnsi } = await import('file:///app/applet/node_modules/my-bad/dist/index.mjs');
	return renderAnsi(withoutEchoingCauses(report), { cwd: options.cwd });
}
/** Print a report to the terminal, falling back to the raw error when it cannot be rendered. */
async function printErrorReport(report, options) {
	const label = options.request ? ` [${options.request.method}] ${options.request.url.href}` : "";
	const rendered = await renderErrorAnsi(report, { cwd: options.cwd }).catch(() => void 0);
	if (rendered) console.log(`[request error]${label}\n\n${rendered}`);
	else console.error(`[request error]${label}\n\n`, options.error ?? report.message);
}
/**
* Build the reporter a builder hands the renderer as `onDevError`. The report is built on the
* stack as raised, so this must run before anything rewrites it.
*/
function createDevErrorReporter(options) {
	return async function observeDevError(error, event, observe = {}) {
		const request = event && options.requestInfo(event);
		const report = observe.expected ? void 0 : await options.createReport(error, event).catch(() => void 0);
		options.mapStack?.(error);
		if (!report) return;
		if (observe.publish !== false) await publishErrorReport$1(report, request).catch(() => {});
		if (observe.print !== false && !isForwarding()) await printErrorReport(report, {
			cwd: options.cwd,
			error,
			request
		});
		const requestId = requestIdOf(request);
		return {
			report,
			overlay: (html) => withErrorOverlay(html, report, {
				cwd: options.cwd,
				channel: options.channel(),
				requestId,
				startMinimized: true
			}),
			page: () => renderErrorPage(report, {
				cwd: options.cwd,
				channel: options.channel(),
				requestId
			})
		};
	};
}
/** A line of a code frame, as a compiler embeds one in a message. */
const FRAME_LINE_RE = /^[^\S\n]*(?:\d+[^\S\n]*[|:│]|[|│][^\S\n]*\^|\^)/m;
/**
* Drop causes that only repeat the report's own message, so the failure is read once. A
* wrapper is only dropped when all it adds is the code frame the report shows as a snippet.
*/
function withoutEchoingCauses(report) {
	const causes = report.causes.filter((cause) => !echoesMessage(cause.message, report.message)).map(withoutEchoingCauses);
	return causes.length === report.causes.length ? report : {
		...report,
		causes
	};
}
function echoesMessage(candidate, message) {
	if (candidate === message) return true;
	if (!candidate.startsWith(message)) return false;
	const remainder = candidate.slice(message.length);
	return remainder.trim() === "" || FRAME_LINE_RE.test(remainder);
}
/**
* Rewrite the module ids a transform failure names, and those of its causes, with
* `resolve`. A bundler names the module it was serving, which is not always a path.
*/
function resolveErrorPaths(error, resolve, seen = /* @__PURE__ */ new Set()) {
	if (typeof error !== "object" || error === null || seen.has(error)) return;
	seen.add(error);
	const candidate = error;
	if (typeof candidate.id === "string") candidate.id = resolve(candidate.id);
	if (candidate.loc && typeof candidate.loc.file === "string") candidate.loc.file = resolve(candidate.loc.file);
	resolveErrorPaths(candidate.cause, resolve, seen);
	if (Array.isArray(candidate.errors)) for (const nested of candidate.errors) resolveErrorPaths(nested, resolve, seen);
}
/** Flatten an error's `cause` chain into something the payload can carry. */
function serializeErrorCause(cause, depth = 0, seen = /* @__PURE__ */ new WeakSet()) {
	if (depth >= 10 || cause instanceof Error && seen.has(cause)) return;
	if (cause instanceof Error) {
		seen.add(cause);
		const nestedCause = serializeErrorCause(cause.cause, depth + 1, seen);
		return {
			name: cause.name,
			message: cause.message,
			...cause.stack && { stack: cause.stack },
			...nestedCause !== void 0 && { cause: nestedCause }
		};
	}
	if (cause === null || typeof cause === "string" || typeof cause === "number" || typeof cause === "boolean") return cause;
}

const NUXT_ERROR_CHANNEL = "/__nuxt_dev__/error";

// src/runtime/utils/error-channel.ts
const ERROR_CHANNEL_ENV = ERROR_CHANNEL_ENV$1;
const ERROR_CHANNEL_BROADCAST = ERROR_CHANNEL_BROADCAST$1;
/** Whether reports should be forwarded to the dev server that set {@link ERROR_CHANNEL_ENV}. */
function shouldForwardReports(env = process$1.env, mainThread = isMainThread) {
	return !!env[ERROR_CHANNEL_ENV] && !mainThread;
}
/** Base path pages should subscribe to. */
function getErrorChannelPath() {
	return process$1.env[ERROR_CHANNEL_ENV] || joinURL(useRuntimeConfig().app.baseURL, NUXT_ERROR_CHANNEL);
}
setErrorChannelForwarding(() => shouldForwardReports());
/** The live error channel, forwarding to the dev server in front when there is one. */
function useErrorChannel() {
	return useErrorChannel$1();
}
/** Publish a report as the current error, paired with the request it came from. */
function publishErrorReport(report, event) {
	return publishErrorReport$1(report, event && {
		method: event.method,
		url: getRequestURL(event),
		headers: event.headers
	});
}
/**
* Build a report for an error raised while rendering. Must run on the stack as it was
* raised, since frames are mapped through the SSR bundle's sourcemaps.
*/
function createErrorReport(error, event) {
	resolveErrorPaths(error, resolveTransformPath);
	const ssrSourceMaps = useNitroApp().ssrSourceMaps;
	return createErrorReport$1(error, {
		cwd: rootDir,
		loaders: ssrSourceMaps ? [compiledPositionLoader(ssrSourceMaps)] : [],
		context: { event }
	});
}
/**
* Resolve a bundler module id such as `/app.vue`, which reads as an absolute path but is
* relative to the environment root, to a file the developer can open.
*/
function resolveTransformPath(path) {
	const query = path.indexOf("?");
	const file = query === -1 ? path : path.slice(0, query);
	if (!file.startsWith("/") || existsSync(file)) return path;
	for (const root of [srcDir, rootDir]) {
		const resolved = join(root, file);
		if (existsSync(resolved)) return query === -1 ? resolved : resolved + path.slice(query);
	}
	return path;
}
/**
* Recover the generated position of frames the runner has already mapped. A frame mapped
* to its module but not to a line in it points at generated code, so counts as a vendor frame.
*/
function compiledPositionLoader(ssrSourceMaps) {
	return {
		name: "nuxt-compiled-position",
		map(frame) {
			if (!frame.file || frame.line === void 0 || frame.compiled) return;
			const compiled = ssrSourceMaps.getCompiledPosition?.(frame.file, frame.line, frame.column);
			if (compiled) return {
				...frame,
				compiled
			};
			return ssrSourceMaps.getCode(frame.file) !== void 0 && frame.line > lineCount(frame.file) ? {
				...frame,
				type: "vendor"
			} : void 0;
		},
		readCompiled: (file) => ssrSourceMaps.getCode(file)
	};
}
function lineCount(file) {
	try {
		return readFileSync(file, "utf8").split("\n").length;
	} catch {
		return Number.POSITIVE_INFINITY;
	}
}
/** Report an error raised while serving a request. */
const observeDevError = createDevErrorReporter({
	cwd: rootDir,
	channel: getErrorChannelPath,
	createReport: (error, event) => createErrorReport(error, event),
	requestInfo: (event) => ({
		method: event.method,
		url: getRequestURL(event),
		headers: event.headers
	})
});

// src/runtime/plugins/dev-errors.ts
/** Opens the error channel before anything requests a page. */
var dev_errors_default = (_nitroApp) => {
	useErrorChannel().catch(() => {});
	streamLogsToChannel();
};
/** Mirror what the server logs onto the error channel. */
function streamLogsToChannel() {
	let publishing = false;
	consola$1.addReporter({ log(logObject) {
		if (publishing) return;
		publishing = true;
		try {
			publishDevLog(toLogEntry(logObject)).catch(() => {});
		} finally {
			publishing = false;
		}
	} });
}
function toLogEntry(logObject) {
	const args = logObject.args ?? [];
	const message = formatWithOptions({
		colors: false,
		depth: 2
	}, ...args);
	return {
		level: toLogLevel(logObject),
		text: logObject.tag ? `[${logObject.tag}] ${message}` : message,
		timestamp: logObject.date ? new Date(logObject.date).getTime() : void 0
	};
}
const LOG_LEVELS = {
	trace: "trace",
	debug: "debug",
	verbose: "debug",
	info: "info",
	log: "log",
	warn: "warn",
	error: "error",
	fail: "error",
	fatal: "fatal"
};
/** Fallback for consola types whose names say nothing about severity. */
const LOG_LEVELS_BY_SEVERITY = [
	"error",
	"warn",
	"log",
	"info",
	"debug",
	"trace"
];
function toLogLevel(logObject) {
	if (LOG_LEVELS[logObject.type]) return LOG_LEVELS[logObject.type];
	const severity = Math.round(logObject.level);
	return LOG_LEVELS_BY_SEVERITY[Math.max(0, Math.min(severity, LOG_LEVELS_BY_SEVERITY.length - 1))] ?? "log";
}

const plugins = [
  route_rules_default,
dev_server_logs_default,
_peROSDYHOW5y5BQcYFPpbXZwQTVyV2YS0QOg1QGx5aU,
dev_errors_default,
_Z4Vm0BJMJeyU_KFYzGBgSOBoZ4JOQn4jYmko_KtDwU,
_LB91z6Ht2T49ncvhFWMKIA26eT4mdBc7tIFl06yLKKs
];

const assets = {};

function readAsset (id) {
  const serverDir = dirname$1(fileURLToPath(globalThis._importMeta_.url));
  // Public dirs might be pruned after the build (uploaded to a CDN, sourcemaps
  // stripped), so a manifest entry with no file behind it reads as absent, not broken.
  return promises.readFile(resolve$1(serverDir, assets[id].path)).catch((error) => {
    if (error?.code !== 'ENOENT') { throw error }
  })
}

const publicAssetBases = {"/_nuxt/builds/meta/":{"maxAge":31536000},"/_nuxt/builds/":{"maxAge":1}};

function isPublicAssetURL(id = '') {
  if (assets[id]) {
    return true
  }
  for (const base in publicAssetBases) {
    if (id.startsWith(base)) { return true }
  }
  return false
}

function getAsset (id) {
  return assets[id]
}

const METHODS = /* @__PURE__ */ new Set(["HEAD", "GET"]);
const EncodingMap = { gzip: ".gz", br: ".br" };
const _8qnqn9 = eventHandler((event) => {
  if (event.method && !METHODS.has(event.method)) {
    return;
  }
  let id = decodePath(
    withLeadingSlash(withoutTrailingSlash(parseURL(event.path).pathname))
  );
  let asset;
  const encodingHeader = String(
    getRequestHeader(event, "accept-encoding") || ""
  );
  const encodings = [
    ...encodingHeader.split(",").map((e) => EncodingMap[e.trim()]).filter(Boolean).sort(),
    ""
  ];
  for (const encoding of encodings) {
    for (const _id of [id + encoding, joinURL(id, "index.html" + encoding)]) {
      const _asset = getAsset(_id);
      if (_asset) {
        asset = _asset;
        id = _id;
        break;
      }
    }
  }
  if (!asset) {
    if (isPublicAssetURL(id)) {
      removeResponseHeader(event, "Cache-Control");
      throw createError({ statusCode: 404 });
    }
    return;
  }
  if (asset.encoding !== void 0) {
    appendResponseHeader(event, "Vary", "Accept-Encoding");
  }
  const ifNotMatch = getRequestHeader(event, "if-none-match") === asset.etag;
  if (ifNotMatch) {
    setResponseStatus(event, 304, "Not Modified");
    return "";
  }
  const ifModifiedSinceH = getRequestHeader(event, "if-modified-since");
  const mtimeDate = new Date(asset.mtime);
  if (ifModifiedSinceH && asset.mtime && new Date(ifModifiedSinceH) >= mtimeDate) {
    setResponseStatus(event, 304, "Not Modified");
    return "";
  }
  if (asset.type && !getResponseHeader(event, "Content-Type")) {
    setResponseHeader(event, "Content-Type", asset.type);
  }
  if (asset.etag && !getResponseHeader(event, "ETag")) {
    setResponseHeader(event, "ETag", asset.etag);
  }
  if (asset.mtime && !getResponseHeader(event, "Last-Modified")) {
    setResponseHeader(event, "Last-Modified", mtimeDate.toUTCString());
  }
  if (asset.encoding && !getResponseHeader(event, "Content-Encoding")) {
    setResponseHeader(event, "Content-Encoding", asset.encoding);
  }
  if (asset.size > 0 && !getResponseHeader(event, "Content-Length")) {
    setResponseHeader(event, "Content-Length", asset.size);
  }
  const data = readAsset(id);
  return typeof data?.then === "function" ? data.then(
    (resolved) => assertAssetData(event, resolved)
  ) : assertAssetData(event, data);
});
function assertAssetData(event, data) {
  if (data === null || data === void 0) {
    removeResponseHeader(event, "Cache-Control");
    throw createError({ statusCode: 404 });
  }
  return data;
}

// ../nuxt/src/app/island-hash.ts
/**
* Strip Vue scoped-style attributes (`data-v-*`) from island props before hashing
* or rendering. Scoped-id markers leak in from parent components and are not part
* of the logical island input.
*
* Used before island props are serialized and sent to the island handler.
*
* @internal
*/
function filterIslandProps(props) {
	if (!props) return {};
	const out = {};
	for (const key in props) if (!key.startsWith("data-v-")) out[key] = props[key];
	return out;
}
/**
* Compute the `hashId` segment embedded in an island URL (`/__nuxt_island/<Name>_<hashId>.json`).
*
* The hash binds the response to the requested `(name, props, context, source)` tuple, so the
* server can reject requests whose URL hash does not match the supplied query/body. Use this
* from island clients if you need to ensure a hash stays in step with Nuxt's implementation.
*
* `props` may be passed either as the raw props object or as the JSON string that will be sent
* over the wire; the two produce the same hash when the round-trip is identity.
*
* @since 4.5.0
*/
function getIslandHash(input) {
	const props = typeof input.props === "string" ? parseSerializedProps(input.props) : input.props ?? {};
	return digest(canonicalJSON([
		input.name,
		props,
		input.context ?? {},
		input.source
	])).replace(/[-_]/g, "");
}
function canonicalJSON(value) {
	return JSON.stringify(value, (_key, val) => {
		if (val === null || typeof val !== "object" || Array.isArray(val)) return val;
		return Object.fromEntries(Object.keys(val).sort().map((key) => [key, val[key]]));
	});
}
function parseSerializedProps(serializedProps) {
	try {
		return JSON.parse(serializedProps);
	} catch {
		return serializedProps;
	}
}

// src/runtime/utils/island-props.ts
/** @internal */
const MAX_ISLAND_BODY_BYTES = 65536;
/**
* Whether the bracket nesting of a JSON-ish string exceeds `maxDepth`, in a single linear
* pass. Brackets inside string values are ignored.
*
* @internal
*/
function exceedsMaxDepth(raw, maxDepth = 64) {
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i];
		if (inString) {
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === "\"") inString = false;
			continue;
		}
		if (ch === "\"") inString = true;
		else if (ch === "{" || ch === "[") {
			if (++depth > maxDepth) return true;
		} else if (ch === "}" || ch === "]") {
			if (depth > 0) depth--;
		}
	}
	return false;
}
/** @internal */
function exceedsMaxBytes(raw, maxBytes = MAX_ISLAND_BODY_BYTES) {
	return Buffer.byteLength(raw, "utf8") > maxBytes;
}

// src/runtime/utils/island-head.ts
const TAG_CONFIG_KEYS = [
	"key",
	"tagPosition",
	"tagPriority"
];
/**
* Apply the `useHeadSafe` allowlist to resolved head input, returning input that renders
* the same tags when pushed without it.
*/
function toSafeHeadInput(input) {
	const { titleTemplate, ...rest } = input;
	const head = createHead({
		disableDefaults: true,
		plugins: [SafeInputPlugin]
	});
	head.push(rest, { _safe: true });
	const safe = {};
	if (typeof titleTemplate === "string" || titleTemplate === null) safe.titleTemplate = titleTemplate;
	for (const tag of resolveTags(head)) {
		if (tag.tag === "title") {
			safe.title = tag.textContent;
			continue;
		}
		const value = toInputValue(tag);
		if (tag.tag === "htmlAttrs" || tag.tag === "bodyAttrs" || tag.tag === "base") safe[tag.tag] = value;
		else (safe[tag.tag] ||= []).push(value);
	}
	return safe;
}
function toInputValue(tag) {
	const value = {};
	for (const [name, prop] of Object.entries(tag.props)) value[name] = prop instanceof Set ? [...prop].join(" ") : prop instanceof Map ? [...prop].map(([property, propertyValue]) => `${property}:${propertyValue}`).join(";") : prop;
	if (tag.textContent !== void 0) value.textContent = tag.textContent;
	for (const key of TAG_CONFIG_KEYS) if (tag[key] !== void 0) value[key] = tag[key];
	return value;
}

function buildAssetsDir() {
	return useRuntimeConfig().app.buildAssetsDir;
}
function buildAssetsURL(...path) {
	return joinRelativeURL(publicAssetsURL(), buildAssetsDir(), ...path);
}
function publicAssetsURL(...path) {
	const app = useRuntimeConfig().app;
	const publicBase = app.cdnURL || app.baseURL;
	return path.length ? joinRelativeURL(publicBase, ...path) : publicBase;
}

// src/runtime/utils/response.ts
/**
* The response the renderer builds, keeping its body as the renderer produced it.
*
* A real `Response` turns every body into a `ReadableStream`, which would send a rendered
* document as a chunked stream where nitro sends the string it was given. The renderer only
* reads the fields below back, so this describes just those.
*/
var NodeRenderResponse = class {
	body;
	status;
	statusText;
	headers;
	constructor(body, init) {
		this.body = body;
		this.status = init?.status || 200;
		this.statusText = init?.statusText || "";
		this.headers = init?.headers instanceof Headers ? init.headers : new Headers(init?.headers);
	}
};
/**
* The headers of a node response as the record nitro's `render:response` hook passes,
* read from and written to the node response itself. `set-cookie` is omitted, as it
* cannot be represented as one string. The proxy target is kept as a snapshot for
* `util.inspect`, which bypasses the traps.
*/
function createResponseHeaderRecord(res) {
	const read = (name) => {
		if (typeof name !== "string" || name.toLowerCase() === "set-cookie") return;
		const value = res.getHeader(name);
		if (value === void 0) return;
		return Array.isArray(value) ? value.join(", ") : String(value);
	};
	const snapshot = {};
	const sync = (name) => {
		const value = read(name);
		if (value === void 0) delete snapshot[name.toLowerCase()];
		else snapshot[name.toLowerCase()] = value;
	};
	for (const name of res.getHeaderNames()) sync(name);
	return new Proxy(snapshot, {
		get: (_, name) => read(name),
		has: (_, name) => read(name) !== void 0,
		set(_, name, value) {
			if (typeof name === "string") {
				if (value === void 0 || value === null) res.removeHeader(name);
				else res.setHeader(name, value);
				sync(name);
			}
			return true;
		},
		deleteProperty(_, name) {
			if (typeof name === "string") {
				res.removeHeader(name);
				sync(name);
			}
			return true;
		},
		ownKeys: () => res.getHeaderNames().filter((name) => name !== "set-cookie"),
		getOwnPropertyDescriptor(_, name) {
			const value = read(name);
			return value === void 0 ? void 0 : {
				value,
				writable: true,
				enumerable: true,
				configurable: true
			};
		}
	});
}

// src/runtime/server/renderer/cache.ts
function lazyCachedFunction(fn) {
	let res = null;
	return () => {
		if (res === null) res = fn().catch((err) => {
			res = null;
			throw err;
		});
		return res;
	};
}

// src/runtime/server/renderer/diagnostics.ts
const ansi = (open, close) => (s) => `\x1B[${open}m${s}\x1B[${close}m`;
const colors = {
	red: ansi(31, 39),
	yellow: ansi(33, 39),
	cyan: ansi(36, 39),
	gray: ansi(90, 39),
	bold: ansi(1, 22),
	dim: ansi(2, 22)
};
/**
* E8xxx
* SSR rendering diagnostics, sharing the range with the server runtime that
* hosts the renderer.
*/
const docsBase = (code) => `https://nuxt.com/docs/4.x/errors/${code.replace("NUXT_", "").toLowerCase()}`;
const rendererDiagnostics = /* #__PURE__ */ defineDiagnostics({
	docsBase,
	reporters: [/* @__PURE__ */ createConsoleReporter({ formatter: ansiFormatter(colors) } )],
	codes: {
		NUXT_E8001: {
			why: (p) => `\`render:html\` mutated \`body\`/\`bodyAppend\` while streaming (\`${p.path}\`). These fields are silently dropped because the body is about to stream.`,
			fix: "Use the `render:html:close` hook instead.",
			docs: false
		},
		NUXT_E8002: {
			why: (p) => `SSR streaming committed the response before render completed (\`${p.path}\`). The following mutations did not reach the client and were dropped:\n  - ${p.mutations}`,
			fix: (p) => `Move the mutation into a plugin (which runs before the shell is flushed), or opt this route out of streaming with \`routeRules: { '${p.path}': { streaming: false } }\` or the \`render:route\` hook.`,
			docs: false
		},
		NUXT_E8004: {
			why: "The server bundle is not available.",
			fix: "Ensure the Nuxt build completed successfully and the server entry was emitted by your builder.",
			docs: false
		},
		NUXT_E8006: {
			why: (p) => `The payload for \`${p.path}\` is ${p.size}, which will increase the page size and slow down hydration.${p.keys ? ` Largest payload keys:\n  - ${p.keys}` : ""}`,
			fix: "Use the `pick` or `transform` options of `useAsyncData`/`useFetch` to strip out data the client does not need.",
			docs: false
		},
		NUXT_E8007: {
			why: (p) => `\`${p.path}\` relies on client-side JavaScript, but \`features.noScripts: 'production'\` will strip scripts from this route in production:\n  - ${p.reasons}`,
			fix: "Remove the client-side dependency from this route, or scope script stripping with the `noScripts` route rule instead of enabling it globally."
		},
		NUXT_E8009: {
			why: (p) => `A page error interrupted the stream for \`${p.path}\`, and ${p.what} also failed while rendering the error response.\n  ${p.cause}`,
			fix: "Fix the page error first. If it keeps happening, report the failure below - the browser will show a blank or partial page instead of the error page."
		}
	}
});

// src/runtime/server/renderer/build-files.ts
const APP_ROOT_OPEN_TAG = `<${appRootTag}${propsToString(appRootAttrs)}>`;
const APP_ROOT_CLOSE_TAG = `</${appRootTag}>`;
const getServerEntry = () => Promise.resolve().then(function () { return entry; }).then((r) => r.default || r);
const getClientManifest = () => Promise.resolve().then(function () { return manifest$1; }).then((r) => r.default || r).then((r) => typeof r === "function" ? r() : r);
/** Load the build artifacts for a set of renderer options, caching each of them on the returned object. */
function createBuildFiles(options) {
	const buildAssetsURL = (...path) => options.buildAssetsURL(...path);
	const getSSRRenderer = lazyCachedFunction(async () => {
		const createSSRApp = await getServerEntry();
		if (!createSSRApp) throw rendererDiagnostics.NUXT_E8004();
		const precomputed = void 0 ;
		const renderer = createRenderer(createSSRApp, {
			precomputed,
			manifest: await getClientManifest() ,
			renderToString: renderToString$1,
			buildAssetsURL
		});
		async function renderToString$1(input, context) {
			const html = await renderToString(input, context);
			if (process.env.NUXT_VITE_NODE_OPTIONS) renderer.rendererContext.updateManifest(await getClientManifest());
			return APP_ROOT_OPEN_TAG + html + APP_ROOT_CLOSE_TAG;
		}
		return renderer;
	});
	const getSPARenderer = lazyCachedFunction(async () => {
		const precomputed = void 0 ;
		const template = renderSPATemplate();
		const renderer = createRenderer(() => () => {}, {
			precomputed,
			manifest: await getClientManifest() ,
			renderToString: () => template,
			buildAssetsURL
		});
		const result = await renderer.renderToString({});
		const renderToString = (ssrContext) => {
			const config = ssrContext.runtimeConfig;
			ssrContext.modules ||= /* @__PURE__ */ new Set();
			ssrContext.payload.serverRendered = false;
			ssrContext.config = {
				public: config.public,
				app: config.app
			};
			return Promise.resolve(result);
		};
		return {
			rendererContext: renderer.rendererContext,
			renderToString
		};
	});
	return {
		getRenderer: (ssrContext) => ssrContext.noSSR ? getSPARenderer() : getSSRRenderer(),
		getSSRRenderer,
		getServerApp: lazyCachedFunction(getServerEntry)
	};
}
function renderSPATemplate() {
	{
		`<${appSpaLoaderTag}${propsToString(appSpaLoaderAttrs)}>`;
		return APP_ROOT_OPEN_TAG + APP_ROOT_CLOSE_TAG + ("");
	}
}
const getSSRStyles = lazyCachedFunction(() => Promise.resolve().then(function () { return styles$1; }).then((r) => r.default || r));

// src/runtime/server/renderer/instance.ts
/**
* Create the renderer state for a set of options.
*
* Called by `createNuxtRenderer()`; call it directly only to render against the same
* artifacts as a renderer created elsewhere (an island handler sharing the server bundle
* loaded for page renders), and pass the result to `createNuxtRenderer()`.
*/
function createRendererInstance(options) {
	return {
		options,
		...createBuildFiles(options)
	};
}

// src/runtime/server/renderer/runtime.ts
/** The event to pass to application code and to the render hooks. */
function appEvent(event) {
	return event["~app"] ?? event;
}
function getRequestState(event) {
	return event.context.nuxt;
}

// src/runtime/utils/renderer/options.ts
globalThis.__buildAssetsURL = buildAssetsURL;
globalThis.__publicAssetsURL = publicAssetsURL;
/** The capabilities a nitropack v2 host provides to the Nuxt renderer. */
const rendererOptions = {
	runtimeConfig: (event) => useRuntimeConfig(appEvent(event)),
	buildAssetsURL,
	publicAssetsURL,
	getRouteRules: (event) => getRouteRules(appEvent(event)),
	hooks: () => useNitroApp().hooks,
	createResponse: (body, init) => new NodeRenderResponse(body, init),
	createError: (init) => createError({
		statusCode: init.status,
		statusMessage: init.statusText,
		message: init.statusText,
		data: init.data
	}),
	writeEarlyHints: (event, hints) => writeEarlyHints(appEvent(event), hints.link),
	onRenderSuccess: () => {
		Promise.resolve().then(function () { return errorChannel$1; }).then(({ clearErrorReport }) => clearErrorReport()).catch(() => {});
	} ,
	prerender: void 0
};
rendererOptions.onDevError = (error, event, options) => Promise.resolve().then(function () { return errorChannel$1; }).then(({ observeDevError }) => observeDevError(error, appEvent(event), options));
/**
* The renderer the page and island handlers share, so that both render against a single
* load of the server bundle and its manifest.
*/
const rendererInstance = createRendererInstance(rendererOptions);

// src/runtime/server/renderer/url.ts
/**
* The fragment of a request URL, avoiding the lazy URL parse that reading `hash` triggers when
* there is none. A fragment is never sent over the wire, so it can only appear on a URL the
* server constructed itself.
*/
function urlHash(url) {
	return url.href.includes("#") ? url.hash : "";
}
const PAYLOAD_BUILD_ID_PARAM = "_b";
/** Parse a request path without treating a leading `//` as an authority. */
function parseRequestPath(path) {
	return new URL("http://localhost" + path);
}
/** The page route a `_payload.json` (or `_payload.js`) request renders, without the build id param. */
function payloadRequestToRoute(path, filename = "_payload.json") {
	const payloadURL = parseRequestPath(path);
	const url = payloadURL.pathname.slice(0, -`/${filename}`.length) || "/";
	payloadURL.searchParams.delete(PAYLOAD_BUILD_ID_PARAM);
	return url + payloadURL.search;
}
/** `url` with its path and query replaced by those of the request path `path`, keeping its origin. */
function withRequestPath(url, path) {
	const request = parseRequestPath(path);
	const target = new URL(url);
	target.pathname = request.pathname;
	target.search = request.search;
	return target;
}

// src/runtime/server/renderer/app.ts
new Set(NUXT_PRERENDER_NO_SSR_ROUTES);
function createServerHead() {
	return createHead(unheadOptions);
}
function createSSRContext(options, event) {
	const url = event.url.pathname + event.url.search + urlHash(event.url);
	const ssrContext = {
		url,
		event: appEvent(event),
		runtimeConfig: options.runtimeConfig(event),
		noSSR: getRequestState(event)?.noSSR || (false),
		head: createServerHead(),
		error: false,
		nuxt: void 0,
		payload: {},
		["~payloadReducers"]: Object.create(null),
		modules: /* @__PURE__ */ new Set()
	};
	return ssrContext;
}
/**
* Turn the response the renderer assembled into a web-standard `Response`, carrying the
* headers queued on the event alongside the ones the response names for itself.
*/
function returnRenderResponse(options, event, response) {
	const headers = new Headers(event.res.headers);
	for (const name in response.headers) headers.set(name, response.headers[name]);
	return options.createResponse(response.body ?? null, {
		status: response.statusCode ?? event.res.status,
		statusText: response.statusMessage ?? event.res.statusText,
		headers
	});
}
function setSSRError(ssrContext, error) {
	ssrContext.error = true;
	ssrContext.payload = { error };
	ssrContext.url = error.url;
}

// src/runtime/server/renderer/inline-styles.ts
async function renderInlineStyles(usedModules) {
	const [, styles] = await renderSplitInlineStyles(usedModules, []);
	return styles;
}
async function renderSplitInlineStyles(usedModules, entryModules) {
	const styleMap = await getSSRStyles();
	const entry = new Set(entryModules);
	const promises = [];
	for (const mod of usedModules) if (mod in styleMap && styleMap[mod]) promises.push(styleMap[mod]().then((styles) => [entry.has(mod), styles]));
	const results = await Promise.all(promises);
	const entryStyles = new Set(results.flatMap(([isEntry, styles]) => isEntry ? styles : []));
	const restStyles = new Set(results.flatMap(([isEntry, styles]) => isEntry ? [] : styles.filter((style) => !entryStyles.has(style))));
	return [toStyles(entryStyles), toStyles(restStyles)];
}
function toStyles(styles) {
	return Array.from(styles).map((style) => ({ innerHTML: style }));
}

// src/runtime/server/renderer/islands.ts
const ROOT_NODE_REGEX = new RegExp(`^<${appRootTag}[^>]*>([\\s\\S]*)<\\/${appRootTag}>$`);
/**
* remove the root node from the html body
*/
function getServerComponentHTML(body) {
	return body.match(ROOT_NODE_REGEX)?.[1] || body;
}
const SSR_SLOT_TELEPORT_MARKER = /^uid=([^;]*);slot=(.*)$/;
const SSR_CLIENT_TELEPORT_MARKER = /^uid=([^;]*);client=(.*)$/;
const SSR_CLIENT_SLOT_MARKER = /^island-slot=([^;]*);(.*)$/;
function getSlotIslandResponse(ssrContext) {
	if (!ssrContext.islandContext || !Object.keys(ssrContext.islandContext.slots).length) return;
	const response = {};
	for (const [name, slot] of Object.entries(ssrContext.islandContext.slots)) response[name] = {
		...slot,
		fallback: ssrContext.teleports?.[`island-fallback=${name}`]
	};
	return response;
}
function getClientIslandResponse(ssrContext) {
	if (!ssrContext.islandContext || !Object.keys(ssrContext.islandContext.components).length) return;
	const response = {};
	for (const [clientUid, component] of Object.entries(ssrContext.islandContext.components)) {
		let html = ssrContext.teleports?.[clientUid]?.replaceAll("<!--teleport start anchor-->", "") || "";
		if (!html && ssrContext.teleports) for (const [key, value] of Object.entries(ssrContext.teleports)) {
			const [, , componentUid] = key.match(SSR_CLIENT_TELEPORT_MARKER) ?? [];
			if (componentUid === clientUid) {
				html = value.replaceAll("<!--teleport start anchor-->", "");
				break;
			}
		}
		response[clientUid] = {
			...component,
			html,
			slots: getComponentSlotTeleport(clientUid, ssrContext.teleports ?? {})
		};
	}
	return response;
}
function getComponentSlotTeleport(clientUid, teleports) {
	const entries = Object.entries(teleports);
	const slots = {};
	for (const [key, value] of entries) {
		const match = key.match(SSR_CLIENT_SLOT_MARKER);
		if (match) {
			const [, id, slot] = match;
			if (!slot || clientUid !== id) continue;
			slots[slot] = value;
		}
	}
	return slots;
}
const ISLAND_TELEPORT_ANCHOR_RE = / data-island-uid="([^"]*)" data-island-(component|slot)="([^"]*)"[^>]*>/g;
function replaceIslandTeleports(ssrContext, html) {
	const { teleports, islandContext } = ssrContext;
	if (islandContext || !teleports) return html;
	const contentsByAnchor = /* @__PURE__ */ new Map();
	const uids = /* @__PURE__ */ new Set();
	for (const key in teleports) {
		const matchClientComp = key.match(SSR_CLIENT_TELEPORT_MARKER);
		if (matchClientComp) {
			const [, uid, clientId] = matchClientComp;
			if (!uid || !clientId) continue;
			contentsByAnchor.set(`${uid};component;${clientId}`, teleports[key]);
			uids.add(uid);
			continue;
		}
		const matchSlot = key.match(SSR_SLOT_TELEPORT_MARKER);
		if (matchSlot) {
			const [, uid, slot] = matchSlot;
			if (!uid || !slot) continue;
			contentsByAnchor.set(`${uid};slot;${slot}`, teleports[key]);
			uids.add(uid);
		}
	}
	if (!contentsByAnchor.size) return html;
	const stitch = (html) => {
		const anchorRE = new RegExp(ISLAND_TELEPORT_ANCHOR_RE);
		let out = "";
		let cursor = 0;
		let m;
		while (contentsByAnchor.size && (m = anchorRE.exec(html))) {
			if (!uids.has(m[1])) continue;
			const anchor = `${m[1]};${m[2]};${m[3]}`;
			const content = contentsByAnchor.get(anchor);
			if (content === void 0) continue;
			contentsByAnchor.delete(anchor);
			const end = m.index + m[0].length;
			out += html.slice(cursor, end) + stitch(content);
			cursor = end;
		}
		return cursor ? out + html.slice(cursor) : html;
	};
	return stitch(html);
}

// src/runtime/server/renderer/dev-css.ts
const QUERY_RE = /\?.*$/;
const LEADING_RELATIVE_RE = /^(?:\.\.?\/)+/;
/**
* Whether a dev stylesheet belongs to one of the modules a render actually used.
*
* The dev CSS set is the builder's whole module graph, not a per-request subset, so
* consumers that must not leak unrelated styles (islands) narrow it with the modules
* Vue registered during their own render.
*/
function isStyleOfModule(file, modules) {
	const path = file.replace(QUERY_RE, "");
	for (const mod of modules) {
		const normalized = mod.replace(LEADING_RELATIVE_RE, "");
		if (normalized && (path === normalized || path.endsWith("/" + normalized))) return true;
	}
	return false;
}

// src/runtime/handlers/island.ts
const ISLAND_SUFFIX_RE = /\.json(?:\?.*)?$/;
const handler$1 = defineEventHandler(async (event) => {
	setResponseHeaders(event, {
		"content-type": "application/json;charset=utf-8",
		"x-powered-by": "Nuxt"
	});
	return toResponse(event, await renderIsland(event));
});
function toResponse(event, result) {
	return "raw" in result ? returnIslandResponse(event, result.raw) : result;
}
async function renderIsland(event) {
	const nitroApp = useNitroApp();
	const islandContext = await getIslandContext(event);
	const ssrContext = {
		...createSSRContext(rendererInstance.options, toRequestEvent(event)),
		islandContext,
		noSSR: false,
		url: islandContext.url
	};
	const renderer = await rendererInstance.getSSRRenderer();
	const renderResult = await (renderer.renderToString(ssrContext)).catch(async (err) => {
		if (ssrContext["~renderResponse"] && err?.message === "skipping render") return {};
		await ssrContext.nuxt?.hooks.callHook("app:error", err);
		throw err;
	});
	await ssrContext.nuxt?.hooks.callHook("app:rendered", {
		ssrContext,
		renderResult
	});
	if (ssrContext["~renderResponse"]) {
		const response = ssrContext["~renderResponse"];
		if (response.statusCode && response.statusCode >= 400) throw createError({
			statusCode: response.statusCode,
			statusMessage: response.statusMessage
		});
		return { raw: response };
	}
	if (ssrContext.payload?.error) throw ssrContext.payload.error;
	const inlinedStyles = await renderInlineStyles(ssrContext.modules ?? []);
	if (inlinedStyles.length) ssrContext.head.push({ style: inlinedStyles });
	{
		const { styles } = getRequestDependencies(ssrContext, renderer.rendererContext);
		const link = [];
		const modules = ssrContext.modules ?? [];
		for (const resource of Object.values(styles)) {
			if ("inline" in getQuery(resource.file)) continue;
			if (isStyleOfModule(resource.file, modules)) link.push({
				rel: "stylesheet",
				href: renderer.rendererContext.buildAssetsURL(resource.file),
				crossorigin: ""
			});
		}
		if (link.length) ssrContext.head.push({ link });
	}
	const islandHead = {};
	for (const entry of ssrContext.head.entries.values()) {
		const input = walkResolver(entry.input, VueResolver);
		for (const [key, value] of Object.entries(entry.options?._safe ? toSafeHeadInput(input) : input)) {
			const currentValue = islandHead[key];
			if (Array.isArray(currentValue)) currentValue.push(...value);
			else islandHead[key] = value;
		}
	}
	const islandResponse = {
		id: islandContext.id,
		head: islandHead,
		html: getServerComponentHTML(renderResult.html),
		components: getClientIslandResponse(ssrContext),
		slots: getSlotIslandResponse(ssrContext)
	};
	await nitroApp.hooks.callHook("render:island", islandResponse, {
		event,
		islandContext
	});
	return islandResponse;
}
function returnIslandResponse(event, response) {
	for (const header in response.headers || {}) setResponseHeader(event, header, response.headers[header]);
	if (response.statusCode) setResponseStatus(event, response.statusCode, response.statusMessage);
	return response.body;
}
const ISLAND_PATH_PREFIX = "/__nuxt_island/";
const VALID_COMPONENT_NAME_RE = /^[a-z][\w.-]*$/i;
async function drainBody(event) {
	const stream = getRequestWebStream(event);
	if (!stream) return;
	const reader = stream.getReader();
	try {
		for (;;) {
			const { done } = await reader.read();
			if (done) break;
		}
	} finally {
		reader.releaseLock();
	}
}
async function readGuardedIslandBody(event) {
	const contentLength = Number(getRequestHeader(event, "content-length"));
	if (contentLength > 65536) {
		if (contentLength <= 4194304) await drainBody(event);
		throw createError({
			statusCode: 413,
			statusMessage: "Island request body too large"
		});
	}
	let received = 0;
	let raw = "";
	let overflowed = false;
	const stream = getRequestWebStream(event);
	if (stream) {
		const decoder = new TextDecoder();
		const reader = stream.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				received += value.byteLength;
				if (received > 65536) {
					overflowed = true;
					continue;
				}
				raw += decoder.decode(value, { stream: true });
			}
		} finally {
			reader.releaseLock();
		}
		raw += decoder.decode();
	}
	if (overflowed) throw createError({
		statusCode: 413,
		statusMessage: "Island request body too large"
	});
	if (!raw) return {};
	if (exceedsMaxDepth(raw)) throw createError({
		statusCode: 400,
		statusMessage: "Island request body too deeply nested"
	});
	return destr$1(raw) || {};
}
async function getIslandContext(event) {
	let url = event.path || "";
	url.replace(/\?.*$/, "");
	if (!url.startsWith(ISLAND_PATH_PREFIX)) throw createError({
		statusCode: 400,
		statusMessage: "Invalid island request path"
	});
	const componentParts = url.substring(15).replace(ISLAND_SUFFIX_RE, "").split("_");
	const hashId = componentParts.length > 1 ? componentParts.pop() : void 0;
	const componentName = componentParts.join("_");
	if (!componentName || !VALID_COMPONENT_NAME_RE.test(componentName)) throw createError({
		statusCode: 400,
		statusMessage: "Invalid island component name"
	});
	const rawContext = event.method === "GET" ? getQuery$1(event) : await readGuardedIslandBody(event);
	const serializedProps = typeof rawContext?.props === "string" ? rawContext.props : "{}";
	if (exceedsMaxBytes(serializedProps)) throw createError({
		statusCode: 413,
		statusMessage: "Island request props too large"
	});
	if (exceedsMaxDepth(serializedProps)) throw createError({
		statusCode: 400,
		statusMessage: "Island request props too deeply nested"
	});
	const clientContext = {};
	if (rawContext && typeof rawContext === "object") {
		for (const key in rawContext) if (key !== "props") clientContext[key] = rawContext[key];
	}
	const parsed = destr$1(serializedProps);
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw createError({
		statusCode: 400,
		statusMessage: "Invalid island request props"
	});
	const parsedProps = filterIslandProps(parsed);
	const expectedHash = getIslandHash({
		name: componentName,
		props: parsedProps,
		context: clientContext
	});
	if (!hashId || hashId !== expectedHash) throw createError({
		statusCode: 400,
		statusMessage: "Invalid island request hash"
	});
	return {
		url: typeof rawContext?.url === "string" ? rawContext.url : "/",
		id: hashId,
		name: componentName,
		props: parsedProps,
		slots: {},
		components: {}
	};
}

const _lazy_i81JJR = () => Promise.resolve().then(function () { return bind_post$1; });
const _lazy_m40Irq = () => Promise.resolve().then(function () { return get_post$3; });
const _lazy_JQ1MhO = () => Promise.resolve().then(function () { return list_post$1; });
const _lazy_9jF_0h = () => Promise.resolve().then(function () { return send_post$1; });
const _lazy_8ElNt3 = () => Promise.resolve().then(function () { return keep_post$1; });
const _lazy_7ysnA5 = () => Promise.resolve().then(function () { return listRequests_post$1; });
const _lazy_7utOS9 = () => Promise.resolve().then(function () { return myCode_post$1; });
const _lazy_HxZ3Ie = () => Promise.resolve().then(function () { return remove_post$1; });
const _lazy_BkwISs = () => Promise.resolve().then(function () { return request_post$1; });
const _lazy_tfkCsB = () => Promise.resolve().then(function () { return resolve_post$1; });
const _lazy_GSbq9l = () => Promise.resolve().then(function () { return respond_post$1; });
const _lazy_Z7UnrG = () => Promise.resolve().then(function () { return adopt_post$1; });
const _lazy_OMWx7S = () => Promise.resolve().then(function () { return challenge_post$1; });
const _lazy__1BMto = () => Promise.resolve().then(function () { return identity_post$1; });
const _lazy_wm1hks = () => Promise.resolve().then(function () { return register_post$1; });
const _lazy_8gmS8W = () => Promise.resolve().then(function () { return verify_post$1; });
const _lazy_Kr3Zsu = () => Promise.resolve().then(function () { return reverse_get$1; });
const _lazy_KSKDW3 = () => Promise.resolve().then(function () { return search_get$1; });
const _lazy_xgdDQW = () => Promise.resolve().then(function () { return claim_post$3; });
const _lazy_TXnEIv = () => Promise.resolve().then(function () { return create_post$5; });
const _lazy_uJ43mh = () => Promise.resolve().then(function () { return status_post$1; });
const _lazy_DaS5NC = () => Promise.resolve().then(function () { return get_post$1; });
const _lazy_7BKQQ_ = () => Promise.resolve().then(function () { return update_post$1; });
const _lazy_mCQwoe = () => Promise.resolve().then(function () { return publicKey_post$1; });
const _lazy_Vsp3O3 = () => Promise.resolve().then(function () { return subscribe_post$1; });
const _lazy_N84a2t = () => Promise.resolve().then(function () { return test_post$1; });
const _lazy_Lkspr8 = () => Promise.resolve().then(function () { return unsubscribe_post$1; });
const _lazy_Niom6b = () => Promise.resolve().then(function () { return checkin_post$1; });
const _lazy_PsgjP1 = () => Promise.resolve().then(function () { return create_post$3; });
const _lazy_u_S5Tt = () => Promise.resolve().then(function () { return delete_post$1; });
const _lazy_K2dABt = () => Promise.resolve().then(function () { return hi_post$1; });
const _lazy_B1O3fD = () => Promise.resolve().then(function () { return offer_post$1; });
const _lazy_xmuKnQ = () => Promise.resolve().then(function () { return peers_post$1; });
const _lazy_QtdYrZ = () => Promise.resolve().then(function () { return redeem_post$1; });
const _lazy_439Pu5 = () => Promise.resolve().then(function () { return snapshot_post$1; });
const _lazy_1iHcRu = () => Promise.resolve().then(function () { return toggle_post$1; });
const _lazy_t7hzx9 = () => Promise.resolve().then(function () { return claim_post$1; });
const _lazy_48PqgY = () => Promise.resolve().then(function () { return create_post$1; });
const _lazy_VCqahw = () => Promise.resolve().then(function () { return match_post$1; });
const _lazy_4muNfv = () => Promise.resolve().then(function () { return renderer$1; });
const _lazy_3aL7pP = () => Promise.resolve().then(function () { return errorChannel; });

const handlers = [
  { route: '', handler: _8qnqn9, lazy: false, middleware: true, method: undefined },
  { route: '/api/chats/bind', handler: _lazy_i81JJR, lazy: true, middleware: false, method: "post" },
  { route: '/api/chats/get', handler: _lazy_m40Irq, lazy: true, middleware: false, method: "post" },
  { route: '/api/chats/list', handler: _lazy_JQ1MhO, lazy: true, middleware: false, method: "post" },
  { route: '/api/chats/send', handler: _lazy_9jF_0h, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/keep', handler: _lazy_8ElNt3, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/list-requests', handler: _lazy_7ysnA5, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/my-code', handler: _lazy_7utOS9, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/remove', handler: _lazy_HxZ3Ie, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/request', handler: _lazy_BkwISs, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/resolve', handler: _lazy_tfkCsB, lazy: true, middleware: false, method: "post" },
  { route: '/api/contacts/respond', handler: _lazy_GSbq9l, lazy: true, middleware: false, method: "post" },
  { route: '/api/device/adopt', handler: _lazy_Z7UnrG, lazy: true, middleware: false, method: "post" },
  { route: '/api/device/challenge', handler: _lazy_OMWx7S, lazy: true, middleware: false, method: "post" },
  { route: '/api/device/identity', handler: _lazy__1BMto, lazy: true, middleware: false, method: "post" },
  { route: '/api/device/register', handler: _lazy_wm1hks, lazy: true, middleware: false, method: "post" },
  { route: '/api/device/verify', handler: _lazy_8gmS8W, lazy: true, middleware: false, method: "post" },
  { route: '/api/location/reverse', handler: _lazy_Kr3Zsu, lazy: true, middleware: false, method: "get" },
  { route: '/api/location/search', handler: _lazy_KSKDW3, lazy: true, middleware: false, method: "get" },
  { route: '/api/pairing/claim', handler: _lazy_xgdDQW, lazy: true, middleware: false, method: "post" },
  { route: '/api/pairing/create', handler: _lazy_TXnEIv, lazy: true, middleware: false, method: "post" },
  { route: '/api/pairing/status', handler: _lazy_uJ43mh, lazy: true, middleware: false, method: "post" },
  { route: '/api/profile/get', handler: _lazy_DaS5NC, lazy: true, middleware: false, method: "post" },
  { route: '/api/profile/update', handler: _lazy_7BKQQ_, lazy: true, middleware: false, method: "post" },
  { route: '/api/push/public-key', handler: _lazy_mCQwoe, lazy: true, middleware: false, method: "post" },
  { route: '/api/push/subscribe', handler: _lazy_Vsp3O3, lazy: true, middleware: false, method: "post" },
  { route: '/api/push/test', handler: _lazy_N84a2t, lazy: true, middleware: false, method: "post" },
  { route: '/api/push/unsubscribe', handler: _lazy_Lkspr8, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/checkin', handler: _lazy_Niom6b, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/create', handler: _lazy_PsgjP1, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/delete', handler: _lazy_u_S5Tt, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/hi', handler: _lazy_K2dABt, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/offer', handler: _lazy_B1O3fD, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/peers', handler: _lazy_xmuKnQ, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/redeem', handler: _lazy_QtdYrZ, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/snapshot', handler: _lazy_439Pu5, lazy: true, middleware: false, method: "post" },
  { route: '/api/spaces/toggle', handler: _lazy_1iHcRu, lazy: true, middleware: false, method: "post" },
  { route: '/api/sparks/claim', handler: _lazy_t7hzx9, lazy: true, middleware: false, method: "post" },
  { route: '/api/sparks/create', handler: _lazy_48PqgY, lazy: true, middleware: false, method: "post" },
  { route: '/api/sparks/match', handler: _lazy_VCqahw, lazy: true, middleware: false, method: "post" },
  { route: '/__nuxt_error', handler: _lazy_4muNfv, lazy: true, middleware: false, method: undefined },
  { route: '/__nuxt_dev__/error/**', handler: _lazy_3aL7pP, lazy: true, middleware: false, method: undefined },
  { route: '/__nuxt_island/**', handler: handler$1, lazy: false, middleware: false, method: undefined },
  { route: '/**', handler: _lazy_4muNfv, lazy: true, middleware: false, method: undefined }
];

function createNitroApp() {
  const config = useRuntimeConfig();
  const hooks = createHooks();
  const captureError = (error, context = {}) => {
    const promise = hooks.callHookParallel("error", error, context).catch((error_) => {
      console.error("Error while capturing another error", error_);
    });
    if (context.event && isEvent(context.event)) {
      const errors = context.event.context.nitro?.errors;
      if (errors) {
        errors.push({ error, context });
      }
      if (context.event.waitUntil) {
        context.event.waitUntil(promise);
      }
    }
  };
  const h3App = createApp({
    debug: destr(true),
    onError: (error, event) => {
      captureError(error, { event, tags: ["request"] });
      return errorHandler(error, event);
    },
    onRequest: async (event) => {
      event.context.nitro = event.context.nitro || { errors: [] };
      const fetchContext = event.node.req?.__unenv__;
      if (fetchContext?._platform) {
        event.context = {
          _platform: fetchContext?._platform,
          // #3335
          ...fetchContext._platform,
          ...event.context
        };
      }
      if (!event.context.waitUntil && fetchContext?.waitUntil) {
        event.context.waitUntil = fetchContext.waitUntil;
      }
      event.fetch = (req, init) => fetchWithEvent(event, req, init, { fetch: localFetch });
      event.$fetch = (req, init) => fetchWithEvent(event, req, init, {
        fetch: $fetch
      });
      event.waitUntil = (promise) => {
        if (!event.context.nitro._waitUntilPromises) {
          event.context.nitro._waitUntilPromises = [];
        }
        event.context.nitro._waitUntilPromises.push(promise);
        if (event.context.waitUntil) {
          event.context.waitUntil(promise);
        }
      };
      event.captureError = (error, context) => {
        captureError(error, { event, ...context });
      };
      await nitroApp$1.hooks.callHook("request", event).catch((error) => {
        captureError(error, { event, tags: ["request"] });
      });
    },
    onBeforeResponse: async (event, response) => {
      await nitroApp$1.hooks.callHook("beforeResponse", event, response).catch((error) => {
        captureError(error, { event, tags: ["request", "response"] });
      });
    },
    onAfterResponse: async (event, response) => {
      await nitroApp$1.hooks.callHook("afterResponse", event, response).catch((error) => {
        captureError(error, { event, tags: ["request", "response"] });
      });
    }
  });
  const router = createRouter$1({
    preemptive: true
  });
  const nodeHandler = toNodeListener(h3App);
  const localCall = (aRequest) => callNodeRequestHandler(
    nodeHandler,
    aRequest
  );
  const localFetch = (input, init) => {
    if (!input.toString().startsWith("/")) {
      return globalThis.fetch(input, init);
    }
    return fetchNodeRequestHandler(
      nodeHandler,
      input,
      init
    ).then((response) => normalizeFetchResponse(response));
  };
  const $fetch = createFetch({
    fetch: localFetch,
    Headers: Headers$1,
    defaults: { baseURL: config.app.baseURL }
  });
  globalThis.$fetch = $fetch;
  h3App.use(createRouteRulesHandler({ localFetch }));
  for (const h of handlers) {
    let handler = h.lazy ? lazyEventHandler(h.handler) : h.handler;
    if (h.middleware || !h.route) {
      const middlewareBase = (config.app.baseURL + (h.route || "/")).replace(
        /\/+/g,
        "/"
      );
      h3App.use(middlewareBase, handler);
    } else {
      const routeRules = getRouteRulesForPath(
        h.route.replace(/:\w+|\*\*/g, "_")
      );
      if (routeRules.cache) {
        handler = cachedEventHandler(handler, {
          group: "nitro/routes",
          ...routeRules.cache
        });
      }
      router.use(h.route, handler, h.method);
    }
  }
  h3App.use(config.app.baseURL, router.handler);
  const app = {
    hooks,
    h3App,
    router,
    localCall,
    localFetch,
    captureError
  };
  return app;
}
function runNitroPlugins(nitroApp2) {
  for (const plugin of plugins) {
    try {
      plugin(nitroApp2);
    } catch (error) {
      nitroApp2.captureError(error, { tags: ["plugin"] });
      throw error;
    }
  }
}
const nitroApp$1 = createNitroApp();
function useNitroApp() {
  return nitroApp$1;
}
runNitroPlugins(nitroApp$1);

function defineRenderHandler(render) {
  const runtimeConfig = useRuntimeConfig();
  return eventHandler(async (event) => {
    const nitroApp = useNitroApp();
    const ctx = { event, render, response: void 0 };
    await nitroApp.hooks.callHook("render:before", ctx);
    if (!ctx.response) {
      if (event.path === `${runtimeConfig.app.baseURL}favicon.ico`) {
        setResponseHeader(event, "Content-Type", "image/x-icon");
        return send(
          event,
          "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
        );
      }
      ctx.response = await ctx.render(event);
      if (!ctx.response) {
        const _currentStatus = getResponseStatus(event);
        setResponseStatus(event, _currentStatus === 200 ? 500 : _currentStatus);
        return send(
          event,
          "No response returned from render handler: " + event.path
        );
      }
    }
    await nitroApp.hooks.callHook("render:response", ctx.response, ctx);
    if (ctx.response.headers) {
      setResponseHeaders(event, ctx.response.headers);
    }
    if (ctx.response.statusCode || ctx.response.statusMessage) {
      setResponseStatus(
        event,
        ctx.response.statusCode,
        ctx.response.statusMessage
      );
    }
    return ctx.response.body;
  });
}

const scheduledTasks = false;

const tasks = {
  
};

const __runningTasks__ = {};
async function runTask(name, {
  payload = {},
  context = {}
} = {}) {
  if (__runningTasks__[name]) {
    return __runningTasks__[name];
  }
  if (!(name in tasks)) {
    throw createError({
      message: `Task \`${name}\` is not available!`,
      statusCode: 404
    });
  }
  if (!tasks[name].resolve) {
    throw createError({
      message: `Task \`${name}\` is not implemented!`,
      statusCode: 501
    });
  }
  const handler = await tasks[name].resolve();
  const taskEvent = { name, payload, context };
  __runningTasks__[name] = handler.run(taskEvent);
  try {
    const res = await __runningTasks__[name];
    return res;
  } finally {
    delete __runningTasks__[name];
  }
}

if (!globalThis.crypto) {
  globalThis.crypto = nodeCrypto.webcrypto;
}
const { NITRO_NO_UNIX_SOCKET, NITRO_DEV_WORKER_ID } = process.env;
trapUnhandledNodeErrors();
parentPort?.on("message", (msg) => {
  if (msg && msg.event === "shutdown") {
    shutdown();
  }
});
const nitroApp = useNitroApp();
const server = new Server(toNodeListener(nitroApp.h3App));
let listener;
const upgradedSockets = /* @__PURE__ */ new Set();
listen().catch(() => listen(
  true
  /* use random port */
)).catch((error) => {
  console.error("Dev worker failed to listen:", error);
  return shutdown();
});
nitroApp.router.get(
  "/_nitro/tasks",
  defineEventHandler(async (event) => {
    const _tasks = await Promise.all(
      Object.entries(tasks).map(async ([name, task]) => {
        const _task = await task.resolve?.();
        return [name, { description: _task?.meta?.description }];
      })
    );
    return {
      tasks: Object.fromEntries(_tasks),
      scheduledTasks
    };
  })
);
nitroApp.router.use(
  "/_nitro/tasks/:name",
  defineEventHandler(async (event) => {
    const name = getRouterParam(event, "name");
    const payload = {
      ...getQuery$1(event),
      ...await readBody(event).then((r) => r?.payload).catch(() => ({}))
    };
    return await runTask(name, { payload });
  })
);
function listen(useRandomPort = Boolean(
  NITRO_NO_UNIX_SOCKET || process.versions.webcontainer || "Bun" in globalThis && process.platform === "win32"
)) {
  return new Promise((resolve, reject) => {
    try {
      listener = server.listen(useRandomPort ? 0 : getSocketAddress(), () => {
        const address = server.address();
        parentPort?.postMessage({
          event: "listen",
          address: typeof address === "string" ? { socketPath: address } : { host: "localhost", port: address?.port }
        });
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
}
function getSocketAddress() {
  const socketName = `nitro-worker-${process.pid}-${threadId}-${NITRO_DEV_WORKER_ID}-${Math.round(Math.random() * 1e4)}.sock`;
  if (process.platform === "win32") {
    return join(String.raw`\\.\pipe`, socketName);
  }
  if (process.platform === "linux") {
    const nodeMajor = Number.parseInt(process.versions.node.split(".")[0], 10);
    if (nodeMajor >= 20) {
      return `\0${socketName}`;
    }
  }
  return join(tmpdir(), socketName);
}
async function shutdown() {
  server.closeAllConnections?.();
  for (const socket of upgradedSockets) {
    socket.destroy();
  }
  await Promise.all([
    new Promise((resolve) => listener?.close(resolve)),
    nitroApp.hooks.callHook("close").catch(console.error)
  ]);
  parentPort?.postMessage({ event: "exit" });
}

const errorChannel$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  ERROR_CHANNEL_BROADCAST: ERROR_CHANNEL_BROADCAST,
  ERROR_CHANNEL_ENV: ERROR_CHANNEL_ENV,
  clearErrorReport: clearErrorReport,
  createErrorReport: createErrorReport,
  getErrorChannelPath: getErrorChannelPath,
  observeDevError: observeDevError,
  publishDevLog: publishDevLog,
  publishDevProgress: publishDevProgress,
  publishErrorReport: publishErrorReport,
  serializeErrorCause: serializeErrorCause,
  shouldForwardReports: shouldForwardReports,
  useErrorChannel: useErrorChannel
}, Symbol.toStringTag, { value: 'Module' }));

// src/runtime/server/renderer/error-template.ts
const _messages = {
	"appName": "Nuxt",
	"status": 500,
	"statusText": "Internal server error",
	"description": "This page is temporarily unavailable.",
	"refresh": "Refresh this page"
};
const template = (messages) => {
	messages = {
		..._messages,
		...messages
	};
	return "<!DOCTYPE html><html lang=\"en\"><head><title>" + escapeHtml(messages.status) + " - " + escapeHtml(messages.statusText) + " | " + escapeHtml(messages.appName) + "</title><meta charset=\"utf-8\"><meta content=\"width=device-width,initial-scale=1,minimum-scale=1\" name=\"viewport\"><style>*,:after,:before{box-sizing:border-box;border-style:solid;border-width:0;border-color:var(--un-default-border-color,#e5e7eb);--un-rotate:0;--un-rotate-x:0;--un-rotate-y:0;--un-rotate-z:0;--un-scale-x:1;--un-scale-y:1;--un-scale-z:1;--un-skew-x:0;--un-skew-y:0;--un-translate-x:0;--un-translate-y:0;--un-translate-z:0;--un-pan-x: ;--un-pan-y: ;--un-pinch-zoom: ;--un-scroll-snap-strictness:proximity;--un-ordinal: ;--un-slashed-zero: ;--un-numeric-figure: ;--un-numeric-spacing: ;--un-numeric-fraction: ;--un-border-spacing-x:0;--un-border-spacing-y:0;--un-ring-offset-shadow:0 0 #0000;--un-ring-shadow:0 0 #0000;--un-shadow-inset: ;--un-shadow:0 0 #0000;--un-ring-inset: ;--un-ring-offset-width:0px;--un-ring-offset-color:#fff;--un-ring-width:0px;--un-ring-color:#93c5fd80;--un-blur: ;--un-brightness: ;--un-contrast: ;--un-drop-shadow: ;--un-grayscale: ;--un-hue-rotate: ;--un-invert: ;--un-saturate: ;--un-sepia: ;--un-backdrop-blur: ;--un-backdrop-brightness: ;--un-backdrop-contrast: ;--un-backdrop-grayscale: ;--un-backdrop-hue-rotate: ;--un-backdrop-invert: ;--un-backdrop-opacity: ;--un-backdrop-saturate: ;--un-backdrop-sepia: }:after,:before{--un-content:\"\"}html{-webkit-text-size-adjust:100%;tab-size:4;font-feature-settings:normal;font-variation-settings:normal;-webkit-tap-highlight-color:transparent;font-family:ui-sans-serif,system-ui,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol,Noto Color Emoji;line-height:1.5}body{line-height:inherit;margin:0}h1,h2{font-size:inherit;font-weight:inherit}h1,h2,p{margin:0}.grid{display:grid}.mb-2{margin-bottom:.5rem}.mb-4{margin-bottom:1rem}.max-w-520px{max-width:520px}.min-h-screen{min-height:100vh}.place-content-center{place-content:center}.overflow-hidden{overflow:hidden}.bg-white{--un-bg-opacity:1;background-color:rgb(255 255 255/var(--un-bg-opacity))}.px-2{padding-left:.5rem;padding-right:.5rem}.text-center{text-align:center}.text-\\[56px\\]{font-size:56px}.text-2xl{font-size:1.5rem;line-height:2rem}.text-neutral-500{--un-text-opacity:1;color:rgb(115 115 115/var(--un-text-opacity))}.text-neutral-950{--un-text-opacity:1;color:rgb(10 10 10/var(--un-text-opacity))}.font-medium{font-weight:500}.font-semibold{font-weight:600}.leading-none{line-height:1}.tracking-wide{letter-spacing:.025em}.font-sans{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica Neue,Arial,Noto Sans,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol,Noto Color Emoji}.tabular-nums{--un-numeric-spacing:tabular-nums;font-variant-numeric:var(--un-ordinal) var(--un-slashed-zero) var(--un-numeric-figure) var(--un-numeric-spacing) var(--un-numeric-fraction)}.antialiased{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}@media(prefers-color-scheme:dark){.dark\\:bg-neutral-950{--un-bg-opacity:1;background-color:rgb(10 10 10/var(--un-bg-opacity))}.dark\\:text-white{--un-text-opacity:1;color:rgb(255 255 255/var(--un-text-opacity))}}@media(width>=640px){.sm\\:text-\\[72px\\]{font-size:72px}.sm\\:text-3xl{font-size:1.875rem;line-height:2.25rem}}</style></head><body class=\"antialiased bg-white dark:bg-neutral-950 dark:text-white font-sans grid min-h-screen overflow-hidden place-content-center text-neutral-950 tracking-wide\"><div class=\"max-w-520px text-center\"><h1 class=\"font-medium leading-none mb-4 sm:text-[72px] tabular-nums text-[56px]\">" + escapeHtml(messages.status) + "</h1><h2 class=\"font-semibold mb-2 sm:text-3xl text-2xl\">" + escapeHtml(messages.statusText) + "</h2><p class=\"mb-4 px-2 text-md text-neutral-500\">" + escapeHtml(messages.description) + "</p></div></body></html>";
};

const errorTemplate = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  template: template
}, Symbol.toStringTag, { value: 'Module' }));

const entry = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: viteNodeEntry_mjs
}, Symbol.toStringTag, { value: 'Module' }));

const manifest = () => viteNodeFetch.getManifest();

const manifest$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: manifest
}, Symbol.toStringTag, { value: 'Module' }));

const styles = {};
const inlinedCSS = {};

const styles$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: styles,
  inlinedCSS: inlinedCSS
}, Symbol.toStringTag, { value: 'Module' }));

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
const memoryStore = {
  devices: [],
  device_challenges: [],
  pairing_codes: [],
  qr_codes: [],
  chats: [],
  messages: [],
  spaces: [],
  space_offers: [],
  offer_redemptions: [],
  pool_checkins: [],
  push_subscriptions: [],
  profiles: [],
  contact_requests: []
};
function getTable(name) {
  if (!memoryStore[name]) {
    memoryStore[name] = [];
  }
  return memoryStore[name];
}
class MockQueryBuilder {
  constructor(tableName) {
    __publicField(this, "tableName");
    __publicField(this, "filters", []);
    __publicField(this, "orderFields", []);
    __publicField(this, "limitCount");
    __publicField(this, "action", "select");
    __publicField(this, "payload", null);
    __publicField(this, "selectCols", "*");
    __publicField(this, "isSingle", false);
    __publicField(this, "isMaybeSingle", false);
    this.tableName = tableName;
  }
  select(columns = "*", _options) {
    if (this.action === "select") {
      this.selectCols = columns;
    }
    return this;
  }
  insert(values) {
    this.action = "insert";
    this.payload = values;
    return this;
  }
  update(values) {
    this.action = "update";
    this.payload = values;
    return this;
  }
  upsert(values, _options) {
    this.action = "upsert";
    this.payload = values;
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }
  eq(col, val) {
    this.filters.push((row) => row[col] === val);
    return this;
  }
  neq(col, val) {
    this.filters.push((row) => row[col] !== val);
    return this;
  }
  gt(col, val) {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() > new Date(val).getTime();
      }
      return v > val;
    });
    return this;
  }
  gte(col, val) {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() >= new Date(val).getTime();
      }
      return v >= val;
    });
    return this;
  }
  lt(col, val) {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() < new Date(val).getTime();
      }
      return v < val;
    });
    return this;
  }
  lte(col, val) {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() <= new Date(val).getTime();
      }
      return v <= val;
    });
    return this;
  }
  is(col, val) {
    this.filters.push((row) => {
      if (val === null) return row[col] === null || row[col] === void 0;
      return row[col] === val;
    });
    return this;
  }
  not(col, op, val) {
    this.filters.push((row) => {
      if (op === "is" && val === null) {
        return row[col] !== null && row[col] !== void 0;
      }
      return row[col] !== val;
    });
    return this;
  }
  in(col, values) {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }
  or(filterString) {
    const clauses = filterString.split(",").map((s) => s.trim()).filter(Boolean);
    this.filters.push((row) => {
      return clauses.some((clause) => {
        if (clause.includes(".eq.")) {
          const [col, val] = clause.split(".eq.");
          if (!col) return false;
          return String(row[col]) === String(val);
        }
        if (clause.includes(".neq.")) {
          const [col, val] = clause.split(".neq.");
          if (!col) return false;
          return String(row[col]) !== String(val);
        }
        if (clause.includes(".is.null")) {
          const col = clause.replace(".is.null", "");
          return row[col] === null || row[col] === void 0;
        }
        if (clause.includes(".gt.")) {
          const [col, val] = clause.split(".gt.");
          if (!col || !val) return false;
          const v = row[col];
          if (typeof v === "string" && !isNaN(Date.parse(v))) {
            return new Date(v).getTime() > new Date(val).getTime();
          }
          return v > val;
        }
        if (clause.includes(".lt.")) {
          const [col, val] = clause.split(".lt.");
          if (!col || !val) return false;
          const v = row[col];
          if (typeof v === "string" && !isNaN(Date.parse(v))) {
            return new Date(v).getTime() < new Date(val).getTime();
          }
          return v < val;
        }
        return false;
      });
    });
    return this;
  }
  order(col, options) {
    this.orderFields.push({ col, ascending: (options == null ? void 0 : options.ascending) !== false });
    return this;
  }
  limit(count) {
    this.limitCount = count;
    return this;
  }
  single() {
    this.isSingle = true;
    return this;
  }
  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }
  resolveForeignKeys(row) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    const copy = { ...row };
    if (copy.qr_code_id && (this.selectCols.includes("qr_codes") || this.selectCols === "*")) {
      const qr = (_a = memoryStore.qr_codes) == null ? void 0 : _a.find((q) => q.id === copy.qr_code_id);
      if (qr) {
        copy.qr_codes = {
          message: qr.message,
          short_id: qr.short_id,
          label: (_b = qr.label) != null ? _b : null,
          claim_limit: (_c = qr.claim_limit) != null ? _c : 1,
          claims_used: (_d = qr.claims_used) != null ? _d : 0,
          doodle_hex: (_e = qr.doodle_hex) != null ? _e : null,
          lat: (_f = qr.lat) != null ? _f : null,
          lng: (_g = qr.lng) != null ? _g : null,
          radius_m: (_h = qr.radius_m) != null ? _h : null,
          location_label: (_i = qr.location_label) != null ? _i : null
        };
      }
    }
    if (copy.user_id && this.selectCols.includes("profiles")) {
      const profile = (_k = (_j = memoryStore.profiles) == null ? void 0 : _j.find((p) => p.id === copy.user_id)) != null ? _k : null;
      copy.profiles = profile;
    }
    return copy;
  }
  execute() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    const table = getTable(this.tableName);
    if (this.action === "insert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = [];
      const now = (/* @__PURE__ */ new Date()).toISOString();
      for (const item of items) {
        const row = {
          id: item.id || crypto.randomUUID(),
          created_at: item.created_at || now,
          updated_at: item.updated_at || now,
          ...item
        };
        if (this.tableName === "qr_codes") {
          row.kind = row.kind || "note";
          row.claims_used = (_a = row.claims_used) != null ? _a : 0;
          row.locked = (_b = row.locked) != null ? _b : false;
          row.doodle_hex = (_c = row.doodle_hex) != null ? _c : null;
          row.doodle_variants_hex = Array.isArray(row.doodle_variants_hex) ? row.doodle_variants_hex : [];
          row.expires_at = row.expires_at || new Date(Date.now() + 48 * 3600 * 1e3).toISOString();
        } else if (this.tableName === "device_challenges") {
          row.expires_at = row.expires_at || new Date(Date.now() + 5 * 60 * 1e3).toISOString();
          row.used_at = row.used_at || null;
        } else if (this.tableName === "chats") {
          row.last_activity_at = row.last_activity_at || now;
          row.keep_a = (_d = row.keep_a) != null ? _d : false;
          row.keep_b = (_e = row.keep_b) != null ? _e : false;
          row.kind = row.kind || "note";
          if (row.expires_at === void 0) {
            row.expires_at = row.kind === "contact" ? null : new Date(Date.now() + 48 * 3600 * 1e3).toISOString();
          }
        }
        table.push(row);
        inserted.push(this.resolveForeignKeys(row));
      }
      if (this.isSingle) {
        return { data: (_f = inserted[0]) != null ? _f : null, error: null };
      }
      return { data: Array.isArray(this.payload) ? inserted : (_g = inserted[0]) != null ? _g : null, error: null };
    }
    if (this.action === "update") {
      let matchedCount = 0;
      const updatedRows = [];
      const now = (/* @__PURE__ */ new Date()).toISOString();
      for (let i = 0; i < table.length; i++) {
        const row = table[i];
        if (!row) continue;
        const matches = this.filters.every((f) => f(row));
        if (matches) {
          matchedCount++;
          const updated = { ...row, ...this.payload, updated_at: now };
          table[i] = updated;
          updatedRows.push(this.resolveForeignKeys(updated));
        }
      }
      if (this.isSingle || this.isMaybeSingle) {
        return { data: (_h = updatedRows[0]) != null ? _h : null, error: null, count: matchedCount };
      }
      return { data: updatedRows, error: null, count: matchedCount };
    }
    if (this.action === "upsert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const result = [];
      const now = (/* @__PURE__ */ new Date()).toISOString();
      for (const item of items) {
        let existingIdx = -1;
        if (this.tableName === "pool_checkins" && item.space_id && item.visitor_key) {
          existingIdx = table.findIndex(
            (r) => r.space_id === item.space_id && r.visitor_key === item.visitor_key
          );
        } else if (this.tableName === "push_subscriptions" && item.endpoint) {
          existingIdx = table.findIndex((r) => r.endpoint === item.endpoint);
        } else {
          const keyCol = item.user_id ? "user_id" : item.id ? "id" : null;
          existingIdx = keyCol ? table.findIndex((r) => r[keyCol] === item[keyCol]) : -1;
        }
        if (existingIdx >= 0) {
          const merged = { ...table[existingIdx], ...item, updated_at: now };
          table[existingIdx] = merged;
          result.push(this.resolveForeignKeys(merged));
        } else {
          const created = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || now,
            updated_at: item.updated_at || now,
            ...item
          };
          table.push(created);
          result.push(this.resolveForeignKeys(created));
        }
      }
      if (this.isSingle) return { data: (_i = result[0]) != null ? _i : null, error: null };
      return { data: Array.isArray(this.payload) ? result : (_j = result[0]) != null ? _j : null, error: null };
    }
    if (this.action === "delete") {
      const remaining = [];
      const deleted = [];
      for (const row of table) {
        if (this.filters.every((f) => f(row))) {
          deleted.push(this.resolveForeignKeys(row));
        } else {
          remaining.push(row);
        }
      }
      memoryStore[this.tableName] = remaining;
      return { data: deleted, error: null, count: deleted.length };
    }
    let rows = table.filter((row) => this.filters.every((f) => f(row)));
    for (const { col, ascending } of this.orderFields) {
      rows.sort((a, b) => {
        const valA = a[col];
        const valB = b[col];
        if (valA === valB) return 0;
        if (valA == null) return ascending ? -1 : 1;
        if (valB == null) return ascending ? 1 : -1;
        if (typeof valA === "string" && !isNaN(Date.parse(valA)) && typeof valB === "string" && !isNaN(Date.parse(valB))) {
          return ascending ? new Date(valA).getTime() - new Date(valB).getTime() : new Date(valB).getTime() - new Date(valA).getTime();
        }
        return ascending ? valA > valB ? 1 : -1 : valA < valB ? 1 : -1;
      });
    }
    if (this.limitCount !== void 0 && this.limitCount >= 0) {
      rows = rows.slice(0, this.limitCount);
    }
    const resolved = rows.map((r) => this.resolveForeignKeys(r));
    if (this.isSingle) {
      if (resolved.length === 0) {
        return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
      }
      return { data: resolved[0], error: null };
    }
    if (this.isMaybeSingle) {
      return { data: (_k = resolved[0]) != null ? _k : null, error: null };
    }
    return { data: resolved, error: null, count: resolved.length };
  }
  // Make awaitable as a thenable Promise
  then(onfulfilled, onrejected) {
    const result = this.execute();
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}
function createMockSupabaseClient() {
  return {
    from(tableName) {
      return new MockQueryBuilder(tableName);
    },
    auth: {
      admin: {
        getUserById: async (id) => ({
          data: { user: { id, email: "preview@matchbox.local", app_metadata: {}, user_metadata: {} } },
          error: null
        })
      },
      getSession: async () => ({
        data: { session: null },
        error: null
      }),
      getUser: async () => ({
        data: { user: null },
        error: null
      }),
      getClaims: async (token) => ({
        data: { claims: { sub: token || "mock-user-id" } },
        error: null
      }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {
        } } }
      }),
      signOut: async () => ({ error: null }),
      signInWithOtp: async () => ({ data: {}, error: null }),
      verifyOtp: async () => ({ data: { user: null, session: null }, error: null })
    },
    channel: () => {
      const ch = {
        on: () => ch,
        subscribe: (cb) => {
          cb == null ? void 0 : cb("SUBSCRIBED");
          return ch;
        },
        unsubscribe: () => {
        },
        send: async () => "ok"
      };
      return ch;
    },
    removeChannel: async () => "ok",
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: "" }, error: null }),
        getPublicUrl: () => ({
          data: { publicUrl: "" }
        })
      })
    },
    rpc: async () => ({ data: null, error: null })
  };
}

async function requireSupabaseAuth(event) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NUXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const isConfigured = Boolean(
    supabaseUrl && !supabaseUrl.includes("placeholder") && supabaseKey && !supabaseKey.includes("placeholder")
  );
  const authHeader = getHeader(event, "authorization");
  if (!authHeader) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: No authorization header provided" });
  }
  if (!authHeader.startsWith("Bearer ")) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: Only Bearer tokens are supported" });
  }
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: No token provided" });
  }
  if (!isConfigured) {
    const mockClient = createMockSupabaseClient();
    const userId = token.length > 30 ? token.slice(0, 36) : "mock-authed-user";
    return {
      supabase: mockClient,
      userId,
      claims: { sub: userId }
    };
  }
  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    },
    auth: {
      storage: void 0,
      persistSession: false,
      autoRefreshToken: false
    }
  });
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !(data == null ? void 0 : data.claims) || !data.claims.sub) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized: Invalid token" });
  }
  return {
    supabase,
    userId: data.claims.sub,
    claims: data.claims
  };
}

async function readValidatedBodySafe(event, schema, options) {
  var _a, _b, _c;
  const raw = (options == null ? void 0 : options.allowEmpty) ? (_a = await readBody(event).catch(() => ({}))) != null ? _a : {} : (_b = await readBody(event).catch(() => null)) != null ? _b : {};
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: ((_c = parsed.error.issues[0]) == null ? void 0 : _c.message) || (options == null ? void 0 : options.fallbackMessage) || "Invalid request payload."
    });
  }
  return parsed.data;
}

const DEVICE_COOKIE = "mb_device";
const DEVICE_SESSION_MAX_AGE = 60 * 60 * 24 * 180;
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(input) {
  const s = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - s.length % 4) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function hmacKey() {
  const secret = process$1.env.DEVICE_SESSION_SECRET || "matchbox-dev-device-secret-key-salt-seed";
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}
async function mintDeviceSession(deviceId) {
  const payload = {
    did: deviceId,
    exp: Math.floor(Date.now() / 1e3) + DEVICE_SESSION_MAX_AGE
  };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(sig))}`;
}
async function verifyDeviceSession(token) {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(),
      fromB64url(sig),
      new TextEncoder().encode(body)
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (!payload.did || payload.exp * 1e3 < Date.now()) return null;
    return payload.did;
  } catch {
    return null;
  }
}
async function verifyDeviceSignature(publicKeyJwk, message, signatureB64Url) {
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      fromB64url(signatureB64Url),
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}

let bootstrapPromise = null;
let cachedStatus = null;
function ensureSchemaBootstrapped() {
  if (cachedStatus === "ready" || cachedStatus === "skipped_no_db_url") {
    return Promise.resolve(cachedStatus);
  }
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().finally(() => {
      bootstrapPromise = null;
    });
  }
  return bootstrapPromise;
}
async function runBootstrap() {
  const dbUrl = process$1.env.SUPABASE_DB_URL || process$1.env.DATABASE_URL;
  if (!dbUrl || dbUrl.includes("placeholder")) {
    cachedStatus = "skipped_no_db_url";
    return cachedStatus;
  }
  let sql = null;
  try {
    const postgresMod = await import('postgres');
    const postgres = postgresMod.default;
    sql = postgres(dbUrl, {
      ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : "require",
      max: 1,
      idle_timeout: 5,
      connect_timeout: 10,
      onnotice: () => {
      }
    });
    const [check] = await sql`
      SELECT
        to_regclass('public.devices')::text AS devices_tbl,
        to_regclass('public.space_offers')::text AS offers_tbl,
        to_regclass('public.pool_checkins')::text AS checkins_tbl,
        to_regclass('public.push_subscriptions')::text AS push_tbl,
        to_regclass('public.space_members')::text AS legacy_space_members_tbl,
        to_regproc('public.purge_expired_data()')::text AS purge_fn,
        EXISTS (
          SELECT 1 FROM pg_trigger
          WHERE tgname = 'chats_cleanup_orphaned_qr_after_delete'
        ) AS chat_cleanup_tg
    `;
    if ((check == null ? void 0 : check.devices_tbl) && (check == null ? void 0 : check.offers_tbl) && (check == null ? void 0 : check.checkins_tbl) && (check == null ? void 0 : check.push_tbl) && !(check == null ? void 0 : check.legacy_space_members_tbl) && (check == null ? void 0 : check.purge_fn) && (check == null ? void 0 : check.chat_cleanup_tg)) {
      cachedStatus = "ready";
      return cachedStatus;
    }
    const migrationsDir = path.resolve(process$1.cwd(), "supabase/migrations");
    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((f) => f.endsWith(".sql")).sort();
    for (const file of sqlFiles) {
      const content = await fs.readFile(path.join(migrationsDir, file), "utf8");
      if (content.trim()) {
        await sql.unsafe(content);
      }
    }
    await sql`NOTIFY pgrst, 'reload schema'`;
    cachedStatus = "ready";
    return cachedStatus;
  } catch (err) {
    console.warn("[supabase-bootstrap] Could not auto-apply migrations:", err);
    cachedStatus = "error";
    return cachedStatus;
  } finally {
    if (sql) {
      await sql.end({ timeout: 2 }).catch(() => {
      });
    }
  }
}

const warnedMissingTables = /* @__PURE__ */ new Set();
function isMissingTableError(error) {
  if (!error || typeof error !== "object") return false;
  const e = error;
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  return code === "PGRST205" || code === "42P01" || msg.includes("could not find the table") || msg.includes("schema cache") || msg.includes("relation") && msg.includes("does not exist");
}
function replayMockQuery(mockClient, tableName, ops) {
  let builder = mockClient.from(tableName);
  for (const op of ops) {
    if (typeof builder[op.method] === "function") {
      builder = builder[op.method](...op.args);
    }
  }
  return builder;
}
function buildRealQuery(realClient, tableName, ops) {
  let builder = realClient.from(tableName);
  for (const op of ops) {
    if (typeof builder[op.method] === "function") {
      builder = builder[op.method](...op.args);
    }
  }
  return builder;
}
function wrapQueryBuilder(realClient, mockClient, tableName, ops = []) {
  const target = {};
  return new Proxy(target, {
    get(_, prop) {
      if (prop === "then") {
        return (onfulfilled, onrejected) => {
          const exec = (async () => {
            const status = await ensureSchemaBootstrapped();
            let result = await buildRealQuery(realClient, tableName, ops);
            if ((result == null ? void 0 : result.error) && isMissingTableError(result.error)) {
              if (status === "ready") {
                await new Promise((r) => setTimeout(r, 250));
                result = await buildRealQuery(realClient, tableName, ops);
              }
            }
            if ((result == null ? void 0 : result.error) && isMissingTableError(result.error)) {
              if (!warnedMissingTables.has(tableName)) {
                warnedMissingTables.add(tableName);
                console.warn(
                  `[supabase] Remote table 'public.${tableName}' not found in schema cache; falling back to in-memory store until migrations are applied or SUPABASE_DB_URL is set.`
                );
              }
              return await replayMockQuery(mockClient, tableName, ops);
            }
            return result;
          })();
          return exec.then(onfulfilled, onrejected);
        };
      }
      if (prop === "catch" || prop === "finally") {
        const exec = (async () => {
          const status = await ensureSchemaBootstrapped();
          let result = await buildRealQuery(realClient, tableName, ops);
          if ((result == null ? void 0 : result.error) && isMissingTableError(result.error) && status === "ready") {
            await new Promise((r) => setTimeout(r, 250));
            result = await buildRealQuery(realClient, tableName, ops);
          }
          if ((result == null ? void 0 : result.error) && isMissingTableError(result.error)) {
            return await replayMockQuery(mockClient, tableName, ops);
          }
          return result;
        })();
        return (...args) => exec[prop](...args);
      }
      if (typeof prop === "string") {
        return (...args) => wrapQueryBuilder(realClient, mockClient, tableName, [
          ...ops,
          { method: prop, args }
        ]);
      }
      return void 0;
    }
  });
}
function createResilientClient(realClient) {
  const mockClient = createMockSupabaseClient();
  return new Proxy(realClient, {
    get(target, prop, receiver) {
      if (prop === "from") {
        return (tableName) => wrapQueryBuilder(realClient, mockClient, tableName);
      }
      return Reflect.get(target, prop, receiver);
    }
  });
}
function createSupabaseAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NUXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const isConfigured = Boolean(
    supabaseUrl && !supabaseUrl.includes("placeholder") && serviceRoleKey && !serviceRoleKey.includes("placeholder")
  );
  if (!isConfigured) {
    return createMockSupabaseClient();
  }
  const realClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      storage: void 0,
      persistSession: false,
      autoRefreshToken: false
    }
  });
  return createResilientClient(realClient);
}
let _supabaseAdmin;
const supabaseAdmin = new Proxy({}, {
  get(_, prop, receiver) {
    if (!_supabaseAdmin) _supabaseAdmin = createSupabaseAdminClient();
    return Reflect.get(_supabaseAdmin, prop, receiver);
  }
});

async function resolveIdentity(event, legacyAnonToken) {
  var _a, _b;
  const deviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
  if (!deviceId) {
    return { deviceId: null, userId: null, anonToken: legacyAnonToken != null ? legacyAnonToken : null };
  }
  const { data: device } = await supabaseAdmin.from("devices").select("id, user_id, legacy_anon_token, revoked_at").eq("id", deviceId).maybeSingle();
  if (!device || device.revoked_at) {
    return { deviceId: null, userId: null, anonToken: legacyAnonToken != null ? legacyAnonToken : null };
  }
  void supabaseAdmin.from("devices").update({ last_seen_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", device.id);
  return {
    deviceId: device.id,
    userId: device.user_id,
    anonToken: (_b = (_a = device.legacy_anon_token) != null ? _a : legacyAnonToken) != null ? _b : null
  };
}
async function requireIdentity(event, legacyAnonToken) {
  const identity = await resolveIdentity(event, legacyAnonToken);
  if (!identity.anonToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "This device isn't set up yet. Reload the page and try again."
    });
  }
  return { ...identity, anonToken: identity.anonToken };
}

const schema$x = z.object({
  anonToken: z.string().min(16).max(128).optional()
});
const bind_post = defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema$x, { allowEmpty: true });
  const userId = auth.userId;
  const identity = await resolveIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;
  if (identity.deviceId) {
    await supabaseAdmin.from("devices").update({ user_id: userId }).eq("id", identity.deviceId).is("user_id", null);
  }
  if (!anonToken) return { ok: true };
  const { data: chatsA } = await supabaseAdmin.from("chats").select("id, anon_token_b, bound_at").eq("anon_token_a", anonToken);
  for (const c of chatsA != null ? chatsA : []) {
    await supabaseAdmin.from("chats").update({
      participant_a_id: userId,
      bound_at: c.anon_token_b != null ? (/* @__PURE__ */ new Date()).toISOString() : c.bound_at
    }).eq("id", c.id);
  }
  const { data: chatsB } = await supabaseAdmin.from("chats").select("id, participant_a_id").eq("anon_token_b", anonToken);
  for (const c of chatsB != null ? chatsB : []) {
    await supabaseAdmin.from("chats").update({
      participant_b_id: userId,
      bound_at: c.participant_a_id != null ? (/* @__PURE__ */ new Date()).toISOString() : null
    }).eq("id", c.id);
  }
  await supabaseAdmin.from("qr_codes").update({ owner_id: userId }).eq("owner_anon_token", anonToken).is("owner_id", null);
  if (identity.deviceId) {
    await supabaseAdmin.from("qr_codes").update({ owner_id: userId }).eq("owner_device_id", identity.deviceId).is("owner_id", null);
  }
  return { ok: true };
});

const bind_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: bind_post
}, Symbol.toStringTag, { value: 'Module' }));

const CLEANUP_INTERVAL_MS = 5 * 60 * 1e3;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1e3;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1e3;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1e3;
const TWO_HOURS_MS = 2 * 60 * 60 * 1e3;
const ONE_HOUR_MS = 60 * 60 * 1e3;
let lastCleanupAt = 0;
let inFlightCleanup = null;
function isExpiredIso(iso, thresholdMs) {
  if (!iso) return false;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts < thresholdMs;
}
async function cleanupChatArtifacts(options) {
  var _a, _b, _c, _d, _e, _f;
  let qrCodeId = (_a = options.qrCodeId) != null ? _a : null;
  let wasPendingUnjoined = (_b = options.wasPendingUnjoined) != null ? _b : false;
  if (qrCodeId === null) {
    const { data: chatRow } = await supabaseAdmin.from("chats").select("qr_code_id, anon_token_b").eq("id", options.chatId).maybeSingle();
    if (chatRow) {
      qrCodeId = chatRow.qr_code_id;
      wasPendingUnjoined = chatRow.anon_token_b == null;
    }
  }
  await supabaseAdmin.from("messages").delete().eq("chat_id", options.chatId);
  await supabaseAdmin.from("contact_requests").delete().eq("chat_id", options.chatId);
  const { error } = await supabaseAdmin.from("chats").delete().eq("id", options.chatId);
  if (error) throw new Error(error.message);
  if (qrCodeId) {
    const { data: qr } = await supabaseAdmin.from("qr_codes").select("id, kind, claim_limit, claims_used, locked, expires_at").eq("id", qrCodeId).maybeSingle();
    if (qr && ((_c = qr.kind) != null ? _c : "note") === "note") {
      const { data: remainingChats } = await supabaseAdmin.from("chats").select("id").eq("qr_code_id", qrCodeId).limit(1);
      const noChatsLeft = !remainingChats || remainingChats.length === 0;
      const shouldRemoveQr = noChatsLeft && (((_d = qr.claim_limit) != null ? _d : 1) <= 1 || ((_e = qr.claims_used) != null ? _e : 0) >= ((_f = qr.claim_limit) != null ? _f : 1) || Boolean(qr.locked) || wasPendingUnjoined || isExpiredIso(qr.expires_at, Date.now()));
      if (shouldRemoveQr) {
        await supabaseAdmin.from("qr_codes").delete().eq("id", qr.id);
      }
    }
  }
}
async function cleanupQrNote(qrId) {
  const { data: linkedChats } = await supabaseAdmin.from("chats").select("id").eq("qr_code_id", qrId);
  for (const chat of linkedChats != null ? linkedChats : []) {
    await supabaseAdmin.from("messages").delete().eq("chat_id", chat.id);
    await supabaseAdmin.from("contact_requests").delete().eq("chat_id", chat.id);
  }
  await supabaseAdmin.from("chats").delete().eq("qr_code_id", qrId);
  await supabaseAdmin.from("qr_codes").delete().eq("id", qrId).eq("kind", "note");
}
async function cleanupPoolArtifacts(spaceId) {
  await supabaseAdmin.from("pool_checkins").delete().eq("space_id", spaceId);
  await supabaseAdmin.from("offer_redemptions").delete().eq("space_id", spaceId);
  await supabaseAdmin.from("space_offers").delete().eq("space_id", spaceId);
  const { error } = await supabaseAdmin.from("spaces").delete().eq("id", spaceId);
  if (error) throw new Error(error.message);
}
function cleanupMockStoreExpired(nowMs = Date.now()) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
  const deletedChatIds = /* @__PURE__ */ new Set();
  const touchedQrIds = /* @__PURE__ */ new Set();
  memoryStore.chats = ((_a = memoryStore.chats) != null ? _a : []).filter((chat) => {
    const expired = isExpiredIso(chat.expires_at, nowMs);
    const staleContact = chat.kind === "contact" && isExpiredIso(chat.last_activity_at, nowMs - THIRTY_DAYS_MS);
    if (expired || staleContact) {
      deletedChatIds.add(chat.id);
      if (chat.qr_code_id) touchedQrIds.add(chat.qr_code_id);
      return false;
    }
    return true;
  });
  if (deletedChatIds.size > 0) {
    memoryStore.messages = ((_b = memoryStore.messages) != null ? _b : []).filter(
      (m) => !deletedChatIds.has(m.chat_id)
    );
  }
  memoryStore.contact_requests = ((_c = memoryStore.contact_requests) != null ? _c : []).filter((cr) => {
    if (cr.chat_id && deletedChatIds.has(cr.chat_id)) return false;
    if (cr.status !== "pending" && isExpiredIso(cr.updated_at, nowMs - THIRTY_DAYS_MS)) {
      return false;
    }
    if (cr.status === "pending" && isExpiredIso(cr.created_at, nowMs - THIRTY_DAYS_MS)) {
      return false;
    }
    return true;
  });
  const activeChatCountByQr = /* @__PURE__ */ new Map();
  for (const chat of (_d = memoryStore.chats) != null ? _d : []) {
    if (chat.qr_code_id) {
      activeChatCountByQr.set(chat.qr_code_id, ((_e = activeChatCountByQr.get(chat.qr_code_id)) != null ? _e : 0) + 1);
    }
  }
  memoryStore.qr_codes = ((_f = memoryStore.qr_codes) != null ? _f : []).filter((qr) => {
    var _a2, _b2, _c2, _d2, _e2;
    if (((_a2 = qr.kind) != null ? _a2 : "note") !== "note") return true;
    if (isExpiredIso(qr.expires_at, nowMs)) return false;
    const remainingChats = (_b2 = activeChatCountByQr.get(qr.id)) != null ? _b2 : 0;
    if (qr.locked && remainingChats === 0) return false;
    if (touchedQrIds.has(qr.id) && remainingChats === 0 && (((_c2 = qr.claim_limit) != null ? _c2 : 1) <= 1 || ((_d2 = qr.claims_used) != null ? _d2 : 0) >= ((_e2 = qr.claim_limit) != null ? _e2 : 1))) {
      return false;
    }
    return true;
  });
  memoryStore.pairing_codes = ((_g = memoryStore.pairing_codes) != null ? _g : []).filter((p) => {
    if (isExpiredIso(p.expires_at, nowMs)) return false;
    if (p.claimed_at && isExpiredIso(p.claimed_at, nowMs - TWENTY_FOUR_HOURS_MS)) return false;
    return true;
  });
  memoryStore.device_challenges = ((_h = memoryStore.device_challenges) != null ? _h : []).filter((dc) => {
    if (isExpiredIso(dc.expires_at, nowMs)) return false;
    if (dc.used_at && isExpiredIso(dc.created_at, nowMs - ONE_HOUR_MS)) return false;
    return true;
  });
  const deletedSpaceIds = /* @__PURE__ */ new Set();
  memoryStore.spaces = ((_i = memoryStore.spaces) != null ? _i : []).filter((s) => {
    if (s.short_id === "open") return true;
    const ended = isExpiredIso(s.ends_at, nowMs - ONE_HOUR_MS);
    const archived = s.active === false && isExpiredIso(s.updated_at, nowMs - SEVEN_DAYS_MS);
    if (ended || archived) {
      deletedSpaceIds.add(s.id);
      return false;
    }
    return true;
  });
  if (deletedSpaceIds.size > 0) {
    memoryStore.space_offers = ((_j = memoryStore.space_offers) != null ? _j : []).filter(
      (o) => !deletedSpaceIds.has(o.space_id)
    );
    memoryStore.offer_redemptions = ((_k = memoryStore.offer_redemptions) != null ? _k : []).filter(
      (r) => !deletedSpaceIds.has(r.space_id)
    );
  }
  memoryStore.pool_checkins = ((_l = memoryStore.pool_checkins) != null ? _l : []).filter((pc) => {
    if (deletedSpaceIds.has(pc.space_id)) return false;
    if (isExpiredIso(pc.last_seen_at, nowMs - TWO_HOURS_MS)) return false;
    return true;
  });
  memoryStore.push_subscriptions = ((_m = memoryStore.push_subscriptions) != null ? _m : []).filter(
    (ps) => Boolean(ps.device_id || ps.user_id)
  );
}
async function maybeRunScheduledCleanup(force = false) {
  const now = Date.now();
  if (!force && now - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return;
  }
  if (inFlightCleanup) {
    return inFlightCleanup;
  }
  inFlightCleanup = (async () => {
    try {
      lastCleanupAt = Date.now();
      cleanupMockStoreExpired(lastCleanupAt);
      const supabaseUrl = process.env.SUPABASE_URL || process.env.NUXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (supabaseUrl && !supabaseUrl.includes("placeholder") && serviceRoleKey && !serviceRoleKey.includes("placeholder")) {
        await supabaseAdmin.rpc("purge_expired_data");
      }
    } catch {
    } finally {
      inFlightCleanup = null;
    }
  })();
  return inFlightCleanup;
}

const GRID_CONFIGS = {
  64: {
    gridSize: 64,
    totalPixels: 64 * 64,
    // 4096
    packedBytes: 64 * 64 / 8,
    // 512
    packedUint32PerRow: 2,
    // 64 / 32
    totalUint32Words: 64 * 2,
    // 128
    warpSize: 256
  },
  128: {
    gridSize: 128,
    totalPixels: 128 * 128,
    // 16384
    packedBytes: 128 * 128 / 8,
    // 2048
    packedUint32PerRow: 4,
    // 128 / 32
    totalUint32Words: 128 * 4,
    // 512
    warpSize: 512
  }
};
function getGridConfig(gridSize = 64) {
  return GRID_CONFIGS[gridSize] || GRID_CONFIGS[64];
}
const CONFIG = {
  // Ink ratio bounds for drawing complexity
  MIN_INK_RATIO: 0.05,
  // 5% minimum ink
  MAX_INK_RATIO: 0.6,
  // each scan must score >= 0.85 against average
  DUPLICATE_REJECT_THRESHOLD: 0.7,
  // cannot score >= 0.70 against existing drawing
  // Matching thresholds
  ACCEPT_THRESHOLD: 0.8,
  // tAccept: minimum confidence for a match
  MARGIN_THRESHOLD: 0.08,
  // tMargin: gap between top-1 and top-2 match
  // Search shifts and rotations
  SHIFT_MIN: -2,
  SHIFT_MAX: 2};

function detectGridSize(data) {
  if (data.length === 2048 || data.length === 16384) {
    return 128;
  }
  return 64;
}
function packBitmap(unpacked, gridSize) {
  const size = gridSize || (unpacked.length === 16384 ? 128 : 64);
  const cfg = getGridConfig(size);
  const packed = new Uint8Array(cfg.packedBytes);
  const total = cfg.totalPixels;
  for (let i = 0; i < total; i++) {
    if (unpacked[i] > 0) {
      const byteIdx = i >> 3;
      const bitIdx = 7 - (i & 7);
      packed[byteIdx] |= 1 << bitIdx;
    }
  }
  return packed;
}
function unpackBitmap(packed, gridSize) {
  const size = gridSize || (packed.length === 2048 ? 128 : 64);
  const cfg = getGridConfig(size);
  const unpacked = new Uint8Array(cfg.totalPixels);
  const total = cfg.totalPixels;
  for (let i = 0; i < total; i++) {
    const byteIdx = i >> 3;
    const bitIdx = 7 - (i & 7);
    unpacked[i] = (packed[byteIdx] & 1 << bitIdx) !== 0 ? 1 : 0;
  }
  return unpacked;
}
function toBitRows(data, gridSize) {
  const size = gridSize || detectGridSize(data);
  const cfg = getGridConfig(size);
  const isPacked = data.length === cfg.packedBytes;
  const unpacked = isPacked ? unpackBitmap(data, size) : data;
  const wordsPerRow = cfg.packedUint32PerRow;
  const bitRows = new Uint32Array(cfg.totalUint32Words);
  for (let r = 0; r < cfg.gridSize; r++) {
    const rowOffset = r * cfg.gridSize;
    for (let w = 0; w < wordsPerRow; w++) {
      let wordVal = 0 >>> 0;
      const colStart = w * 32;
      for (let c = 0; c < 32; c++) {
        if (unpacked[rowOffset + colStart + c] > 0) {
          wordVal |= 1 << 31 - c >>> 0;
        }
      }
      bitRows[r * wordsPerRow + w] = wordVal;
    }
  }
  return bitRows;
}
function rotateBitmap(data, degrees, gridSize) {
  const size = gridSize || detectGridSize(data);
  const cfg = getGridConfig(size);
  const isPacked = data.length === cfg.packedBytes;
  const unpacked = isPacked ? unpackBitmap(data, size) : data;
  const result = new Uint8Array(cfg.totalPixels);
  const N = cfg.gridSize;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const srcVal = unpacked[y * N + x];
      if (srcVal === 0) continue;
      let nx = x;
      let ny = y;
      if (degrees === 90) {
        nx = N - 1 - y;
        ny = x;
      } else if (degrees === 180) {
        nx = N - 1 - x;
        ny = N - 1 - y;
      } else if (degrees === 270) {
        nx = y;
        ny = N - 1 - x;
      }
      result[ny * N + nx] = srcVal;
    }
  }
  return isPacked ? packBitmap(result, size) : result;
}
function hexToBytes(hex) {
  if (!hex || typeof hex !== "string") return new Uint8Array(0);
  const clean = hex.trim();
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}
function checkComplexity(data, gridSize) {
  const size = gridSize;
  const cfg = getGridConfig(size);
  const unpacked = data.length === cfg.packedBytes ? unpackBitmap(data, size) : data;
  let inkCount = 0;
  for (let i = 0; i < unpacked.length; i++) {
    if (unpacked[i] > 0) inkCount++;
  }
  const inkRatio = inkCount / cfg.totalPixels;
  if (inkRatio < CONFIG.MIN_INK_RATIO) {
    return {
      valid: false,
      inkRatio,
      error: `Drawing has too little ink (${(inkRatio * 100).toFixed(1)}%). Draw more lines inside the frame.`
    };
  }
  if (inkRatio > CONFIG.MAX_INK_RATIO) {
    return {
      valid: false,
      inkRatio,
      error: `Drawing has too much ink (${(inkRatio * 100).toFixed(1)}%). It may be filled in or over-shaded.`
    };
  }
  return {
    valid: true,
    inkRatio
  };
}
function upsampleBitmap64to128(data) {
  const isPacked = data.length === 512;
  const unpacked64 = isPacked ? unpackBitmap(data, 64) : data;
  const unpacked128 = new Uint8Array(128 * 128);
  for (let y = 0; y < 64; y++) {
    const row64 = y * 64;
    const row128_0 = y * 2 * 128;
    const row128_1 = (y * 2 + 1) * 128;
    for (let x = 0; x < 64; x++) {
      const val = unpacked64[row64 + x];
      if (val > 0) {
        const x2 = x * 2;
        unpacked128[row128_0 + x2] = 1;
        unpacked128[row128_0 + x2 + 1] = 1;
        unpacked128[row128_1 + x2] = 1;
        unpacked128[row128_1 + x2 + 1] = 1;
      }
    }
  }
  return isPacked ? packBitmap(unpacked128, 128) : unpacked128;
}
function downsampleBitmap128to64(data) {
  const isPacked = data.length === 2048;
  const unpacked128 = isPacked ? unpackBitmap(data, 128) : data;
  const unpacked64 = new Uint8Array(64 * 64);
  for (let y = 0; y < 64; y++) {
    const row64 = y * 64;
    const row128_0 = y * 2 * 128;
    const row128_1 = (y * 2 + 1) * 128;
    for (let x = 0; x < 64; x++) {
      const x2 = x * 2;
      const count = unpacked128[row128_0 + x2] + unpacked128[row128_0 + x2 + 1] + unpacked128[row128_1 + x2] + unpacked128[row128_1 + x2 + 1];
      if (count >= 1) {
        unpacked64[row64 + x] = 1;
      }
    }
  }
  return isPacked ? packBitmap(unpacked64, 64) : unpacked64;
}
function resampleBitmap(data, targetGridSize) {
  const currentSize = detectGridSize(data);
  if (currentSize === targetGridSize) {
    return data;
  }
  if (currentSize === 64 && targetGridSize === 128) {
    return upsampleBitmap64to128(data);
  }
  if (currentSize === 128 && targetGridSize === 64) {
    return downsampleBitmap128to64(data);
  }
  return data;
}

const POPCNT_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let c = 0;
  let v = i;
  while (v > 0) {
    if (v & 1) c++;
    v >>= 1;
  }
  POPCNT_LUT[i] = c;
}
function popcnt32(v) {
  return POPCNT_LUT[v & 255] + POPCNT_LUT[v >>> 8 & 255] + POPCNT_LUT[v >>> 16 & 255] + POPCNT_LUT[v >>> 24 & 255];
}
function popcntBitRows(bitRows) {
  let count = 0;
  const len = bitRows.length;
  for (let i = 0; i < len; i++) {
    count += popcnt32(bitRows[i]);
  }
  return count;
}
function shiftBitRows(src, dx, dy, gridSize) {
  if (dx === 0 && dy === 0) return src;
  const size = gridSize || (src.length === 512 ? 128 : 64);
  const cfg = getGridConfig(size);
  const wordsPerRow = cfg.packedUint32PerRow;
  const N = cfg.gridSize;
  const dst = new Uint32Array(cfg.totalUint32Words);
  for (let r = 0; r < N; r++) {
    const srcR = r - dy;
    if (srcR < 0 || srcR >= N) continue;
    const srcOffset = srcR * wordsPerRow;
    const dstOffset = r * wordsPerRow;
    if (dx > 0) {
      const mask = (1 << dx) - 1;
      const shiftLeftAmount = 32 - dx;
      for (let w = wordsPerRow - 1; w >= 0; w--) {
        const currentWord = src[srcOffset + w];
        let shifted = currentWord >>> dx >>> 0;
        if (w > 0) {
          const prevWord = src[srcOffset + w - 1];
          const carry = (prevWord & mask) << shiftLeftAmount >>> 0;
          shifted = (shifted | carry) >>> 0;
        }
        dst[dstOffset + w] = shifted;
      }
    } else if (dx < 0) {
      const adx = -dx;
      const shiftRightAmount = 32 - adx;
      for (let w = 0; w < wordsPerRow; w++) {
        const currentWord = src[srcOffset + w];
        let shifted = currentWord << adx >>> 0;
        if (w < wordsPerRow - 1) {
          const nextWord = src[srcOffset + w + 1];
          const carry = nextWord >>> shiftRightAmount >>> 0;
          shifted = (shifted | carry) >>> 0;
        }
        dst[dstOffset + w] = shifted;
      }
    }
  }
  return dst;
}
function dilateBitRows(src, gridSize) {
  const size = gridSize || (src.length === 512 ? 128 : 64);
  const cfg = getGridConfig(size);
  const wordsPerRow = cfg.packedUint32PerRow;
  const N = cfg.gridSize;
  const horiz = new Uint32Array(cfg.totalUint32Words);
  for (let r = 0; r < N; r++) {
    const offset = r * wordsPerRow;
    for (let w = 0; w < wordsPerRow; w++) {
      const cur = src[offset + w];
      let r_cur = cur >>> 1 >>> 0;
      if (w > 0) {
        r_cur = (r_cur | (src[offset + w - 1] & 1) << 31) >>> 0;
      }
      let l_cur = cur << 1 >>> 0;
      if (w < wordsPerRow - 1) {
        l_cur = (l_cur | src[offset + w + 1] >>> 31) >>> 0;
      }
      horiz[offset + w] = (cur | r_cur | l_cur) >>> 0;
    }
  }
  const dst = new Uint32Array(cfg.totalUint32Words);
  for (let r = 0; r < N; r++) {
    const offset = r * wordsPerRow;
    for (let w = 0; w < wordsPerRow; w++) {
      let combined = horiz[offset + w];
      if (r > 0) {
        combined |= horiz[(r - 1) * wordsPerRow + w];
      }
      if (r < N - 1) {
        combined |= horiz[(r + 1) * wordsPerRow + w];
      }
      dst[offset + w] = combined >>> 0;
    }
  }
  return dst;
}
function prepareBitmap(data, gridSize) {
  const size = gridSize || detectGridSize(data);
  const bitRows = toBitRows(data, size);
  const dilated = dilateBitRows(bitRows, size);
  const popcnt = popcntBitRows(bitRows);
  return { bitRows, dilated, popcnt, gridSize: size };
}
function prepareQueryShifts(query) {
  if (query.shifts) return query;
  const size = query.gridSize;
  const shifts = [];
  for (let dy = CONFIG.SHIFT_MIN; dy <= CONFIG.SHIFT_MAX; dy++) {
    for (let dx = CONFIG.SHIFT_MIN; dx <= CONFIG.SHIFT_MAX; dx++) {
      const shifted = shiftBitRows(query.bitRows, dx, dy, size);
      const shiftedDilated = shiftBitRows(query.dilated, dx, dy, size);
      shifts.push({ dx, dy, shifted, shiftedDilated });
    }
  }
  return {
    ...query,
    shifts
  };
}
function computeMaxShiftSimilarity(query, candidate) {
  if (query.popcnt === 0 || candidate.popcnt === 0) {
    return { score: 0, bestDx: 0, bestDy: 0 };
  }
  const denominator = query.popcnt + candidate.popcnt;
  const candBitRows = candidate.bitRows;
  const candDilated = candidate.dilated;
  const totalWords = query.bitRows.length;
  let maxScore = 0;
  let bestDx = 0;
  let bestDy = 0;
  if (query.shifts) {
    for (let s = 0; s < query.shifts.length; s++) {
      const item = query.shifts[s];
      const qShifted = item.shifted;
      const qShiftedDil = item.shiftedDilated;
      let overlap1 = 0;
      let overlap2 = 0;
      for (let i = 0; i < totalWords; i++) {
        overlap1 += popcnt32(qShifted[i] & candDilated[i]);
        overlap2 += popcnt32(candBitRows[i] & qShiftedDil[i]);
      }
      const score = (overlap1 + overlap2) / denominator;
      if (score > maxScore) {
        maxScore = score;
        bestDx = item.dx;
        bestDy = item.dy;
        if (score >= 0.999) break;
      }
    }
  } else {
    let overlap1_0 = 0;
    let overlap2_0 = 0;
    for (let i = 0; i < totalWords; i++) {
      overlap1_0 += popcnt32(query.bitRows[i] & candDilated[i]);
      overlap2_0 += popcnt32(candBitRows[i] & query.dilated[i]);
    }
    const score0 = (overlap1_0 + overlap2_0) / denominator;
    maxScore = score0;
    for (let dy = CONFIG.SHIFT_MIN; dy <= CONFIG.SHIFT_MAX; dy++) {
      for (let dx = CONFIG.SHIFT_MIN; dx <= CONFIG.SHIFT_MAX; dx++) {
        if (dx === 0 && dy === 0) continue;
        const qShifted = shiftBitRows(query.bitRows, dx, dy, query.gridSize);
        const qShiftedDil = shiftBitRows(query.dilated, dx, dy, query.gridSize);
        let overlap1 = 0;
        let overlap2 = 0;
        for (let i = 0; i < totalWords; i++) {
          overlap1 += popcnt32(qShifted[i] & candDilated[i]);
          overlap2 += popcnt32(candBitRows[i] & qShiftedDil[i]);
        }
        const score = (overlap1 + overlap2) / denominator;
        if (score > maxScore) {
          maxScore = score;
          bestDx = dx;
          bestDy = dy;
          if (score >= 0.999) break;
        }
      }
      if (maxScore >= 0.999) break;
    }
  }
  return { score: maxScore, bestDx, bestDy };
}
function computeSimilarity(bitmapA, bitmapB, checkRotations = false) {
  const sizeA = detectGridSize(bitmapA);
  const sizeB = detectGridSize(bitmapB);
  const commonSize = Math.max(sizeA, sizeB);
  const alignedA = resampleBitmap(bitmapA, commonSize);
  const alignedB = resampleBitmap(bitmapB, commonSize);
  const prepA = prepareQueryShifts(prepareBitmap(alignedA, commonSize));
  const prepB = prepareBitmap(alignedB, commonSize);
  const baseResult = computeMaxShiftSimilarity(prepA, prepB);
  let bestScore = baseResult.score;
  let bestRotation = 0;
  let bestDx = baseResult.bestDx;
  let bestDy = baseResult.bestDy;
  if (checkRotations && bestScore < 0.95) {
    const rotations = [90, 180, 270];
    for (const deg of rotations) {
      const rotA = rotateBitmap(alignedA, deg, commonSize);
      const prepRotA = prepareQueryShifts(prepareBitmap(rotA, commonSize));
      const res = computeMaxShiftSimilarity(prepRotA, prepB);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestRotation = deg;
        bestDx = res.bestDx;
        bestDy = res.bestDy;
      }
    }
  }
  return {
    score: bestScore,
    rotation: bestRotation,
    dx: bestDx,
    dy: bestDy
  };
}

const EARTH_RADIUS_METERS = 6371e3;
function haversineDistanceMeters(loc1, loc2) {
  const dLat = (loc2.latitude - loc1.latitude) * Math.PI / 180;
  const dLon = (loc2.longitude - loc1.longitude) * Math.PI / 180;
  const lat1Rad = loc1.latitude * Math.PI / 180;
  const lat2Rad = loc2.latitude * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1Rad) * Math.cos(lat2Rad);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}
function formatDistance(meters) {
  if (meters < 1e3) {
    return `${Math.round(meters)} m`;
  }
  if (meters < 1e5) {
    return `${(meters / 1e3).toFixed(1)} km`;
  }
  return `${Math.round(meters / 1e3)} km`;
}
function checkDuplicateWithLocation(candidateBitmap, existingCodes, candidateLocation, maxConflictRadiusMeters = 5e3) {
  let highestRemoteMatch = null;
  for (const existing of existingCodes) {
    const sim = computeSimilarity(candidateBitmap, existing.bitmap);
    if (sim.score >= CONFIG.DUPLICATE_REJECT_THRESHOLD) {
      if (candidateLocation && existing.location) {
        const distance = haversineDistanceMeters(candidateLocation, existing.location);
        const conflictThreshold = Math.max(
          candidateLocation.radiusMeters || maxConflictRadiusMeters,
          existing.location.radiusMeters || maxConflictRadiusMeters
        );
        if (distance <= conflictThreshold) {
          const distStr = formatDistance(distance);
          const locationLabel = existing.location.name ? ` near ${existing.location.name}` : "";
          return {
            isDuplicate: true,
            conflictingCode: existing,
            score: sim.score,
            distanceMeters: distance,
            message: `Drawing is too similar to existing DrawCode "${existing.title || "Untitled"}"${locationLabel} (${(sim.score * 100).toFixed(0)}% match, ${distStr} away). In this local area, codes must be distinct.`
          };
        } else {
          if (!highestRemoteMatch || sim.score > highestRemoteMatch.score) {
            highestRemoteMatch = {
              code: existing,
              score: sim.score,
              distanceMeters: distance
            };
          }
        }
      } else {
        return {
          isDuplicate: true,
          conflictingCode: existing,
          score: sim.score,
          message: `Drawing is too similar to global DrawCode "${existing.title || "Untitled"}" (${(sim.score * 100).toFixed(0)}% match). Tag your drawing with a location to allow local reuse.`
        };
      }
    }
  }
  return {
    isDuplicate: false,
    remoteMatch: highestRemoteMatch || void 0
  };
}

const SHORT_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const FAR_FUTURE = "2999-01-01T00:00:00.000Z";
function makeShortId(len = 6) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += SHORT_ID_ALPHABET[bytes[i] % SHORT_ID_ALPHABET.length];
  }
  return out;
}
function metresBetween(lat1, lng1, lat2, lng2) {
  return Math.round(
    haversineDistanceMeters(
      { latitude: lat1, longitude: lng1 },
      { latitude: lat2, longitude: lng2 }
    )
  );
}
function slotFor(chat, identity) {
  if (identity.deviceId && chat.device_a === identity.deviceId) return "a";
  if (identity.deviceId && chat.device_b === identity.deviceId) return "b";
  if (identity.userId && chat.participant_a_id === identity.userId) return "a";
  if (identity.userId && chat.participant_b_id === identity.userId) return "b";
  if (identity.anonToken && chat.anon_token_a === identity.anonToken) return "a";
  if (identity.anonToken && chat.anon_token_b === identity.anonToken) return "b";
  return null;
}
function chatParticipantOrFilters(identity) {
  const ors = [];
  if (identity.deviceId) {
    ors.push(`device_a.eq.${identity.deviceId}`, `device_b.eq.${identity.deviceId}`);
  }
  if (identity.userId) {
    ors.push(`participant_a_id.eq.${identity.userId}`, `participant_b_id.eq.${identity.userId}`);
  }
  if (identity.anonToken) {
    ors.push(`anon_token_a.eq.${identity.anonToken}`, `anon_token_b.eq.${identity.anonToken}`);
  }
  return ors;
}
function isSpaceHost(space, identity) {
  return space.host_id == null && space.host_device_id == null || identity.userId != null && space.host_id === identity.userId || identity.deviceId != null && space.host_device_id === identity.deviceId;
}
function qrRowToStoredDrawCode(row, useShortIdAsId = false) {
  var _a, _b, _c, _d, _e;
  const primary = hexToBytes(row.doodle_hex);
  const variants = ((_a = row.doodle_variants_hex) != null ? _a : []).filter(Boolean).map((hex) => hexToBytes(hex));
  return {
    id: useShortIdAsId ? row.short_id : row.id,
    title: row.label || `Spark #${row.short_id.toUpperCase()}`,
    bitmap: primary,
    ...variants.length > 0 ? { variants } : {},
    payload: (_b = row.message) != null ? _b : "",
    kind: "text",
    scan_count: (_c = row.claims_used) != null ? _c : 0,
    created_at: row.created_at,
    updated_at: row.created_at,
    location: row.lat != null && row.lng != null ? {
      latitude: row.lat,
      longitude: row.lng,
      radiusMeters: (_d = row.radius_m) != null ? _d : 300,
      name: (_e = row.location_label) != null ? _e : void 0
    } : void 0
  };
}

const ANON_PREVIEW_LIMIT = 4;
const schema$w = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional()
});
const get_post$2 = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
  const parsed = schema$w.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid chat ID." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;
  const { data: chat } = await supabaseAdmin.from("chats").select(
    "*, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)"
  ).eq("id", data.chatId).maybeSingle();
  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found or expired." });
  if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
    await cleanupChatArtifacts({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: chat.anon_token_b == null
    });
    throw createError({ statusCode: 410, statusMessage: "Chat expired." });
  }
  let role = slotFor(chat, identity);
  if (!role && chat.anon_token_b == null) {
    const { error } = await supabaseAdmin.from("chats").update({
      anon_token_b: anonToken,
      device_b: identity.deviceId,
      participant_b_id: identity.userId
    }).eq("id", chat.id);
    if (!error) role = "b";
  }
  if (!role) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });
  const { data: messages } = await supabaseAdmin.from("messages").select("id, sender_slot, body, created_at").eq("chat_id", chat.id).order("created_at", { ascending: true });
  const bound = chat.bound_at != null;
  const qrMeta = chat.qr_codes;
  const dbMessages = messages != null ? messages : [];
  const openerText = ((_a = qrMeta == null ? void 0 : qrMeta.message) == null ? void 0 : _a.trim()) || null;
  const hasOpenerInMessages = !openerText || dbMessages.some((m) => m.sender_slot === "a" && m.body.trim() === openerText);
  const normalizedMessages = hasOpenerInMessages ? dbMessages : [
    {
      id: `opener-${chat.id}`,
      sender_slot: "a",
      body: openerText,
      created_at: chat.created_at
    },
    ...dbMessages
  ];
  const msgCount = normalizedMessages.length;
  const waitingForJoin = ((_b = chat.kind) != null ? _b : "note") === "note" && chat.anon_token_b == null && chat.device_b == null && chat.participant_b_id == null;
  return {
    chat: {
      id: chat.id,
      expires_at: chat.expires_at,
      bound,
      waiting_for_join: waitingForJoin,
      opener_message: openerText,
      short_id: (_c = qrMeta == null ? void 0 : qrMeta.short_id) != null ? _c : null,
      label: (_d = qrMeta == null ? void 0 : qrMeta.label) != null ? _d : null,
      doodle_hex: (_e = qrMeta == null ? void 0 : qrMeta.doodle_hex) != null ? _e : null,
      radius_m: (_f = qrMeta == null ? void 0 : qrMeta.radius_m) != null ? _f : null,
      location_label: (_g = qrMeta == null ? void 0 : qrMeta.location_label) != null ? _g : null,
      claim_limit: (_h = qrMeta == null ? void 0 : qrMeta.claim_limit) != null ? _h : null,
      claims_used: (_i = qrMeta == null ? void 0 : qrMeta.claims_used) != null ? _i : null,
      kind: (_j = chat.kind) != null ? _j : "note",
      my_keep: role === "a" ? !!chat.keep_a : !!chat.keep_b,
      their_keep: role === "a" ? !!chat.keep_b : !!chat.keep_a,
      last_activity_at: chat.last_activity_at,
      peer_name: null
    },
    role,
    messages: normalizedMessages,
    paywall: false,
    suggestSync: !bound && msgCount > ANON_PREVIEW_LIMIT
  };
});

const get_post$3 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: get_post$2
}, Symbol.toStringTag, { value: 'Module' }));

const schema$v = z.object({
  anonToken: z.string().min(16).max(128).optional()
});
const list_post = defineEventHandler(async (event) => {
  var _a;
  const data = await readValidatedBodySafe(event, schema$v, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {
  });
  const identity = await resolveIdentity(event, data.anonToken);
  const ors = chatParticipantOrFilters(identity);
  if (!ors.length) return { chats: [] };
  const { data: rows } = await supabaseAdmin.from("chats").select(
    "id, kind, keep_a, keep_b, last_activity_at, expires_at, created_at, bound_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)"
  ).or(ors.join(",")).or(`expires_at.is.null,expires_at.gt.${(/* @__PURE__ */ new Date()).toISOString()}`).order("created_at", { ascending: false });
  const list = rows != null ? rows : [];
  if (!list.length) return { chats: [] };
  const { data: msgs } = await supabaseAdmin.from("messages").select("chat_id, body, created_at, sender_slot").in(
    "chat_id",
    list.map((c) => c.id)
  ).order("created_at", { ascending: false });
  const last = /* @__PURE__ */ new Map();
  const counts = /* @__PURE__ */ new Map();
  for (const m of msgs != null ? msgs : []) {
    if (!last.has(m.chat_id)) last.set(m.chat_id, m);
    counts.set(m.chat_id, ((_a = counts.get(m.chat_id)) != null ? _a : 0) + 1);
  }
  const chats = list.map((c) => {
    var _a2, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
    const mine = (_a2 = slotFor(c, identity)) != null ? _a2 : "b";
    const l = last.get(c.id);
    const qr = c.qr_codes;
    const waitingForJoin = ((_b = c.kind) != null ? _b : "note") === "note" && c.anon_token_b == null && c.device_b == null && c.participant_b_id == null;
    return {
      id: c.id,
      kind: (_c = c.kind) != null ? _c : "note",
      waiting_for_join: waitingForJoin,
      my_keep: mine === "a" ? !!c.keep_a : !!c.keep_b,
      their_keep: mine === "a" ? !!c.keep_b : !!c.keep_a,
      last_activity_at: c.last_activity_at,
      expires_at: c.expires_at,
      bound: c.bound_at != null,
      opener: (_d = qr == null ? void 0 : qr.message) != null ? _d : null,
      short_id: (_e = qr == null ? void 0 : qr.short_id) != null ? _e : null,
      label: (_f = qr == null ? void 0 : qr.label) != null ? _f : null,
      doodle_hex: (_g = qr == null ? void 0 : qr.doodle_hex) != null ? _g : null,
      radius_m: (_h = qr == null ? void 0 : qr.radius_m) != null ? _h : null,
      location_label: (_i = qr == null ? void 0 : qr.location_label) != null ? _i : null,
      claim_limit: (_j = qr == null ? void 0 : qr.claim_limit) != null ? _j : null,
      claims_used: (_k = qr == null ? void 0 : qr.claims_used) != null ? _k : null,
      role: mine,
      message_count: (_l = counts.get(c.id)) != null ? _l : 0,
      last_body: (_m = l == null ? void 0 : l.body) != null ? _m : null,
      last_at: (_n = l == null ? void 0 : l.created_at) != null ? _n : c.created_at,
      last_from_me: l ? l.sender_slot === mine : false,
      peer_name: null
    };
  });
  chats.sort((a, b) => +new Date(b.last_at) - +new Date(a.last_at));
  return { chats };
});

const list_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: list_post
}, Symbol.toStringTag, { value: 'Module' }));

let cachedKeys = null;
const RUNTIME_VAPID_FILE = path.join(os.tmpdir(), "matchbox-vapid-keys.json");
async function getVapidConfig() {
  var _a, _b, _c;
  if (cachedKeys) return cachedKeys;
  const envPub = (_a = process$1.env.VAPID_PUBLIC_KEY) == null ? void 0 : _a.trim();
  const envPriv = (_b = process$1.env.VAPID_PRIVATE_KEY) == null ? void 0 : _b.trim();
  const subject = ((_c = process$1.env.VAPID_SUBJECT) == null ? void 0 : _c.trim()) || "mailto:push@matchbox.app";
  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv, subject };
    return cachedKeys;
  }
  try {
    if (fs$1.existsSync(RUNTIME_VAPID_FILE)) {
      const parsed = JSON.parse(fs$1.readFileSync(RUNTIME_VAPID_FILE, "utf8"));
      if (parsed.publicKey && parsed.privateKey) {
        cachedKeys = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject
        };
        return cachedKeys;
      }
    }
  } catch {
  }
  const webpush = (await import('file:///app/applet/node_modules/web-push/src/index.js')).default;
  const generated = webpush.generateVAPIDKeys();
  cachedKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey, subject };
  try {
    fs$1.writeFileSync(RUNTIME_VAPID_FILE, JSON.stringify(cachedKeys), "utf8");
  } catch {
  }
  return cachedKeys;
}
async function notifyDevicesPush({
  deviceIds,
  userIds,
  payload
}) {
  var _a, _b;
  const cleanDevices = Array.from(new Set((deviceIds != null ? deviceIds : []).filter((x) => Boolean(x))));
  const cleanUsers = Array.from(new Set((userIds != null ? userIds : []).filter((x) => Boolean(x))));
  if (cleanDevices.length === 0 && cleanUsers.length === 0) return { sent: 0 };
  const orClauses = [
    ...cleanDevices.map((d) => `device_id.eq.${d}`),
    ...cleanUsers.map((u) => `user_id.eq.${u}`)
  ];
  const { data: subs } = await supabaseAdmin.from("push_subscriptions").select("id, endpoint, p256dh, auth").or(orClauses.join(","));
  const rows = subs != null ? subs : [];
  if (rows.length === 0) return { sent: 0 };
  const webpush = (await import('file:///app/applet/node_modules/web-push/src/index.js')).default;
  const keys = await getVapidConfig();
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  const jsonPayload = JSON.stringify({
    title: payload.title,
    body: payload.body.slice(0, 180),
    url: (_a = payload.url) != null ? _a : "/chats",
    tag: (_b = payload.tag) != null ? _b : "matchbox-chat"
  });
  const staleIds = [];
  let sent = 0;
  await Promise.allSettled(
    rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth }
          },
          jsonPayload,
          { TTL: 3600 }
        );
        sent++;
      } catch (err) {
        const status = typeof err === "object" && err !== null && "statusCode" in err ? Number(err.statusCode) : 0;
        if (status === 404 || status === 410) {
          staleIds.push(sub.id);
        }
      }
    })
  );
  if (staleIds.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", staleIds);
  }
  return { sent };
}

const schema$u = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional(),
  body: z.string().trim().min(1).max(500)
});
const send_post = defineEventHandler(async (event) => {
  var _a;
  const parsed = schema$u.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid message." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);
  const { data: chat } = await supabaseAdmin.from("chats").select(
    "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, expires_at"
  ).eq("id", data.chatId).maybeSingle();
  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found." });
  if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
    await cleanupChatArtifacts({ chatId: chat.id });
    throw createError({ statusCode: 410, statusMessage: "Chat expired." });
  }
  const slot = slotFor(chat, identity);
  if (!slot) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });
  const { data: inserted, error } = await supabaseAdmin.from("messages").insert({ chat_id: chat.id, sender_slot: slot, body: data.body }).select("id, sender_slot, body, created_at").single();
  if (error || !inserted) {
    throw createError({ statusCode: 500, statusMessage: (_a = error == null ? void 0 : error.message) != null ? _a : "Could not send message." });
  }
  await supabaseAdmin.from("chats").update({ last_activity_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", chat.id);
  const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
  const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
  if (targetDeviceId || targetUserId) {
    void notifyDevicesPush({
      deviceIds: [targetDeviceId],
      userIds: [targetUserId],
      payload: {
        title: "New message on Matchbox",
        body: data.body,
        url: `/chat/${chat.id}`,
        tag: `chat-${chat.id}`
      }
    }).catch(() => {
    });
  }
  return {
    ok: true,
    paywall: false,
    message: {
      id: inserted.id,
      sender_slot: inserted.sender_slot,
      body: inserted.body,
      created_at: inserted.created_at
    }
  };
});

const send_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: send_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$t = z.object({
  chatId: z.string().uuid(),
  keep: z.boolean(),
  anonToken: z.string().min(16).max(128).optional()
});
const keep_post = defineEventHandler(async (event) => {
  var _a;
  const data = await readValidatedBodySafe(event, schema$t);
  const identity = await requireIdentity(event, data.anonToken);
  const { data: chat } = await supabaseAdmin.from("chats").select(
    "id, kind, keep_a, keep_b, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id"
  ).eq("id", data.chatId).maybeSingle();
  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found." });
  const slot = slotFor(chat, identity);
  if (!slot) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });
  const keepA = slot === "a" ? data.keep : !!chat.keep_a;
  const keepB = slot === "b" ? data.keep : !!chat.keep_b;
  const promote = keepA && keepB;
  const { error } = await supabaseAdmin.from("chats").update({
    keep_a: keepA,
    keep_b: keepB,
    ...promote ? { kind: "contact", expires_at: null, last_activity_at: (/* @__PURE__ */ new Date()).toISOString() } : {}
  }).eq("id", chat.id);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  return {
    my_keep: data.keep,
    their_keep: slot === "a" ? keepB : keepA,
    kind: promote ? "contact" : (_a = chat.kind) != null ? _a : "note"
  };
});

const keep_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: keep_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$s = z.object({ anonToken: z.string().min(16).max(128).optional() });
const listRequests_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$s, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  if (!identity.deviceId) return { requests: [] };
  const { data: rows } = await supabaseAdmin.from("contact_requests").select("id, from_user, created_at").eq("to_device", identity.deviceId).eq("status", "pending").order("created_at", { ascending: false });
  const list = rows != null ? rows : [];
  const names = /* @__PURE__ */ new Map();
  const userIds = list.map((r) => r.from_user).filter((v) => !!v);
  if (userIds.length) {
    const { data: profiles } = await supabaseAdmin.from("profiles").select("id, first_name").in("id", userIds);
    for (const p of profiles != null ? profiles : []) names.set(p.id, p.first_name);
  }
  return {
    requests: list.map((r) => {
      var _a;
      return {
        id: r.id,
        created_at: r.created_at,
        display_name: r.from_user ? (_a = names.get(r.from_user)) != null ? _a : null : null
      };
    })
  };
});

const listRequests_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: listRequests_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$r = z.object({ anonToken: z.string().min(16).max(128).optional() });
const myCode_post = defineEventHandler(async (event) => {
  var _a;
  const data = await readValidatedBodySafe(event, schema$r, { allowEmpty: true });
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }
  const { data: existing } = await supabaseAdmin.from("qr_codes").select("id, short_id").eq("kind", "contact").eq("owner_device_id", identity.deviceId).maybeSingle();
  if (existing) return { shortId: existing.short_id };
  let shortId = makeShortId(7);
  for (let i = 0; i < 5; i++) {
    const { data: clash } = await supabaseAdmin.from("qr_codes").select("id").eq("short_id", shortId).maybeSingle();
    if (!clash) break;
    shortId = makeShortId(7);
  }
  const { data: row, error } = await supabaseAdmin.from("qr_codes").insert({
    short_id: shortId,
    kind: "contact",
    message: "Personal contact code",
    claim_limit: 50,
    owner_device_id: identity.deviceId,
    owner_anon_token: identity.anonToken,
    owner_id: identity.userId,
    expires_at: FAR_FUTURE
  }).select("short_id").single();
  if (error || !row) {
    throw createError({ statusCode: 500, statusMessage: (_a = error == null ? void 0 : error.message) != null ? _a : "Could not create your code." });
  }
  return { shortId: row.short_id };
});

const myCode_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: myCode_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$q = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional()
});
const remove_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$q);
  const identity = await requireIdentity(event, data.anonToken);
  const { data: chat } = await supabaseAdmin.from("chats").select(
    "id, qr_code_id, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id"
  ).eq("id", data.chatId).maybeSingle();
  if (!chat) return { ok: true };
  const slot = slotFor(chat, identity);
  if (!slot) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });
  await cleanupChatArtifacts({
    chatId: chat.id,
    qrCodeId: chat.qr_code_id,
    wasPendingUnjoined: chat.anon_token_b == null
  });
  return { ok: true };
});

const remove_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: remove_post
}, Symbol.toStringTag, { value: 'Module' }));

async function findContactChat(deviceX, deviceY) {
  var _a;
  const { data } = await supabaseAdmin.from("chats").select("id, device_a, device_b").eq("kind", "contact").or(`device_a.eq.${deviceX},device_b.eq.${deviceX}`);
  const hit = (data != null ? data : []).find((c) => c.device_a === deviceY || c.device_b === deviceY);
  return (_a = hit == null ? void 0 : hit.id) != null ? _a : null;
}
async function tokenForDevice(deviceId) {
  var _a;
  const { data } = await supabaseAdmin.from("devices").select("legacy_anon_token").eq("id", deviceId).maybeSingle();
  return (_a = data == null ? void 0 : data.legacy_anon_token) != null ? _a : `device:${deviceId}`;
}
async function acceptRequest(requestId) {
  var _a;
  const { data: req } = await supabaseAdmin.from("contact_requests").select("id, from_device, to_device, from_user, to_user, status").eq("id", requestId).maybeSingle();
  if (!req) throw new Error("Request not found.");
  const existing = await findContactChat(req.from_device, req.to_device);
  if (existing) {
    await supabaseAdmin.from("contact_requests").update({ status: "accepted", chat_id: existing }).eq("id", req.id);
    return existing;
  }
  const { data: chat, error } = await supabaseAdmin.from("chats").insert({
    kind: "contact",
    keep_a: true,
    keep_b: true,
    expires_at: null,
    device_a: req.from_device,
    device_b: req.to_device,
    participant_a_id: req.from_user,
    participant_b_id: req.to_user,
    anon_token_a: await tokenForDevice(req.from_device),
    anon_token_b: await tokenForDevice(req.to_device),
    bound_at: (/* @__PURE__ */ new Date()).toISOString()
  }).select("id").single();
  if (error || !chat) throw new Error((_a = error == null ? void 0 : error.message) != null ? _a : "Could not open the contact chat.");
  await supabaseAdmin.from("contact_requests").update({ status: "accepted", chat_id: chat.id }).eq("id", req.id);
  return chat.id;
}

const schema$p = z.object({
  shortId: z.string().min(3).max(16),
  anonToken: z.string().min(16).max(128).optional()
});
const request_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$p);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }
  const { data: qr } = await supabaseAdmin.from("qr_codes").select("id, kind, owner_device_id, owner_id").eq("short_id", data.shortId).eq("kind", "contact").maybeSingle();
  if (!(qr == null ? void 0 : qr.owner_device_id)) {
    throw createError({ statusCode: 404, statusMessage: "That personal code is no longer active." });
  }
  if (qr.owner_device_id === identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own code." });
  }
  const existingChat = await findContactChat(identity.deviceId, qr.owner_device_id);
  if (existingChat) return { status: "connected", chatId: existingChat };
  const { data: reverse } = await supabaseAdmin.from("contact_requests").select("id").eq("from_device", qr.owner_device_id).eq("to_device", identity.deviceId).eq("status", "pending").maybeSingle();
  if (reverse) {
    const chatId = await acceptRequest(reverse.id);
    return { status: "connected", chatId };
  }
  const { data: minePending } = await supabaseAdmin.from("contact_requests").select("id").eq("from_device", identity.deviceId).eq("to_device", qr.owner_device_id).eq("status", "pending").maybeSingle();
  if (minePending) return { status: "pending", chatId: null };
  const { error } = await supabaseAdmin.from("contact_requests").insert({
    from_device: identity.deviceId,
    to_device: qr.owner_device_id,
    from_user: identity.userId,
    to_user: qr.owner_id
  });
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  void notifyDevicesPush({
    deviceIds: [qr.owner_device_id],
    userIds: [qr.owner_id],
    payload: {
      title: "New contact request",
      body: "Someone scanned your personal QR and wants to connect.",
      url: "/chats",
      tag: `contact-req-${identity.deviceId}`
    }
  }).catch(() => {
  });
  return { status: "pending", chatId: null };
});

const request_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: request_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$o = z.object({
  shortId: z.string().min(3).max(16),
  anonToken: z.string().min(16).max(128).optional()
});
const resolve_post = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e;
  const data = await readValidatedBodySafe(event, schema$o);
  const identity = await resolveIdentity(event, data.anonToken);
  const { data: qr } = await supabaseAdmin.from("qr_codes").select("id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked").eq("short_id", data.shortId).maybeSingle();
  if (!qr) throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });
  const kind = (_a = qr.kind) != null ? _a : "note";
  if (kind === "note") {
    if (qr.expires_at && new Date(qr.expires_at).getTime() < Date.now()) {
      await cleanupQrNote(qr.id);
      throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });
    }
    const mine2 = !!identity.deviceId && qr.owner_device_id === identity.deviceId || !!identity.anonToken && qr.owner_anon_token === identity.anonToken || !!identity.userId && qr.owner_id === identity.userId;
    return {
      kind,
      message: qr.message,
      label: (_b = qr.label) != null ? _b : null,
      doodleHex: (_c = qr.doodle_hex) != null ? _c : null,
      expiresAt: (_d = qr.expires_at) != null ? _d : null,
      mine: mine2,
      displayName: null
    };
  }
  const mine = !!identity.deviceId && qr.owner_device_id === identity.deviceId;
  let displayName = null;
  if (qr.owner_id) {
    const { data: p } = await supabaseAdmin.from("profiles").select("first_name").eq("id", qr.owner_id).maybeSingle();
    displayName = (_e = p == null ? void 0 : p.first_name) != null ? _e : null;
  }
  return {
    kind,
    message: null,
    label: null,
    doodleHex: null,
    expiresAt: null,
    mine,
    displayName
  };
});

const resolve_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: resolve_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$n = z.object({
  requestId: z.string().uuid(),
  accept: z.boolean(),
  anonToken: z.string().min(16).max(128).optional()
});
const respond_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$n);
  const identity = await requireIdentity(event, data.anonToken);
  const { data: req } = await supabaseAdmin.from("contact_requests").select("id, from_device, from_user, to_device, status").eq("id", data.requestId).maybeSingle();
  if (!req || req.to_device !== identity.deviceId) {
    throw createError({ statusCode: 404, statusMessage: "Request not found." });
  }
  if (req.status !== "pending") {
    throw createError({ statusCode: 409, statusMessage: "That request was already handled." });
  }
  if (!data.accept) {
    await supabaseAdmin.from("contact_requests").update({ status: "ignored" }).eq("id", req.id);
    return { status: "ignored", chatId: null };
  }
  const chatId = await acceptRequest(req.id);
  void notifyDevicesPush({
    deviceIds: [req.from_device],
    userIds: [req.from_user],
    payload: {
      title: "Contact request accepted",
      body: "You're now connected \u2014 tap to start chatting.",
      url: `/chat/${chatId}`,
      tag: `chat-${chatId}`
    }
  }).catch(() => {
  });
  return { status: "connected", chatId };
});

const respond_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: respond_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$m = z.object({ label: z.string().max(64).optional() });
const adopt_post = defineEventHandler(async (event) => {
  var _a;
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema$m, { allowEmpty: true });
  const deviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
  if (!deviceId) return { adopted: false };
  await supabaseAdmin.from("devices").update({ user_id: auth.userId, label: (_a = data.label) != null ? _a : null }).eq("id", deviceId);
  return { adopted: true, deviceId };
});

const adopt_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: adopt_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$l = z.object({ deviceId: z.string().uuid() });
const challenge_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$l);
  void maybeRunScheduledCleanup().catch(() => {
  });
  const { data: device } = await supabaseAdmin.from("devices").select("id, revoked_at").eq("id", data.deviceId).maybeSingle();
  if (!device || device.revoked_at) return { nonce: null, unknown: true };
  await supabaseAdmin.from("device_challenges").delete().eq("device_id", device.id).lt("expires_at", (/* @__PURE__ */ new Date()).toISOString());
  const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });
  return { nonce, unknown: false };
});

const challenge_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: challenge_post
}, Symbol.toStringTag, { value: 'Module' }));

const identity_post = defineEventHandler(async (event) => {
  const identity = await resolveIdentity(event);
  return { deviceId: identity.deviceId, userId: identity.userId, hasSession: !!identity.deviceId };
});

const identity_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: identity_post
}, Symbol.toStringTag, { value: 'Module' }));

const jwkSchema = z.object({
  kty: z.string(),
  crv: z.string(),
  x: z.string(),
  y: z.string()
}).passthrough();
const schema$k = z.object({
  publicKeyJwk: jwkSchema,
  platform: z.string().max(64).optional(),
  legacyAnonToken: z.string().min(16).max(128).optional()
});
const register_post = defineEventHandler(async (event) => {
  var _a, _b, _c;
  const data = await readValidatedBodySafe(event, schema$k);
  const anonToken = (_a = data.legacyAnonToken) != null ? _a : `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const { data: device, error } = await supabaseAdmin.from("devices").insert({
    public_key_jwk: data.publicKeyJwk,
    platform: (_b = data.platform) != null ? _b : null,
    legacy_anon_token: anonToken
  }).select("id").single();
  if (error || !device) {
    throw createError({
      statusCode: 500,
      statusMessage: (_c = error == null ? void 0 : error.message) != null ? _c : "Could not register this device."
    });
  }
  const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });
  return { deviceId: device.id, nonce };
});

const register_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: register_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$j = z.object({
  deviceId: z.string().uuid(),
  nonce: z.string().min(16).max(128),
  signature: z.string().min(16).max(512)
});
const verify_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$j);
  const { data: challenge } = await supabaseAdmin.from("device_challenges").select("nonce, device_id, expires_at, used_at").eq("nonce", data.nonce).maybeSingle();
  if (!challenge || challenge.used_at || challenge.device_id !== data.deviceId || new Date(challenge.expires_at).getTime() < Date.now()) {
    if (challenge && new Date(challenge.expires_at).getTime() < Date.now()) {
      await supabaseAdmin.from("device_challenges").delete().eq("nonce", data.nonce);
    }
    throw createError({ statusCode: 400, statusMessage: "Challenge expired. Try again." });
  }
  await supabaseAdmin.from("device_challenges").update({ used_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("nonce", data.nonce);
  const { data: device } = await supabaseAdmin.from("devices").select("id, public_key_jwk, user_id, revoked_at").eq("id", data.deviceId).maybeSingle();
  if (!device || device.revoked_at) {
    throw createError({ statusCode: 403, statusMessage: "This device is no longer trusted." });
  }
  const ok = await verifyDeviceSignature(
    device.public_key_jwk,
    `${data.deviceId}.${data.nonce}`,
    data.signature
  );
  if (!ok) throw createError({ statusCode: 403, statusMessage: "Device signature rejected." });
  setCookie(event, DEVICE_COOKIE, await mintDeviceSession(device.id), {
    httpOnly: true,
    sameSite: "none",
    secure: true,
    path: "/",
    maxAge: DEVICE_SESSION_MAX_AGE
  });
  await supabaseAdmin.from("devices").update({ last_seen_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", device.id);
  return { deviceId: device.id, userId: device.user_id };
});

const verify_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: verify_post
}, Symbol.toStringTag, { value: 'Module' }));

const OSM_HEADERS$1 = {
  "User-Agent": "MatchboxApp/1.0 (OpenStreetMap location picker)",
  Accept: "application/json",
  "Accept-Language": "en"
};
const querySchema$1 = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180)
});
const reverse_get = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  const parsed = querySchema$1.safeParse(getQuery$1(event));
  if (!parsed.success) return { label: null };
  const data = parsed.data;
  try {
    const nomUrl = new URL("https://nominatim.openstreetmap.org/reverse");
    nomUrl.searchParams.set("lat", data.lat.toFixed(6));
    nomUrl.searchParams.set("lon", data.lng.toFixed(6));
    nomUrl.searchParams.set("format", "jsonv2");
    nomUrl.searchParams.set("zoom", "17");
    nomUrl.searchParams.set("addressdetails", "1");
    const res = await fetch(nomUrl.toString(), {
      headers: OSM_HEADERS$1,
      signal: AbortSignal.timeout(4e3)
    });
    if (res.ok) {
      const item = await res.json();
      const a = item.address;
      const streetLine = [a == null ? void 0 : a.house_number, a == null ? void 0 : a.road].filter(Boolean).join(" ").trim();
      const placeName = ((_a = item.name) == null ? void 0 : _a.trim()) || (a == null ? void 0 : a.amenity) || (a == null ? void 0 : a.shop) || (a == null ? void 0 : a.tourism) || (a == null ? void 0 : a.leisure) || (a == null ? void 0 : a.building) || streetLine || ((_c = (_b = item.display_name) == null ? void 0 : _b.split(",")[0]) == null ? void 0 : _c.trim());
      if (placeName) {
        const sub = (a == null ? void 0 : a.neighbourhood) || (a == null ? void 0 : a.suburb) || (a == null ? void 0 : a.city) || (a == null ? void 0 : a.town) || (a == null ? void 0 : a.village);
        const shortLabel = sub && sub.toLowerCase() !== placeName.toLowerCase() ? `${placeName}, ${sub}` : placeName;
        return { label: shortLabel.slice(0, 60) };
      }
    }
  } catch {
  }
  try {
    const photonUrl = new URL("https://photon.komoot.io/reverse");
    photonUrl.searchParams.set("lat", data.lat.toFixed(6));
    photonUrl.searchParams.set("lon", data.lng.toFixed(6));
    photonUrl.searchParams.set("lang", "en");
    const res = await fetch(photonUrl.toString(), {
      headers: OSM_HEADERS$1,
      signal: AbortSignal.timeout(3500)
    });
    if (res.ok) {
      const json = await res.json();
      const p = (_e = (_d = json.features) == null ? void 0 : _d[0]) == null ? void 0 : _e.properties;
      if (p) {
        const streetLine = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
        const primary = ((_f = p.name) == null ? void 0 : _f.trim()) || streetLine || ((_g = p.city) == null ? void 0 : _g.trim()) || ((_h = p.locality) == null ? void 0 : _h.trim());
        if (primary) {
          const sub = p.district || p.locality || p.city;
          const shortLabel = sub && sub.toLowerCase() !== primary.toLowerCase() ? `${primary}, ${sub}` : primary;
          return { label: shortLabel.slice(0, 60) };
        }
      }
    }
  } catch {
  }
  return { label: null };
});

const reverse_get$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: reverse_get
}, Symbol.toStringTag, { value: 'Module' }));

const OSM_HEADERS = {
  "User-Agent": "MatchboxApp/1.0 (OpenStreetMap location picker)",
  Accept: "application/json",
  "Accept-Language": "en"
};
function dedupeParts(parts) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw of parts) {
    const trimmed = raw == null ? void 0 : raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}
function formatPhotonFeature(f, idx) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  const coords = (_a = f.geometry) == null ? void 0 : _a.coordinates;
  if (!coords || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const p = (_b = f.properties) != null ? _b : {};
  const streetLine = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
  const primary = ((_c = p.name) == null ? void 0 : _c.trim()) || streetLine || ((_d = p.city) == null ? void 0 : _d.trim()) || ((_e = p.locality) == null ? void 0 : _e.trim());
  if (!primary) return null;
  const secondaryParts = dedupeParts([
    ((_f = p.name) == null ? void 0 : _f.trim()) ? streetLine : void 0,
    p.district,
    p.locality,
    p.city,
    p.state,
    p.country
  ]).filter((part) => part.toLowerCase() !== primary.toLowerCase());
  return {
    id: `photon-${(_g = p.osm_type) != null ? _g : "x"}-${(_h = p.osm_id) != null ? _h : idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
    label: primary,
    subtitle: secondaryParts.slice(0, 3).join(", "),
    lat,
    lng
  };
}
function formatNominatimItem(item, idx) {
  var _a, _b, _c, _d, _e;
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const a = item.address;
  const streetLine = [a == null ? void 0 : a.house_number, a == null ? void 0 : a.road].filter(Boolean).join(" ").trim();
  const placeName = ((_a = item.name) == null ? void 0 : _a.trim()) || (a == null ? void 0 : a.amenity) || (a == null ? void 0 : a.shop) || (a == null ? void 0 : a.tourism) || (a == null ? void 0 : a.leisure) || (a == null ? void 0 : a.building) || streetLine || ((_c = (_b = item.display_name) == null ? void 0 : _b.split(",")[0]) == null ? void 0 : _c.trim());
  if (!placeName) return null;
  const cityLike = (a == null ? void 0 : a.city) || (a == null ? void 0 : a.town) || (a == null ? void 0 : a.village);
  const secondaryParts = dedupeParts([
    placeName !== streetLine ? streetLine : void 0,
    (a == null ? void 0 : a.neighbourhood) || (a == null ? void 0 : a.suburb),
    cityLike,
    a == null ? void 0 : a.state,
    a == null ? void 0 : a.country
  ]).filter((part) => part.toLowerCase() !== placeName.toLowerCase());
  const fallbackSubtitle = secondaryParts.length > 0 ? secondaryParts.slice(0, 3).join(", ") : ((_d = item.display_name) != null ? _d : "").split(",").slice(1, 4).map((s) => s.trim()).filter(Boolean).join(", ");
  return {
    id: `nom-${(_e = item.place_id) != null ? _e : idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
    label: placeName,
    subtitle: fallbackSubtitle,
    lat,
    lng
  };
}
const querySchema = z.object({
  query: z.string().trim().min(2).max(120),
  biasLat: z.coerce.number().min(-90).max(90).optional(),
  biasLng: z.coerce.number().min(-180).max(180).optional()
});
const search_get = defineEventHandler(async (event) => {
  var _a, _b;
  const raw = getQuery$1(event);
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) return { results: [] };
  const data = parsed.data;
  const q = data.query.trim();
  if (q.length < 2) return { results: [] };
  try {
    const photonUrl = new URL("https://photon.komoot.io/api/");
    photonUrl.searchParams.set("q", q);
    photonUrl.searchParams.set("limit", "6");
    photonUrl.searchParams.set("lang", "en");
    if (typeof data.biasLat === "number" && typeof data.biasLng === "number") {
      photonUrl.searchParams.set("lat", data.biasLat.toFixed(4));
      photonUrl.searchParams.set("lon", data.biasLng.toFixed(4));
    }
    const res = await fetch(photonUrl.toString(), {
      headers: OSM_HEADERS,
      signal: AbortSignal.timeout(4500)
    });
    if (res.ok) {
      const json = await res.json();
      const seenLabels = /* @__PURE__ */ new Set();
      const formatted = [];
      for (let i = 0; i < ((_b = (_a = json.features) == null ? void 0 : _a.length) != null ? _b : 0); i++) {
        const item = formatPhotonFeature(json.features[i], i);
        if (!item) continue;
        const dedupeKey = `${item.label.toLowerCase()}|${item.subtitle.toLowerCase()}`;
        if (seenLabels.has(dedupeKey)) continue;
        seenLabels.add(dedupeKey);
        formatted.push(item);
      }
      if (formatted.length > 0) {
        return { results: formatted.slice(0, 6) };
      }
    }
  } catch {
  }
  try {
    const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
    nomUrl.searchParams.set("q", q);
    nomUrl.searchParams.set("format", "jsonv2");
    nomUrl.searchParams.set("addressdetails", "1");
    nomUrl.searchParams.set("limit", "6");
    const res = await fetch(nomUrl.toString(), {
      headers: OSM_HEADERS,
      signal: AbortSignal.timeout(5e3)
    });
    if (res.ok) {
      const items = await res.json();
      const formatted = items.map((item, idx) => formatNominatimItem(item, idx)).filter((item) => item !== null);
      return { results: formatted.slice(0, 6) };
    }
  } catch {
  }
  return { results: [] };
});

const search_get$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: search_get
}, Symbol.toStringTag, { value: 'Module' }));

const schema$i = z.object({
  code: z.string().min(4).max(16),
  anonToken: z.string().min(16).max(128).optional()
});
const claim_post$2 = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$i);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }
  const code = data.code.trim().toLowerCase();
  const { data: row } = await supabaseAdmin.from("pairing_codes").select("code, source_device, claimed_at, expires_at").eq("code", code).maybeSingle();
  if (!row) throw createError({ statusCode: 404, statusMessage: "That pairing code doesn't exist." });
  if (row.claimed_at) throw createError({ statusCode: 409, statusMessage: "That pairing code was already used." });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from("pairing_codes").delete().eq("code", code);
    throw createError({ statusCode: 410, statusMessage: "That pairing code expired. Generate a new one." });
  }
  if (row.source_device === identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's this device's own pairing code." });
  }
  const { data: source } = await supabaseAdmin.from("devices").select("id, user_id, legacy_anon_token, revoked_at").eq("id", row.source_device).maybeSingle();
  if (!source || source.revoked_at || !source.legacy_anon_token) {
    throw createError({ statusCode: 404, statusMessage: "The other device is no longer available." });
  }
  const { error: updateError } = await supabaseAdmin.from("devices").update({
    legacy_anon_token: source.legacy_anon_token,
    user_id: source.user_id
  }).eq("id", identity.deviceId);
  if (updateError) throw createError({ statusCode: 500, statusMessage: updateError.message });
  await supabaseAdmin.from("pairing_codes").update({ claimed_at: (/* @__PURE__ */ new Date()).toISOString(), claimed_by_device: identity.deviceId }).eq("code", code);
  await supabaseAdmin.from("pairing_codes").delete().eq("source_device", row.source_device).neq("code", code);
  return { paired: true };
});

const claim_post$3 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: claim_post$2
}, Symbol.toStringTag, { value: 'Module' }));

const schema$h = z.object({ anonToken: z.string().min(16).max(128).optional() });
const create_post$4 = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$h, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {
  });
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }
  await supabaseAdmin.from("pairing_codes").delete().eq("source_device", identity.deviceId).lt("expires_at", (/* @__PURE__ */ new Date()).toISOString());
  let code = makeShortId(6);
  for (let i = 0; i < 5; i++) {
    const { data: clash } = await supabaseAdmin.from("pairing_codes").select("code").eq("code", code).maybeSingle();
    if (!clash) break;
    code = makeShortId(6);
  }
  const expiresAt = new Date(Date.now() + 10 * 60 * 1e3).toISOString();
  const { error } = await supabaseAdmin.from("pairing_codes").insert({
    code,
    source_device: identity.deviceId,
    expires_at: expiresAt
  });
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  return { code, expiresAt };
});

const create_post$5 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: create_post$4
}, Symbol.toStringTag, { value: 'Module' }));

const schema$g = z.object({ code: z.string().min(4).max(16) });
const status_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$g);
  const identity = await requireIdentity(event);
  const { data: row } = await supabaseAdmin.from("pairing_codes").select("code, source_device, claimed_at, expires_at").eq("code", data.code).maybeSingle();
  if (!row || row.source_device !== identity.deviceId) {
    return { status: "unknown" };
  }
  if (row.claimed_at) return { status: "paired" };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from("pairing_codes").delete().eq("code", row.code);
    return { status: "expired" };
  }
  return { status: "waiting" };
});

const status_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: status_post
}, Symbol.toStringTag, { value: 'Module' }));

const get_post = defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const { data } = await auth.supabase.from("profiles").select("id, first_name, age, photo_url, gender, bio, cartoon_url, avatar_mode, interests").eq("id", auth.userId).maybeSingle();
  return data != null ? data : {
    id: auth.userId,
    first_name: null,
    age: null,
    photo_url: null,
    gender: null,
    bio: null,
    cartoon_url: null,
    interests: [],
    avatar_mode: "photo"
  };
});

const get_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: get_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$f = z.object({
  firstName: z.string().trim().min(1).max(40),
  age: z.number().int().min(18).max(120).nullable().optional(),
  photoUrl: z.string().url().nullable().optional(),
  gender: z.enum(["woman", "man", "nonbinary", "other"]).nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarMode: z.enum(["photo", "cartoon"]).optional(),
  interests: z.array(z.string().trim().min(1).max(24)).max(8).optional()
});
const update_post = defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema$f);
  const patch = { first_name: data.firstName };
  if (data.age !== void 0) patch.age = data.age;
  if (data.photoUrl !== void 0) patch.photo_url = data.photoUrl;
  if (data.gender !== void 0) patch.gender = data.gender;
  if (data.bio !== void 0) patch.bio = data.bio;
  if (data.avatarMode !== void 0) patch.avatar_mode = data.avatarMode;
  if (data.interests !== void 0) patch.interests = data.interests;
  const { error } = await auth.supabase.from("profiles").update(patch).eq("id", auth.userId);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  return { ok: true };
});

const update_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: update_post
}, Symbol.toStringTag, { value: 'Module' }));

const publicKey_post = defineEventHandler(async () => {
  const { publicKey } = await getVapidConfig();
  return { publicKey };
});

const publicKey_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: publicKey_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$e = z.object({
  endpoint: z.string().url().max(2048),
  p256dh: z.string().min(8).max(512),
  auth: z.string().min(4).max(256),
  anonToken: z.string().min(16).max(128).optional()
});
const subscribe_post = defineEventHandler(async (event) => {
  var _a, _b;
  const data = await readValidatedBodySafe(event, schema$e);
  const identity = await requireIdentity(event, data.anonToken);
  const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
    {
      endpoint: data.endpoint,
      p256dh: data.p256dh,
      auth: data.auth,
      device_id: (_a = identity.deviceId) != null ? _a : null,
      user_id: (_b = identity.userId) != null ? _b : null
    },
    { onConflict: "endpoint" }
  );
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  return { ok: true };
});

const subscribe_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: subscribe_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$d = z.object({ anonToken: z.string().min(16).max(128).optional() });
const test_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$d, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  if (!identity.deviceId && !identity.userId) {
    throw createError({ statusCode: 400, statusMessage: "Device identity isn't ready yet." });
  }
  const res = await notifyDevicesPush({
    deviceIds: [identity.deviceId],
    userIds: [identity.userId],
    payload: {
      title: "Matchbox Notifications Ready",
      body: "You'll receive instant alerts when new messages or mutual matches arrive.",
      url: "/chats",
      tag: "matchbox-test"
    }
  });
  return { sent: res.sent };
});

const test_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: test_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$c = z.object({ endpoint: z.string().url().max(2048) });
const unsubscribe_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$c);
  await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
  return { ok: true };
});

const unsubscribe_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: unsubscribe_post
}, Symbol.toStringTag, { value: 'Module' }));

const PoolOfferInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  discountLabel: z.string().trim().min(1).max(24),
  code: z.string().trim().min(2).max(24),
  terms: z.string().trim().min(1).max(160),
  active: z.boolean().default(true)
});
function parseDevicePresence(raw) {
  if (!raw) return { mb_p: 1 };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.mb_p === 1) {
      return {
        mb_p: 1,
        caption: typeof parsed.caption === "string" ? parsed.caption.slice(0, 60) : void 0,
        anonymity: typeof parsed.anonymity === "number" ? Math.max(0, Math.min(1, parsed.anonymity)) : void 0,
        avatarSeed: typeof parsed.avatarSeed === "string" ? parsed.avatarSeed : void 0,
        displayHint: typeof parsed.displayHint === "string" ? parsed.displayHint : void 0,
        hiTo: Array.isArray(parsed.hiTo) ? parsed.hiTo.filter((x) => typeof x === "string").slice(-50) : []
      };
    }
  } catch {
  }
  return { mb_p: 1 };
}
function serializeDevicePresence(meta) {
  return JSON.stringify({
    mb_p: 1,
    ...meta.caption !== void 0 ? { caption: meta.caption.slice(0, 60) } : {},
    ...meta.anonymity !== void 0 ? { anonymity: meta.anonymity } : {},
    ...meta.avatarSeed ? { avatarSeed: meta.avatarSeed.slice(0, 64) } : {},
    ...meta.displayHint ? { displayHint: meta.displayHint.slice(0, 32) } : {},
    ...meta.hiTo && meta.hiTo.length > 0 ? { hiTo: meta.hiTo.slice(-50) } : {}
  });
}
function spaceSlug(name, randomSuffix) {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20);
  return `${base || "space"}-${randomSuffix}`;
}
async function ensureOpenSpaceRow() {
  const { data: existing } = await supabaseAdmin.from("spaces").select("id, active").eq("short_id", "open").maybeSingle();
  if (existing) return existing;
  const { data: created } = await supabaseAdmin.from("spaces").insert({
    short_id: "open",
    name: "Nearby \xB7 Open",
    category: "other",
    description: "Everyone nearby with presence switched on.",
    active: true
  }).select("id, active").maybeSingle();
  return created != null ? created : null;
}
async function findOwnedSpaceOrNull(event, shortId, anonToken, forbiddenMessage) {
  const identity = await resolveIdentity(event, anonToken);
  const { data: space } = await supabaseAdmin.from("spaces").select("id, host_id, host_device_id").eq("short_id", shortId).maybeSingle();
  if (!space) return null;
  if (!isSpaceHost(space, identity)) {
    throw createError({ statusCode: 403, statusMessage: forbiddenMessage });
  }
  return { space };
}

const schema$b = z.object({
  shortId: z.string().trim().min(2).max(40),
  anonToken: z.string().min(16).max(128).optional(),
  caption: z.string().max(60).optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  displayHint: z.string().max(32).optional()
});
const checkin_post = defineEventHandler(async (event) => {
  var _a, _b;
  const data = await readValidatedBodySafe(event, schema$b);
  const identity = await resolveIdentity(event, data.anonToken);
  let space = null;
  if (data.shortId === "open") {
    space = await ensureOpenSpaceRow();
  } else {
    const { data: found } = await supabaseAdmin.from("spaces").select("id, active").eq("short_id", data.shortId).maybeSingle();
    space = found != null ? found : null;
  }
  if (!space || !space.active) {
    return { ok: false, liveVisitors: 0 };
  }
  if (identity.deviceId && (data.caption !== void 0 || data.anonymity !== void 0 || data.avatarSeed !== void 0 || data.displayHint !== void 0)) {
    const { data: dev } = await supabaseAdmin.from("devices").select("label").eq("id", identity.deviceId).maybeSingle();
    const current = parseDevicePresence(dev == null ? void 0 : dev.label);
    const nextLabel = serializeDevicePresence({
      ...current,
      ...data.caption !== void 0 ? { caption: data.caption } : {},
      ...data.anonymity !== void 0 ? { anonymity: data.anonymity } : {},
      ...data.avatarSeed !== void 0 ? { avatarSeed: data.avatarSeed } : {},
      ...data.displayHint !== void 0 ? { displayHint: data.displayHint } : {}
    });
    await supabaseAdmin.from("devices").update({ label: nextLabel }).eq("id", identity.deviceId);
  }
  const visitorKey = identity.deviceId ? `device:${identity.deviceId}` : identity.userId ? `user:${identity.userId}` : identity.anonToken ? `anon:${identity.anonToken.slice(0, 24)}` : null;
  if (visitorKey) {
    await supabaseAdmin.from("pool_checkins").upsert(
      {
        space_id: space.id,
        visitor_key: visitorKey,
        device_id: (_a = identity.deviceId) != null ? _a : null,
        user_id: (_b = identity.userId) != null ? _b : null,
        last_seen_at: (/* @__PURE__ */ new Date()).toISOString()
      },
      { onConflict: "space_id,visitor_key" }
    );
  }
  const sinceIso = new Date(Date.now() - 30 * 60 * 1e3).toISOString();
  const { count } = await supabaseAdmin.from("pool_checkins").select("visitor_key", { count: "exact", head: true }).eq("space_id", space.id).gte("last_seen_at", sinceIso);
  return { ok: true, liveVisitors: count != null ? count : 1 };
});

const checkin_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: checkin_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$a = z.object({
  shortId: z.string().trim().min(2).max(40).optional(),
  name: z.string().trim().min(2).max(60),
  category: z.string().trim().max(24).optional(),
  blurb: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(5e3).optional(),
  anonToken: z.string().min(16).max(128).optional(),
  offer: PoolOfferInputSchema.nullable().optional()
});
const create_post$2 = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
  const parsed = schema$a.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid space data." });
  }
  const data = parsed.data;
  const identity = await resolveIdentity(event, data.anonToken);
  const chosenSlug = ((_a = data.shortId) == null ? void 0 : _a.trim()) || spaceSlug(data.name, makeShortId(4));
  const { data: spaceRow, error } = await supabaseAdmin.from("spaces").insert({
    short_id: chosenSlug,
    name: data.name,
    category: (_b = data.category) != null ? _b : "other",
    description: ((_c = data.blurb) == null ? void 0 : _c.trim()) || "Hosted space \xB7 scan the printed table QR or enter the space code to check in.",
    host_id: (_d = identity.userId) != null ? _d : null,
    host_device_id: (_e = identity.deviceId) != null ? _e : null,
    lat: (_f = data.lat) != null ? _f : null,
    lng: (_g = data.lng) != null ? _g : null,
    radius_m: (_h = data.radiusM) != null ? _h : 300,
    active: true
  }).select("id, short_id, name, category, description, active, created_at").single();
  if (error || !spaceRow) {
    throw createError({
      statusCode: 500,
      statusMessage: (_i = error == null ? void 0 : error.message) != null ? _i : "Could not create hosted pool."
    });
  }
  let createdOffer;
  if (data.offer) {
    const { data: offerRow, error: offerErr } = await supabaseAdmin.from("space_offers").insert({
      space_id: spaceRow.id,
      title: data.offer.title,
      discount_label: data.offer.discountLabel,
      code: data.offer.code.toUpperCase(),
      terms: data.offer.terms,
      active: data.offer.active
    }).select("title, discount_label, code, terms, active, redemptions_count").single();
    if (!offerErr && offerRow) {
      createdOffer = {
        title: offerRow.title,
        discountLabel: offerRow.discount_label,
        code: offerRow.code,
        terms: offerRow.terms,
        active: Boolean(offerRow.active),
        redemptions: (_j = offerRow.redemptions_count) != null ? _j : 0
      };
    }
  }
  return {
    pool: {
      id: spaceRow.short_id,
      dbId: spaceRow.id,
      name: spaceRow.name,
      category: spaceRow.category,
      blurb: (_k = spaceRow.description) != null ? _k : "",
      hostedByMe: true,
      active: Boolean(spaceRow.active),
      createdAt: new Date(spaceRow.created_at).getTime(),
      offer: createdOffer
    }
  };
});

const create_post$3 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: create_post$2
}, Symbol.toStringTag, { value: 'Module' }));

const schema$9 = z.object({
  shortId: z.string().trim().min(2).max(40),
  anonToken: z.string().min(16).max(128).optional()
});
const delete_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$9);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    data.anonToken,
    "Only the host of this pool can delete it."
  );
  if (!owned) return { ok: true };
  await cleanupPoolArtifacts(owned.space.id);
  return { ok: true };
});

const delete_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: delete_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$8 = z.object({
  toDeviceId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional()
});
const hi_post = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g;
  const data = await readValidatedBodySafe(event, schema$8);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Setting up your device identity \u2014 try again in a second."
    });
  }
  if (identity.deviceId === data.toDeviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own device." });
  }
  const { data: devs } = await supabaseAdmin.from("devices").select("id, user_id, label, legacy_anon_token").in("id", [identity.deviceId, data.toDeviceId]);
  const me = devs == null ? void 0 : devs.find((d) => d.id === identity.deviceId);
  const peer = devs == null ? void 0 : devs.find((d) => d.id === data.toDeviceId);
  if (!me || !peer) {
    throw createError({ statusCode: 404, statusMessage: "That visitor is no longer in range." });
  }
  const myMeta = parseDevicePresence(me.label);
  const nextHiTo = Array.from(/* @__PURE__ */ new Set([...(_a = myMeta.hiTo) != null ? _a : [], data.toDeviceId]));
  await supabaseAdmin.from("devices").update({ label: serializeDevicePresence({ ...myMeta, hiTo: nextHiTo }) }).eq("id", me.id);
  const peerMeta = parseDevicePresence(peer.label);
  const isMutual = ((_b = peerMeta.hiTo) != null ? _b : []).includes(me.id);
  if (!isMutual) {
    return { status: "sent", chatId: null };
  }
  const { data: existingChats } = await supabaseAdmin.from("chats").select("id, device_a, device_b, expires_at").or(`device_a.eq.${me.id},device_b.eq.${me.id}`);
  const nowMs = Date.now();
  const existing = (existingChats != null ? existingChats : []).find(
    (c) => (c.device_a === peer.id || c.device_b === peer.id) && (!c.expires_at || new Date(c.expires_at).getTime() > nowMs)
  );
  if (existing) {
    return { status: "mutual", chatId: existing.id };
  }
  const { data: createdChat, error } = await supabaseAdmin.from("chats").insert({
    kind: "note",
    device_a: me.id,
    device_b: peer.id,
    participant_a_id: (_c = me.user_id) != null ? _c : null,
    participant_b_id: (_d = peer.user_id) != null ? _d : null,
    anon_token_a: (_e = me.legacy_anon_token) != null ? _e : identity.anonToken,
    anon_token_b: (_f = peer.legacy_anon_token) != null ? _f : `device:${peer.id}`,
    bound_at: me.user_id && peer.user_id ? (/* @__PURE__ */ new Date()).toISOString() : null
  }).select("id").single();
  if (error || !createdChat) {
    throw createError({
      statusCode: 500,
      statusMessage: (_g = error == null ? void 0 : error.message) != null ? _g : "Could not open mutual chat."
    });
  }
  void notifyDevicesPush({
    deviceIds: [peer.id],
    userIds: [peer.user_id],
    payload: {
      title: "It's a mutual Hi!",
      body: "Someone nearby said Hi back \u2014 tap to open your 48h chat.",
      url: `/chat/${createdChat.id}`,
      tag: `chat-${createdChat.id}`
    }
  }).catch(() => {
  });
  return { status: "mutual", chatId: createdChat.id };
});

const hi_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: hi_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$7 = z.object({
  shortId: z.string().trim().min(2).max(40),
  offer: PoolOfferInputSchema.nullable(),
  anonToken: z.string().min(16).max(128).optional()
});
const offer_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$7);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    data.anonToken,
    "Only the host of this pool can edit its coupon."
  );
  if (!owned) return { ok: true, persisted: false };
  const { space } = owned;
  if (!data.offer) {
    await supabaseAdmin.from("space_offers").delete().eq("space_id", space.id);
    return { ok: true, persisted: true };
  }
  const { data: existingOffer } = await supabaseAdmin.from("space_offers").select("id").eq("space_id", space.id).maybeSingle();
  const payload = {
    title: data.offer.title,
    discount_label: data.offer.discountLabel,
    code: data.offer.code.toUpperCase(),
    terms: data.offer.terms,
    active: data.offer.active
  };
  if (existingOffer) {
    await supabaseAdmin.from("space_offers").update(payload).eq("id", existingOffer.id);
  } else {
    await supabaseAdmin.from("space_offers").insert({ space_id: space.id, ...payload });
  }
  return { ok: true, persisted: true };
});

const offer_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: offer_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$6 = z.object({
  shortId: z.string().trim().min(2).max(40),
  anonToken: z.string().min(16).max(128).optional()
});
const peers_post = defineEventHandler(async (event) => {
  var _a, _b;
  const data = await readValidatedBodySafe(event, schema$6);
  void maybeRunScheduledCleanup().catch(() => {
  });
  const identity = await resolveIdentity(event, data.anonToken);
  const { data: space } = await supabaseAdmin.from("spaces").select("id, active").eq("short_id", data.shortId).maybeSingle();
  if (!space || !space.active) return { peers: [] };
  const myVisitorKey = identity.deviceId ? `device:${identity.deviceId}` : identity.userId ? `user:${identity.userId}` : identity.anonToken ? `anon:${identity.anonToken.slice(0, 24)}` : null;
  const sinceIso = new Date(Date.now() - 30 * 60 * 1e3).toISOString();
  const { data: rows } = await supabaseAdmin.from("pool_checkins").select("visitor_key, device_id, user_id, last_seen_at").eq("space_id", space.id).gte("last_seen_at", sinceIso).order("last_seen_at", { ascending: false }).limit(60);
  const others = (rows != null ? rows : []).filter(
    (r) => r.visitor_key !== myVisitorKey && (!identity.deviceId || r.device_id !== identity.deviceId) && Boolean(r.device_id)
  );
  if (others.length === 0) return { peers: [] };
  const deviceIds = Array.from(
    /* @__PURE__ */ new Set([
      ...identity.deviceId ? [identity.deviceId] : [],
      ...others.map((o) => o.device_id).filter((x) => Boolean(x))
    ])
  );
  const { data: deviceRows } = await supabaseAdmin.from("devices").select("id, label, user_id").in("id", deviceIds);
  const devMap = new Map((deviceRows != null ? deviceRows : []).map((d) => [d.id, d]));
  const myMeta = identity.deviceId ? parseDevicePresence((_a = devMap.get(identity.deviceId)) == null ? void 0 : _a.label) : null;
  const myHiSet = new Set((_b = myMeta == null ? void 0 : myMeta.hiTo) != null ? _b : []);
  const userIds = Array.from(
    new Set(others.map((o) => o.user_id).filter((x) => Boolean(x)))
  );
  const nameMap = /* @__PURE__ */ new Map();
  if (userIds.length > 0) {
    const { data: profs } = await supabaseAdmin.from("profiles").select("id, first_name").in("id", userIds);
    for (const p of profs != null ? profs : []) {
      if (p.first_name) nameMap.set(p.id, p.first_name);
    }
  }
  const mutualChatByDevice = /* @__PURE__ */ new Map();
  if (identity.deviceId) {
    const { data: myChats } = await supabaseAdmin.from("chats").select("id, device_a, device_b, expires_at").or(`device_a.eq.${identity.deviceId},device_b.eq.${identity.deviceId}`);
    const nowMs = Date.now();
    for (const c of myChats != null ? myChats : []) {
      if (c.expires_at && new Date(c.expires_at).getTime() < nowMs) continue;
      const otherDev = c.device_a === identity.deviceId ? c.device_b : c.device_a;
      if (otherDev) mutualChatByDevice.set(otherDev, c.id);
    }
  }
  const peers = others.map((row) => {
    var _a2, _b2, _c;
    const targetId = row.device_id;
    const dev = devMap.get(targetId);
    const meta = parseDevicePresence(dev == null ? void 0 : dev.label);
    const profileName = row.user_id ? nameMap.get(row.user_id) : void 0;
    const theyHiMe = Boolean(identity.deviceId && ((_a2 = meta.hiTo) != null ? _a2 : []).includes(identity.deviceId));
    const mutualChatId = (_b2 = mutualChatByDevice.get(targetId)) != null ? _b2 : null;
    const idleMs = Date.now() - new Date(row.last_seen_at).getTime();
    return {
      id: targetId,
      avatarSeed: meta.avatarSeed || targetId,
      displayHint: profileName || meta.displayHint || `Visitor #${targetId.slice(0, 4).toUpperCase()}`,
      caption: meta.caption || "Checked into this space",
      pool: data.shortId,
      presence: idleMs > 10 * 60 * 1e3 ? "idle" : "active",
      anonymity: (_c = meta.anonymity) != null ? _c : 0.2,
      registered: Boolean(row.user_id),
      sentYouHi: theyHiMe,
      alreadySentByMe: myHiSet.has(targetId),
      mutualChatId,
      lastSeenAt: new Date(row.last_seen_at).getTime()
    };
  });
  return { peers };
});

const peers_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: peers_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$5 = z.object({
  shortId: z.string().trim().min(2).max(40),
  contextKey: z.string().trim().min(1).max(80),
  anonToken: z.string().min(16).max(128).optional()
});
const redeem_post = defineEventHandler(async (event) => {
  var _a, _b, _c, _d;
  const data = await readValidatedBodySafe(event, schema$5);
  const identity = await resolveIdentity(event, data.anonToken);
  const { data: space } = await supabaseAdmin.from("spaces").select("id").eq("short_id", data.shortId).maybeSingle();
  if (!space) return { ok: false, redemptions: 0 };
  const { data: offer } = await supabaseAdmin.from("space_offers").select("id, active, redemptions_count").eq("space_id", space.id).maybeSingle();
  if (!offer || !offer.active) {
    return { ok: false, redemptions: (_a = offer == null ? void 0 : offer.redemptions_count) != null ? _a : 0 };
  }
  const { data: existing } = await supabaseAdmin.from("offer_redemptions").select("id").eq("space_id", space.id).eq("context_key", data.contextKey).maybeSingle();
  if (existing) {
    return { ok: true, alreadyRedeemed: true, redemptions: offer.redemptions_count };
  }
  const { error: insertErr } = await supabaseAdmin.from("offer_redemptions").insert({
    offer_id: offer.id,
    space_id: space.id,
    context_key: data.contextKey,
    redeemed_by_device: (_b = identity.deviceId) != null ? _b : null,
    redeemed_by_user: (_c = identity.userId) != null ? _c : null
  });
  if (insertErr) {
    return { ok: true, alreadyRedeemed: true, redemptions: offer.redemptions_count };
  }
  const nextCount = ((_d = offer.redemptions_count) != null ? _d : 0) + 1;
  await supabaseAdmin.from("space_offers").update({ redemptions_count: nextCount }).eq("id", offer.id);
  return { ok: true, alreadyRedeemed: false, redemptions: nextCount };
});

const redeem_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: redeem_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$4 = z.object({ anonToken: z.string().min(16).max(128).optional() });
const snapshot_post = defineEventHandler(async (event) => {
  var _a;
  const data = await readValidatedBodySafe(event, schema$4, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {
  });
  const identity = await resolveIdentity(event, data.anonToken);
  const { data: spacesRows } = await supabaseAdmin.from("spaces").select(
    "id, short_id, name, category, description, host_id, host_device_id, lat, lng, radius_m, active, ends_at, created_at"
  ).order("created_at", { ascending: false }).limit(100);
  const spaces = spacesRows != null ? spacesRows : [];
  if (spaces.length === 0) return { pools: [] };
  const spaceIds = spaces.map((s) => s.id);
  const { data: offerRows } = await supabaseAdmin.from("space_offers").select("id, space_id, title, discount_label, code, terms, active, redemptions_count").in("space_id", spaceIds);
  const sinceIso = new Date(Date.now() - 30 * 60 * 1e3).toISOString();
  const { data: checkinRows } = await supabaseAdmin.from("pool_checkins").select("space_id, visitor_key, last_seen_at").in("space_id", spaceIds).gte("last_seen_at", sinceIso);
  const offersBySpace = new Map((offerRows != null ? offerRows : []).map((o) => [o.space_id, o]));
  const liveCounts = /* @__PURE__ */ new Map();
  for (const c of checkinRows != null ? checkinRows : []) {
    liveCounts.set(c.space_id, ((_a = liveCounts.get(c.space_id)) != null ? _a : 0) + 1);
  }
  const pools = spaces.filter((s) => {
    const isHost = identity.userId != null && s.host_id === identity.userId || identity.deviceId != null && s.host_device_id === identity.deviceId;
    const notExpired = !s.ends_at || new Date(s.ends_at).getTime() > Date.now();
    return isHost || s.active && notExpired;
  }).map((s) => {
    var _a2, _b;
    const offer = offersBySpace.get(s.id);
    const hostedByMe = s.short_id !== "open" && (identity.userId != null && s.host_id === identity.userId || identity.deviceId != null && s.host_device_id === identity.deviceId);
    return {
      id: s.short_id,
      dbId: s.id,
      name: s.name,
      category: s.category || "other",
      blurb: s.description || "Hosted space \xB7 scan the printed QR to join.",
      hostedByMe,
      active: Boolean(s.active),
      createdAt: new Date(s.created_at).getTime(),
      liveVisitors: (_a2 = liveCounts.get(s.id)) != null ? _a2 : 0,
      offer: offer ? {
        title: offer.title,
        discountLabel: offer.discount_label,
        code: offer.code,
        terms: offer.terms,
        active: Boolean(offer.active),
        redemptions: (_b = offer.redemptions_count) != null ? _b : 0
      } : void 0
    };
  });
  return { pools };
});

const snapshot_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: snapshot_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$3 = z.object({
  shortId: z.string().trim().min(2).max(40),
  active: z.boolean(),
  anonToken: z.string().min(16).max(128).optional()
});
const toggle_post = defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema$3);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    data.anonToken,
    "Only the host of this pool can toggle its status."
  );
  if (!owned) return { ok: true };
  await supabaseAdmin.from("spaces").update({ active: data.active }).eq("id", owned.space.id);
  return { ok: true };
});

const toggle_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: toggle_post
}, Symbol.toStringTag, { value: 'Module' }));

const schema$2 = z.object({
  shortId: z.string().min(3).max(16),
  anonToken: z.string().min(16).max(128).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional()
});
const claim_post = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
  const parsed = schema$2.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid claim request." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;
  const { data: qr } = await supabaseAdmin.from("qr_codes").select("*").eq("short_id", data.shortId).maybeSingle();
  if (!qr) throw createError({ statusCode: 404, statusMessage: "This note no longer exists or has expired." });
  if (qr.kind === "contact") {
    throw createError({
      statusCode: 400,
      statusMessage: "That's a personal code \u2014 use Scan to send a connect request."
    });
  }
  if (qr.locked) throw createError({ statusCode: 403, statusMessage: "This note was locked by its creator." });
  if (new Date(qr.expires_at).getTime() < Date.now()) {
    await cleanupQrNote(qr.id);
    throw createError({ statusCode: 410, statusMessage: "This note has expired." });
  }
  const isOwner = qr.owner_anon_token === anonToken || identity.deviceId != null && qr.owner_device_id === identity.deviceId || identity.userId != null && qr.owner_id === identity.userId;
  if (!isOwner && qr.lat != null && qr.lng != null && qr.radius_m != null) {
    if (data.lat == null || data.lng == null) {
      throw createError({
        statusCode: 400,
        statusMessage: `Location check required: enable GPS within ${qr.radius_m} m of this spot to open this spark.`
      });
    }
    const dist = metresBetween(data.lat, data.lng, qr.lat, qr.lng);
    if (dist > qr.radius_m + 50) {
      throw createError({
        statusCode: 403,
        statusMessage: `You're about ${dist} m away. Move within ${qr.radius_m} m of ${qr.location_label || "this spot"} to unlock.`
      });
    }
  }
  const { data: existing } = await supabaseAdmin.from("chats").select(
    "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at"
  ).eq("qr_code_id", qr.id).order("created_at", { ascending: true });
  const mine = existing == null ? void 0 : existing.find((c) => slotFor(c, identity) !== null);
  if (mine) {
    return {
      chatId: mine.id,
      role: (_a = slotFor(mine, identity)) != null ? _a : "b"
    };
  }
  const pending = existing == null ? void 0 : existing.find(
    (c) => c.anon_token_b == null && c.device_b == null && c.participant_b_id == null
  );
  if (isOwner) {
    if (pending) return { chatId: pending.id, role: "a" };
    if (existing && existing.length > 0) return { chatId: existing[0].id, role: "a" };
  }
  if (pending && !isOwner) {
    const bothSignedIn = Boolean(pending.participant_a_id && identity.userId);
    const { error: bindErr } = await supabaseAdmin.from("chats").update({
      anon_token_b: anonToken,
      device_b: identity.deviceId,
      participant_b_id: identity.userId,
      ...bothSignedIn && !pending.bound_at ? { bound_at: (/* @__PURE__ */ new Date()).toISOString() } : {}
    }).eq("id", pending.id);
    if (bindErr) throw createError({ statusCode: 500, statusMessage: bindErr.message });
    await supabaseAdmin.from("qr_codes").update({ claims_used: ((_b = qr.claims_used) != null ? _b : 0) + 1 }).eq("id", qr.id);
    if (qr.owner_device_id || qr.owner_id) {
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Spark!",
          body: `Your Spark "${(_c = qr.label) != null ? _c : qr.short_id}" just opened a 48h chat.`,
          url: `/chat/${pending.id}`,
          tag: `chat-${pending.id}`
        }
      }).catch(() => {
      });
    }
    return { chatId: pending.id, role: "b" };
  }
  if (((_d = existing == null ? void 0 : existing.length) != null ? _d : 0) >= qr.claim_limit) {
    throw createError({ statusCode: 409, statusMessage: "This note has already reached its claim limit." });
  }
  const ownerToken = (_e = qr.owner_anon_token) != null ? _e : anonToken;
  const { data: chat, error } = await supabaseAdmin.from("chats").insert({
    qr_code_id: qr.id,
    anon_token_a: ownerToken,
    anon_token_b: isOwner ? null : anonToken,
    device_a: (_f = qr.owner_device_id) != null ? _f : null,
    device_b: isOwner ? null : identity.deviceId,
    participant_a_id: (_g = qr.owner_id) != null ? _g : isOwner ? identity.userId : null,
    participant_b_id: isOwner ? null : identity.userId,
    kind: "note",
    expires_at: qr.expires_at
  }).select("id").single();
  if (error || !chat) throw createError({ statusCode: 500, statusMessage: (_h = error == null ? void 0 : error.message) != null ? _h : "Could not open chat." });
  if ((_i = qr.message) == null ? void 0 : _i.trim()) {
    await supabaseAdmin.from("messages").insert({
      chat_id: chat.id,
      sender_slot: "a",
      body: qr.message.trim()
    });
  }
  if (!isOwner) {
    await supabaseAdmin.from("qr_codes").update({ claims_used: ((_j = qr.claims_used) != null ? _j : 0) + 1 }).eq("id", qr.id);
    if (qr.owner_device_id || qr.owner_id) {
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Spark!",
          body: `Your Spark "${(_k = qr.label) != null ? _k : qr.short_id}" just opened a 48h chat.`,
          url: `/chat/${chat.id}`,
          tag: `chat-${chat.id}`
        }
      }).catch(() => {
      });
    }
  }
  return { chatId: chat.id, role: isOwner ? "a" : "b" };
});

const claim_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: claim_post
}, Symbol.toStringTag, { value: 'Module' }));

const hexBitmapSchema$1 = z.string().regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding").refine(
  (s) => s.length === 1024 || s.length === 4096,
  "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode"
);
const schema$1 = z.object({
  message: z.string().trim().min(1).max(280),
  claimLimit: z.number().int().min(1).max(50),
  anonToken: z.string().min(16).max(128).optional(),
  label: z.string().trim().min(1).max(64).optional(),
  doodleHex: hexBitmapSchema$1.optional(),
  doodleVariantsHex: z.array(hexBitmapSchema$1).max(5).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(1e4).nullable().optional(),
  locationLabel: z.string().trim().max(80).nullable().optional()
});
const create_post = defineEventHandler(async (event) => {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
  const raw = await readBody(event);
  const parsed = schema$1.safeParse(raw);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: ((_a = parsed.error.issues[0]) == null ? void 0 : _a.message) || "Invalid spark payload."
    });
  }
  const data = parsed.data;
  void maybeRunScheduledCleanup().catch(() => {
  });
  const identity = await requireIdentity(event, data.anonToken);
  const hasPin = data.lat != null && data.lng != null;
  const radiusM = hasPin ? (_b = data.radiusM) != null ? _b : 300 : null;
  if (data.doodleHex) {
    const candidateBytes = hexToBytes(data.doodleHex);
    const gridSize = candidateBytes.length === 2048 ? 128 : 64;
    const candidateBitmap = unpackBitmap(candidateBytes, gridSize);
    const complexity = checkComplexity(candidateBitmap, gridSize);
    if (!complexity.valid) {
      throw createError({
        statusCode: 400,
        statusMessage: (_c = complexity.error) != null ? _c : "Hand-drawn bitmap failed ink complexity check."
      });
    }
    const { data: activeDoodles } = await supabaseAdmin.from("qr_codes").select(
      "id, short_id, label, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label, created_at"
    ).not("doodle_hex", "is", null).eq("locked", false).gt("expires_at", (/* @__PURE__ */ new Date()).toISOString()).order("created_at", { ascending: false }).limit(500);
    const existingStored = (activeDoodles != null ? activeDoodles : []).filter((r) => Boolean(r.doodle_hex)).map((r) => qrRowToStoredDrawCode(r));
    const dup = checkDuplicateWithLocation(
      candidateBitmap,
      existingStored,
      hasPin ? {
        latitude: data.lat,
        longitude: data.lng,
        radiusMeters: radiusM != null ? radiusM : 300,
        name: (_d = data.locationLabel) != null ? _d : void 0
      } : void 0
    );
    if (dup.isDuplicate) {
      throw createError({
        statusCode: 409,
        statusMessage: (_e = dup.message) != null ? _e : "This hand-drawn spark looks too similar to an active one nearby. Add a little extra detail!"
      });
    }
  }
  let shortId = makeShortId();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: existing } = await supabaseAdmin.from("qr_codes").select("id").eq("short_id", shortId).maybeSingle();
    if (!existing) break;
    shortId = makeShortId(7);
  }
  const { data: row, error } = await supabaseAdmin.from("qr_codes").insert({
    short_id: shortId,
    label: (_f = data.label) != null ? _f : `Spark Slip #${shortId.toUpperCase()}`,
    message: data.message,
    claim_limit: data.claimLimit,
    owner_anon_token: identity.anonToken,
    owner_device_id: identity.deviceId,
    owner_id: identity.userId,
    doodle_hex: (_g = data.doodleHex) != null ? _g : null,
    doodle_variants_hex: (_h = data.doodleVariantsHex) != null ? _h : [],
    lat: hasPin ? data.lat : null,
    lng: hasPin ? data.lng : null,
    radius_m: radiusM,
    location_label: (_i = data.locationLabel) != null ? _i : null
  }).select(
    "id, short_id, label, message, claim_limit, claims_used, locked, expires_at, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label"
  ).single();
  if (error || !row) {
    throw createError({ statusCode: 500, statusMessage: (_j = error == null ? void 0 : error.message) != null ? _j : "Failed to create note" });
  }
  if (data.doodleHex && row.doodle_hex !== data.doodleHex) {
    throw createError({
      statusCode: 500,
      statusMessage: "Hand-drawn code bitmap could not be persisted to the database."
    });
  }
  const { data: pendingChat } = await supabaseAdmin.from("chats").insert({
    qr_code_id: row.id,
    anon_token_a: identity.anonToken,
    anon_token_b: null,
    device_a: identity.deviceId,
    device_b: null,
    participant_a_id: identity.userId,
    kind: "note",
    expires_at: row.expires_at
  }).select("id").single();
  if ((pendingChat == null ? void 0 : pendingChat.id) && data.message.trim()) {
    await supabaseAdmin.from("messages").insert({
      chat_id: pendingChat.id,
      sender_slot: "a",
      body: data.message.trim()
    });
  }
  return { ...row, chatId: (_k = pendingChat == null ? void 0 : pendingChat.id) != null ? _k : null };
});

const create_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: create_post
}, Symbol.toStringTag, { value: 'Module' }));

const preparedTargetCache = /* @__PURE__ */ new WeakMap();
function getPreparedTarget(rawTarget, gridSize) {
  let byGridSize = preparedTargetCache.get(rawTarget);
  if (!byGridSize) {
    byGridSize = /* @__PURE__ */ new Map();
    preparedTargetCache.set(rawTarget, byGridSize);
  }
  const cached = byGridSize.get(gridSize);
  if (cached) return cached;
  const targetBitmap = resampleBitmap(rawTarget, gridSize);
  const prepared = targetBitmap.bitRows && targetBitmap.dilated ? targetBitmap : prepareBitmap(targetBitmap, gridSize);
  byGridSize.set(gridSize, prepared);
  return prepared;
}
function findBestMatch(queryBitmap, storedCodes, orientationUncertain = false, searchOptions) {
  if (storedCodes.length === 0) {
    return {
      matched: false,
      bestMatch: null,
      runnerUp: null,
      margin: 0,
      topCandidates: [],
      status: "no_match"
    };
  }
  const querySize = detectGridSize(queryBitmap);
  const unpackedQuery = queryBitmap.length === (querySize === 128 ? 2048 : 512) ? unpackBitmap(queryBitmap, querySize) : queryBitmap;
  const queryOrientations = [
    { rotation: 0, prep: prepareQueryShifts(prepareBitmap(unpackedQuery, querySize)) }
  ];
  if (orientationUncertain) {
    const rotations = [90, 180, 270];
    for (const deg of rotations) {
      const rot = rotateBitmap(unpackedQuery, deg, querySize);
      queryOrientations.push({
        rotation: deg,
        prep: prepareQueryShifts(prepareBitmap(rot, querySize))
      });
    }
  }
  const topCandidates = [];
  function insertCandidate(score) {
    let insertIdx = topCandidates.length;
    for (let i = 0; i < topCandidates.length; i++) {
      if (score.score > topCandidates[i].score) {
        insertIdx = i;
        break;
      }
    }
    topCandidates.splice(insertIdx, 0, score);
    if (topCandidates.length > 5) {
      topCandidates.pop();
    }
  }
  const nonZeroQueryIndices = queryOrientations.map(({ prep }) => {
    const indices = [];
    for (let i = 0; i < prep.bitRows.length; i++) {
      if (prep.bitRows[i] !== 0) indices.push(i);
    }
    return indices;
  });
  for (let c = 0; c < storedCodes.length; c++) {
    const code = storedCodes[c];
    let distanceMeters;
    const bitmapsToTest = code.variants && code.variants.length > 0 && code.variants[0] !== code.bitmap ? [code.bitmap, ...code.variants] : [code.bitmap];
    let codeBestScore = 0;
    let codeBestRotation = 0;
    let codeBestDx = 0;
    let codeBestDy = 0;
    for (let b = 0; b < bitmapsToTest.length; b++) {
      const rawTarget = bitmapsToTest[b];
      const prepTarget = getPreparedTarget(rawTarget, querySize);
      if (prepTarget.popcnt === 0) continue;
      let screenRatio = 0;
      const tDilated = prepTarget.dilated;
      for (let o = 0; o < queryOrientations.length; o++) {
        const queryPrep = queryOrientations[o].prep;
        if (queryPrep.popcnt === 0) continue;
        let overlap = 0;
        for (const idx of nonZeroQueryIndices[o]) {
          overlap += popcnt32(queryPrep.bitRows[idx] & tDilated[idx]);
        }
        screenRatio = Math.max(screenRatio, overlap / queryPrep.popcnt);
      }
      if (screenRatio < 0.4) {
        if (screenRatio > codeBestScore) {
          codeBestScore = screenRatio * 0.7;
        }
        continue;
      }
      for (let o = 0; o < queryOrientations.length; o++) {
        const { rotation, prep: queryPrep } = queryOrientations[o];
        const res = computeMaxShiftSimilarity(queryPrep, prepTarget);
        if (res.score > codeBestScore) {
          codeBestScore = res.score;
          codeBestRotation = rotation;
          codeBestDx = res.bestDx;
          codeBestDy = res.bestDy;
        }
      }
    }
    if (codeBestScore > 0) {
      insertCandidate({
        codeId: code.id,
        score: codeBestScore,
        payload: code.payload,
        kind: code.kind,
        title: code.title,
        rotation: codeBestRotation,
        dx: codeBestDx,
        dy: codeBestDy,
        distanceMeters,
        location: code.location
      });
    }
  }
  const bestMatch = topCandidates.length > 0 ? topCandidates[0] : null;
  const runnerUp = topCandidates.length > 1 ? topCandidates[1] : null;
  const margin = bestMatch && runnerUp ? bestMatch.score - runnerUp.score : bestMatch ? bestMatch.score : 0;
  let status = "no_match";
  let matched = false;
  if (bestMatch && bestMatch.score >= CONFIG.ACCEPT_THRESHOLD) {
    if (!runnerUp || margin >= CONFIG.MARGIN_THRESHOLD) {
      status = "match";
      matched = true;
    } else {
      status = "ambiguous";
      matched = false;
    }
  }
  return {
    matched,
    bestMatch,
    runnerUp,
    margin,
    topCandidates,
    status
  };
}

const hexBitmapSchema = z.string().regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding").refine(
  (s) => s.length === 1024 || s.length === 4096,
  "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode"
);
const schema = z.object({
  queryHex: hexBitmapSchema,
  orientationUncertain: z.boolean().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  anonToken: z.string().min(16).max(128).optional()
});
const match_post = defineEventHandler(async (event) => {
  var _a, _b, _c;
  const parsed = schema.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid match request." });
  }
  const data = parsed.data;
  void maybeRunScheduledCleanup().catch(() => {
  });
  const { data: rows } = await supabaseAdmin.from("qr_codes").select(
    "id, short_id, label, message, doodle_hex, doodle_variants_hex, claims_used, claim_limit, locked, expires_at, created_at, lat, lng, radius_m, location_label"
  ).not("doodle_hex", "is", null).eq("locked", false).gt("expires_at", (/* @__PURE__ */ new Date()).toISOString()).order("created_at", { ascending: false }).limit(500);
  const activeRows = (rows != null ? rows : []).filter(
    (r) => {
      var _a2, _b2;
      return Boolean(r.doodle_hex) && ((_a2 = r.claims_used) != null ? _a2 : 0) < ((_b2 = r.claim_limit) != null ? _b2 : 1);
    }
  );
  if (activeRows.length === 0) {
    return { matched: false, status: "no_match" };
  }
  const candidates = activeRows.map((r) => qrRowToStoredDrawCode(r, true));
  const queryBitmap = unpackBitmap(hexToBytes(data.queryHex), 64);
  const result = findBestMatch(queryBitmap, candidates, Boolean(data.orientationUncertain));
  if (!result.matched || !result.bestMatch) {
    return { matched: false, status: result.status };
  }
  const row = activeRows.find((r) => r.short_id === result.bestMatch.codeId);
  if (!row) {
    return { matched: false, status: "no_match" };
  }
  const title = row.label || `Spark #${row.short_id.toUpperCase()}`;
  const isPinned = row.lat != null && row.lng != null && row.radius_m != null;
  if (isPinned) {
    if (data.lat == null || data.lng == null) {
      return {
        matched: true,
        status: "location_required",
        shortId: row.short_id,
        title,
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m,
        locationLabel: (_a = row.location_label) != null ? _a : null
      };
    }
    const distanceM = metresBetween(data.lat, data.lng, row.lat, row.lng);
    if (distanceM > row.radius_m + 50) {
      return {
        matched: true,
        status: "out_of_range",
        shortId: row.short_id,
        title,
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m,
        distanceM,
        locationLabel: (_b = row.location_label) != null ? _b : null
      };
    }
    return {
      matched: true,
      status: "unlocked",
      shortId: row.short_id,
      title,
      message: row.message,
      score: result.bestMatch.score,
      rotation: result.bestMatch.rotation,
      radiusM: row.radius_m,
      distanceM,
      locationLabel: (_c = row.location_label) != null ? _c : null
    };
  }
  return {
    matched: true,
    status: "unlocked",
    shortId: row.short_id,
    title,
    message: row.message,
    score: result.bestMatch.score,
    rotation: result.bestMatch.rotation,
    radiusM: null,
    distanceM: null,
    locationLabel: null
  };
});

const match_post$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: match_post
}, Symbol.toStringTag, { value: 'Module' }));

// src/runtime/server/renderer/payload.ts
function renderPayloadResponse(ssrContext, event) {
	return {
		body: encodeForwardSlashes(stringify(splitPayload(ssrContext).payload, ssrContext["~payloadReducers"])) ,
		statusCode: event.res.status,
		statusMessage: event.res.statusText,
		headers: {
			"content-type": "application/json;charset=utf-8" ,
			"x-powered-by": "Nuxt"
		}
	};
}
function renderPayloadJsonScript(opts) {
	const contents = opts.data ? encodeForwardSlashes(stringify(opts.data, opts.ssrContext["~payloadReducers"])) : "";
	warnOnLargePayload(opts.ssrContext, opts.data, contents.length);
	const payload = {
		"type": "application/json",
		"innerHTML": contents,
		"data-nuxt-data": appId,
		"data-ssr": !(opts.ssrContext.noSSR)
	};
	payload.id = "__NUXT_DATA__";
	if (opts.src) payload["data-src"] = opts.src;
	const config = uneval(opts.ssrContext.config);
	return [payload, { innerHTML: `window.__NUXT__={};window.__NUXT__.config=${config}` }];
}
/**
* Encode forward slashes as unicode escape sequences to prevent
* Google from treating them as internal links and trying to crawl them.
* @see https://github.com/nuxt/nuxt/issues/24175
*/
function encodeForwardSlashes(str) {
	return str.replaceAll("/", "\\u002F");
}
const PAYLOAD_SIZE_WARNING_BYTES = 102400;
const warnedPayloadURLs = /* @__PURE__ */ new Set();
function formatPayloadSize(bytes) {
	return `${(bytes / 1024).toFixed(1)} kB`;
}
function getPayloadKeySizes(data, reducers) {
	const sizes = [];
	for (const key in data) try {
		sizes.push([key, stringify(data[key], reducers).length]);
	} catch {}
	return sizes.sort((a, b) => b[1] - a[1]);
}
function warnOnLargePayload(ssrContext, data, size) {
	if (size <= PAYLOAD_SIZE_WARNING_BYTES || warnedPayloadURLs.has(ssrContext.url)) return;
	warnedPayloadURLs.add(ssrContext.url);
	const keys = getPayloadKeySizes(data?.data, ssrContext["~payloadReducers"]).slice(0, 5).map(([key, keySize]) => `\`${key}\` (${formatPayloadSize(keySize)})`).join("\n  - ");
	rendererDiagnostics.NUXT_E8006({
		path: ssrContext.url,
		size: formatPayloadSize(size),
		keys: keys || void 0
	});
}
function splitPayload(ssrContext) {
	const { data, prerenderedAt, prefetchLinks, ...initial } = ssrContext.payload;
	const payload = {
		data,
		prerenderedAt
	};
	if (prefetchLinks?.length) payload.prefetchLinks = prefetchLinks;
	return {
		initial: {
			...initial,
			prerenderedAt
		},
		payload
	};
}

// src/runtime/server/renderer/index.ts
const HAS_APP_TELEPORTS = !!(appTeleportAttrs.id);
const APP_TELEPORT_OPEN_TAG = HAS_APP_TELEPORTS ? `<${appTeleportTag}${propsToString(appTeleportAttrs)}>` : "";
const APP_TELEPORT_CLOSE_TAG = HAS_APP_TELEPORTS ? `</${appTeleportTag}>` : "";
const PAYLOAD_URL_RE = /^[^?]*\/_payload.json(?:\?.*)?$/ ;
const PAYLOAD_FILENAME = "_payload.json" ;
/**
* Create a Nuxt SSR renderer, returning a web-standard handler for the requests a Nuxt
* app serves from its pages.
*
* Everything the renderer reads belongs to the renderer it was created for, so a bundle
* may create as many as it needs. Pass an instance from `createRendererInstance()` to
* render against the artifacts already loaded for another renderer.
*/
function createNuxtRenderer(optionsOrInstance) {
	const instance = "getRenderer" in optionsOrInstance ? optionsOrInstance : createRendererInstance(optionsOrInstance);
	return { fetch: (event) => fetch$1(instance, event) };
}
function fetch$1(instance, event) {
	const runtime = instance.options;
	if (runtime.renderIsland && event.url.pathname.startsWith("/__nuxt_island/")) return Promise.resolve(runtime.renderIsland(event));
	const isErrorRoute = event.url.pathname.startsWith("/__nuxt_error");
	if (isErrorRoute && !getRequestState(event)?.["~rendering-error"]) {
		return Promise.reject(runtime.createError({
			status: 404,
			statusText: "Page Not Found: /__nuxt_error"
		}));
	}
	const ssrError = isErrorRoute ? getQuery(event.url.href) : null;
	const render = () => renderRoute(instance, event, ssrError).then((response) => returnRenderResponse(runtime, event, response));
	const rendering = render();
	return rendering;
}
async function renderRoute(instance, event, ssrError) {
	const runtime = instance.options;
	const hooks = runtime.hooks();
	const hookEvent = appEvent(event);
	runtime.prerender?.payloadCache;
	const ssrContext = createSSRContext(runtime, event);
	ssrContext.head.push(appHead);
	if (ssrError) {
		const status = ssrError.status || ssrError.statusCode;
		if (status) ssrError.status = ssrError.statusCode = Number.parseInt(status);
		if (typeof ssrError.data === "string") try {
			ssrError.data = destr(ssrError.data);
		} catch {}
		if (typeof ssrError.cause === "string") ssrError.cause = destr(ssrError.cause);
		setSSRError(ssrContext, ssrError);
	}
	const routeOptions = runtime.getRouteRules(event);
	const NO_SCRIPTS = !!routeOptions.noScripts;
	if (routeOptions.ssr === false && true) ssrContext.noSSR = true;
	!ssrContext.noSSR && !ssrError && false;
	const isRenderingPayload = (routeOptions.prerender) && PAYLOAD_URL_RE.test(ssrContext.url);
	if (isRenderingPayload) {
		ssrContext.url = payloadRequestToRoute(ssrContext.url, PAYLOAD_FILENAME);
		event.url = withRequestPath(event.url, ssrContext.url);
		getPayloadCacheKey(ssrContext.url);
	}
	const renderer = await instance.getRenderer(ssrContext);
	const canStream = NUXT_SSR_STREAMING;
	const renderRouteContext = {
		canStream,
		prefersStream: false
	};
	await hooks.callHook("render:route", renderRouteContext, { event: hookEvent });
	const _rendered = await (renderer.renderToString(ssrContext)).catch(async (error) => {
		if ((ssrContext["~renderResponse"] || ssrContext._renderResponse) && error.message === "skipping render") return {};
		const _err = !ssrError && ssrContext.payload?.error || error;
		await ssrContext.nuxt?.hooks.callHook("app:error", _err);
		throw _err;
	});
	const [entryInlinedStyles, componentInlinedStyles] = [[], []];
	await ssrContext.nuxt?.hooks.callHook("app:rendered", {
		ssrContext,
		renderResult: _rendered
	});
	if (ssrContext["~renderResponse"] || ssrContext._renderResponse) return ssrContext["~renderResponse"] || ssrContext._renderResponse;
	if (ssrContext.payload?.error && !ssrError) throw ssrContext.payload.error;
	if (isRenderingPayload) {
		const response = renderPayloadResponse(ssrContext, event);
		return response;
	}
	if (!ssrError && !ssrContext.error) runtime.onRenderSuccess?.(event);
	const { styles, scripts } = getRequestDependencies(ssrContext, renderer.rendererContext);
	pushNoScriptsHints(ssrContext, NO_SCRIPTS);
	if (entryInlinedStyles.length) ssrContext.head.push({ style: entryInlinedStyles });
	const link = [];
	const inlinedHrefs = [];
	for (const resource of Object.values(styles)) {
		if ("inline" in getQuery(resource.file)) continue;
		link.push({
			rel: "stylesheet",
			href: renderer.rendererContext.buildAssetsURL(resource.file),
			crossorigin: ""
		});
	}
	if (link.length) ssrContext.head.push({ link });
	if (componentInlinedStyles.length) ssrContext.head.push({ style: componentInlinedStyles });
	const dependencyOptions = {
		exclude: ssrContext["~lazyHydratedModules"]?.size ? ssrContext["~lazyHydratedModules"] : void 0,
		scripts: !NO_SCRIPTS
	};
	const excludeHrefs = new Set(link.map((l) => l.href));
	for (const href of inlinedHrefs) excludeHrefs.add(href);
	for (const id of ssrContext["~neverHydratedModules"] ?? []) {
		const file = renderer.rendererContext.manifest?.[id]?.file;
		if (file) excludeHrefs.add(renderer.rendererContext.buildAssetsURL(file));
	}
	const hints = [];
	for (const l of getPreloadLinks(ssrContext, renderer.rendererContext, dependencyOptions)) if (!excludeHrefs.has(l.href)) hints.push(l);
	for (const l of getPrefetchLinks(ssrContext, renderer.rendererContext, dependencyOptions)) if (!excludeHrefs.has(l.href)) hints.push(l);
	if (hints.length) ssrContext.head.push({ link: hints });
	if (!NO_SCRIPTS) ssrContext.head.push({ script: renderPayloadJsonScript({
		ssrContext,
		data: stripInlineOnlyPayloadFields(ssrContext.payload)
	})   }, {
		tagPosition: "bodyClose",
		tagPriority: "high"
	});
	if (!routeOptions.noScripts) {
		const tagPosition = "head";
		ssrContext.head.push({ script: Object.values(scripts).map((resource) => ({
			type: resource.module ? "module" : null,
			src: renderer.rendererContext.buildAssetsURL(resource.file),
			defer: resource.module ? null : true,
			tagPosition,
			crossorigin: ""
		})) });
	}
	const { headTags, bodyTags, bodyTagsOpen, htmlAttrs, bodyAttrs } = renderSSRHead(ssrContext.head, renderSSRHeadOptions);
	const htmlContext = {
		htmlAttrs: htmlAttrs ? [htmlAttrs] : [],
		head: normalizeChunks([headTags]),
		bodyAttrs: bodyAttrs ? [bodyAttrs] : [],
		bodyPrepend: normalizeChunks([bodyTagsOpen, ssrContext.teleports?.body]),
		body: [replaceIslandTeleports(ssrContext, _rendered.html) , APP_TELEPORT_OPEN_TAG + (HAS_APP_TELEPORTS ? joinTags([ssrContext.teleports?.[`#${appTeleportAttrs.id}`]]) : "") + APP_TELEPORT_CLOSE_TAG],
		bodyAppend: [bodyTags]
	};
	await hooks.callHook("render:html", htmlContext, { event: hookEvent });
	return {
		body: renderHTMLDocument(htmlContext),
		statusCode: event.res.status,
		statusMessage: event.res.statusText,
		headers: {
			"content-type": "text/html;charset=utf-8",
			"x-powered-by": "Nuxt"
		}
	};
}
function getPayloadCacheKey(url) {
	const { pathname, search } = new URL(url, "http://localhost");
	return (pathname === "/" ? "/" : pathname.replace(/\/$/, "")) + (search ? encodeURIComponent(search) : "") + ".json";
}
/**
* Routes served without scripts navigate with full-page loads. This emits the
* declarative navigation hints that speed those up, on both the pages served
* without scripts (a blanket rule over same-origin links) and scripted pages
* that may link to them (rules scoped to the `noScripts` route patterns):
*
* - speculation rules, so supporting browsers prefetch and prerender the
*   target ahead of the navigation;
* - when view transitions are enabled, an opt-in to same-origin cross-document
*   view transitions, animating the navigation without a client runtime (the
*   client-side `startViewTransition` plugin is not shipped).
*
* Both tags are declarative and execute no JavaScript.
*/
function pushNoScriptsHints(ssrContext, noScripts) {
	if (noScripts) pushSpeculationRulesScript(ssrContext, NUXT_PAGE_PATTERNS.length ? NUXT_PAGE_PATTERNS : ["/*"]);
	else if (NUXT_NO_SCRIPTS_PATTERNS.length) pushSpeculationRulesScript(ssrContext, NUXT_NO_SCRIPTS_PATTERNS);
	else return;
}
function pushSpeculationRulesScript(ssrContext, patterns) {
	const rules = patterns.map((href_matches) => ({
		where: { href_matches },
		eagerness: "moderate"
	}));
	ssrContext.head.push({ script: [{
		tagPosition: "head",
		type: "speculationrules",
		innerHTML: {
			prefetch: rules,
			prerender: rules
		}
	}] });
}
function normalizeChunks(chunks) {
	const result = [];
	for (const _chunk of chunks) {
		const chunk = _chunk?.trim();
		if (chunk) result.push(chunk);
	}
	return result;
}
function joinTags(tags) {
	return tags.join("");
}
function joinAttrs(chunks) {
	if (chunks.length === 0) return "";
	return " " + chunks.join(" ");
}
function renderHTMLDocument(html) {
	return `<!DOCTYPE html><html${joinAttrs(html.htmlAttrs)}><head>${joinTags(html.head)}</head><body${joinAttrs(html.bodyAttrs)}>${joinTags(html.bodyPrepend)}${joinTags(html.body)}${joinTags(html.bodyAppend)}</body></html>`;
}
function stripInlineOnlyPayloadFields(payload) {
	if (!payload.prefetchLinks) return payload;
	const { prefetchLinks: _, ...rest } = payload;
	return rest;
}

const renderer = createNuxtRenderer(rendererInstance);
const handler = defineRenderHandler(async (event) => {
	const response = await renderer.fetch(toRequestEvent(event));
	for (const [name, value] of response.headers) {
		if (name === "set-cookie") continue;
		setResponseHeader(event, name, value);
	}
	return {
		body: response.body,
		statusCode: response.status,
		statusMessage: response.statusText || void 0,
		headers: createResponseHeaderRecord(event.node.res)
	};
});

const renderer$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: handler
}, Symbol.toStringTag, { value: 'Module' }));

// src/runtime/server/dev/peer.ts
/**
* Peer checks shared by the dev-only endpoints that disclose local state.
*
* @module nuxt/internal/dev/peer
*/
/**
* Whether the connected peer is a loopback address.
*
* This inspects the TCP peer address rather than request metadata, so a
* non-browser client cannot make itself look local by choosing its `Host`,
* `Origin`, `Referer` or `Sec-Fetch-*` headers. `x-forwarded-for` is ignored on
* purpose: only the address of the socket we are actually talking to counts.
*/
function isLoopbackAddress(address) {
	if (!address) return false;
	let normalized = address.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
	const zoneIndex = normalized.indexOf("%");
	if (zoneIndex !== -1) normalized = normalized.slice(0, zoneIndex);
	if (normalized.startsWith("::ffff:")) normalized = normalized.slice(7);
	if (normalized === "::1") return true;
	return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized);
}

// src/runtime/handlers/error-channel.ts
/**
* Serves the live error channel: the SSE stream, report lookups and "open in editor".
*
* Trust follows the socket, since a request's origin headers are forgeable over a direct
* connection.
*/
var error_channel_default = defineEventHandler(async (event) => {
	const channel = await useErrorChannel();
	const trusted = isLoopbackAddress(getRequestIP(event));
	return await channel.fetchHandler(toWebRequest(event), { trusted }) ?? new Response("Not Found", { status: 404 });
});

const errorChannel = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  default: error_channel_default
}, Symbol.toStringTag, { value: 'Module' }));
//# sourceMappingURL=index.mjs.map
