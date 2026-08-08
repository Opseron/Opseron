import js from "@eslint/js";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactPlugin from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Global ignores
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "pnpm-lock.yaml",
      // Third-party skill templates — not project code
      ".local/**",
      // Auto-generated files — do not lint
      "lib/api-zod/src/generated/**",
      "lib/api-client-react/src/generated/**",
      // Astro-generated type shims (.astro/*.d.ts) — regenerated on build
      "frontend/**/.astro/**",
      // Packages use their own tsconfig — skip at root level
      "packages/**",
      // Integration tests — use their own tsconfig
      "tests/**",
      // Mockup sandbox — separate app with its own config
      "artifacts/mockup-sandbox/**",
      // Seed/demo scripts
      "services/scripts/**",
      // Third-party vendored code — not project source
      "free-claude-code/**",
      // Generated build artifacts (esbuild bundles etc.)
      "**/out.js",
      "**/bundle.js",
    ],
  },

  // Base JS rules for all files
  {
    ...js.configs.recommended,
  },

  // Service worker — browser + service worker globals
  {
    files: ["frontend/**/public/sw.js", "frontend/**/public/sw-kill.js", "frontend/**/sw.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
        ...globals.es2022,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "no-undef": "off",
    },
  },

  // Plain JS/MJS/CJS Node scripts (db scripts, build scripts, etc.)
  {
    files: [
      "*.mjs", "*.js",
      "scripts/**/*.mjs", "scripts/**/*.cjs", "scripts/**/*.js",
      "services/**/*.mjs", "services/**/*.cjs",
      "frontend/**/scripts/**/*.mjs",
      "services/shared/build.mjs", "services/api-gateway/build.mjs",
      "artifacts/**/*.mjs", "artifacts/**/*.js",
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "no-undef": "off", // Node globals are handled via globals.node above
    },
  },

  // TypeScript — backend services
  {
    files: ["services/**/*.ts", "scripts/**/*.ts", "artifacts/**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
      },
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-require-imports": "error",
      "no-console": "off",
      "no-undef": "off", // TypeScript handles type checking
    },
  },

  // TypeScript — shared libraries (node + browser globals for isomorphic code)
  {
    files: ["lib/**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
      },
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.es2022,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-require-imports": "error",
      "no-console": "off",
      "no-undef": "off", // TypeScript handles type checking
    },
  },

  // Vite config files and Storybook config — Node.js environment
  {
    files: [
      "frontend/**/vite.config.ts",
      "frontend/**/.storybook/**/*.ts",
      "frontend/**/.storybook/**/*.mts",
    ],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
      },
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "no-undef": "off",
    },
  },

  // API client generated hooks — flexible types by design
  {
    files: ["lib/api-client-react/src/hooks/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },

  // TypeScript + React — frontend apps
  {
    files: ["frontend/**/*.ts", "frontend/**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      react: reactPlugin,
      "react-hooks": reactHooks,
    },
    settings: {
      react: { version: "19" },
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      ...reactPlugin.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      "react/react-in-jsx-scope": "off", // React 17+ JSX transform
      "react/prop-types": "off",         // TypeScript handles this
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "no-console": "warn",
      "no-undef": "off", // TypeScript handles type checking
    },
  },
];
