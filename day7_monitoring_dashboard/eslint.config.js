
import eslint from "@eslint/js";

export default [
  eslint.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        console: "readonly",
      },
    },
  },
  {
    ignores: ["node_modules/**", "coverage/**"],
  },
];
