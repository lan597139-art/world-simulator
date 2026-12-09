import { Extension, Mark, mergeAttributes } from '@tiptap/core'

export type TextAlignValue = 'left' | 'center' | 'right' | 'justify'

/** 读取选区所在标记上的某个属性值。 */
const markAttrAt = (editor: any, markName: string, attr: string): any => {
  const marks = editor.state.doc.resolve(editor.state.selection.from).marks()
  const mark = marks.find((item: any) => item.type.name === markName)
  return mark ? (mark.attrs?.[attr] ?? null) : null
}

/** 统计段落开头被手工敲入的空白（半角空格 / 全角空格）数量。 */
const leadingSpaceCount = (text: string): number => text.length - text.replace(/^[\s\u3000]+/, '').length

/**
 * 段落级排版属性：首行缩进、整体缩进、对齐、行距、段前段后间距。
 *
 * 全部通过节点属性实现（渲染为 style / data 属性），不使用手工空格，
 * 因此换字号、复制、导出时都不会错乱；WPS 同样走段落格式而非空格。
 */
export const ParagraphFormat = Extension.create({
  name: 'paragraphFormat',

  addOptions() {
    return {
      types: ['paragraph', 'heading'],
    }
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          // 首行缩进，单位 em（2 ≈ 两个汉字宽度）
          firstLineIndent: {
            default: 0,
            parseHTML: (element: HTMLElement) => Number(element.getAttribute('data-first-line-indent')) || 0,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.firstLineIndent
                ? { 'data-first-line-indent': attributes.firstLineIndent, style: `text-indent: ${attributes.firstLineIndent}em` }
                : {},
          },
          // 整体缩进层级，每级 2em
          indentLevel: {
            default: 0,
            parseHTML: (element: HTMLElement) => Number(element.getAttribute('data-indent-level')) || 0,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.indentLevel
                ? { 'data-indent-level': attributes.indentLevel, style: `margin-left: ${attributes.indentLevel * 2}em` }
                : {},
          },
          textAlign: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-text-align') || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.textAlign
                ? { 'data-text-align': attributes.textAlign, style: `text-align: ${attributes.textAlign}` }
                : {},
          },
          lineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-line-height') || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.lineHeight
                ? { 'data-line-height': attributes.lineHeight, style: `line-height: ${attributes.lineHeight}` }
                : {},
          },
          spaceBefore: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-space-before') || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.spaceBefore
                ? { 'data-space-before': attributes.spaceBefore, style: `margin-top: ${attributes.spaceBefore}px` }
                : {},
          },
          spaceAfter: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-space-after') || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.spaceAfter
                ? { 'data-space-after': attributes.spaceAfter, style: `margin-bottom: ${attributes.spaceAfter}px` }
                : {},
          },
        },
      },
    ]
  },

  addCommands(): any {
    /**
     * 取选区所在的块级节点（段落 / 标题）。
     * 选区起点落在文档最前端时 $from.depth 为 0，$from.parent 会是 doc，
     * 因此需要从光标位置向上找到最近的 paragraph / heading。
     */
    const blockAt = ({ editor }: { editor: any }) => {
      const $from = editor.state.selection.$from
      for (let depth = $from.depth; depth > 0; depth -= 1) {
        const node = $from.node(depth)
        if (node.type.name === 'paragraph' || node.type.name === 'heading') return node
      }
      return editor.state.doc.firstChild
    }

    return {
      setTextAlign:
        (value: TextAlignValue) =>
        ({ chain, editor }: any) =>
          chain().updateAttributes(blockAt({ editor }).type.name, { textAlign: value }).run(),

      /** 设置首行缩进；若段落开头存在手工空格，一并清除，改用段落格式。 */
      setFirstLineIndent:
        (em: number) =>
        ({ chain, editor }: any) => {
          const node = blockAt({ editor })
          const text = node.textBetween(0, node.content.size, '\n')
          const leading = leadingSpaceCount(text)
          let chained = chain()
          if (leading > 0) {
            const from = editor.state.selection.$from.start()
            chained = chained.deleteRange({ from, to: from + leading })
          }
          return chained.updateAttributes(node.type.name, { firstLineIndent: em }).run()
        },

      increaseFirstLineIndent:
        (step = 1) =>
        ({ chain, editor }: any) => {
          const node = blockAt({ editor })
          const current = Number(node.attrs.firstLineIndent) || 0
          return chain().updateAttributes(node.type.name, { firstLineIndent: Math.min(8, current + step) }).run()
        },

      decreaseFirstLineIndent:
        (step = 1) =>
        ({ chain, editor }: any) => {
          const node = blockAt({ editor })
          const current = Number(node.attrs.firstLineIndent) || 0
          return chain().updateAttributes(node.type.name, { firstLineIndent: Math.max(0, current - step) }).run()
        },

      setIndentLevel:
        (level: number) =>
        ({ chain, editor }: any) =>
          chain().updateAttributes(blockAt({ editor }).type.name, { indentLevel: Math.max(0, Math.min(6, level)) }).run(),

      increaseIndentLevel:
        (step = 1) =>
        ({ chain, editor }: any) => {
          const node = blockAt({ editor })
          const current = Number(node.attrs.indentLevel) || 0
          return chain().updateAttributes(node.type.name, { indentLevel: Math.min(6, current + step) }).run()
        },

      decreaseIndentLevel:
        (step = 1) =>
        ({ chain, editor }: any) => {
          const node = blockAt({ editor })
          const current = Number(node.attrs.indentLevel) || 0
          return chain().updateAttributes(node.type.name, { indentLevel: Math.max(0, current - step) }).run()
        },

      setLineHeight:
        (value: number | string) =>
        ({ chain, editor }: any) =>
          chain().updateAttributes(blockAt({ editor }).type.name, { lineHeight: value }).run(),

      setParagraphSpacing:
        (before: number | null, after: number | null) =>
        ({ chain, editor }: any) =>
          chain()
            .updateAttributes(blockAt({ editor }).type.name, { spaceBefore: before, spaceAfter: after })
            .run(),

      /** 字体：同名再次点击则取消，切换字体则直接替换。 */
      setFontFamily:
        (family: string) =>
        ({ editor, chain }: any) => {
          const current = markAttrAt(editor, 'fontFamily', 'fontFamily')
          if (current === family) return chain().unsetMark('fontFamily').run()
          return chain().setMark('fontFamily', { fontFamily: family }).run()
        },

      setFontSize:
        (size: string) =>
        ({ editor, chain }: any) => {
          const current = markAttrAt(editor, 'fontSize', 'fontSize')
          if (current === size) return chain().unsetMark('fontSize').run()
          return chain().setMark('fontSize', { fontSize: size }).run()
        },

      /** 清除格式：去掉所有标记并把段落属性恢复默认。 */
      clearFormatting:
        () =>
        ({ chain }: any) =>
          chain().unsetAllMarks().clearNodes().run(),

      /** 插入章节标题（H1）。 */
      insertChapter:
        (title: string) =>
        ({ chain }: any) =>
          chain().insertContent(`<h1>${title}</h1>`).run(),
    }
  },
})

/** 字体族标记（内联）。 */
export const FontFamily = Mark.create({
  name: 'fontFamily',
  addOptions() {
    return { HTMLAttributes: {} }
  },
  parseHTML() {
    return [{ tag: 'span[style*="font-family"]' }]
  },
  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, unknown> }) {
    return ['span', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0]
  },
  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const attr = element.getAttribute('data-font-family')
          if (attr) return attr
          const style = element.getAttribute('style') || ''
          const match = /font-family\s*:\s*([^;]+)/i.exec(style)
          return match ? match[1].trim() : null
        },
        renderHTML: (attributes: Record<string, any>) =>
          attributes.fontFamily ? { style: `font-family: ${attributes.fontFamily}` } : {},
      },
    }
  },
})

/** 字号标记（内联）。 */
export const FontSize = Mark.create({
  name: 'fontSize',
  addOptions() {
    return { HTMLAttributes: {} }
  },
  parseHTML() {
    return [{ tag: 'span[style*="font-size"]' }]
  },
  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, unknown> }) {
    return ['span', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0]
  },
  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const attr = element.getAttribute('data-font-size')
          if (attr) return attr
          const style = element.getAttribute('style') || ''
          const match = /font-size\s*:\s*([^;]+)/i.exec(style)
          return match ? match[1].trim() : null
        },
        renderHTML: (attributes: Record<string, any>) =>
          attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {},
      },
    }
  },
})

export const WRITING_FORMAT_EXTENSIONS = [ParagraphFormat, FontFamily, FontSize]
