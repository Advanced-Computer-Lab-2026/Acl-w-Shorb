// The top of a list page, as on Course offerings: serif title on the left, the page's actions on the right.
export default function PageHeader({ title, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-serif text-4xl font-semibold leading-tight text-ink">{title}</h1>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
