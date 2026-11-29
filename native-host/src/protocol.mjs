export const MAX_HOST_TO_EXTENSION_BYTES = 1024 * 1024;
export const MAX_EXTENSION_TO_HOST_BYTES = 64 * 1024 * 1024;

function writeChunk(stream, chunk) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      stream.off("drain", onDrain);
      reject(error);
    };
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    stream.once("error", onError);
    if (stream.write(chunk)) {
      stream.off("error", onError);
      resolve();
    } else {
      stream.once("drain", onDrain);
    }
  });
}

export async function writeNativeMessage(stream, message) {
  const payload = Buffer.from(JSON.stringify(message), "utf8");
  if (payload.length > MAX_HOST_TO_EXTENSION_BYTES) {
    throw new RangeError(`La respuesta del host excede ${MAX_HOST_TO_EXTENSION_BYTES} bytes.`);
  }
  const frame = Buffer.allocUnsafe(4 + payload.length);
  frame.writeUInt32LE(payload.length, 0);
  payload.copy(frame, 4);
  await writeChunk(stream, frame);
}

export async function readNativeMessages(stream, onMessage) {
  let buffered = Buffer.alloc(0);
  let messageChain = Promise.resolve();

  for await (const incoming of stream) {
    buffered = buffered.length
      ? Buffer.concat([buffered, incoming])
      : Buffer.from(incoming);

    while (buffered.length >= 4) {
      const payloadLength = buffered.readUInt32LE(0);
      if (payloadLength === 0 || payloadLength > MAX_EXTENSION_TO_HOST_BYTES) {
        throw new RangeError("El tamaño del mensaje Native Messaging no es válido.");
      }
      if (buffered.length < payloadLength + 4) break;

      const payload = buffered.subarray(4, payloadLength + 4);
      buffered = buffered.subarray(payloadLength + 4);
      let message;
      try {
        message = JSON.parse(payload.toString("utf8"));
      } catch {
        throw new SyntaxError("El mensaje Native Messaging no contiene JSON válido.");
      }
      if (!message || typeof message !== "object" || Array.isArray(message)) {
        throw new TypeError("El mensaje Native Messaging debe ser un objeto JSON.");
      }
      messageChain = messageChain.then(() => onMessage(message));
    }
  }

  await messageChain;
  if (buffered.length) throw new SyntaxError("El canal terminó con un mensaje Native Messaging incompleto.");
}

export async function runNativeMessaging({ input = process.stdin, output = process.stdout, handler }) {
  if (typeof handler !== "function") throw new TypeError("Falta el controlador Native Messaging.");
  await readNativeMessages(input, async (request) => {
    let response;
    try {
      response = await handler(request);
    } catch (error) {
      response = {
        id: request.id ?? null,
        ok: false,
        error: {
          code: typeof error?.code === "string" ? error.code : "host_error",
          message: typeof error?.publicMessage === "string" ? error.publicMessage : "El host local no pudo completar la solicitud.",
        },
      };
    }
    if (response !== undefined && response !== null) await writeNativeMessage(output, response);
  });
}
