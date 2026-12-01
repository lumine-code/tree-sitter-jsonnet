const assert = require("node:assert/strict");
const test = require("node:test");
const Parser = require("tree-sitter");

const jsonnet = require(".");

test("parses Jsonnet with the native Tree-sitter runtime", () => {
  const parser = new Parser();
  parser.setLanguage(jsonnet);

  const { rootNode } = parser.parse("{ value: 42 }");
  assert.equal(rootNode.type, "document");
  assert.equal(rootNode.hasError, false);
});
