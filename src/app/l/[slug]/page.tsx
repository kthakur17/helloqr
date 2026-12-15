import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { BrandChip } from "@/components/BrandIcon";
import { LogoMark } from "@/components/Logo";
import { accentStyle } from "@/components/profile/ProfileView";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LINK_PAGES } from "@/content/linkPages";
import { displayValue, hrefFor, linkTitle } from "@/lib/links";

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(LINK_PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/l/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = LINK_PAGES[slug];
  if (!page) {
    return { title: "Not found", robots: { index: false } };
  }
  return {
    title: page.title,
    description: page.subtitle,
    alternates: { canonical: `/l/${slug}` },
    openGraph: {
      title: `${page.title} · HelloQR`,
      description: page.subtitle,
      url: `/l/${slug}`,
      ...(page.logo ? { images: [{ url: page.logo, width: 400, height: 400, alt: `${page.title} logo` }] } : {}),
    },
  };
}

/** A curated page: the same card as a profile, with its links grouped under section headings. */
export default async function LinkPageRoute({ params }: PageProps<"/l/[slug]">) {
  const { slug } = await params;
  const page = LINK_PAGES[slug];
  if (!page) {
    notFound();
  }
  return (
    <main className="min-h-dvh px-3 py-4 sm:px-6 sm:py-10">
      <article className="@container mx-auto w-full max-w-xl" style={accentStyle(page.accent)}>
        <div className="overflow-hidden rounded-[1.75rem] bg-surface shadow-[var(--tile-shadow)]">
          <div
            aria-hidden="true"
            className="h-28 @md:h-36"
            style={{
              background:
                "radial-gradient(120% 140% at 100% 0%, rgb(255 255 255 / 0.28), transparent 55%), linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 62%, #12121f))",
            }}
          />
          <header className="px-6 pb-6 @md:px-9">
            {page.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed
              <img
                src={page.logo}
                alt={`${page.title} logo`}
                className="relative -mt-14 block size-28 rounded-full border-[5px] border-surface bg-white object-cover @md:-mt-16 @md:size-32"
              />
            ) : (
              <Avatar name={page.title} accent={page.accent} className="relative -mt-14 size-28 border-[5px] border-surface text-3xl @md:-mt-16 @md:size-32" />
            )}
            <h1 className="mt-4 text-[1.85rem] leading-tight font-extrabold tracking-[-0.03em] text-ink @md:text-[2.1rem]">{page.title}</h1>
            <p className="mt-1.5 text-[0.98rem] text-balance text-muted">{page.subtitle}</p>
          </header>

          {page.sections.map((section) => (
            <section key={section.title} className="border-t border-line-soft pt-4 pb-2" aria-labelledby={`s-${section.title}`}>
              <h2
                id={`s-${section.title}`}
                className={page.sections.length > 1 ? "px-6 text-xs font-bold tracking-[0.12em] text-muted uppercase @md:px-9" : "sr-only"}
              >
                {section.title}
              </h2>
              <ul className="mt-1">
                {section.links.map((item) => {
                  const href = hrefFor(item);
                  if (!href) {
                    return null;
                  }
                  return (
                    <li key={item.id}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group mx-2 flex items-center gap-4 rounded-2xl px-4 py-3 transition-colors hover:bg-surface-2 @md:mx-3 @md:px-6"
                      >
                        <BrandChip type={item.type} tone="brand" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{linkTitle(item)}</span>
                          <span className="block truncate text-sm text-muted">{displayValue(item)}</span>
                        </span>
                        <svg
                          viewBox="0 0 24 24"
                          className="size-5 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-ink"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden="true"
                        >
                          <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <footer className="flex justify-center pt-5 pb-1">
          <span className="flex items-center gap-4 text-xs text-faint">
            <Link href="/" className="-my-2.5 inline-flex items-center gap-1.5 py-2.5 transition-colors hover:text-ink">
              <LogoMark size={14} /> Create your own on HelloQR
            </Link>
            <ThemeToggle className="-my-2" />
          </span>
        </footer>
      </article>
    </main>
  );
}
