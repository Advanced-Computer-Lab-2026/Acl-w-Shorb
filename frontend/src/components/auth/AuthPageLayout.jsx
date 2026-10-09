import { GraduationCap } from 'lucide-react';

export default function AuthPageLayout({ children, contentClassName = '' }) {
  return (
    <div className="min-h-screen w-full flex bg-white">
      {/* LEFT SIDE: Branding & Visuals */}
      <div className="hidden lg:flex lg:w-1/2 bg-indigo-900 relative overflow-hidden items-center justify-center p-12">
        {/* Decorative Background Elements */}
        <div className="absolute top-0 left-0 w-full h-full opacity-20">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-indigo-500 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 right-0 w-64 h-64 bg-blue-400 rounded-full blur-3xl"></div>
        </div>

        <div className="relative z-10 text-center max-w-lg">
          <div className="flex justify-center mb-6">
            <div className="bg-white/10 p-4 rounded-2xl backdrop-blur-sm">
              <GraduationCap className="w-16 h-16 text-white" />
            </div>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-6 leading-tight">
            Unlock Your Academic <br />
            <span className="text-indigo-300">Potential</span>
          </h1>
          <p className="text-indigo-100 text-lg mb-8 leading-relaxed">
            Access your courses, grades, and university resources in one unified portal.
          </p>
          <div className="flex gap-4 justify-center text-indigo-200 text-sm font-medium">
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Student Portal</span>
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Faculty Access</span>
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Staff Login</span>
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
