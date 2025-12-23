// app/api/sort/route.ts

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

export async function POST(req: Request) {
  const { data, updateAfterSwaps = 1 } = await req.json();
  let arr = [...data];
  const n = arr.length;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(":" + " ".repeat(1024) + "\n\n"));

      let swapCounter = 0;

      for (let i = 0; i < n; i++) {
        let swapped = false;
        for (let j = 0; j < n - i - 1; j++) {
          if (arr[j] > arr[j + 1]) {
            [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
            swapped = true;
            swapCounter++;
            
            // Send update after every N swaps
            if (swapCounter >= updateAfterSwaps) {
              const chunk = JSON.stringify({ currentData: arr });
              controller.enqueue(encoder.encode(`data: ${chunk}\n\n`));
              await delay(1);
              swapCounter = 0; // Reset counter
            }
          }
        }

        if (!swapped) break;
      }
      
      // Send FINAL state with flag (in case there are remaining swaps not yet sent)
      const finalChunk = JSON.stringify({ currentData: arr, isFinal: true });
      controller.enqueue(encoder.encode(`data: ${finalChunk}\n\n`));
      
      // Wait to ensure rendering
      await delay(150);
      
      // NOW send done
      controller.enqueue(encoder.encode(`data: {"done": true}\n\n`));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}