import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Language, Parser, Query } from "web-tree-sitter";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const block = "|||\n  text\n|||";
const stringNodes = ["string_start", "string_content", "string_end"];

let buildDirectory;
let wasmPath;
let language;

before(async () => {
    const buildRoot = path.join(root, "build");
    mkdirSync(buildRoot, { recursive: true });
    buildDirectory = mkdtempSync(path.join(buildRoot, "wasm-test-"));
    wasmPath = path.join(buildDirectory, "jsonnet.wasm");
    const cli = require.resolve("tree-sitter-cli/cli.js");
    execFileSync(process.execPath, [cli, "build", "--wasm", "-o", wasmPath], {
        cwd: root,
        stdio: "inherit",
    });
    await Parser.init();
    language = await Language.load(wasmPath);
});

after(() => {
    if (wasmPath) rmSync(wasmPath, { force: true });
    if (buildDirectory) rmdirSync(buildDirectory);
});

function stringTokenTexts(rootNode) {
    return rootNode
        .descendantsOfType(stringNodes)
        .filter((node) => node.isNamed)
        .map((node) => node.text);
}

function parseWith(parser, source) {
    const tree = parser.parse(source);
    try {
        const { rootNode } = tree;
        return {
            hasError: rootNode.hasError,
            tokens: stringTokenTexts(rootNode),
        };
    } finally {
        tree.delete();
    }
}

test("an incomplete string cannot change a later parse", (t) => {
    const first = new Parser().setLanguage(language);
    const second = new Parser().setLanguage(language);
    t.after(() => {
        first.delete();
        second.delete();
    });

    const expected = { hasError: false, tokens: ["|||", "\n  text\n", "|||"] };
    assert.deepEqual(parseWith(second, block), expected);
    for (const incomplete of ['"unfinished', "|||\n  unfinished"]) {
        assert.equal(parseWith(first, incomplete).hasError, true);
        assert.deepEqual(parseWith(second, block), expected);
        assert.equal(parseWith(first, incomplete).hasError, true);
        assert.deepEqual(parseWith(first, block), expected);
    }
});

test("a text block retains its CRLF content and exact closing delimiter", (t) => {
    const parser = new Parser().setLanguage(language);
    t.after(() => parser.delete());

    const source = "{text: |||-\r\n    a ||| b\r\n    |||\r\n  |||, after: true}";
    assert.deepEqual(parseWith(parser, source), {
        hasError: false,
        tokens: ["|||-", "\r\n    a ||| b\r\n    |||\r\n", "|||"],
    });
});

test("quoted and verbatim strings use their own escape rules", (t) => {
    const parser = new Parser().setLanguage(language);
    t.after(() => parser.delete());

    const cases = [
        ["'don\\'t'", ["'", "don\\'t", "'"]],
        ['"a\nb"', ['"', "a\nb", '"']],
        ["'\\u0041'", ["'", "\\u0041", "'"]],
        ['@"C:\\Windows"', ['@"', "C:\\Windows", '"']],
        ["import @'C:\\vendor'", ["@'", "C:\\vendor", "'"]],
        ["@'a''b\nc'", ["@'", "a''b\nc", "'"]],
        ['@"a""b"', ['@"', 'a""b', '"']],
    ];
    for (const [source, tokens] of cases) {
        assert.deepEqual(parseWith(parser, source), { hasError: false, tokens }, source);
    }
    for (const source of ['"\\u041"', '"\\z"', '@ "split"']) {
        assert.equal(parseWith(parser, source).hasError, true, source);
    }
});

test("standalone queries compile and distinguish field names from expressions", (t) => {
    const queries = {};
    for (const name of ["highlights", "locals", "folds"]) {
        const source = readFileSync(path.join(root, "queries", `${name}.scm`), "utf8");
        const query = new Query(language, source);
        t.after(() => query.delete());
        queries[name] = query;
    }

    const parser = new Parser().setLanguage(language);
    t.after(() => parser.delete());
    const tree = parser.parse(`local key = name;
{
  static: importbin 'data',
  [key]: true,
  'quoted': false,
  ["computed"]: true,
  'namedMethod'(a): a,
  ["computedMethod"](b): b,
  transform(value): std.abs(value),
  merged: { x: 1 } { y: 2 },
}`);
    t.after(() => tree.delete());
    assert.equal(tree.rootNode.hasError, false);

    const captures = queries.highlights.captures(tree.rootNode);
    const texts = (name) => captures
        .filter((capture) => capture.name === name)
        .map((capture) => capture.node.text);
    assert.deepEqual(texts("include"), ["importbin"]);
    assert.deepEqual(texts("string"), ["'data'", "'quoted'", '"computed"', "'namedMethod'", '"computedMethod"']);
    assert.deepEqual(texts("field"), ["static", "quoted", "namedMethod", "transform", "merged", "x", "y"]);
    assert.deepEqual(texts("define"), ["key"]);
    assert.deepEqual(texts("function"), ["namedMethod", "transform"]);
    assert.deepEqual(texts("function.call"), ["abs"]);
    assert.deepEqual(texts("parameter"), ["a", "b", "value"]);
    assert.deepEqual(texts("text.danger"), []);
});

test("adding the trim marker incrementally updates the start token", (t) => {
    const parser = new Parser().setLanguage(language);
    t.after(() => parser.delete());

    const tree = parser.parse(block);
    t.after(() => tree.delete());
    tree.edit({
        startIndex: 3,
        oldEndIndex: 3,
        newEndIndex: 4,
        startPosition: { row: 0, column: 3 },
        oldEndPosition: { row: 0, column: 3 },
        newEndPosition: { row: 0, column: 4 },
    });
    const updated = parser.parse("|||-\n  text\n|||", tree);
    t.after(() => updated.delete());

    assert.equal(updated.rootNode.hasError, false);
    assert.deepEqual(stringTokenTexts(updated.rootNode), ["|||-", "\n  text\n", "|||"]);
});
