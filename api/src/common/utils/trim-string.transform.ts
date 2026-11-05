import type { TransformFnParams } from 'class-transformer';

export const trimString = ({ value }: TransformFnParams) =>
  typeof value === 'string' ? value.trim() : value;
