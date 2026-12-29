import { useState, type ComponentPropsWithRef } from 'react';
import { Field } from './Field';
import { formatDay } from '../lib/format';

interface DateFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'defaultValue'> {
  label: string;
  defaultValue?: string;
}

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * A date input with the chosen day written out in Hebrew under it ("יום שני, 11 בינואר 2027"):
 * phones draw the native picker in the device's language, which may not be Hebrew.
 */
export function DateField({ defaultValue = '', onChange, ...input }: DateFieldProps) {
  const [value, setValue] = useState(defaultValue);
  return (
    <Field
      {...input}
      type="date"
      defaultValue={defaultValue}
      onChange={(event) => {
        setValue(event.target.value);
        onChange?.(event);
      }}
      hint={isDay(value) ? formatDay(value) : undefined}
    />
  );
}
