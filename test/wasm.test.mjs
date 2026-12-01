import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Language, Parser } from "web-tree-sitter";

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

function parseWith(parser, source) {
    const tree = parser.parse(source);
    try {
        const { rootNode } = tree;
        return {
            hasError: rootNode.hasError,
            tokens: rootNode.descendantsOfType(stringNodes).map((node) => node.text),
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
    assert.deepEqual(
        updated.rootNode.descendantsOfType(stringNodes).map((node) => node.text),
        ["|||-", "\n  text\n", "|||"],
    );
});
