import type { AnchorHTMLAttributes } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminEditLink, AdminIconButton } from '@/components/AdminIconAction';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

afterEach(cleanup);

it.each([
  { locale: 'en', labels: en.AdminCategories },
  { locale: 'ru', labels: ru.AdminCategories },
  { locale: 'ky', labels: ky.AdminCategories },
])(
  'preserves localized accessible names and hover tooltips in $locale',
  async ({ labels }) => {
    const user = userEvent.setup();
    render(
      <>
        <AdminIconButton action="edit" label={labels.edit} />
        <AdminIconButton action="delete" label={labels.delete} />
      </>,
    );
    for (const label of [labels.edit, labels.delete]) {
      const button = screen.getByRole('button', { name: label });
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      await user.hover(button);
      expect(screen.getByRole('tooltip').textContent).toBe(label);
      await user.unhover(button);
      expect(screen.queryByRole('tooltip')).toBeNull();
    }
  },
);

it('shows keyboard tooltips, dismisses with Escape and preserves focus order and activation', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  render(
    <>
      <button>Before</button>
      <AdminIconButton action="delete" label="Delete" onClick={onClick} />
      <button>After</button>
    </>,
  );
  await user.tab();
  await user.tab();
  const button = screen.getByRole('button', { name: 'Delete' });
  expect(document.activeElement).toBe(button);
  expect(screen.getByRole('tooltip').textContent).toBe('Delete');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(document.activeElement).toBe(button);
  await user.keyboard('{Enter} ');
  expect(onClick).toHaveBeenCalledTimes(2);
  await user.tab();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'After' }),
  );
  await user.tab({ shift: true });
  expect(screen.getByRole('tooltip')).toBeTruthy();
});

it('preserves disabled and pending states and prevents activation and accidental form submission', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const onSubmit = vi.fn((event) => event.preventDefault());
  const { rerender } = render(
    <form onSubmit={onSubmit}>
      <AdminIconButton
        action="delete"
        label="Deleting"
        disabled
        aria-busy
        onClick={onClick}
      />
    </form>,
  );
  const button = screen.getByRole('button', { name: 'Deleting' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  await user.click(button);
  expect(onClick).not.toHaveBeenCalled();
  rerender(
    <form onSubmit={onSubmit}>
      <AdminIconButton action="edit" label="Edit" onClick={onClick} />
    </form>,
  );
  await user.click(screen.getByRole('button', { name: 'Edit' }));
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(onSubmit).not.toHaveBeenCalled();
});

it('preserves the edit destination and puts the tooltip outside an overflow container', async () => {
  const user = userEvent.setup();
  const { container, unmount } = render(
    <div style={{ overflow: 'hidden' }}>
      <AdminEditLink
        href="/admin/products/product-1/edit"
        label="Edit product"
      />
    </div>,
  );
  const link = screen.getByRole('link', { name: 'Edit product' });
  expect(link.getAttribute('href')).toBe('/admin/products/product-1/edit');
  await user.tab();
  expect(document.activeElement).toBe(link);
  expect(container.contains(screen.getByRole('tooltip'))).toBe(false);
  expect(screen.getByRole('tooltip').style.visibility).toBe('visible');
  unmount();
  expect(screen.queryByRole('tooltip')).toBeNull();
});
