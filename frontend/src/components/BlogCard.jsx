import { Link } from 'react-router';
import { Trash2 } from 'lucide-react';
import { collapseExcerpt, formatRelativeDate, formatWordCount } from '../utils/blogFormatters.js';

const STATUS_BADGE_MAP = {
  DRAFT: {
    label: 'Draft',
    className: 'border-[#E5E5E5] bg-[#FAFAFA] text-[#4A4A4F]',
  },
  PUBLISHED: {
    label: 'Published',
    className: 'border-[#BD0000]/25 bg-[#FEF2F2] text-[#BD0000]',
  },
  ARCHIVED: {
    label: 'Archived',
    className: 'border-[#E5E5E5] bg-[#F4F4F5] text-[#71717A]',
  },
};

export default function BlogCard({ blog, onRequestDelete, deleting = false }) {
  const displayTitle = blog.title?.trim() || 'Untitled';
  const excerpt = collapseExcerpt(blog.excerpt);
  const badge = STATUS_BADGE_MAP[blog.status] || STATUS_BADGE_MAP.DRAFT;
  const { relative, full, iso } = formatRelativeDate(blog.updatedAt);

  return (
    <article className="kavitha-card group relative flex flex-col justify-between rounded-xl p-5 transition-all duration-150 hover:border-[#D4D4D8] hover:shadow-[0_4px_14px_-4px_rgba(10,10,10,0.08)] focus-within:ring-2 focus-within:ring-[#BD0000] focus-within:ring-offset-2 focus-within:ring-offset-[#FAFAFA]">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
          >
            {badge.label}
          </span>

          <button
            type="button"
            disabled={deleting}
            onClick={() => onRequestDelete(blog)}
            aria-label={`Delete ${displayTitle}`}
            title={`Delete ${displayTitle}`}
            className="relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4A4A4F] transition-colors hover:bg-[#FEF2F2] hover:text-[#BD0000] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <h2 className="mt-3 font-serif text-lg font-semibold leading-snug text-[#0A0A0A] transition-colors group-hover:text-[#BD0000]">
          <Link
            to={`/blogs/${blog.id}`}
            className="line-clamp-2 break-words after:absolute after:inset-0 after:z-0 focus:outline-none"
          >
            {displayTitle}
          </Link>
        </h2>

        <p className="mt-2.5 line-clamp-3 break-words text-sm leading-relaxed text-[#4A4A4F]">
          {excerpt || 'No body text yet.'}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#E5E5E5] pt-3 text-xs text-[#71717A]">
        <span>{formatWordCount(blog.wordCount)}</span>
        <time dateTime={iso} title={full || undefined}>
          {relative}
        </time>
      </div>
    </article>
  );
}
