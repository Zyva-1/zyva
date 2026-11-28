import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm p-8 text-center">
        <p className="text-5xl font-extrabold text-brand">404</p>
        <h1 className="mt-2 text-lg font-bold">Page not found</h1>
        <p className="mt-1 text-sm text-muted">That page doesn’t exist or was moved.</p>
        <div className="mt-6 flex gap-2"><Link href="/home" className="btn-primary flex-1">Home</Link><Link href="/trending" className="btn-ghost flex-1">Trending</Link></div>
      </div>
    </main>
  );
}
