import { GraduationCap } from 'lucide-react';

export default function AuthPageLayout({ children, contentClassName = '' }) {
  return (
    <div className="min-h-screen w-full flex bg-white">
      <div className="hidden items-center justify-center bg-blue-50 p-12 lg:flex lg:w-1/2">
        <div className="max-w-lg text-center">
          <div className="flex justify-center mb-6">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <GraduationCap className="h-16 w-16 text-blue-700" />
            </div>
          </div>
          <h1 className="mb-6 text-4xl font-bold leading-tight text-gray-900 md:text-5xl">
            Unlock Your Academic <br />
            <span className="text-blue-700">Potential</span>
          </h1>
          <p className="mb-8 text-lg leading-relaxed text-gray-600">
            Access your courses, grades, and university resources in one unified portal.
          </p>
          <div className="flex justify-center gap-2 text-sm font-medium text-gray-600">
            <span className="rounded-full border border-gray-200 bg-white px-3 py-1">Student Portal</span>
            <span className="rounded-full border border-gray-200 bg-white px-3 py-1">Faculty Access</span>
            <span className="rounded-full border border-gray-200 bg-white px-3 py-1">Staff Login</span>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE: Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 lg:p-24 bg-gray-50">
        <div
          className={`w-full max-w-md space-y-8 ${contentClassName}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
