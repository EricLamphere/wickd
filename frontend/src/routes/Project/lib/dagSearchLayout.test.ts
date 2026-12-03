import { describe, expect, it } from 'vitest';
import { barSizes } from './dagSearchLayout';

describe('barSizes', () => {
  it('expands the focused bar and collapses the other, whatever they hold', () => {
    expect(barSizes({ focused: 'selector', selector: '', search: 'x' })).toEqual({ selector: 'full', search: 'mini' });
    expect(barSizes({ focused: 'search', selector: 'a', search: 'b' })).toEqual({ selector: 'mini', search: 'full' });
  });
  it('shares the width when both or neither are filled', () => {
    expect(barSizes({ focused: null, selector: '', search: '' })).toEqual({ selector: 'half', search: 'half' });
    expect(barSizes({ focused: null, selector: 'a', search: 'b' })).toEqual({ selector: 'half', search: 'half' });
  });
  it('keeps a lone filled bar wide after blur', () => {
    expect(barSizes({ focused: null, selector: '+x', search: ' ' })).toEqual({ selector: 'full', search: 'mini' });
    expect(barSizes({ focused: null, selector: '', search: 'cust' })).toEqual({ selector: 'mini', search: 'full' });
  });
});
