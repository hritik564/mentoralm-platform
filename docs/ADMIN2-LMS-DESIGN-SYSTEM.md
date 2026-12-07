# Admin 2.0 and Web LMS design system

The Admin and Web LMS share scoped foundations from `src/styles/product-system.css`. Existing domain-specific layout and interaction styles remain in their current stylesheets; this shared layer standardizes the visual language without changing authorization, routes, data, or LMS behavior.

## Foundations

- Font: the existing `--font-body` when available, then a system sans-serif stack.
- Body: 16px with 1.5 line-height. Page headings use a responsive 28–32px scale; section headings are 20–22px; card headings are 20px; ordinary navigation and supporting copy are at least 14–15px.
- Surfaces: 20px card radius, 14px control radius, a light border and restrained theme-aware shadow.
- Color: MentoraLM blue/cyan primary identity with restrained gold and coral icon/status accents. Theme colors are scoped under each surface's light/dark attribute.
- Focus: a visible 3px cyan/blue outline with offset. Reduced-motion preferences remove button transitions.

## Shared button

Use `ProductButton` from `src/components/ui/ProductButton.tsx` for new and touched Admin/LMS actions. It supports native buttons and Next links through one API:

```tsx
<ProductButton variant="primary" size="medium" onClick={save}>
  Save changes
</ProductButton>
```

Variants: `primary` (blue-to-cyan, white text), `secondary` (soft blue surface), `outline` (transparent with subtle border), and `danger` (coral/red). Sizes are `small`, `medium`, and `large`. Supply `iconOnly` with an `aria-label` for an icon-only control. `loading` exposes `aria-busy`; native buttons become disabled and loading/disabled links cannot navigate. The component defaults native buttons to `type="button"`; use `type="submit"` explicitly for form submission. Start/end icons are aligned in a shared inline-flex slot.

Existing untouched controls retain compatibility styles so their current handlers and form behavior stay intact. As surfaces are refined, migrate them to `ProductButton` rather than creating component-specific button CSS.

## Shared card and icon primitives

- `ProductCardHeading` standardizes card title, optional description, icon and action slots.
- `ProductIconTile` provides small/medium/large blue, cyan, gold and coral icon containers. Its content is decorative and hidden from assistive technology; a meaningful control still needs its own accessible name.
- Existing LMS status badges and progress controls keep their semantic/status logic and use shared surface, typography and spacing tokens.

## Scope

This layer is shared by Admin and Web LMS. ProductButton is the reusable button for new and touched controls; existing Admin controls retain a compatibility adapter that uses the same product tokens until each interaction is next revised. Checkpoint D applies the typography, surface, control, spacing and responsive tokens across the existing Admin workspaces without changing their domain behavior or permissions. Checkpoint C covers the Web LMS Session Player. The separate Mobile LMS redesign remains out of scope.
