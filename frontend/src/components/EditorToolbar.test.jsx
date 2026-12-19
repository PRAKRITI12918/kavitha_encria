// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditorToolbar from './EditorToolbar.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createFakeEditor({
  activeMarks = {},
  canUndo = false,
  canRedo = false,
  linkHref = '',
  editable = true,
} = {}) {
  const listeners = new Map();
  let marks = { ...activeMarks };
  let currentHref = linkHref;
  let undoEnabled = canUndo;
  let redoEnabled = canRedo;

  const setLinkSpy = vi.fn();
  const unsetLinkSpy = vi.fn();
  const focusSpy = vi.fn();

  const emitTransaction = () => {
    const tx = {};
    for (const event of ['transaction', 'update']) {
      listeners.get(event)?.forEach((cb) => cb({ transaction: tx }));
    }
  };

  const editor = {
    isEditable: editable,
    on: vi.fn((event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
    }),
    off: vi.fn((event, cb) => {
      listeners.get(event)?.delete(cb);
    }),
    isActive: vi.fn((name, attrs) => {
      if (name === 'heading') {
        return marks[`heading:${attrs?.level}`] === true;
      }
      return marks[name] === true;
    }),
    can: vi.fn(() => ({
      undo: () => undoEnabled,
      redo: () => redoEnabled,
    })),
    getAttributes: vi.fn((name) => (name === 'link' ? { href: currentHref } : {})),
    chain: vi.fn(() => {
      const chainObj = {
        focus: () => {
          focusSpy();
          return chainObj;
        },
        extendMarkRange: () => chainObj,
        toggleBold: () => ({ run: () => { marks.bold = !marks.bold; emitTransaction(); } }),
        toggleItalic: () => ({ run: () => { marks.italic = !marks.italic; emitTransaction(); } }),
        toggleHeading: ({ level }) => ({
          run: () => {
            marks[`heading:${level}`] = !marks[`heading:${level}`];
            emitTransaction();
          },
        }),
        toggleBulletList: () => ({
          run: () => {
            marks.bulletList = !marks.bulletList;
            emitTransaction();
          },
        }),
        toggleOrderedList: () => ({
          run: () => {
            marks.orderedList = !marks.orderedList;
            emitTransaction();
          },
        }),
        toggleBlockquote: () => ({
          run: () => {
            marks.blockquote = !marks.blockquote;
            emitTransaction();
          },
        }),
        setLink: (attrs) => ({
          run: () => {
            setLinkSpy(attrs);
            currentHref = attrs.href;
            marks.link = true;
            emitTransaction();
          },
        }),
        unsetLink: () => ({
          run: () => {
            unsetLinkSpy();
            currentHref = '';
            marks.link = false;
            emitTransaction();
          },
        }),
        undo: () => ({ run: vi.fn() }),
        redo: () => ({ run: vi.fn() }),
      };
      return chainObj;
    }),
    spies: {
      setLinkSpy,
      unsetLinkSpy,
      focusSpy,
      setUndoRedo(nextUndo, nextRedo) {
        undoEnabled = nextUndo;
        redoEnabled = nextRedo;
        act(() => {
          emitTransaction();
        });
      },
    },
  };

  return editor;
}

describe('EditorToolbar accessibility & link popover', () => {
  it('exposes aria-expanded/aria-controls on Link trigger while keeping aria-pressed solely for active link mark', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor({ activeMarks: { link: false } });
    render(<EditorToolbar editor={editor} />);

    const linkTrigger = screen.getByRole('button', { name: 'Insert or edit link' });
    expect(linkTrigger).toHaveAttribute('aria-pressed', 'false');
    expect(linkTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(linkTrigger).toHaveAttribute('aria-controls', 'editor-link-popover');

    await user.click(linkTrigger);

    expect(linkTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(linkTrigger).toHaveAttribute('aria-pressed', 'false');
    expect(document.getElementById('editor-link-popover')).toBeInTheDocument();

    const urlInput = screen.getByLabelText('Link URL');
    expect(urlInput).toHaveFocus();
    expect(urlInput).toHaveClass('min-w-[12rem]', 'flex-1');
  });

  it('closes link popover on Escape or Cancel and restores focus to Link trigger button', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor();
    render(<EditorToolbar editor={editor} />);

    const linkTrigger = screen.getByRole('button', { name: 'Insert or edit link' });
    await user.click(linkTrigger);

    const urlInput = screen.getByLabelText('Link URL');
    expect(urlInput).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument();
    expect(linkTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(linkTrigger).toHaveFocus();

    // Open again and dismiss via Cancel button
    await user.click(linkTrigger);
    expect(screen.getByLabelText('Link URL')).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Cancel link editing' }));
    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument();
    expect(linkTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(linkTrigger).toHaveFocus();
  });

  it('associates error with role="alert", aria-invalid, and aria-describedby and returns focus to URL input on failure', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor();
    render(<EditorToolbar editor={editor} />);

    await user.click(screen.getByRole('button', { name: 'Insert or edit link' }));
    const urlInput = screen.getByLabelText('Link URL');
    expect(urlInput).toHaveAttribute('aria-invalid', 'false');
    expect(urlInput).not.toHaveAttribute('aria-describedby');

    // Submit empty URL via Apply button (moves mouse/click focus onto Apply, validation should return focus to input)
    await user.click(screen.getByRole('button', { name: 'Apply link' }));

    const alertEl = screen.getByRole('alert');
    expect(alertEl).toHaveAttribute('id', 'editor-link-error');
    expect(alertEl).toHaveTextContent('Enter a URL starting with https://, http://, or mailto:');
    expect(urlInput).toHaveAttribute('aria-invalid', 'true');
    expect(urlInput).toHaveAttribute('aria-describedby', 'editor-link-error');
    expect(urlInput).toHaveFocus();

    // Typing clears error and invalid state, then unsupported scheme shows protocol error
    await user.type(urlInput, 'ftp://example.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(urlInput).toHaveAttribute('aria-invalid', 'false');

    await user.click(screen.getByRole('button', { name: 'Apply link' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only http, https, and mailto links are allowed.'
    );
    expect(urlInput).toHaveFocus();
    expect(editor.spies.setLinkSpy).not.toHaveBeenCalled();
  });

  it('preserves URL normalization, pre-filling existing href, and Unlink functionality', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor();
    render(<EditorToolbar editor={editor} />);

    await user.click(screen.getByRole('button', { name: 'Insert or edit link' }));
    const urlInput = screen.getByLabelText('Link URL');
    await user.type(urlInput, 'kavitha.example/essays');
    await user.click(screen.getByRole('button', { name: 'Apply link' }));

    expect(editor.spies.setLinkSpy).toHaveBeenCalledWith({
      href: 'https://kavitha.example/essays',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument();

    const linkTrigger = screen.getByRole('button', { name: 'Insert or edit link' });
    expect(linkTrigger).toHaveAttribute('aria-pressed', 'true');

    // Re-open shows existing URL + Remove link button
    await user.click(linkTrigger);
    expect(screen.getByLabelText('Link URL')).toHaveValue('https://kavitha.example/essays');

    await user.click(screen.getByRole('button', { name: 'Remove link' }));
    expect(editor.spies.unsetLinkSpy).toHaveBeenCalledTimes(1);
    expect(linkTrigger).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument();
  });

  it('supports ArrowRight, ArrowLeft, Home, End across enabled buttons and keeps roving tabIndex for Tab', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor({ canUndo: false, canRedo: true });
    render(
      <div>
        <button type="button">Before Toolbar</button>
        <EditorToolbar editor={editor} />
        <button type="button">After Toolbar</button>
      </div>
    );

    const beforeBtn = screen.getByRole('button', { name: 'Before Toolbar' });
    const boldBtn = screen.getByRole('button', { name: 'Bold' });
    const italicBtn = screen.getByRole('button', { name: 'Italic' });
    const redoBtn = screen.getByRole('button', { name: 'Redo' });
    const undoBtn = screen.getByRole('button', { name: 'Undo' });
    const afterBtn = screen.getByRole('button', { name: 'After Toolbar' });

    expect(undoBtn).toBeDisabled();
    expect(boldBtn).toHaveAttribute('tabindex', '0');
    expect(italicBtn).toHaveAttribute('tabindex', '-1');

    // Tab enters toolbar at Bold, next Tab exits toolbar directly to After Toolbar
    beforeBtn.focus();
    await user.tab();
    expect(boldBtn).toHaveFocus();

    await user.tab();
    expect(afterBtn).toHaveFocus();

    // Shift+Tab re-enters toolbar, then ArrowRight/ArrowLeft/End/Home navigate enabled items
    await user.tab({ shift: true });
    expect(boldBtn).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(italicBtn).toHaveFocus();
    expect(italicBtn).toHaveAttribute('tabindex', '0');
    expect(boldBtn).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{End}');
    expect(redoBtn).toHaveFocus();

    // ArrowRight wraps from last enabled button (Redo) to first (Bold)
    await user.keyboard('{ArrowRight}');
    expect(boldBtn).toHaveFocus();

    // ArrowLeft wraps backward from Bold to Redo (skipping disabled Undo)
    await user.keyboard('{ArrowLeft}');
    expect(redoBtn).toHaveFocus();

    await user.keyboard('{Home}');
    expect(boldBtn).toHaveFocus();
  });

  it('preserves sensible Tab flow from open popover Link trigger into URL input', async () => {
    const user = userEvent.setup();
    const editor = createFakeEditor();
    render(
      <div>
        <EditorToolbar editor={editor} />
        <button type="button">After Editor</button>
      </div>
    );

    const linkTrigger = screen.getByRole('button', { name: 'Insert or edit link' });
    await user.click(linkTrigger);

    // Move focus back to Link trigger with Shift+Tab, then Tab enters URL input cleanly
    await user.tab({ shift: true });
    expect(linkTrigger).toHaveFocus();

    await user.tab();
    expect(screen.getByLabelText('Link URL')).toHaveFocus();
  });
});
