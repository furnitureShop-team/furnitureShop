import { cleanup, render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CustomSelect } from '@/components/CustomSelect';
import { useState } from 'react';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function setup() {
  const onChange = vi.fn();

  function ControlledSelect() {
    const [value, setValue] = useState('user');

    return (
      <>
        <button>Before</button>
        <CustomSelect
          ariaLabel="Role"
          value={value}
          options={[
            { value: 'user', label: 'Customer' },
            { value: 'manager', label: 'Manager' },
            { value: 'warehouse', label: 'Warehouse' },
          ]}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
        />
        <button>After</button>
      </>
    );
  }

  render(<ControlledSelect />);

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

it('supports an associated label, aria-labelledby and a placeholder', () => {
  render(
    <>
      <label id="category-label" htmlFor="category-select">
        Category
      </label>
      <CustomSelect
        id="category-select"
        ariaLabelledBy="category-label"
        value=""
        options={[{ value: 'chair', label: 'Chair' }]}
        placeholder="Choose a category"
        onChange={vi.fn()}
      />
    </>,
  );

  const trigger = screen.getByRole('combobox', { name: 'Category' });

  expect(screen.getByLabelText('Category')).toBe(trigger);
  expect(trigger.textContent ?? '').toContain('Choose a category');
});

it('prevents selecting disabled options and skips them with the keyboard', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();

  render(
    <CustomSelect
      ariaLabel="Platform"
      value="first"
      options={[
        { value: 'first', label: 'First' },
        { value: 'disabled', label: 'Unavailable', disabled: true },
        { value: 'last', label: 'Last' },
      ]}
      onChange={onChange}
    />,
  );

  const trigger = screen.getByRole('combobox', { name: 'Platform' });

  await user.click(trigger);
  await user.click(screen.getByRole('option', { name: 'Unavailable' }));

  expect(onChange).not.toHaveBeenCalled();

  await user.keyboard('{ArrowDown}{Enter}');

  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith('last');
});
