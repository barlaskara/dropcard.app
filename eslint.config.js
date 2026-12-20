import js from "@eslint/js";
import globals from "globals";
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";
import vueParser from "vue-eslint-parser";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "dev-dist/**",
      ".nuxt/**",
      ".output/**",
      ".nitro/**",
      ".vinxi/**",
      "node_modules/**",
      "supabase/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.{ts,vue}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
        // Nuxt auto-imported globals
        defineNuxtConfig: "readonly",
        defineEventHandler: "readonly",
        readBody: "readonly",
        getQuery: "readonly",
        getHeader: "readonly",
        getCookie: "readonly",
        setCookie: "readonly",
        deleteCookie: "readonly",
        createError: "readonly",
        useRuntimeConfig: "readonly",
        useHead: "readonly",
        useRoute: "readonly",
        useRouter: "readonly",
        navigateTo: "readonly",
        clearError: "readonly",
      },
    },
  },
  {
    files: ["**/*.vue"],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: [".vue"],
        sourceType: "module",
      },
    },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "no-undef": "off",
      "no-empty": "off",
      "vue/multi-word-component-names": "off",
      "vue/require-default-prop": "off",
      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/html-self-closing": "off",
      "vue/attributes-order": "off",
      "vue/html-indent": "off",
      "vue/html-closing-bracket-newline": "off",
      "vue/first-attribute-linebreak": "off",
      "vue/no-v-html": "off",
    },
  },
  {
    files: ["app/**/*.{ts,vue}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@supabase/*", "~/utils/supabase", "**/utils/supabase"],
              message:
                "Client app code must never import Supabase directly; route through server/api/ endpoints.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/**/*.{ts,vue}"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["packages/contracts/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "vue",
                "nuxt",
                "h3",
                "@supabase/*",
                "@dropnote/ui*",
                "@dropnote/backend*",
                "@dropnote/app-core*",
                "~/*",
                "~~/*",
              ],
              message: "@dropnote/contracts must remain pure (zod-only).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/ui/**/*.{ts,vue}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "nuxt",
                "nuxt/*",
                "#imports",
                "#app",
                "h3",
                "@supabase/*",
                "vue-sonner",
                "@dropnote/backend*",
                "@dropnote/app-core*",
                "~/*",
                "~~/*",
              ],
              message: "@dropnote/ui must stay pure Vue 3 without Nuxt, API, Supabase, or store imports.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/app-core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "vue",
                "nuxt",
                "nuxt/*",
                "#imports",
                "#app",
                "h3",
                "@dropnote/ui*",
                "@dropnote/backend*",
                "~/*",
                "~~/*",
              ],
              message: "@dropnote/app-core must stay platform-agnostic (no Vue, Nuxt, or backend imports).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/backend/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "h3",
                "nitropack",
                "nitropack/*",
                "nuxt",
                "nuxt/*",
                "#imports",
                "vue",
                "@supabase/*",
                "@dropnote/ui*",
                "~/*",
              ],
              message: "@dropnote/backend must remain independent of H3, Nitro, Nuxt, Supabase, and UI packages.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["server/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@supabase/*"],
              message: "Server routes must use pg.Pool and S3 ObjectStoragePort instead of @supabase/*.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/vision-core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "vue",
                "nuxt",
                "nuxt/*",
                "#imports",
                "h3",
                "@supabase/*",
                "@dropnote/vision-web*",
                "@dropnote/ui*",
                "@dropnote/backend*",
                "~/*",
                "~~/*",
              ],
              message: "@dropnote/vision-core must remain pure (no DOM, framework, or backend imports).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/vision-web/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "nuxt",
                "nuxt/*",
                "#imports",
                "h3",
                "@supabase/*",
                "@dropnote/backend*",
                "~/*",
                "~~/*",
              ],
              message: "@dropnote/vision-web must stay framework-agnostic (no Nuxt, H3, or backend imports).",
            },
          ],
        },
      ],
    },
  },
);
