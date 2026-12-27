import Link from "next/link";
export default function Missing() {
  return (
    <article className="panel">
      <h1>404 · Page not found</h1>
      <Link href="/">Return to Explore →</Link>
    </article>
  );
}
