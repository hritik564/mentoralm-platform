import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductButton } from '../src/components/ui/ProductButton';

describe('shared product button', () => {
  it('renders a keyboard-focusable primary button with the standard size', () => {
    const html = renderToStaticMarkup(
      createElement(ProductButton, { size: 'large' }, 'Save changes'),
    );
    assert.match(
      html,
      /class="product-button product-button--primary product-button--large"/,
    );
    assert.match(html, /type="button"/);
    assert.match(html, />Save changes</);
  });

  it('preserves accessible loading and disabled states', () => {
    const html = renderToStaticMarkup(
      createElement(
        ProductButton,
        { loading: true, variant: 'danger', size: 'small' },
        'Delete item',
      ),
    );
    assert.match(html, /aria-busy="true"/);
    assert.match(html, /disabled=""/);
    assert.match(html, /product-button__spinner/);
    assert.match(html, /product-button--danger/);
  });

  it('requires and renders a label for an icon-only control', () => {
    const html = renderToStaticMarkup(
      createElement(
        ProductButton,
        {
          iconOnly: true,
          'aria-label': 'Open profile menu',
          variant: 'outline',
        },
        '⋯',
      ),
    );
    assert.match(html, /aria-label="Open profile menu"/);
    assert.match(html, /product-button--icon-only/);
  });

  it('renders navigation actions as links with the same shared classes', () => {
    const html = renderToStaticMarkup(
      createElement(
        ProductButton,
        { href: '/learn/courses', variant: 'secondary' },
        'Courses',
      ),
    );
    assert.match(html, /href="\/learn\/courses"/);
    assert.match(html, /product-button--secondary/);
  });

  it('exposes all shared variants and sizes through the same API', () => {
    for (const variant of [
      'primary',
      'secondary',
      'outline',
      'danger',
    ] as const) {
      for (const size of ['small', 'medium', 'large'] as const) {
        const html = renderToStaticMarkup(
          createElement(ProductButton, { variant, size }, 'Continue'),
        );
        assert.match(html, new RegExp(`product-button--${variant}`));
        assert.match(html, new RegExp(`product-button--${size}`));
      }
    }
  });

  it('prevents a loading link from navigating while it is busy', () => {
    const html = renderToStaticMarkup(
      createElement(
        ProductButton,
        { href: '/learn', loading: true },
        'Loading',
      ),
    );
    assert.match(html, /aria-busy="true"/);
    assert.match(html, /aria-disabled="true"/);
    assert.match(html, /tabindex="-1"/);
  });
});
