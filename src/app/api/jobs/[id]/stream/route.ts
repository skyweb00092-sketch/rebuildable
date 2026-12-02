import { NextRequest } from "next/server";
import { getJob } from "@/lib/engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let sent = 0;
      const send = (event: string, data: unknown) => {
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const started = Date.now();
      while (!req.signal.aborted && Date.now() - started < 120_000) {
        const job = await getJob(id);
        if (!job) {
          send("error", { message: "Job not found" });
          break;
        }
        while (sent < job.events.length) {
          const ev = job.events[sent++];
          send("step", ev);
        }
        if (job.status === "done" || job.status === "error") {
          send("end", { status: job.status, slug: job.slug, mode: job.mode, error: job.error });
          break;
        }
        await new Promise((r) => setTimeout(r, 450));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
