import Link from "next/link";
import { Kicker } from "@/components/ui";

export default function NotFound() {
  return (
    <section className="section">
      <div className="container narrow empty">
        <Kicker accent>404</Kicker>
        <h1 className="h1" style={{ marginTop: 8 }}>Teardown not found</h1>
        <p className="small muted" style={{ margin: "10px auto 22px", maxWidth: "46ch" }}>
          We don&apos;t have a teardown at that URL yet—you can generate one live in about a minute.
        </p>
        <div className="row" style={{ justifyContent: "center", gap: 10 }}>
          <Link href="/" className="btn ghost">Back to directory</Link>
          <Link href="/generate" className="btn accent">Generate a teardown →</Link>
        </div>
      </div>
    </section>
  );
}
