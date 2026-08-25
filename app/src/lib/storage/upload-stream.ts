export class UploadLengthError extends Error {
  constructor() {
    super('Uploaded file length does not match its authorization.');
    this.name = 'UploadLengthError';
  }
}

/** Streams at most the signed byte count and rejects truncated bodies at EOF. */
export function enforceByteLength(body: ReadableStream<Uint8Array>, expectedBytes: number): ReadableStream<Uint8Array> {
  let receivedBytes = 0;
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > expectedBytes) throw new UploadLengthError();
      controller.enqueue(chunk);
    },
    flush() {
      if (receivedBytes !== expectedBytes) throw new UploadLengthError();
    },
  }));
}
