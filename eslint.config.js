import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import vue from "eslint-plugin-vue";
import globals from "globals";

export default defineConfig([
    globalIgnores(["dist/**", "dist-ssr/**", "coverage/**", "public/**"]),
    js.configs.recommended,
    ...vue.configs["flat/recommended"],
    {
        files: ["src/**/*.{js,vue}", "tests/**/*.js"],
        languageOptions: { globals: globals.browser },
    },
    {
        files: ["*.config.{js,mjs}"],
        languageOptions: { globals: globals.node },
    },
    {
        // Dev scripts run in Node but also hold a function that runs inside the page.
        files: ["scripts/**/*.mjs"],
        languageOptions: { globals: { ...globals.node, ...globals.browser } },
    },
    prettier,
]);
