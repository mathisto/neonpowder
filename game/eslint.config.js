// Correctness only: names that do not exist, unreachable code, duplicate keys,
// and the like. No style rules; the code's style is its own.
import js from "@eslint/js";
import globals from "globals";

export default [
    { ignores: ["dist/", "node_modules/", "public/"] },
    {
        files: ["src/**/*.js", "src/**/*.mjs", "*.js"],
        languageOptions: {
            ecmaVersion: 2025,
            sourceType: "module",
            globals: { ...globals.browser, GPUBufferUsage: "readonly", GPUTextureUsage: "readonly", GPUShaderStage: "readonly" },
        },
        rules: {
            ...js.configs.recommended.rules,
            "no-unused-vars": "off",
            // Defensive initial values ("let ok = false" before a try) are fine.
            "no-useless-assignment": "off",
            "no-empty": ["error", { allowEmptyCatch: true }],
        },
    },
    {
        files: ["src/**/*.test.mjs", "tools/**/*.mjs"],
        languageOptions: { globals: { ...globals.node } },
    },
];
