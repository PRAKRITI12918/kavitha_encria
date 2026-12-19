export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="rounded-xl border border-dashed border-[#D4D4D8] bg-[#FFFFFF] px-6 py-14 text-center shadow-[0_1px_2px_rgba(10,10,10,0.03)]">
      {Icon && (
        <div className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A]">
          <Icon className="h-5 w-5" strokeWidth={1.65} />
          <span
            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#FFFFFF] bg-[#BD0000]"
            aria-hidden="true"
          />
        </div>
      )}
      <h2 className="mt-4 font-serif text-lg font-semibold text-[#0A0A0A]">{title}</h2>
      {description && (
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#4A4A4F]">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
