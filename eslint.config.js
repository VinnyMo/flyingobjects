import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";
export default ts.config(js.configs.recommended, ...ts.configs.recommended, {
  files: ["**/*.{js,ts,mjs}"],
  languageOptions: { globals: { ...globals.node, ...globals.browser } },
});
