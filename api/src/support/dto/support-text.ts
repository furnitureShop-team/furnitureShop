import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export const SUPPORT_MESSAGE_MAX_LENGTH = 2000;

// Messages may contain tabs and line breaks; names are a single line.
// oxlint-disable-next-line no-control-regex -- rejecting control characters
const MULTI_LINE_TEXT = /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/u;
// oxlint-disable-next-line no-control-regex -- rejecting control characters
const SINGLE_LINE_TEXT = /^[^\u0000-\u001F\u007F]*$/u;

/** Trimmed text of min..max characters without control characters. */
export function SupportText(
  min: number,
  max: number,
  options: { singleLine?: boolean } = {},
) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(min, max),
    Matches(options.singleLine ? SINGLE_LINE_TEXT : MULTI_LINE_TEXT, {
      message: 'Text contains unsupported characters',
    }),
  );
}
