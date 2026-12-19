import { Check } from 'lucide-react';
import { toCategoryKey } from '../utils/thoughtFormatters.js';

export default function ThoughtFilters({
  categories,
  totalCount,
  activeCategory,
  onSelectCategory,
  filterButtonRefs,
}) {
  const isAllActive = !activeCategory;
  const activeKey = toCategoryKey(activeCategory);

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Filter thoughts by category"
    >
      <button
        ref={(el) => {
          if (filterButtonRefs?.current) {
            filterButtonRefs.current.__ALL__ = el;
          }
        }}
        type="button"
        aria-pressed={isAllActive}
        onClick={() => onSelectCategory(null)}
        className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-all duration-150 ${
          isAllActive
            ? 'border-[#BD0000] bg-[#FEF2F2] font-semibold text-[#BD0000]'
            : 'border-[#E5E5E5] bg-[#FFFFFF] font-medium text-[#0A0A0A] hover:border-[#D4D4D8] hover:bg-[#FAFAFA]'
        }`}
      >
        {isAllActive && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span className="min-w-0 truncate">All ({totalCount})</span>
      </button>

      {categories.map((item) => {
        const isActive = !isAllActive && activeKey === toCategoryKey(item.category);
        return (
          <button
            key={item.category}
            ref={(el) => {
              if (filterButtonRefs?.current) {
                filterButtonRefs.current[item.category] = el;
              }
            }}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectCategory(item.category)}
            className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-all duration-150 ${
              isActive
                ? 'border-[#BD0000] bg-[#FEF2F2] font-semibold text-[#BD0000]'
                : 'border-[#E5E5E5] bg-[#FFFFFF] font-medium text-[#0A0A0A] hover:border-[#D4D4D8] hover:bg-[#FAFAFA]'
            }`}
          >
            {isActive && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span className="min-w-0 truncate">
              {item.category} ({item.count})
            </span>
          </button>
        );
      })}
    </div>
  );
}
