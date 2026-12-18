import { useCallback, useEffect, useRef } from "react";
import type { MouseEvent } from "react";

export type CategoryNavItem = {
  id: string;
  label: string;
  previewImages: string[];
};

type Props = {
  categories: CategoryNavItem[];
};

const warmedImages = new Set<string>();

function warmCategoryImages(urls: string[]) {
  for (const url of urls) {
    if (warmedImages.has(url)) continue;
    warmedImages.add(url);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function CategoryNav({ categories }: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const activeIdRef = useRef<string | null>(categories[0]?.id ?? null);
  const clickLockUntilRef = useRef<number>(0);

  const centerPill = useCallback((id: string, instant = false) => {
    const scroller = scrollerRef.current;
    const link = linkRefs.current.get(id);
    if (!scroller || !link) return;

    const maxScrollLeft = scroller.scrollWidth - scroller.clientWidth;
    if (maxScrollLeft <= 0) return;

    const targetLeft =
      link.offsetLeft - (scroller.clientWidth - link.offsetWidth) / 2;
    const clampedLeft = Math.max(0, Math.min(maxScrollLeft, targetLeft));

    scroller.scrollTo({
      left: clampedLeft,
      behavior: instant || prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  // Keep --category-bar-height synced with the actual rendered height (safe-area, font scaling)
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    const updateHeight = () => {
      const height = Math.ceil(bar.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty(
          "--category-bar-height",
          `${height}px`,
        );
      }
    };

    updateHeight();

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(bar);
      return () => ro.disconnect();
    }

    window.addEventListener("resize", updateHeight, { passive: true });
    return () => window.removeEventListener("resize", updateHeight);
  }, []);

  // Scrollability fade hints fallback for browsers without scroll-driven animations
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    if (
      typeof CSS !== "undefined" &&
      CSS.supports("animation-timeline", "scroll()")
    ) {
      return;
    }

    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (target === first) {
            scroller.classList.toggle("more-start", intersectionRatio < 1);
          }
          if (target === last) {
            scroller.classList.toggle("more-end", intersectionRatio < 1);
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: "1px" },
    );

    observer.observe(first);
    observer.observe(last);

    return () => {
      observer.disconnect();
      scroller.classList.remove("more-start", "more-end");
    };
  }, [categories]);

  // Scrollspy: native scroll-target-group (:target-current) + IntersectionObserver fallback
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || categories.length === 0) return;

    const supportsScrollTargetGroup =
      typeof CSS !== "undefined" &&
      CSS.supports("scroll-target-group: auto");

    if (supportsScrollTargetGroup) {
      let rafId = 0;

      const syncNativeActive = (instant = false) => {
        const currentLink = scroller.querySelector<HTMLAnchorElement>(
          "a:target-current",
        );
        const fallbackFirst = linkRefs.current.get(categories[0].id) ?? null;
        const activeLink = currentLink ?? fallbackFirst;

        for (const [id, link] of linkRefs.current.entries()) {
          const isCurrent = link === activeLink;
          link.setAttribute("aria-current", isCurrent ? "true" : "false");
          if (isCurrent && activeIdRef.current !== id) {
            activeIdRef.current = id;
            centerPill(id, instant);
          }
        }
      };

      const onScroll = () => {
        if (Date.now() < clickLockUntilRef.current) return;
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          syncNativeActive(false);
        });
      };

      const onScrollEnd = () => {
        clickLockUntilRef.current = 0;
        syncNativeActive(false);
      };

      const initRaf = window.requestAnimationFrame(() => syncNativeActive(true));
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("scrollend", onScrollEnd);

      return () => {
        window.cancelAnimationFrame(initRaf);
        if (rafId) window.cancelAnimationFrame(rafId);
        window.removeEventListener("scroll", onScroll);
        document.removeEventListener("scrollend", onScrollEnd);
      };
    }

    // Fallback for Safari, Firefox, and browsers without scroll-target-group
    const sections = categories
      .map((c) => document.getElementById(c.id))
      .filter((el): el is HTMLElement => el !== null);

    if (sections.length === 0) return;

    const setFallbackActive = (nextId: string, instant = false) => {
      const changed = activeIdRef.current !== nextId;
      activeIdRef.current = nextId;

      for (const [id, link] of linkRefs.current.entries()) {
        const isCurrent = id === nextId;
        link.classList.toggle("target-current", isCurrent);
        link.setAttribute("aria-current", isCurrent ? "true" : "false");
      }

      if (changed) {
        centerPill(nextId, instant);
      }
    };

    const pickActiveSectionFromScroll = (): string => {
      const scrollY = window.scrollY;
      if (scrollY <= 24) return categories[0].id;

      const nearBottom =
        window.innerHeight + scrollY >=
        document.documentElement.scrollHeight - 8;
      if (nearBottom) return categories[categories.length - 1].id;

      const barHeight = barRef.current?.getBoundingClientRect().height ?? 60;
      const anchorOffset = barHeight + 28;

      let activeId = categories[0].id;
      for (const section of sections) {
        const top = section.getBoundingClientRect().top;
        if (top <= anchorOffset) {
          activeId = section.id;
        } else {
          break;
        }
      }
      return activeId;
    };

    let rafId = 0;
    const syncFromScroll = () => {
      if (Date.now() < clickLockUntilRef.current) return;
      setFallbackActive(pickActiveSectionFromScroll(), false);
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncFromScroll();
      });
    };

    const onScrollEnd = () => {
      clickLockUntilRef.current = 0;
      syncFromScroll();
    };

    const observer = new IntersectionObserver(
      () => {
        syncFromScroll();
      },
      { rootMargin: "-15% 0px -70% 0px", threshold: 0 },
    );

    sections.forEach((section) => observer.observe(section));
    setFallbackActive(pickActiveSectionFromScroll(), true);

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scrollend", onScrollEnd);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scrollend", onScrollEnd);
    };
  }, [categories, centerPill]);

  const handleCategoryClick = (
    event: MouseEvent<HTMLAnchorElement>,
    category: CategoryNavItem,
  ) => {
    const target = document.getElementById(category.id);
    if (!target) return;

    event.preventDefault();

    // Pre-warm the top images of the destination category while scrolling there
    warmCategoryImages(category.previewImages);

    const supportsScrollTargetGroup =
      typeof CSS !== "undefined" &&
      CSS.supports("scroll-target-group: auto");

    clickLockUntilRef.current = Date.now() + 900;
    activeIdRef.current = category.id;

    if (!supportsScrollTargetGroup) {
      for (const [id, link] of linkRefs.current.entries()) {
        const isCurrent = id === category.id;
        link.classList.toggle("target-current", isCurrent);
        link.setAttribute("aria-current", isCurrent ? "true" : "false");
      }
    }

    centerPill(category.id, false);

    target.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });

    // Move focus for keyboard and screen-reader users without causing extra jump
    target.focus({ preventScroll: true });

    if (window.location.hash !== `#${category.id}`) {
      window.history.replaceState(null, "", `#${category.id}`);
    }
  };

  return (
    <div
      ref={barRef}
      className="category-bar sticky top-0 z-30 w-full border-b border-neutral-200/80 bg-white/85 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-md dark:border-neutral-800/80 dark:bg-neutral-900/85"
    >
      <div className="mx-auto w-full max-w-2xl">
        <nav
          ref={scrollerRef}
          aria-label="Menü kategorileri"
          className="category-nav-scroller no-scrollbar flex items-center gap-2 overflow-x-auto px-3 py-0.5 sm:px-4"
        >
          {categories.map((category, index) => (
            <a
              key={category.id}
              ref={(el) => {
                if (el) {
                  linkRefs.current.set(category.id, el);
                } else {
                  linkRefs.current.delete(category.id);
                }
              }}
              href={`#${category.id}`}
              aria-current={index === 0 ? "true" : "false"}
              onClick={(e) => handleCategoryClick(e, category)}
              className="category-nav-link first:ms-auto last:me-auto inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-neutral-200/90 bg-neutral-100/90 px-3.5 text-sm font-semibold text-neutral-700 transition-[background-color,color,border-color,box-shadow,transform] duration-150 hover:bg-neutral-200/80 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 dark:border-neutral-700/80 dark:bg-neutral-800/90 dark:text-neutral-200 dark:hover:bg-neutral-700/90 dark:focus-visible:outline-white"
            >
              {category.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
