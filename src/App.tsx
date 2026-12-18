import { useEffect } from "react";
import "./index.css";
import { menuData, type Item } from "./menu";
import { IMAGE_DIMENSIONS } from "virtual:image-dimensions";
import { slugifyCategory } from "./utils/slugify";
import CategoryNav from "./components/CategoryNav";
import CategoryHeader from "./components/CategoryHeader";
import BackToTop from "./components/BackToTop";

const formatPrice = (n: number) =>
  `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}₺`;

const categories = menuData.categories.map((category) => {
  const slugId = slugifyCategory(category.category);
  return {
    ...category,
    slugId,
    previewImages: category.items
      .filter((item): item is Item & { image: string } => Boolean(item.image))
      .slice(0, 3)
      .map((item) => `${import.meta.env.BASE_URL}images/${item.image}`),
  };
});

const navCategories = categories.map(({ slugId, category, previewImages }) => ({
  id: slugId,
  label: category,
  previewImages,
}));

export default function App() {
  useEffect(() => {
    if (menuData.restaurantName) {
      document.title = `${menuData.restaurantName} QR Menü`;
    }
  }, []);

  return (
    <div className="min-h-dvh w-full bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      {/* Header */}
      <header className="mx-auto w-full max-w-xl px-4 py-5 text-center">
        <h1 className="font-extrabold text-neutral-900 dark:text-white">
          {menuData.restaurantName || "TEMPLATE"}
        </h1>
        {menuData.subtitle && (
          <p className="text-xl opacity-70">{menuData.subtitle}</p>
        )}
        {menuData.tagline && (
          <p className="mt-4 text-sm opacity-70">{menuData.tagline}</p>
        )}
      </header>

      {/* Sticky Horizontal Category Bar */}
      <CategoryNav categories={navCategories} />

      {/* Menu */}
      <div className="app-container mx-auto w-full max-w-xl pt-4">
        <main>
          {categories.map((category, categoryIndex) => {
            const headingId = `${category.slugId}-heading`;
            return (
              <section
                key={category.id ?? category.category}
                id={category.slugId}
                tabIndex={-1}
                aria-labelledby={headingId}
                className="mb-10 focus:outline-none"
              >
                <CategoryHeader id={headingId} title={category.category} />

                {/* Items */}
                <div className="space-y-4 p-3">
                  {category.items.map((item, itemIndex) => {
                    const dims = item.image
                      ? IMAGE_DIMENSIONS[item.image]
                      : undefined;
                    const isLcp = categoryIndex === 0 && itemIndex === 0;
                    const isAboveFold = categoryIndex === 0 && itemIndex <= 1;

                    return (
                      <article
                        key={item.id ?? item.name}
                        className="overflow-hidden rounded-2xl bg-white shadow-[0px_0px_6px_1px_rgba(0,0,0,0.2)] dark:bg-neutral-800/50 dark:shadow-[0px_0px_6px_1px_rgba(255,255,255,0.3)]"
                        aria-label={item.name}
                      >
                        {item.image && (
                          <img
                            src={`${import.meta.env.BASE_URL}images/${item.image}`}
                            alt={item.name}
                            width={dims?.width}
                            height={dims?.height}
                            loading={isAboveFold ? "eager" : "lazy"}
                            decoding={isLcp ? "sync" : "async"}
                            fetchPriority={isLcp ? "high" : undefined}
                            className={
                              dims
                                ? "block h-auto w-full bg-neutral-200/70 object-cover dark:bg-neutral-800"
                                : "block aspect-4/3 w-full bg-neutral-200/70 object-cover dark:bg-neutral-800"
                            }
                          />
                        )}

                        <div className="p-4">
                          <div className="mb-3 text-xl leading-tight font-semibold wrap-break-word">
                            {item.name}
                          </div>

                          <div className="space-y-2">
                            {item.sizes.map((s) => (
                              <div
                                key={s.size}
                                className="price-row flex items-center justify-between rounded-xl bg-neutral-100 px-2 py-2 text-base dark:bg-neutral-700/50"
                              >
                                <span className="text-neutral-700 dark:text-white">
                                  {s.size}
                                </span>
                                <span className="font-semibold tabular-nums">
                                  {formatPrice(s.price)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </main>

        <footer className="pb-20 text-center text-lg text-black dark:text-white">
          Afiyet olsun 🍽️
        </footer>

        {/* Back to top button */}
        <BackToTop />
      </div>
    </div>
  );
}
