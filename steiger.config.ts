import fsd from "@feature-sliced/steiger-plugin";
import { defineConfig, type Plugin } from "steiger";

const layers = ["app", "pages", "widgets", "features", "entities", "shared"];

// The FSD plugin skips folders it does not know, so a stray src/helpers/ would pass unnoticed.
const knownLayers: Plugin = {
  meta: { name: "avoska", version: "1.0.0" },
  ruleDefinitions: [
    {
      name: "avoska/known-layers",
      check: (root) => ({
        diagnostics: root.children
          .filter(
            // Windows separates folders with "\".
            ({ type, path }) =>
              type === "folder" && !layers.includes(path.split(/[\\/]/).at(-1) ?? ""),
          )
          .map(({ path }) => ({
            message: `Not a layer. Move the code to one of: ${layers.join(", ")}.`,
            location: { path },
          })),
      }),
    },
  ],
};

export default defineConfig([
  ...fsd.configs.recommended,
  knownLayers,
  { rules: { "avoska/known-layers": "error" } },
]);
