// Latency benchmark: N requests at fixed concurrency against one endpoint; prints p50/p95/p99 in ms.
// Usage: npx tsx scripts/bench.ts <url> [requests=400] [concurrency=8]
const [url, total = "400", conc = "8"] = process.argv.slice(2);

async function main() {
  const times: number[] = [];
  let next = 0, errors = 0;
  const worker = async () => {
    while (next < Number(total)) {
      next++;
      const t = performance.now();
      const res = await fetch(url);
      await res.arrayBuffer();
      if (!res.ok) errors++;
      times.push(performance.now() - t);
    }
  };
  await Promise.all(Array.from({ length: Number(conc) }, worker));
  times.sort((a, b) => a - b);
  const p = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))].toFixed(1);
  console.log(JSON.stringify({ url, requests: times.length, errors, p50: p(0.5), p95: p(0.95), p99: p(0.99) }));
}

main();
