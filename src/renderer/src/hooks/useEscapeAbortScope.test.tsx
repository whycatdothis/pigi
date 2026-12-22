// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import '../testing/jsdomSetup';
import { useEscapeAbortScope } from './useEscapeAbortScope';

function Scope({
  sessionPath,
  active = true,
  busy = true,
  onAbort,
}: {
  sessionPath: string;
  active?: boolean;
  busy?: boolean;
  onAbort: () => void;
}): React.JSX.Element {
  useEscapeAbortScope({ sessionPath, active, busy, onAbort });
  return <input aria-label={sessionPath} data-escape-abort-scope={sessionPath} />;
}

afterEach(cleanup);

describe('useEscapeAbortScope', () => {
  it('aborts only the session whose scope holds focus', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { getByLabelText } = render(
      <>
        <Scope sessionPath="/sessions/first.jsonl" onAbort={first} />
        <Scope sessionPath="/sessions/second.jsonl" onAbort={second} />
      </>,
    );
    const firstInput = getByLabelText('/sessions/first.jsonl');
    firstInput.focus();
    fireEvent.keyDown(firstInput, { key: 'Escape' });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();

    const secondInput = getByLabelText('/sessions/second.jsonl');
    secondInput.focus();
    fireEvent.keyDown(secondInput, { key: 'Escape' });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('does nothing when its scope is inactive or not busy', () => {
    const aborts = vi.fn();
    const { getByLabelText, rerender } = render(
      <Scope sessionPath="/sessions/first.jsonl" active={false} onAbort={aborts} />,
    );
    const input = getByLabelText('/sessions/first.jsonl');
    input.focus();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(aborts).not.toHaveBeenCalled();

    rerender(<Scope sessionPath="/sessions/first.jsonl" busy={false} onAbort={aborts} />);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(aborts).not.toHaveBeenCalled();
  });
});
