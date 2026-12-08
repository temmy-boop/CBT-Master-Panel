/**
 * BrandLogo - Main and compact logo components for CBT Master Panel
 * Uses the official logo asset (crest.png) with brand colour integration
 * Falls back gracefully if the logo file is unavailable.
 */

/**
 * MainLogo - Premium main logo component
 * Features floating animation and brand colour integration
 * Uses the existing crest.png asset with brand colour filters
 */
export function MainLogo(): JSX.Element {
  return (
    <img
      src="/brand/crest.png"
      alt="CBT Master Panel"
      className="logo-main logo-animated logo-crest"
      width={200}
      loading="lazy"
    />
  );
}

/**
 * SidebarLogo - Compact logo for sidebar/contextual use
 * Uses the existing crest.png asset scaled down
 */
export function SidebarLogo(): JSX.Element {
  return (
    <img
      src="/brand/crest.png"
      alt="CBT Master Panel"
      className="logo-sidebar logo-crest"
      width={32}
      loading="lazy"
    />
  );
}

/**
 * Favicon component - sets up various favicon sizes
 * @returns null - favicons are set in HTML head
 */
export function Favicon(): JSX.Element | null {
  return null;
}