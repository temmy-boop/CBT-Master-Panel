import { Link } from 'react-router-dom';
import { Construction } from 'lucide-react';

export default function Maintenance({ message }: { message?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <img src="/brand/cbt-logo.png" alt="CBT Master Panel logo" className="h-20 w-20 object-contain" />
      <span className="mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-plum/10 text-plum">
        <Construction className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-2xl font-black tracking-tight text-plum">
        We are carrying out maintenance
      </h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        {message?.trim()
          ? message
          : 'The admission portal is temporarily unavailable while we improve it. Please check back shortly.'}
      </p>
      <p className="mt-6 text-xs text-slate-400">
        Staff can still{' '}
        <Link to="/login" className="font-bold text-plum hover:underline">
          sign in
        </Link>
        .
      </p>
    </div>
  );
}
