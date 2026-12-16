// Exercise Express and Node's HTTP parser in restricted CI environments without binding TCP.
import { createServer } from "node:http";
import { Duplex } from "node:stream";
export async function inProcess() {
  process.env.DB = ":memory:";
  process.env.PROVIDER = "fixture";
  const { app } = await import("../src/server/server.ts");
  const server = createServer(app);
  return (
    url: string,
    opts: { body: string; headers: Record<string, string> },
  ) =>
    new Promise<Response>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const stream = new Duplex({
        read() {},
        write(chunk, _, done) {
          chunks.push(Buffer.from(chunk));
          done();
        },
        final(done) {
          const data = Buffer.concat(chunks).toString();
          const boundary = data.indexOf("\r\n\r\n");
          const [status, ...headers] = data.slice(0, boundary).split("\r\n");
          resolve(
            new Response(data.slice(boundary + 4), {
              status: Number(status.split(" ")[1]),
              headers: headers.map(
                (line) =>
                  [
                    line.slice(0, line.indexOf(":")),
                    line.slice(line.indexOf(":") + 1).trim(),
                  ] as [string, string],
              ),
            }),
          );
          done();
        },
      });
      stream.on("error", reject);
      Object.assign(stream, { remoteAddress: "127.0.0.1" });
      server.emit("connection", stream);
      stream.push(
        [
          "POST " + new URL(url).pathname + " HTTP/1.1",
          "Host: localhost",
          "Connection: close",
          "Content-Length: " + Buffer.byteLength(opts.body),
          ...Object.entries(opts.headers).map(([k, v]) => k + ": " + v),
          "",
          opts.body,
        ].join("\r\n"),
      );
    });
}
