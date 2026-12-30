import Link from "next/link";

export default function NotFound() {
  return (
    <main className="missing">
      <h1>That page is not here.</h1>
      <Link href="/" className="learn">Back to Timon Kuru</Link>
    </main>
  );
}
