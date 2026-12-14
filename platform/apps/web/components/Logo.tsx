import Link from 'next/link';

/** Brand mark from brand/logo: light mark by default, the on-dark mark when the system is in dark mode. */
export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="logo" aria-label="E-Doctour home">
      <picture>
        <source srcSet="/brand/mark-on-dark.svg" media="(prefers-color-scheme: dark)" />
        <img src="/brand/mark.svg" alt="" width={32} height={32} />
      </picture>
      <span>E-Doctour</span>
    </Link>
  );
}
