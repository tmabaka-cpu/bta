import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto max-w-md py-24 text-center">
      <h1>Not allowed</h1>
      <p className="muted my-4">Your role does not have access to this page.</p>
      <Link href="/" className="btn">
        Back to the dashboard
      </Link>
    </main>
  );
}
