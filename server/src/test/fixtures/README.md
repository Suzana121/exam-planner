# Test fixtures

Document tests build their PDF and Word files in code (`src/test/documents.ts`), so each test
shows what its file holds. Only the fonts are committed:

- `fonts/assistant-{hebrew,latin}-{400,700}-normal.woff`: the Assistant typeface (the app's body
  font), Hebrew and Latin subsets in regular and bold, copied from `@fontsource/assistant` 5.x.
  Licensed under the SIL Open Font License 1.1 (`fonts/OFL.txt`), which allows redistribution
  with the license. pdf-lib embeds them through `@pdf-lib/fontkit`; the PDF builder switches
  font by script, so a Hebrew line with English or digits uses both subsets.

PDFs are drawn in two glyph orders (`GlyphOrder`): `visual` (left to right as seen, the reason
extracted Hebrew often comes out reversed) and `logical` (each character in typed order at its
own position). Tests check that both read the same.
