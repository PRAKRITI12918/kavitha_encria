// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import TiptapEditor from './TiptapEditor.jsx';

afterEach(() => {
  cleanup();
});

describe('TiptapEditor container focus & overflow classes', () => {
  it('renders brand-red focus-within ring and min-w-0 overflow protection on editor wrapper', () => {
    const { container } = render(<TiptapEditor />);
    const wrapper = container.firstChild;

    expect(wrapper.className).toContain('min-w-0');
    expect(wrapper.className).toContain('focus-within:border-[#BD0000]');
    expect(wrapper.className).toContain('focus-within:ring-2');
    expect(wrapper.className).toContain('focus-within:ring-[#BD0000]/15');
  });
});
