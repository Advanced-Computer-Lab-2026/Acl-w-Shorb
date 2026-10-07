// Shown when there is nothing to list, or a page can't load (e.g. course not found).
// Pass an `action` (a button or BackLink) so the user always has a way forward or back.
export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl py-12 px-6 text-center">
      {Icon && (
        <div className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center">
          <Icon className="w-7 h-7 text-indigo-600" />
        </div>
      )}
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      {description && <p className="text-gray-500 mt-1">{description}</p>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
