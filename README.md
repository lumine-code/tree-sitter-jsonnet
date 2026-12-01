# tree-sitter-jsonnet

Parses Jsonnet with Tree-sitter.

Fork of [sourcegraph/tree-sitter-jsonnet](https://github.com/sourcegraph/tree-sitter-jsonnet).

## Features

- Parses Jsonnet expressions, imports, and object comprehensions.
- Recognizes multiline text blocks, including the trailing-newline trim marker.

## Building

```sh
npm ci
npm run generate
npm test
npm run build:wasm
```

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
