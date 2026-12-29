import * as ts from "typescript";
import { expect, test } from "vitest";

const sourceFiles = import.meta.glob<string>("../**/*.{ts,tsx}", {
  eager: true,
  import: "default",
  query: "?raw",
});

test("effect hook arrow callbacks use block bodies", () => {
  const violations: string[] = [];

  for (const [filePath, code] of Object.entries(sourceFiles)) {
    const source = ts.createSourceFile(
      filePath,
      code,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const callee = node.expression;
        const hookName = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? callee.name.text
            : "";
        const callback = node.arguments[0];

        if (
          (hookName === "useEffect" || hookName === "useLayoutEffect") &&
          ts.isArrowFunction(callback) &&
          !ts.isBlock(callback.body)
        ) {
          const { character, line } = source.getLineAndCharacterOfPosition(callback.getStart(source));
          violations.push(`${filePath}:${line + 1}:${character + 1} ${hookName} callback must use a block body`);
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(source);
  }

  expect(violations).toEqual([]);
});
