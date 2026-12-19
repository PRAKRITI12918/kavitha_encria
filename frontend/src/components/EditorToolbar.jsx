import { forwardRef, useEffect, useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  Undo2,
  Redo2,
  Check,
  X,
  Unlink,
} from 'lucide-react';

const LINK_POPOVER_ID = 'editor-link-popover';
const LINK_URL_INPUT_ID = 'editor-link-url';
const LINK_ERROR_ID = 'editor-link-error';

const BASE_TOOLBAR_IDS = [
  'bold',
  'italic',
  'h1',
  'h2',
  'h3',
  'bulletList',
  'orderedList',
  'blockquote',
  'link',
];

function validateAndNormalizeLink(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { error: 'Enter a URL starting with https://, http://, or mailto:' };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
      return { error: 'Only http, https, and mailto links are allowed.' };
    }
    return { url: parsed.toString() };
  } catch {
    return { error: 'Please enter a valid URL.' };
  }
}

const ToolbarButton = forwardRef(function ToolbarButton(
  {
    onClick,
    onFocus,
    active = false,
    disabled = false,
    label,
    tabIndex = 0,
    toolbarId,
    ariaExpanded,
    ariaControls,
    children,
  },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      onFocus={onFocus}
      disabled={disabled}
      tabIndex={tabIndex}
      data-toolbar-id={toolbarId}
      aria-label={label}
      aria-pressed={active}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      title={label}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? 'bg-[#BD0000] text-[#FFFFFF]'
          : 'text-[#4A4A4F] hover:bg-[#F4F4F5] hover:text-[#0A0A0A]'
      }`}
    >
      {children}
    </button>
  );
});

export default function EditorToolbar({ editor, disabled = false }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [activeToolbarId, setActiveToolbarId] = useState('bold');

  const toolbarRef = useRef(null);
  const linkTriggerRef = useRef(null);
  const linkInputRef = useRef(null);

  useEffect(() => {
    if (disabled) {
      setLinkOpen(false);
      setLinkError('');
    }
  }, [disabled]);

  useEffect(() => {
    if (linkOpen) {
      linkInputRef.current?.focus();
    }
  }, [linkOpen]);

  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor;
      if (!ed) {
        return {
          bold: false,
          italic: false,
          h1: false,
          h2: false,
          h3: false,
          bulletList: false,
          orderedList: false,
          blockquote: false,
          link: false,
          canUndo: false,
          canRedo: false,
          currentLinkHref: '',
        };
      }
      return {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bulletList: ed.isActive('bulletList'),
        orderedList: ed.isActive('orderedList'),
        blockquote: ed.isActive('blockquote'),
        link: ed.isActive('link'),
        canUndo: ed.can().undo(),
        canRedo: ed.can().redo(),
        currentLinkHref: ed.getAttributes('link')?.href || '',
      };
    },
  });

  if (!editor) {
    return null;
  }

  const enabledToolbarIds = disabled
    ? []
    : [
        ...BASE_TOOLBAR_IDS,
        ...(state.canUndo ? ['undo'] : []),
        ...(state.canRedo ? ['redo'] : []),
      ];

  const effectiveToolbarId = enabledToolbarIds.includes(activeToolbarId)
    ? activeToolbarId
    : enabledToolbarIds[0] || null;

  const getButtonTabIndex = (id) => (id === effectiveToolbarId ? 0 : -1);

  const handleToolbarKeyDown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      return;
    }

    const buttons = Array.from(
      toolbarRef.current?.querySelectorAll('button:not([disabled])') || []
    );
    if (buttons.length === 0) return;

    const currentIndex = buttons.indexOf(document.activeElement);
    let nextIndex = 0;

    if (e.key === 'ArrowRight') {
      nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % buttons.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = buttons.length - 1;
    }

    e.preventDefault();
    const targetButton = buttons[nextIndex];
    const targetId = targetButton.dataset.toolbarId;
    if (targetId) {
      setActiveToolbarId(targetId);
    }
    targetButton.focus();
  };

  const closeLinkPopoverAndRestoreFocus = () => {
    setLinkOpen(false);
    setLinkError('');
    setActiveToolbarId('link');
    linkTriggerRef.current?.focus();
  };

  const openLinkPopover = () => {
    if (disabled || !editor.isEditable) return;
    setActiveToolbarId('link');
    if (linkOpen) {
      setLinkOpen(false);
      setLinkError('');
      return;
    }
    setLinkUrl(state.currentLinkHref || '');
    setLinkError('');
    setLinkOpen(true);
  };

  const applyLink = (e) => {
    e.preventDefault();
    if (disabled || !editor.isEditable) return;
    const { url, error } = validateAndNormalizeLink(linkUrl);
    if (error) {
      setLinkError(error);
      linkInputRef.current?.focus();
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: url, target: '_blank', rel: 'noopener noreferrer' })
      .run();
    setLinkOpen(false);
    setLinkUrl('');
    setLinkError('');
  };

  const removeLink = () => {
    if (disabled || !editor.isEditable) return;
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkOpen(false);
    setLinkUrl('');
    setLinkError('');
  };

  const handlePopoverKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeLinkPopoverAndRestoreFocus();
    }
  };

  return (
    <div className="border-b border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2">
      <div
        ref={toolbarRef}
        onKeyDown={handleToolbarKeyDown}
        className="flex flex-wrap items-center gap-1"
        role="toolbar"
        aria-label="Formatting toolbar"
      >
        <ToolbarButton
          toolbarId="bold"
          tabIndex={getButtonTabIndex('bold')}
          onFocus={() => setActiveToolbarId('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={state.bold}
          disabled={disabled}
          label="Bold"
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          toolbarId="italic"
          tabIndex={getButtonTabIndex('italic')}
          onFocus={() => setActiveToolbarId('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={state.italic}
          disabled={disabled}
          label="Italic"
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-[#E5E5E5]" aria-hidden="true" />

        <ToolbarButton
          toolbarId="h1"
          tabIndex={getButtonTabIndex('h1')}
          onFocus={() => setActiveToolbarId('h1')}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={state.h1}
          disabled={disabled}
          label="Heading 1"
        >
          <Heading1 className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          toolbarId="h2"
          tabIndex={getButtonTabIndex('h2')}
          onFocus={() => setActiveToolbarId('h2')}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={state.h2}
          disabled={disabled}
          label="Heading 2"
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          toolbarId="h3"
          tabIndex={getButtonTabIndex('h3')}
          onFocus={() => setActiveToolbarId('h3')}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={state.h3}
          disabled={disabled}
          label="Heading 3"
        >
          <Heading3 className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-[#E5E5E5]" aria-hidden="true" />

        <ToolbarButton
          toolbarId="bulletList"
          tabIndex={getButtonTabIndex('bulletList')}
          onFocus={() => setActiveToolbarId('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={state.bulletList}
          disabled={disabled}
          label="Bullet list"
        >
          <List className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          toolbarId="orderedList"
          tabIndex={getButtonTabIndex('orderedList')}
          onFocus={() => setActiveToolbarId('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={state.orderedList}
          disabled={disabled}
          label="Numbered list"
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          toolbarId="blockquote"
          tabIndex={getButtonTabIndex('blockquote')}
          onFocus={() => setActiveToolbarId('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={state.blockquote}
          disabled={disabled}
          label="Blockquote"
        >
          <Quote className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          ref={linkTriggerRef}
          toolbarId="link"
          tabIndex={getButtonTabIndex('link')}
          onFocus={() => setActiveToolbarId('link')}
          onClick={openLinkPopover}
          active={state.link}
          ariaExpanded={linkOpen}
          ariaControls={LINK_POPOVER_ID}
          disabled={disabled}
          label="Insert or edit link"
        >
          <LinkIcon className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-[#E5E5E5]" aria-hidden="true" />

        <button
          type="button"
          data-toolbar-id="undo"
          tabIndex={getButtonTabIndex('undo')}
          onFocus={() => setActiveToolbarId('undo')}
          onClick={() => editor.chain().focus().undo().run()}
          disabled={disabled || !state.canUndo}
          aria-label="Undo"
          title="Undo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm text-[#4A4A4F] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-toolbar-id="redo"
          tabIndex={getButtonTabIndex('redo')}
          onFocus={() => setActiveToolbarId('redo')}
          onClick={() => editor.chain().focus().redo().run()}
          disabled={disabled || !state.canRedo}
          aria-label="Redo"
          title="Redo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm text-[#4A4A4F] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      {linkOpen && (
        <form
          id={LINK_POPOVER_ID}
          onSubmit={applyLink}
          onKeyDown={handlePopoverKeyDown}
          className="mt-2 border-t border-[#E5E5E5] pt-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={linkInputRef}
              id={LINK_URL_INPUT_ID}
              type="text"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                if (linkError) setLinkError('');
              }}
              placeholder="https://example.com or mailto:name@example.com"
              aria-label="Link URL"
              aria-invalid={Boolean(linkError)}
              aria-describedby={linkError ? LINK_ERROR_ID : undefined}
              className="kavitha-input min-w-[12rem] flex-1 rounded-md px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              aria-label="Apply link"
              className="kavitha-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Apply</span>
            </button>
            {state.link && (
              <button
                type="button"
                onClick={removeLink}
                aria-label="Remove link"
                className="kavitha-btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Unlink</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeLinkPopoverAndRestoreFocus}
              aria-label="Cancel link editing"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#4A4A4F] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {linkError && (
            <p
              id={LINK_ERROR_ID}
              role="alert"
              className="mt-1.5 text-xs font-medium text-[#BD0000]"
            >
              {linkError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
