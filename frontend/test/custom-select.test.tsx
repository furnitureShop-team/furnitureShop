import { cleanup, render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CustomSelect } from '@/components/CustomSelect';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function setup() {
  const onChange = vi.fn();
  render(
    <>
      <button>Before</button>
      <CustomSelect
        ariaLabel="Role"
        value="user"
        options={[
          { value: 'user', label: 'Customer' },
          { value: 'manager', label: 'Manager' },
          { value: 'warehouse', label: 'Warehouse' },
        ]}
        onChange={onChange}
      />
      <button>After</button>
    </>,
  );
  return {
    user: userEvent.setup(),
    trigger: screen.getByRole('combobox'),
    onChange,
  };
}

it.each([false, true])(
  'closes on Tab (shift=%s) without changing focus order or value',
  async (shift) => {
    const { user, trigger, onChange } = setup();
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeTruthy();
    await user.keyboard('{ArrowDown}');
    await user.tab({ shift });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: shift ? 'Before' : 'After' }),
    );
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  },
);

it('closes when focus moves outside without a pointer event', async () => {
  const { user, trigger } = setup();
  await user.click(trigger);
  act(() => screen.getByRole('button', { name: 'After' }).focus());
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('preserves arrow navigation, Home/End, selection, Escape and outside clicks', async () => {
  const { user, trigger, onChange } = setup();
  await user.tab();
  await user.tab();
  await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
  expect(onChange).toHaveBeenLastCalledWith('manager');
  expect(document.activeElement).toBe(trigger);
  await user.keyboard('{ArrowUp}{End}{ArrowUp}{Home}{ }');
  expect(onChange).toHaveBeenLastCalledWith('user');
  await user.click(trigger);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  await user.click(trigger);
  await user.click(screen.getByRole('option', { name: 'Warehouse' }));
  expect(onChange).toHaveBeenLastCalledWith('warehouse');
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'After' }));
  expect(screen.queryByRole('listbox')).toBeNull();
});
