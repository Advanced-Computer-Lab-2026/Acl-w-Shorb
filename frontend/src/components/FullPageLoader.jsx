import { Loader2 } from 'lucide-react';

// Shown while the app checks whether the user is logged in.
export default function FullPageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status" aria-label="Loading">
      <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
    </div>
  );
}
