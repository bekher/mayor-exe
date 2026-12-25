// AudioWorkletGlobalScope has no DOM. Forward mono samples without playing them back.
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][]): boolean;
}
declare function registerProcessor(
  name: string,
  processor: new () => AudioWorkletProcessor,
): void;

class Microphone extends AudioWorkletProcessor {
  process([input]: Float32Array[][]) {
    if (input?.[0]) this.port.postMessage(input[0]);
    return true;
  }
}
registerProcessor('city-mic', Microphone);
