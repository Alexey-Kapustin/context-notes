import js from '@eslint/js'
import ts from 'typescript-eslint'
import vue from 'eslint-plugin-vue'

const noNestedTernary = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: { nested: 'Do not nest ternary expressions.' },
  },
  create(context) {
    const visitor = {
      'ConditionalExpression ConditionalExpression'(node) {
        context.report({ node, messageId: 'nested' })
      },
    }

    return (
      context.sourceCode.parserServices.defineTemplateBodyVisitor?.(
        visitor,
        visitor,
      ) ?? visitor
    )
  },
}

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    plugins: { local: { rules: { 'no-nested-ternary': noNestedTernary } } },
    rules: { 'local/no-nested-ternary': 'error' },
  },
  {
    files: ['**/*.vue'],
    rules: { 'no-undef': 'off' },
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
]
