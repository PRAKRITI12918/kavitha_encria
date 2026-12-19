import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import EditorToolbar from './EditorToolbar.jsx';

export const EMPTY_TIPTAP_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

function isAllowedHref(url, defaultProtocol = 'https') {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    const parsed = new URL(hasScheme ? trimmed : `${defaultProtocol}://${trimmed}`);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

const TiptapEditor = forwardRef(function TiptapEditor(
  { initialContent, onUserChange, editable = true },
  ref
) {
  const onUserChangeRef = useRef(onUserChange);
  onUserChangeRef.current = onUserChange;

  const baselineJsonRef = useRef(JSON.stringify(initialContent || EMPTY_TIPTAP_DOC));
  const isProgrammaticUpdateRef = useRef(false);

  const editor = useEditor({
    editable,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          protocols: ['http', 'https', 'mailto'],
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          isAllowedUri: (url, ctx) => isAllowedHref(url, ctx.defaultProtocol),
        },
      }),
      Placeholder.configure({
        placeholder: 'Begin writing your thoughts clearly and naturally…',
      }),
    ],
    content: initialContent || EMPTY_TIPTAP_DOC,
    editorProps: {
      attributes: {
        class: 'quillora-editor px-6 py-6 sm:px-8',
        'aria-label': 'Blog content editor',
      },
    },
    onCreate: ({ editor: createdEditor }) => {
      baselineJsonRef.current = JSON.stringify(createdEditor.getJSON());
    },
    onUpdate: ({ editor: updatedEditor, transaction }) => {
      if (isProgrammaticUpdateRef.current || !updatedEditor.isEditable) {
        return;
      }
      if (!transaction.docChanged) {
        return;
      }
      const docJson = updatedEditor.getJSON();
      const serialized = JSON.stringify(docJson);
      if (serialized === baselineJsonRef.current) {
        return;
      }
      baselineJsonRef.current = serialized;
      onUserChangeRef.current?.(docJson, updatedEditor.getText({ blockSeparator: '\n' }));
    },
  });

  useEffect(() => {
    if (editor && editor.isEditable !== editable) {
      editor.setEditable(editable, false);
    }
  }, [editor, editable]);

  useImperativeHandle(
    ref,
    () => ({
      setContentSilently(nextContent) {
        if (!editor) return;
        const target = nextContent || EMPTY_TIPTAP_DOC;
        isProgrammaticUpdateRef.current = true;
        try {
          editor.commands.setContent(target, { emitUpdate: false });
          baselineJsonRef.current = JSON.stringify(editor.getJSON());
        } finally {
          isProgrammaticUpdateRef.current = false;
        }
      },
      markSavedBaseline(savedContent) {
        if (savedContent) {
          baselineJsonRef.current = JSON.stringify(savedContent);
        } else if (editor) {
          baselineJsonRef.current = JSON.stringify(editor.getJSON());
        }
      },
      getJSON() {
        return editor ? editor.getJSON() : EMPTY_TIPTAP_DOC;
      },
      getText() {
        return editor ? editor.getText({ blockSeparator: '\n' }) : '';
      },
      focus() {
        editor?.commands.focus();
      },
    }),
    [editor]
  );

  return (
    <div className="kavitha-card min-w-0 overflow-hidden rounded-xl transition-colors focus-within:border-[#BD0000] focus-within:ring-2 focus-within:ring-[#BD0000]/15">
      <EditorToolbar editor={editor} disabled={!editable} />
      <EditorContent editor={editor} className="min-w-0" />
    </div>
  );
});

export default TiptapEditor;
