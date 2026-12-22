import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useConfirmationDialog } from '@/components/useConfirmationDialog';
import en from '@/messages/en.json';
import ru from '@/messages/ru.json';
import ky from '@/messages/ky.json';

const messages = { en, ru, ky };

function Harness({ action }: { action: () => Promise<void> }) {
  const { ask, dialog } = useConfirmationDialog();
  return (
    <main>
      <h1>Contacts</h1>
      <button
        type="button"
        onClick={() => ask('Delete selected contact?', action)}
      >
        Delete contact
      </button>
      <button type="button" onClick={() => ask('Different action', action)}>
        Another action
      </button>
      {dialog}
    </main>
  );
}

function setup(
  action = vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  locale: keyof typeof messages = 'en',
) {
  const result = render(
    <StrictMode>
      <NextIntlClientProvider locale={locale} messages={messages[locale]}>
        <Harness action={action} />
      </NextIntlClientProvider>
    </StrictMode>,
  );
  return {
    ...result,
    action,
    user: userEvent.setup(),
    labels: messages[locale].ConfirmationDialog,
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('confirmation dialog', () => {
  it('keeps the scroll lock and prevents actions during animated cancellation', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { action } = setup();
    const trigger = screen.getByRole('button', { name: 'Delete contact' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(dialog.getAttribute('data-closing')).toBe('true');
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: en.ConfirmationDialog.confirm,
      }),
    );
    expect(action).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('disables animation for reduced motion and clears the close timer on unmount', () => {
    vi.useFakeTimers();
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    const media = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', media);
    const { unmount } = setup();
    const trigger = screen.getByRole('button', { name: 'Delete contact' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(timers.mock.calls.some((call) => call[1] === 150)).toBe(false);
    media.mockReturnValue({ matches: false });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    const closeIndex = timers.mock.calls.findIndex((call) => call[1] === 150);
    expect(closeIndex).toBeGreaterThanOrEqual(0);
    const closeHandle = timers.mock.results[closeIndex].value;
    unmount();
    expect(clear).toHaveBeenCalledWith(closeHandle);
    expect(document.body.style.overflow).toBe('');
  });
  it.each(['en', 'ru', 'ky'] as const)(
    'supports %s and cancels without executing the action',
    async (locale) => {
      const { user, action, labels } = setup(undefined, locale);
      const trigger = screen.getByRole('button', { name: 'Delete contact' });
      await user.click(trigger);
      const dialog = screen.getByRole('dialog', { name: labels.title });
      const cancel = within(dialog)
        .getAllByRole('button', { name: labels.cancel })
        .find((button) => !button.hasAttribute('data-modal-close'))!;
      expect(document.activeElement).toBe(cancel);
      expect(document.body.style.overflow).toBe('hidden');
      await user.click(cancel);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(action).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(trigger);
      expect(document.body.style.overflow).toBe('');
    },
  );

  it.each(['escape', 'backdrop', 'close button'])(
    'dismisses via %s without executing the action',
    async (method) => {
      const { user, action, labels } = setup();
      await user.click(screen.getByRole('button', { name: 'Delete contact' }));
      const dialog = screen.getByRole('dialog');
      if (method === 'escape') await user.keyboard('{Escape}');
      else if (method === 'backdrop')
        fireEvent.click(dialog.previousElementSibling!);
      else
        await user.click(
          within(dialog).getAllByRole('button', { name: labels.cancel })[0],
        );
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(action).not.toHaveBeenCalled();
    },
  );

  it('keeps keyboard and programmatic focus inside the dialog', async () => {
    const { user, labels } = setup();
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    const dialog = screen.getByRole('dialog');
    const first = within(dialog).getAllByRole('button')[0];
    const last = within(dialog).getByRole('button', { name: labels.confirm });
    last.focus();
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);
    screen.getByRole('button', { name: 'Another action' }).focus();
    expect(document.activeElement).toBe(dialog);
  });

  it('does not replace an open request with a second request', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Another action' }));
    expect(screen.getByRole('dialog').textContent).toContain(
      'Delete selected contact?',
    );
    expect(screen.getByRole('dialog').textContent).not.toContain(
      'Different action',
    );
  });

  it('executes once and blocks all dismissal paths while pending', async () => {
    const pending = deferred();
    const action = vi.fn(() => pending.promise);
    const { user, labels } = setup(action);
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', {
      name: labels.confirm,
    });
    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(dialog.getAttribute('aria-busy')).toBe('true');
    for (const button of within(dialog).getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    await user.keyboard('{Escape}');
    fireEvent.click(dialog.previousElementSibling!);
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.tab();
    expect(document.activeElement).toBe(dialog);
    await act(async () => {
      pending.resolve();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // A completed operation must release the lock for the next request.
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBe('false');
  });

  it('shows unexpected failures and allows retry', async () => {
    const action = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Network failure'))
      .mockResolvedValueOnce(undefined);
    const { user, labels } = setup(action);
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    await user.click(screen.getByRole('button', { name: labels.confirm }));
    expect((await screen.findByRole('alert')).textContent).toBe(labels.error);
    await user.click(screen.getByRole('button', { name: labels.confirm }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('restores an existing scroll lock after cancellation', async () => {
    document.body.style.overflow = 'clip';
    try {
      const { user } = setup();
      await user.click(screen.getByRole('button', { name: 'Delete contact' }));
      await user.keyboard('{Escape}');
      expect(document.body.style.overflow).toBe('clip');
    } finally {
      document.body.style.overflow = '';
    }
  });

  it('focuses the page heading if the original trigger disappears', async () => {
    const { user, labels } = setup();
    const trigger = screen.getByRole('button', { name: 'Delete contact' });
    await user.click(trigger);
    trigger.remove();
    await user.click(screen.getByRole('button', { name: labels.confirm }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('heading'));
    const heading = screen.getByRole('heading');
    expect(heading.getAttribute('tabindex')).toBe('-1');
    screen.getByRole('button', { name: 'Another action' }).focus();
    expect(heading.hasAttribute('tabindex')).toBe(false);
  });

  it.each(['resolve', 'reject'])(
    'ignores pending completion after unmount (%s)',
    async (outcome) => {
      let finish!: () => void;
      let fail!: (error: Error) => void;
      const action = vi.fn(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = resolve;
            fail = reject;
          }),
      );
      const { user, unmount, labels } = setup(action);
      await user.click(screen.getByRole('button', { name: 'Delete contact' }));
      await user.click(screen.getByRole('button', { name: labels.confirm }));
      unmount();
      await act(async () => {
        if (outcome === 'resolve') finish();
        else fail(new Error('Late failure'));
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.body.style.overflow).toBe('');
    },
  );
});
