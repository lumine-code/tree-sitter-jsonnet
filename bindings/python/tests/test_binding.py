import unittest

from tree_sitter import Language, Parser
from tree_sitter_jsonnet import language


class BindingTest(unittest.TestCase):
    def test_parses_jsonnet_with_the_tree_sitter_runtime(self):
        language_capsule = language()
        self.assertEqual(type(language_capsule).__name__, "PyCapsule")
        parser = Parser(Language(language_capsule))

        root = parser.parse(b"{ value: 42 }").root_node
        self.assertEqual(root.type, "document")
        self.assertFalse(root.has_error)
