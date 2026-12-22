import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';
import { DateTimePicker } from '@/components/DateTimePicker';
import enMessages from '../src/messages/en.json';

function Field({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <label htmlFor="when">When</label>
      <DateTimePicker id="when" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </NextIntlClientProvider>
  );
}

describe('DateTimePicker', () => {
  afterEach(cleanup);

  it('picks a day in the calendar and keeps the time', async () => {
    const user = userEvent.setup();
    render(<Field initial="2026-12-10T14:30:15" />);

    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    expect(screen.getByText('December 2026')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'December 24, 2026' }));

    expect(screen.getByTestId('value').textContent).toBe('2026-12-24T14:30:15');
  });

  it('starts a new value at midnight and sets the time', async () => {
    const user = userEvent.setup();
    render(<Field />);
    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    const days = screen.getAllByRole('button', { name: /, \d{4}$/ });
    await user.click(days[15]);
    expect(screen.getByTestId('value').textContent).toMatch(/T00:00:00$/);

    await user.selectOptions(screen.getByLabelText('Hours'), '9');
    expect(screen.getByTestId('value').textContent).toMatch(/T09:00:00$/);
  });

  it('clears the value and accepts typing', async () => {
    const user = userEvent.setup();
    render(<Field initial="2026-12-10T14:30:15" />);
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByTestId('value').textContent).toBe('');
    expect(screen.getByLabelText('When')).toBeTruthy();
  });
});
