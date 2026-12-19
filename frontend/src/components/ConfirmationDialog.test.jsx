// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmationDialog from './ConfirmationDialog.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function DialogHarness({ initialOpen = false, onConfirm = vi.fn(), busy = false }) {
  const [open, setOpen] = useState(initialOpen);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Trigger Action
      </button>
      <button type="button">Outside Button</button>
      <ConfirmationDialog
        open={open}
        title="Delete entry?"
        message="This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        busy={busy}
        onConfirm={onConfirm}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

describe('ConfirmationDialog focus management & keyboard trap', () => {
  it('traps Tab and Shift+Tab inside the dialog and preserves initial Cancel focus', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const trigger = screen.getByRole('button', { name: 'Trigger Action' });
    trigger.focus();
    await user.click(trigger);

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    const confirmBtn = screen.getByRole('button', { name: 'Delete' });
    const outsideBtn = screen.getByRole('button', { name: 'Outside Button' });

    expect(cancelBtn).toHaveFocus();

    // Tab forward: Cancel -> Delete -> wraps to Cancel (never hits Outside Button)
    await user.tab();
    expect(confirmBtn).toHaveFocus();

    await user.tab();
    expect(cancelBtn).toHaveFocus();
    expect(outsideBtn).not.toHaveFocus();

    // Shift+Tab backward: Cancel -> wraps to Delete -> Cancel
    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(cancelBtn).toHaveFocus();
  });

  it('pulls focus back inside the dialog if Tab or Shift+Tab is pressed while focus is outside', () => {
    render(
      <div>
        <button type="button">Outside Control</button>
        <ConfirmationDialog
          open
          title="Leave page?"
          message="Unsaved changes."
          confirmLabel="Leave"
          cancelLabel="Stay"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      </div>
    );

    const outside = screen.getByRole('button', { name: 'Outside Control' });
    const stayBtn = screen.getByRole('button', { name: 'Stay' });
    const leaveBtn = screen.getByRole('button', { name: 'Leave' });

    outside.focus();
    expect(outside).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(stayBtn).toHaveFocus();

    outside.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(leaveBtn).toHaveFocus();
  });

  it('closes on Escape when not busy and restores focus to the previous trigger', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const trigger = screen.getByRole('button', { name: 'Trigger Action' });
    trigger.focus();
    await user.click(trigger);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('does not close on Escape while busy and does not yank focus across parent re-renders', async () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmationDialog
        open
        title="Deleting..."
        message="Please wait."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        busy={false}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );

    const confirmBtn = screen.getByRole('button', { name: 'Delete' });
    confirmBtn.focus();
    expect(confirmBtn).toHaveFocus();

    // Parent re-renders with new inline onCancel and busy=true; focus stays put and Escape is ignored
    rerender(
      <ConfirmationDialog
        open
        title="Deleting..."
        message="Please wait."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        busy
        onConfirm={vi.fn()}
        onCancel={() => onCancel()}
      />
    );

    const busyBtn = screen.getByRole('button', { name: 'Working…' });
    expect(busyBtn).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('restores focus to the previous trigger if dialog unmounts while open', async () => {
    const user = userEvent.setup();

    function UnmountHarness() {
      const [mounted, setMounted] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setMounted(true)}>
            Open Unmount Dialog
          </button>
          {mounted && (
            <ConfirmationDialog
              open
              title="Unmounting dialog"
              message="Confirm?"
              onConfirm={() => setMounted(false)}
              onCancel={() => setMounted(false)}
            />
          )}
        </div>
      );
    }

    render(<UnmountHarness />);
    const trigger = screen.getByRole('button', { name: 'Open Unmount Dialog' });
    trigger.focus();
    await user.click(trigger);

    const confirmBtn = screen.getByRole('button', { name: 'Confirm' });
    await user.click(confirmBtn);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
