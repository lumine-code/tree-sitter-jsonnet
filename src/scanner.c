// Derived from the Tree-sitter Lua scanners listed in THIRD_PARTY_NOTICES.
#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

enum TokenType { STRING_START, STRING_CONTENT, STRING_END };
enum ScannerState { OUTSIDE_BLOCK, INSIDE_BLOCK, AT_BLOCK_END };

void *tree_sitter_jsonnet_external_scanner_create(void) {
  return ts_calloc(1, sizeof(enum ScannerState));
}

void tree_sitter_jsonnet_external_scanner_destroy(void *payload) {
  ts_free(payload);
}

unsigned tree_sitter_jsonnet_external_scanner_serialize(void *payload, char *buffer) {
  enum ScannerState state = *(enum ScannerState *)payload;
  if (state == OUTSIDE_BLOCK) return 0;
  buffer[0] = (char)state;
  return 1;
}

void tree_sitter_jsonnet_external_scanner_deserialize(void *payload, const char *buffer,
                                                      unsigned length) {
  enum ScannerState *state = payload;
  *state = length == 1 ? (enum ScannerState)buffer[0] : OUTSIDE_BLOCK;
}

static bool consume_char(TSLexer *lexer, char c) {
  if (lexer->lookahead != c) return false;
  lexer->advance(lexer, false);
  return true;
}

static bool at_indent(const TSLexer *lexer) {
  return lexer->lookahead == ' ' || lexer->lookahead == '\t';
}

static bool at_newline(const TSLexer *lexer) {
  return lexer->lookahead == '\n' || lexer->lookahead == '\r';
}

static bool scan_bars(TSLexer *lexer) {
  return consume_char(lexer, '|') && consume_char(lexer, '|') && consume_char(lexer, '|');
}

static bool consume_newline(TSLexer *lexer) {
  consume_char(lexer, '\r');
  return consume_char(lexer, '\n');
}

static bool scan_opening_line_end(TSLexer *lexer) {
  while (at_indent(lexer)) lexer->advance(lexer, false);
  return consume_newline(lexer);
}

static bool scan_block_start(TSLexer *lexer) {
  while (at_indent(lexer) || at_newline(lexer)) lexer->advance(lexer, true);
  if (!scan_bars(lexer)) return false;
  consume_char(lexer, '-');
  lexer->mark_end(lexer);
  return scan_opening_line_end(lexer);
}

typedef Array(char) Indentation;

static bool scan_block_lines(TSLexer *lexer, Indentation *indent) {
  while (!lexer->eof(lexer)) {
    lexer->mark_end(lexer);
    if (at_newline(lexer)) {
      if (!consume_newline(lexer)) return false;
      continue;
    }

    uint32_t matched = 0;
    if (indent->size == 0) {
      // The first nonempty line establishes the exact space and tab prefix.
      while (at_indent(lexer)) {
        array_push(indent, (char)lexer->lookahead);
        lexer->advance(lexer, false);
      }
      if (indent->size == 0) return false;
      matched = indent->size;
    } else {
      while (matched < indent->size && lexer->lookahead == *array_get(indent, matched)) {
        ++matched;
        lexer->advance(lexer, false);
      }
    }

    if (matched < indent->size) {
      // A dedented line ends the body only if it holds the closing delimiter.
      while (at_indent(lexer)) lexer->advance(lexer, false);
      return scan_bars(lexer);
    }

    // Delimiters later on a body line, including within its indentation, are text.
    while (lexer->lookahead != '\n' && !lexer->eof(lexer)) lexer->advance(lexer, false);
    if (!consume_char(lexer, '\n')) return false;
  }
  return false;
}

static bool scan_block_content(TSLexer *lexer) {
  if (!scan_opening_line_end(lexer)) return false;
  Indentation indent = array_new();
  bool found_end = scan_block_lines(lexer, &indent);
  array_delete(&indent);
  return found_end;
}

static bool scan_block_end(TSLexer *lexer) {
  while (at_indent(lexer)) lexer->advance(lexer, true);
  return scan_bars(lexer);
}

bool tree_sitter_jsonnet_external_scanner_scan(void *payload, TSLexer *lexer,
                                              const bool *valid_symbols) {
  enum ScannerState *state = payload;

  switch (*state) {
    case OUTSIDE_BLOCK:
      if (!valid_symbols[STRING_START] || !scan_block_start(lexer)) return false;
      lexer->result_symbol = STRING_START;
      *state = INSIDE_BLOCK;
      return true;
    case INSIDE_BLOCK:
      if (!valid_symbols[STRING_CONTENT] || !scan_block_content(lexer)) return false;
      lexer->result_symbol = STRING_CONTENT;
      *state = AT_BLOCK_END;
      return true;
    case AT_BLOCK_END:
      if (!valid_symbols[STRING_END] || !scan_block_end(lexer)) return false;
      lexer->result_symbol = STRING_END;
      *state = OUTSIDE_BLOCK;
      return true;
  }
  return false;
}
