(id) @variable
(comment) @comment

; Literals
(null) @constant.builtin
(string) @string
(number) @number
[
  (true)
  (false)
] @boolean

; Keywords
"for" @repeat
"in" @keyword.operator
"function" @keyword.function
[
  "if"
  "then"
  "else"
] @conditional
[
  (local)
  (tailstrict)
  "assert"
  "error"
] @keyword

[
  (dollar)
  (self)
  (super)
] @variable.builtin
((id) @variable.builtin
 (#eq? @variable.builtin "std"))

; Operators
[
  (multiplicative)
  (additive)
  (bitshift)
  (comparison)
  (equality)
  (bitand)
  (bitxor)
  (bitor)
  (and)
  (or)
  (unaryop)
] @operator

; Punctuation
[
  "["
  "]"
  "{"
  "}"
  "("
  ")"
] @punctuation.bracket

[
  "."
  ","
  ";"
  ":"
] @punctuation.delimiter

[
  "::"
  ":::"
] @punctuation.special

(field
  (fieldname) "+" @punctuation.special)

; Imports
[
  "import"
  "importstr"
  "importbin"
] @include

; Field names
; Brackets indicate an expression, so its children keep their own scopes.
((fieldname (id) @field) @_fieldname
 (#eq? @_fieldname @field))
((fieldname (string (string_content) @field)) @_fieldname
 (#not-match? @_fieldname "^\\["))

; Functions
((field function: (fieldname (id) @function) @_fieldname)
 (#eq? @_fieldname @function))
((field function: (fieldname (string (string_content) @function)) @_fieldname)
 (#not-match? @_fieldname "^\\["))
(param
  identifier: (id) @parameter)

(bind !function . (id) @define)
(bind function: (id) @function)

; Function call
(functioncall
  (fieldaccess
    last: (id) @function.call
  )?
  (fieldaccess_super
    (id) @function.call
  )?
  (id)? @function.call
  "("
  (args
    (named_argument
      (id) @parameter
    )
  )?
  ")"
)

; ERROR
(ERROR) @error
