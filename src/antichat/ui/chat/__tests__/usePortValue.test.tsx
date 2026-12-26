import '../../../testing/setup';

import React from 'react';
import {Text} from 'react-native';
import {act, render, screen} from '@testing-library/react-native';

import {usePortValue} from '../usePortValue';

/** Like the model engine: `subscribe` is a method, not a bound function. */
class Port {
  private readonly listeners = new Set<() => void>();
  value = 'one';

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  set(value: string): void {
    this.value = value;
    this.listeners.forEach(listener => listener());
  }

  get size(): number {
    return this.listeners.size;
  }
}

const Value = ({port}: {port: Port}) => (
  <Text testID="value">{usePortValue(port, p => p.value)}</Text>
);

it('follows a port whose subscribe needs its owner', () => {
  const port = new Port();
  render(<Value port={port} />);
  expect(screen.getByTestId('value')).toHaveTextContent('one');
  act(() => port.set('two'));
  expect(screen.getByTestId('value')).toHaveTextContent('two');
  screen.unmount();
  expect(port.size).toBe(0);
});
